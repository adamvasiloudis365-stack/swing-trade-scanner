/**
 * Trade Recommendation Engine
 * Scans the full ticker universe every 10 minutes and produces
 * ranked, validated picks with concrete entry / stop / target levels.
 */

import { getCachedData } from './dataFetcher.js'
import { calculateEnsembleSignal, getADX } from './signals.js'
import { getActiveParameters } from './learningEngine.js'
import { factCheckPick } from './factChecker.js'
import { assessConviction } from './convictionAssessor.js'
import { hasEarningsRisk } from './earningsCalendar.js'
import { getPricingDetails } from './optionsPricer.js'
import { analyzeSectorRotation, analyzePortfolioBalance } from './sectorRotation.js'
import { trackNewPicks, updateOutcomes, getSignalFeedback } from './pickTracker.js'
import { checkForAlerts } from './alertEngine.js'
import { getMarketRegime } from './marketRegime.js'
import { getCircuitBreakerStatus } from './riskManager.js'
import { generatePickNarrative } from './mlAgent.js'

// ─── Config ──────────────────────────────────────────────────────────────────

const REFRESH_INTERVAL_MS = 10 * 60 * 1000   // 10 minutes
const MIN_ADR             = 1.2              // % average daily range floor
const MIN_RISK_REWARD     = 1.0
const MAX_PICKS           = 20

// Expanded universe: large-caps + high-beta growth + rate-sensitive + international ADRs
const SCAN_TICKERS = [
  // ── Core large-cap tech ──────────────────────────────────────────────────
  'NVDA','AAPL','MSFT','GOOGL','META','TSLA','AVGO','AMD','NFLX','CRM',
  // ── High-beta growth (sell off hard in bear markets — great PUT candidates) ──
  'PLTR','COIN','RBLX','SPOT','SNAP','ZM','DOCU','UBER','DASH','ABNB',
  'RIVN','HOOD','PATH','U','DKNG','LYFT','PINS',
  // ── Semiconductors (cyclical, high-beta) ─────────────────────────────────
  'INTC','QCOM','MU','STX','KLAC','LRCX','AMAT','MRVL','ON','SWKS',
  // ── Healthcare ───────────────────────────────────────────────────────────
  'JNJ','UNH','LLY','ABBV','PFE','MRK','AMGN','GILD','BIIB','VRTX',
  'CVS','HUM','CI','ISRG','DXCM','REGN','MRNA',
  // ── Financials + fintech ──────────────────────────────────────────────────
  'JPM','BAC','WFC','GS','MS','AXP','BLK','SCHW','ICE','CME',
  'SPGI','MCO','MSCI','BX','KKR','APO',
  'PYPL','SQ','V','MA','COF','DFS',
  // ── Consumer discretionary + retail ──────────────────────────────────────
  'AMZN','TM','F','GM','RCL','LVS','WYNN','MCD',
  'TGT','HD','LOW','ULTA','NKE','LULU','SBUX','CMG','BKNG',
  // ── Communication services ────────────────────────────────────────────────
  'CMCSA','DIS','CHTR','TMUS','VOD',
  // ── Industrials ──────────────────────────────────────────────────────────
  'BA','CAT','GE','MMM','RTX','LUV','UAL','DAL','NSC','CSX',
  'DE','HON','UPS','FDX',
  // ── Consumer staples ─────────────────────────────────────────────────────
  'PG','COST','KO','PEP','MO','PM','CHD','EL','WMT',
  // ── Energy ───────────────────────────────────────────────────────────────
  'XOM','CVX','COP','SLB','EOG','MPC','PSX','VLO','HAL','OKE',
  // ── Utilities ────────────────────────────────────────────────────────────
  'NEE','DUK','SO','EXC','AEP',
  // ── Real estate / REITs (rate-sensitive = good PUT candidates) ─────────
  'PLD','AMT','EQIX','PSA','VICI','WELL','O',
  // ── Housing (rate-sensitive) ──────────────────────────────────────────────
  'DHI','LEN','TOL','PHM',
  // ── Materials ────────────────────────────────────────────────────────────
  'LIN','APD','SHW','PPG','NEM','FCX','AA','NUE',
  // ── International ADRs (broader perspective) ──────────────────────────────
  'TSM','ASML','BABA','BIDU','NIO',
]

// ─── State ────────────────────────────────────────────────────────────────────

let picks        = []
let lastRefresh  = null
let isRefreshing = false
let refreshTimer = null
let scanLog      = []   // last 50 scan log entries

// ─── Technical helpers ────────────────────────────────────────────────────────

function calcATR(candles, period = 14) {
  const trs = []
  for (let i = 1; i < candles.length; i++) {
    const h  = candles[i].high
    const l  = candles[i].low
    const pc = candles[i - 1].close
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)))
  }
  const slice = trs.slice(-period)
  return slice.reduce((a, b) => a + b, 0) / slice.length
}

function calcADR(candles, period = 14) {
  const slice = candles.slice(-period)
  const ranges = slice.map(c => ((c.high - c.low) / c.close) * 100)
  return ranges.reduce((a, b) => a + b, 0) / ranges.length
}

function calcVolRatio(candles) {
  if (candles.length < 22) return 1
  const vols   = candles.slice(-21).map(c => c.volume)
  const avgVol = vols.slice(0, 20).reduce((a, b) => a + b, 0) / 20
  if (!avgVol || avgVol === 0) return 1
  return vols[20] / avgVol
}

/**
 * HV Rank (IV Rank proxy) — how expensive options are right now vs last year.
 * Computes 21-day historical volatility (HV) at each point over the last 252 bars,
 * then ranks current HV within that range (0 = cheapest, 100 = most expensive).
 * High HV Rank (>70) = options are expensive — warns about premium risk.
 * Low HV Rank (<30)  = options are cheap — a tailwind for buyers.
 */
function calcIVRank(candles) {
  if (candles.length < 45) return null

  const closes = candles.map(c => c.close)
  const hvWindow = 21          // days to compute each HV sample
  const lookbackPeriod = Math.min(252, closes.length - hvWindow - 1)

  const hvSamples = []
  for (let end = hvWindow; end <= lookbackPeriod + hvWindow; end++) {
    const slice   = closes.slice(end - hvWindow, end + 1)
    const returns = []
    for (let j = 1; j < slice.length; j++) {
      returns.push(Math.log(slice[j] / slice[j - 1]))
    }
    const mean     = returns.reduce((a, b) => a + b, 0) / returns.length
    const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
    hvSamples.push(Math.sqrt(variance * 252) * 100)   // annualised HV %
  }

  if (hvSamples.length < 10) return null

  const currentHV = hvSamples[hvSamples.length - 1]
  const minHV     = Math.min(...hvSamples)
  const maxHV     = Math.max(...hvSamples)
  if (maxHV === minHV) return 50

  return Math.round((currentHV - minHV) / (maxHV - minHV) * 100)
}

/**
 * Catalyst detector — looks for a recent high-volume + directional-move day
 * (proxy for earnings beat, news event, or institutional catalyst) within the
 * last 5 bars.  Returns { detected, pctChange, daysAgo } or null.
 */
function detectRecentCatalyst(candles) {
  const lastIdx = candles.length - 1
  if (lastIdx < 25) return null

  const vols   = candles.slice(lastIdx - 20, lastIdx).map(c => c.volume)
  const avgVol = vols.reduce((a, b) => a + b, 0) / vols.length
  if (!avgVol || avgVol === 0) return null

  for (let daysAgo = 1; daysAgo <= 5; daysAgo++) {
    const idx = lastIdx - daysAgo
    if (idx < 1) break
    const vol       = candles[idx].volume || 0
    const pctChange = (candles[idx].close - candles[idx].open) / candles[idx].open * 100
    if (vol / avgVol >= 2.5 && Math.abs(pctChange) >= 1.5) {
      return { detected: true, volRatio: vol / avgVol, pctChange, daysAgo }
    }
  }
  return null
}

/** % of the 8 signal models agreeing with the chosen direction */
function modelAgreement(models, direction) {
  const bullish = direction === 'CALL'
  const agree   = Object.values(models).filter(v => bullish ? v >= 0.5 : v < 0.5).length
  return agree / Object.keys(models).length
}

/** Nearest standard options strike to the current price */
function nearestStrike(price, direction) {
  const step = price < 30 ? 1 : price < 100 ? 2.5 : price < 300 ? 5 : 10
  const base  = Math.round(price / step) * step
  // For CALL: ATM or slightly OTM
  return direction === 'CALL'
    ? parseFloat((Math.ceil(price / step) * step).toFixed(2))
    : parseFloat((Math.floor(price / step) * step).toFixed(2))
}

// ─── Validation ───────────────────────────────────────────────────────────────

/**
 * Returns { passed: bool, status: 'STRONG'|'PASSED'|'CAUTION'|'FAIL', flags: [] }
 */
function validatePick({ signal, adr, atr, volRatio, riskReward, models, direction, candles, ivRank, adx }) {
  const flags   = []
  let failCount = 0
  let warnCount = 0

  // ── Data integrity ──────────────────────────────────────────────────────
  if (candles.length < 60) {
    flags.push({ type: 'fail', msg: 'Insufficient history (< 60 bars)' })
    failCount++
  }
  const lastBar  = candles[candles.length - 1]
  const prevBar  = candles[candles.length - 2]
  if (!lastBar.close || !lastBar.volume || lastBar.close <= 0) {
    flags.push({ type: 'fail', msg: 'Bad price/volume data on last bar' })
    failCount++
  }
  if (lastBar.close < 5) {
    flags.push({ type: 'warn', msg: 'Low-priced stock — wide bid/ask on options' })
    warnCount++
  }

  // ── Signal quality ──────────────────────────────────────────────────────
  const edge = Math.abs(signal - 0.5)
  if (edge < 0.04) {
    flags.push({ type: 'fail', msg: 'Signal at neutral — no edge' })
    failCount++
  } else if (edge < 0.10) {
    flags.push({ type: 'warn', msg: 'Weak signal — borderline entry, higher risk' })
    warnCount++
  } else if (edge >= 0.18) {
    flags.push({ type: 'good', msg: 'Strong directional signal' })
  }

  // ── Model consensus ─────────────────────────────────────────────────────
  const agreement = modelAgreement(models, direction)
  if (agreement < 0.34) {
    flags.push({ type: 'fail', msg: 'Model disagreement — only 1-2 of 6 agree' })
    failCount++
  } else if (agreement < 0.50) {
    flags.push({ type: 'warn', msg: 'Weak model consensus — use caution' })
    warnCount++
  } else if (agreement < 0.67) {
    flags.push({ type: 'warn', msg: 'Partial model consensus — mixed technicals' })
    warnCount++
  } else if (agreement >= 0.83) {
    flags.push({ type: 'good', msg: '5+ models in consensus — high conviction' })
  }

  // ── Volatility / options suitability ────────────────────────────────────
  if (adr < 1.0) {
    flags.push({ type: 'fail', msg: 'ADR too low — stock won\'t move enough for options profit' })
    failCount++
  } else if (adr < 1.8) {
    flags.push({ type: 'warn', msg: 'Low ADR — marginal options candidate' })
    warnCount++
  } else if (adr >= 3.0) {
    flags.push({ type: 'good', msg: `High ADR (${adr.toFixed(1)}%) — excellent options candidate` })
  }

  // ── Volume ──────────────────────────────────────────────────────────────
  if (volRatio < 0.6) {
    flags.push({ type: 'warn', msg: 'Very low volume — avoid, thin liquidity' })
    warnCount++
  } else if (volRatio < 0.85) {
    flags.push({ type: 'warn', msg: 'Below-average volume — lower conviction' })
    warnCount++
  } else if (volRatio >= 1.5) {
    flags.push({ type: 'good', msg: `Volume ${((volRatio - 1) * 100).toFixed(0)}% above average — strong confirmation` })
  }

  // ── Risk / reward ───────────────────────────────────────────────────────
  if (riskReward < 0.8) {
    flags.push({ type: 'fail', msg: 'Very poor risk/reward — not worth taking' })
    failCount++
  } else if (riskReward < 1.2) {
    flags.push({ type: 'warn', msg: 'Below-par risk/reward — size down' })
    warnCount++
  } else if (riskReward < 1.5) {
    flags.push({ type: 'warn', msg: 'Marginal risk/reward — consider passing' })
    warnCount++
  } else if (riskReward >= 2.0) {
    flags.push({ type: 'good', msg: `Strong R/R ratio (${riskReward.toFixed(1)}:1)` })
  }

  // ── Trend strength (ADX) ────────────────────────────────────────────────────
  if (adx !== null && adx !== undefined) {
    if (adx < 15) {
      flags.push({ type: 'warn', msg: `ADX ${adx} — very low trend strength, signals unreliable` })
      warnCount++
    } else if (adx >= 30) {
      flags.push({ type: 'good', msg: `ADX ${adx} — strong trend in force` })
    }
  }

  // ── IV Rank (options cost) ──────────────────────────────────────────────────
  if (ivRank !== null && ivRank !== undefined) {
    if (ivRank > 80) {
      flags.push({ type: 'warn', msg: `IV Rank ${ivRank} — options very expensive, premium headwind` })
      warnCount++
    } else if (ivRank > 60) {
      flags.push({ type: 'warn', msg: `IV Rank ${ivRank} — elevated premium, size conservatively` })
      warnCount++
    } else if (ivRank < 20) {
      flags.push({ type: 'good', msg: `IV Rank ${ivRank} — cheap options, excellent R/R for buyers` })
    } else if (ivRank < 40) {
      flags.push({ type: 'good', msg: `IV Rank ${ivRank} — below-average premium, good entry` })
    }
  }

  const passed = failCount === 0
  const status = !passed ? 'FAIL'
    : warnCount === 0 ? 'STRONG'
    : warnCount <= 1   ? 'PASSED'
    : 'CAUTION'

  return { passed, status, flags, agreement }
}

// ─── Reasoning generator ──────────────────────────────────────────────────────

function buildReasoning(models, direction, volRatio, adr) {
  const lines = []
  const bull  = direction === 'CALL'

  if (bull) {
    if (models.sma >= 0.62)          lines.push('SMA: golden cross / uptrend in force')
    else if (models.sma >= 0.55)     lines.push('SMA: slight bullish bias')
    if (models.rsi <= 0.40)          lines.push('RSI: oversold — bounce setup')
    else if (models.rsi >= 0.65)     lines.push('RSI: strong upward momentum')
    if (models.macd >= 0.62)         lines.push('MACD: histogram expanding bullish')
    if (models.bollinger <= 0.38)    lines.push('Bollinger: near lower band — oversold')
    if (models.volatility >= 0.60)   lines.push('Price momentum: 10-day rate-of-change positive')
    if (models.obv >= 0.60)          lines.push('OBV rising — smart money accumulating')
    if (models.rs >= 0.62)           lines.push('RS: outperforming SPY — institutional buying')
    else if (models.rs >= 0.55)      lines.push('RS: mild outperformance vs SPY')
    if (models.sr >= 0.65)           lines.push('Price near key support — strong bounce setup')
  } else {
    if (models.sma <= 0.38)          lines.push('SMA: death cross / downtrend confirmed')
    else if (models.sma <= 0.45)     lines.push('SMA: bearish bias developing')
    if (models.rsi >= 0.65)          lines.push('RSI: overbought — reversal setup')
    else if (models.rsi <= 0.35)     lines.push('RSI: falling — downward momentum')
    if (models.macd <= 0.38)         lines.push('MACD: histogram expanding bearish')
    if (models.bollinger >= 0.62)    lines.push('Bollinger: near upper band — overbought')
    if (models.volatility <= 0.40)   lines.push('Price momentum: 10-day rate-of-change negative')
    if (models.obv <= 0.40)          lines.push('OBV falling — distribution / institutional selling')
    if (models.rs <= 0.38)           lines.push('RS: underperforming SPY — weak relative strength')
    else if (models.rs <= 0.45)      lines.push('RS: mild underperformance vs SPY')
    if (models.sr <= 0.35)           lines.push('Price near key resistance — high rejection risk')
  }

  if (volRatio >= 1.3)  lines.push(`Volume ${((volRatio - 1) * 100).toFixed(0)}% above average — confirms direction`)
  if (adr >= 3.0)       lines.push(`ADR ${adr.toFixed(1)}% — strong options candidate`)

  return lines.length ? lines : [bull ? 'Mild bullish signal across models' : 'Mild bearish signal across models']
}

// ─── Core pick builder ────────────────────────────────────────────────────────

async function buildPick(ticker, candles, signal, tickerStats, tickerMemory, optimizedParams = {}) {
  const direction   = signal.ensemble >= 0.5 ? 'CALL' : 'PUT'
  const price       = candles[candles.length - 1].close
  const atr         = calcATR(candles)
  const adr         = calcADR(candles)
  const volRatio    = calcVolRatio(candles)
  const ivRank      = calcIVRank(candles)
  const { adx }     = getADX(candles)

  // ── Entry / Stop / Targets ──────────────────────────────────────────────
  const entry       = parseFloat(price.toFixed(2))
  const stopDist    = Math.max(atr * 1.5, entry * 0.025)       // >= 2.5% floor
  const stopLoss    = direction === 'CALL'
    ? parseFloat((entry - stopDist).toFixed(2))
    : parseFloat((entry + stopDist).toFixed(2))

  const adrDollar   = entry * adr / 100
  const target1     = direction === 'CALL'
    ? parseFloat((entry + adrDollar * 1.5).toFixed(2))          // 1.5× ADR
    : parseFloat((entry - adrDollar * 1.5).toFixed(2))
  const target2     = direction === 'CALL'
    ? parseFloat((entry + adrDollar * 3.0).toFixed(2))          // 3× ADR
    : parseFloat((entry - adrDollar * 3.0).toFixed(2))

  const reward      = Math.abs(target1 - entry)
  const risk        = Math.abs(entry - stopLoss)
  const riskReward  = parseFloat((reward / risk).toFixed(2))

  // ── Validation ──────────────────────────────────────────────────────────
  const { passed, status, flags, agreement } = validatePick({
    signal: signal.ensemble, adr, atr, volRatio, riskReward,
    models: signal.models, direction, candles, ivRank, adx,
  })

  if (!passed) return null

  // ── Confidence score (0–100) ─────────────────────────────────────────────
  const edge         = Math.abs(signal.ensemble - 0.5) * 2       // 0–1
  const volBonus     = Math.min(1, Math.max(0, volRatio - 0.5) / 1.5)
  const rrBonus      = Math.min(1, (riskReward - 1.2) / 1.3)
  const agentBonus   = tickerStats
    ? Math.min(1, Math.max(0, (tickerStats.winRate - 45) / 20))
    : 0.3

  // RS bonus: outperforming SPY boosts CALL confidence; underperforming boosts PUT
  const rsModel     = signal.models.rs ?? 0.5
  const rsEdge      = direction === 'CALL' ? rsModel - 0.5 : 0.5 - rsModel
  const rsBonus     = Math.max(0, rsEdge * 2)   // 0–1

  // IV Rank bonus: cheap options (low rank) = better risk/reward for buyers
  const ivBonus     = ivRank !== null
    ? Math.max(0, (50 - ivRank) / 50)   // 0 at rank=50, 1 at rank=0
    : 0.3

  const confidence  = Math.round(
    edge      * 28 +
    agreement * 22 +
    volBonus  * 15 +
    rrBonus   * 12 +
    agentBonus * 8 +
    rsBonus   * 10 +
    ivBonus   * 5
  )

  // ── Options suggestion ───────────────────────────────────────────────────
  const suggestedStrike = nearestStrike(price, direction)

  // ── Ranking score (used to sort all picks) ──────────────────────────────
  const rankScore = confidence
    + (status === 'STRONG' ? 10 : status === 'PASSED' ? 5 : 0)
    + (adr >= 3.0 ? 5 : 0)
    + (volRatio >= 1.5 ? 3 : 0)

  const pick = {
    ticker,
    direction,
    confidence,
    rankScore,
    signal:       parseFloat(signal.ensemble.toFixed(3)),
    models:       Object.fromEntries(
                    Object.entries(signal.models).map(([k, v]) => [k, parseFloat(v.toFixed(3))])
                  ),
    entryPrice:   entry,
    stopLoss,
    target1,
    target2,
    riskReward,
    adr:          parseFloat(adr.toFixed(2)),
    atr:          parseFloat(atr.toFixed(2)),
    volRatio:     parseFloat(volRatio.toFixed(2)),
    modelAgreement: parseFloat((agreement * 100).toFixed(0)),
    suggestedStrike,
    suggestedExpiry: `${(optimizedParams?.maxHoldDays || 14) + 2}–${(optimizedParams?.maxHoldDays || 14) + 10} DTE`,
    reasoning:    buildReasoning(signal.models, direction, volRatio, adr),
    flags,
    validationStatus: status,
    agentWinRate: tickerStats ? parseFloat((tickerStats.winRate).toFixed(1)) : null,
    agentTrades:  tickerStats?.trades || 0,
    ivRank:       ivRank,
    adx:          adx,
    lastUpdated:  new Date().toISOString(),
  }

  // ── Catalyst detection ────────────────────────────────────────────────────
  const catalyst = detectRecentCatalyst(candles)
  if (catalyst) {
    const catalystBullish = catalyst.pctChange > 0
    const aligned = (direction === 'CALL' && catalystBullish) || (direction === 'PUT' && !catalystBullish)
    if (aligned) {
      pick.recentCatalyst = catalyst
      pick.flags.push({ type: 'good', msg: `Catalyst ${catalyst.daysAgo}d ago: ${catalyst.volRatio.toFixed(1)}× volume, ${catalyst.pctChange > 0 ? '+' : ''}${catalyst.pctChange.toFixed(1)}% move — momentum follow-through` })
      pick.rankScore += 5
    }
  }

  // ── Signal feedback boost (paper trade win-rate by model profile) ─────────
  try {
    const feedback = getSignalFeedback()
    if (feedback && feedback.sampleSize >= 5) {
      const fb = direction === 'CALL' ? feedback.callProfile : feedback.putProfile
      if (fb && fb.avgSignal) {
        // Boost if current signal aligns with historically winning signal range
        const signalMatch = 1 - Math.abs(signal.ensemble - fb.avgSignal) * 4
        if (signalMatch > 0.5) {
          pick.rankScore += Math.round(signalMatch * 4)
          pick.feedbackAligned = true
        }
      }
    }
  } catch { /* non-fatal */ }

  // ── Options pricing ───────────────────────────────────────────────────────
  pick.pricing = getPricingDetails(pick)

  // ── Earnings risk check ───────────────────────────────────────────────────
  try {
    const earnings = await hasEarningsRisk(ticker)
    if (earnings.risk) {
      pick.earningsWarning = earnings.warning
      pick.daysToEarnings  = earnings.daysToEarnings
      pick.earningsDate    = earnings.earningsDate
    }
  } catch { /* non-fatal — proceed without earnings data */ }

  // ── Lightweight signal history (last 5 days) for conviction assessor ─────
  const signalHistory = []
  for (let i = Math.max(50, candles.length - 5); i < candles.length; i++) {
    try {
      const s = calculateEnsembleSignal(candles.slice(0, i + 1))
      signalHistory.push(s.ensemble)
    } catch { /* skip */ }
  }

  // ── Run fact checker ──────────────────────────────────────────────────────
  pick.factCheck = factCheckPick(pick, candles)

  // ── Run conviction assessor ───────────────────────────────────────────────
  pick.conviction = assessConviction(pick, candles, tickerMemory, signalHistory)

  // ── AI narrative: detailed analyst commentary for qualifying picks ─────────
  // Skip WEAK conviction (not actionable) to avoid unnecessary API calls
  if (pick.conviction.convictionScore >= 35) {
    try {
      pick.conviction.aiNarrative = await generatePickNarrative(pick, pick.conviction)
    } catch { /* non-fatal — falls back to rule-based narrative in ConvictionPanel */ }
  }

  // Blend conviction score into ranking
  pick.rankScore += Math.round(pick.conviction.convictionScore / 10)

  return pick
}

// ─── Main refresh loop ────────────────────────────────────────────────────────

export async function refreshPicks(tickerMemory = {}) {
  if (isRefreshing) return picks
  isRefreshing = true

  const start     = Date.now()
  const newPicks  = []
  const pricesMap = {}   // ticker → latest close price (for updateOutcomes)
  let scanned = 0, skipped = 0, adxFiltered = 0

  console.log('\n🔍 Trade Picker: scanning universe...')

  // Read ML-optimized params — entry threshold and hold days are wired in live
  const optimizedParams  = getActiveParameters()
  // entryThreshold 0.55 → edge = 0.05; 0.65 → edge = 0.15; etc.
  const dynamicMinEdge   = Math.max(0.04, Math.min(0.20, (optimizedParams.entryThreshold || 0.60) - 0.5))

  // Fetch SPY candles once — used for Relative Strength calculation in all picks
  let spyCandles = null
  try {
    spyCandles = await getCachedData('SPY', 250)
  } catch { /* non-fatal — RS signal defaults to 0.5 */ }

  // Regime-aware direction bias — require more edge for counter-trend picks
  const regime = getMarketRegime()?.label || 'NEUTRAL'
  const isBear = regime === 'BEAR' || regime === 'STRONG_BEAR'
  const isBull = regime === 'BULL' || regime === 'STRONG_BULL'
  const callEdgeMin = isBear ? dynamicMinEdge * 1.6 : isBull ? dynamicMinEdge * 0.8 : dynamicMinEdge
  const putEdgeMin  = isBull ? dynamicMinEdge * 1.6 : isBear ? dynamicMinEdge * 0.8 : dynamicMinEdge

  // Deduplicate scan list in case of accidental duplicates
  const uniqueTickers = [...new Set(SCAN_TICKERS)]

  for (const ticker of uniqueTickers) {
    try {
      const candles = await getCachedData(ticker, 250)
      if (!candles || candles.length < 60) { skipped++; continue }

      // Capture latest close for outcome tracking (all scanned tickers, not just picks)
      pricesMap[ticker] = candles[candles.length - 1].close

      // ── ADX gate: skip choppy/ranging stocks ──────────────────────────────
      const { adx, trending } = getADX(candles)
      if (!trending) { adxFiltered++; skipped++; continue }

      const signal = calculateEnsembleSignal(candles, spyCandles)
      const direction = signal.ensemble >= 0.5 ? 'CALL' : 'PUT'
      const edge = Math.abs(signal.ensemble - 0.5)
      const minEdge = direction === 'CALL' ? callEdgeMin : putEdgeMin
      if (edge < minEdge) { skipped++; continue }

      scanned++
      let pick = null
      try {
        const tickerStats = tickerMemory[ticker] || null
        pick = await buildPick(ticker, candles, signal, tickerStats, tickerMemory, optimizedParams)
      } catch (buildErr) {
        if (scanned <= 3) console.error(`[PickDebug] buildPick error for ${ticker}:`, buildErr.message)
      }
      if (pick) {
        newPicks.push(pick)
      } else if (scanned <= 3) {
        const dir = signal.ensemble >= 0.5 ? 'CALL' : 'PUT'
        const price = candles[candles.length - 1].close
        const atr = calcATR(candles)
        const adr = calcADR(candles)
        const stopDist = Math.max(atr * 1.5, price * 0.025)
        const adrDollar = price * adr / 100
        const rr = (adrDollar * 1.5) / stopDist
        const agree = modelAgreement(signal.models, dir)
        console.log(`[PickDebug] ${ticker} ${dir} signal=${signal.ensemble.toFixed(3)} edge=${Math.abs(signal.ensemble-0.5).toFixed(3)} adr=${adr.toFixed(2)}% rr=${rr.toFixed(2)} agree=${(agree*100).toFixed(0)}% → null (validation failed)`)
      }
    } catch (err) {
      if (skipped < 3) console.error(`[PickDebug] outer catch for ${ticker}:`, err.message)
      skipped++
    }
  }

  // Sort by rankScore descending, take top N
  newPicks.sort((a, b) => b.rankScore - a.rankScore)
  picks        = newPicks.slice(0, MAX_PICKS)
  lastRefresh  = new Date().toISOString()
  isRefreshing = false

  // ── Post-scan: update outcomes, track new picks, check for alerts ────────
  try { updateOutcomes(pricesMap) } catch { /* non-fatal */ }
  try { trackNewPicks(picks) } catch { /* non-fatal */ }
  try {
    const regime         = getMarketRegime()
    const sectorAnalysis = analyzeSectorRotation(picks)
    checkForAlerts(picks, regime, sectorAnalysis)
  } catch { /* non-fatal */ }

  const calls = picks.filter(p => p.direction === 'CALL').length
  const puts  = picks.filter(p => p.direction === 'PUT').length
  const ms    = Date.now() - start

  const entry = {
    time: lastRefresh,
    message: `Scan complete in ${ms}ms — ${scanned} analyzed, ${skipped} skipped (${adxFiltered} ADX filtered) → ${picks.length} picks (${calls} CALL / ${puts} PUT)`,
  }
  scanLog.unshift(entry)
  if (scanLog.length > 50) scanLog.pop()
  console.log(`✅ Trade Picker: ${entry.message}`)

  return picks
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function getPicks() {
  const nextRefresh = lastRefresh
    ? new Date(new Date(lastRefresh).getTime() + REFRESH_INTERVAL_MS).toISOString()
    : null

  let sectorAnalysis   = { sectorGroups: [], rotationThemes: [] }
  let portfolioBalance = { callCount: 0, putCount: 0, callPct: 0, putPct: 0, isBalanced: true, bias: 'BALANCED', warnings: [] }
  try {
    sectorAnalysis   = analyzeSectorRotation(picks)
    portfolioBalance = analyzePortfolioBalance(picks)
  } catch { /* non-fatal */ }

  let circuitBreaker = { active: false }
  try { circuitBreaker = getCircuitBreakerStatus() } catch { /* non-fatal */ }

  return {
    picks,
    lastRefresh,
    nextRefresh,
    isRefreshing,
    total:   picks.length,
    calls:   picks.filter(p => p.direction === 'CALL').length,
    puts:    picks.filter(p => p.direction === 'PUT').length,
    strong:  picks.filter(p => p.validationStatus === 'STRONG').length,
    scanLog: scanLog.slice(0, 10),
    sectorAnalysis,
    portfolioBalance,
    circuitBreaker,
  }
}

export function startPicker(getTickerMemoryFn) {
  console.log('🎯 Starting Trade Recommendation Engine (10-min refresh cycle)')
  refreshPicks(getTickerMemoryFn())

  refreshTimer = setInterval(() => {
    refreshPicks(getTickerMemoryFn())
  }, REFRESH_INTERVAL_MS)
}

export function stopPicker() {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null }
}

export function forceRefresh(getTickerMemoryFn) {
  return refreshPicks(getTickerMemoryFn())
}
