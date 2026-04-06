/**
 * Conviction Assessor Agent
 * Analyzes WHY there is (or isn't) conviction on a specific pick.
 * Looks at: signal persistence, trend age, volume trend, momentum,
 * key price levels, RSI regime, and agent track record.
 */

// ─── Local technical helpers (no circular imports) ───────────────────────────

function sma(arr, period) {
  const out = Array(arr.length).fill(null)
  for (let i = period - 1; i < arr.length; i++) {
    const slice = arr.slice(i - period + 1, i + 1)
    out[i] = slice.reduce((a, b) => a + b, 0) / period
  }
  return out
}

function rsi(closes, period = 14) {
  let gains = 0, losses = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d > 0) gains += d; else losses += Math.abs(d)
  }
  let avgGain = gains / period, avgLoss = losses / period
  const out   = []
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    avgGain  = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period
    avgLoss  = (avgLoss * (period - 1) + (d < 0 ? Math.abs(d) : 0)) / period
    out[i]   = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }
  return out
}

// ─── Evidence builders ────────────────────────────────────────────────────────

function evidenceSignalPersistence(candles, direction, signalHistory) {
  // Check last 5 calculated signal values (passed in from picker to avoid recalc)
  if (!signalHistory || signalHistory.length === 0) {
    return { category: 'Signal Persistence', score: 1, maxScore: 5,
      detail: 'Signal history not available', supporting: false }
  }
  const isBull = direction === 'CALL'
  const recent5 = signalHistory.slice(-5)
  const aligned = recent5.filter(s => isBull ? s >= 0.5 : s < 0.5).length
  const supporting = aligned >= 3

  return {
    category: 'Signal Persistence',
    score: aligned,
    maxScore: 5,
    detail: `Signal ${isBull ? 'bullish' : 'bearish'} in ${aligned}/5 recent sessions`,
    supporting,
    interpretation: aligned >= 4
      ? 'Strong persistence — signal not noise'
      : aligned >= 3
        ? 'Consistent signal — moderate conviction'
        : 'Inconsistent signal — proceed with caution',
  }
}

function evidenceTrendAge(candles, direction) {
  const closes = candles.map(c => c.close)
  const s50    = sma(closes, 50)
  const s200   = sma(closes, 200)
  const isBull = direction === 'CALL'

  let days = 0
  for (let i = candles.length - 1; i >= Math.max(0, candles.length - 90); i--) {
    if (!s50[i] || !s200[i]) break
    const bullNow = s50[i] > s200[i]
    if (isBull ? bullNow : !bullNow) days++
    else break
  }

  const score = days >= 40 ? 5 : days >= 20 ? 4 : days >= 10 ? 3 : days >= 5 ? 2 : days >= 1 ? 1 : 0
  const supporting = days >= 5

  // Also check gap widening (is trend strengthening?)
  const lastI    = candles.length - 1
  const gapNow   = s50[lastI] && s200[lastI] ? (s50[lastI] - s200[lastI]) / s200[lastI] : 0
  const gapPrev  = lastI >= 10 && s50[lastI - 10] && s200[lastI - 10]
    ? (s50[lastI - 10] - s200[lastI - 10]) / s200[lastI - 10] : gapNow
  const gapWidening = isBull ? gapNow > gapPrev : gapNow < gapPrev

  return {
    category: 'Trend Age (SMA50/200)',
    score,
    maxScore: 5,
    detail: days > 0
      ? `${isBull ? 'Golden' : 'Death'} cross confirmed ${days} trading days ago${gapWidening ? ' — gap widening ✓' : ' — gap narrowing ⚠'}`
      : `No ${isBull ? 'bullish' : 'bearish'} SMA alignment yet`,
    supporting,
    interpretation: days >= 20
      ? 'Established trend — high confidence in direction'
      : days >= 5
        ? 'Young trend — confirmed but watch for reversal'
        : 'No SMA confirmation — signal from other models only',
  }
}

function evidenceVolumeProfile(candles, direction) {
  if (candles.length < 22) {
    return { category: 'Volume Profile', score: 1, maxScore: 5, detail: 'Insufficient data', supporting: false }
  }

  const vols   = candles.slice(-21).map(c => c.volume)
  const closes = candles.slice(-21).map(c => c.close)
  const avg20  = vols.slice(0, 20).reduce((a, b) => a + b, 0) / 20

  // Today's volume vs average
  const todayRatio = avg20 > 0 ? vols[20] / avg20 : 1

  // 3-day trend in volume
  const avg3 = vols.slice(-3).reduce((a, b) => a + b, 0) / 3
  const ratio3d = avg20 > 0 ? avg3 / avg20 : 1

  // Direction of price on high-volume days
  const highVolDays = candles.slice(-10).filter((c, i, arr) => {
    if (i === 0) return false
    const volAboveAvg = c.volume > avg20
    const priceUp = c.close > arr[i - 1].close
    return volAboveAvg && (direction === 'CALL' ? priceUp : !priceUp)
  }).length

  const score = Math.min(5,
    (todayRatio >= 1.5 ? 2 : todayRatio >= 1.1 ? 1 : 0) +
    (ratio3d >= 1.3 ? 2 : ratio3d >= 1.0 ? 1 : 0) +
    (highVolDays >= 2 ? 1 : 0)
  )
  const supporting = score >= 2

  return {
    category: 'Volume Profile',
    score,
    maxScore: 5,
    detail: [
      `Today: ${((todayRatio - 1) * 100).toFixed(0)}% ${todayRatio >= 1 ? 'above' : 'below'} avg`,
      `3-day avg: ${((ratio3d - 1) * 100).toFixed(0)}% ${ratio3d >= 1 ? 'above' : 'below'} avg`,
      `${highVolDays} of last 10 high-vol days favored ${direction}`,
    ].join(' | '),
    supporting,
    interpretation: score >= 4
      ? 'Institutional-level volume confirming direction'
      : score >= 2
        ? 'Above-average volume adds credibility'
        : 'Volume not confirming — wait for volume expansion',
  }
}

function evidencePriceMomentum(candles, direction) {
  const closes  = candles.map(c => c.close)
  const last    = closes.length - 1
  const isBull  = direction === 'CALL'

  const roc5  = last >= 5  ? (closes[last] - closes[last - 5])  / closes[last - 5]  * 100 : 0
  const roc10 = last >= 10 ? (closes[last] - closes[last - 10]) / closes[last - 10] * 100 : 0
  const roc20 = last >= 20 ? (closes[last] - closes[last - 20]) / closes[last - 20] * 100 : 0

  const roc5ok  = isBull ? roc5  > 0 : roc5  < 0
  const roc10ok = isBull ? roc10 > 0 : roc10 < 0
  const roc20ok = isBull ? roc20 > 0 : roc20 < 0

  const score = (roc5ok ? 2 : 0) + (roc10ok ? 2 : 0) + (roc20ok ? 1 : 0)
  const supporting = score >= 3

  return {
    category: 'Price Momentum',
    score,
    maxScore: 5,
    detail: [
      `5d: ${roc5 > 0 ? '+' : ''}${roc5.toFixed(1)}% ${roc5ok ? '✓' : '✗'}`,
      `10d: ${roc10 > 0 ? '+' : ''}${roc10.toFixed(1)}% ${roc10ok ? '✓' : '✗'}`,
      `20d: ${roc20 > 0 ? '+' : ''}${roc20.toFixed(1)}% ${roc20ok ? '✓' : '✗'}`,
    ].join(' | '),
    supporting,
    interpretation: score >= 4
      ? `Multi-timeframe momentum aligned ${isBull ? 'bullish' : 'bearish'}`
      : score >= 2
        ? 'Partial momentum alignment'
        : 'Momentum not supporting direction — risk of failure',
  }
}

function evidenceRSIRegime(candles, direction) {
  const closes  = candles.map(c => c.close)
  const rsiArr  = rsi(closes)
  const lastRSI = rsiArr[rsiArr.length - 1]
  const prevRSI = rsiArr[rsiArr.length - 4]
  const isBull  = direction === 'CALL'

  if (lastRSI === undefined) {
    return { category: 'RSI Regime', score: 1, maxScore: 5, detail: 'RSI unavailable', supporting: false }
  }

  const rising = prevRSI !== undefined && lastRSI > prevRSI

  let score, detail, interp
  if (isBull) {
    if (lastRSI < 35) {
      score = 5; detail = `RSI ${lastRSI.toFixed(0)} — deeply oversold, prime bounce zone`
      interp = 'Extreme oversold = maximum CALL conviction'
    } else if (lastRSI < 45) {
      score = 4; detail = `RSI ${lastRSI.toFixed(0)} — oversold with${rising ? '' : 'out'} rising momentum`
      interp = 'Oversold territory — good CALL entry risk/reward'
    } else if (lastRSI < 55 && rising) {
      score = 3; detail = `RSI ${lastRSI.toFixed(0)} rising — breaking out of neutral`
      interp = 'Rising RSI confirms bullish momentum'
    } else if (lastRSI < 65) {
      score = 2; detail = `RSI ${lastRSI.toFixed(0)} — mid-range, room to run`
      interp = 'Neutral RSI — trend-following setup'
    } else if (lastRSI < 75) {
      score = 1; detail = `RSI ${lastRSI.toFixed(0)} — approaching overbought, limited upside`
      interp = 'Elevated RSI — watch for exhaustion'
    } else {
      score = 0; detail = `RSI ${lastRSI.toFixed(0)} — overbought, CALL risk elevated`
      interp = 'Overbought RSI — poor CALL entry timing'
    }
  } else {
    if (lastRSI > 65) {
      score = 5; detail = `RSI ${lastRSI.toFixed(0)} — overbought, prime reversal zone`
      interp = 'Extreme overbought = maximum PUT conviction'
    } else if (lastRSI > 55) {
      score = 4; detail = `RSI ${lastRSI.toFixed(0)} — elevated with${!rising ? '' : 'out'} falling momentum`
      interp = 'Overbought territory — good PUT entry risk/reward'
    } else if (lastRSI > 45 && !rising) {
      score = 3; detail = `RSI ${lastRSI.toFixed(0)} falling — breaking below neutral`
      interp = 'Falling RSI confirms bearish momentum'
    } else if (lastRSI > 35) {
      score = 2; detail = `RSI ${lastRSI.toFixed(0)} — mid-range, room to fall`
      interp = 'Neutral RSI — trend-following setup'
    } else if (lastRSI > 25) {
      score = 1; detail = `RSI ${lastRSI.toFixed(0)} — approaching oversold, PUT risk elevated`
      interp = 'Low RSI — watch for bounce'
    } else {
      score = 0; detail = `RSI ${lastRSI.toFixed(0)} — deeply oversold, PUT risk high`
      interp = 'Oversold RSI — poor PUT entry timing'
    }
  }

  return { category: 'RSI Regime', score, maxScore: 5, detail, supporting: score >= 3, interpretation: interp }
}

function evidenceKeyLevel(candles, direction) {
  const closes = candles.map(c => c.close)
  const highs  = candles.map(c => c.high)
  const lows   = candles.map(c => c.low)
  const last   = closes[closes.length - 1]
  const isBull = direction === 'CALL'

  // 20-day range position
  const high20 = Math.max(...highs.slice(-20))
  const low20  = Math.min(...lows.slice(-20))
  const range  = high20 - low20
  const pos    = range > 0 ? (last - low20) / range : 0.5  // 0 = at low, 1 = at high

  // 52-week high/low proximity
  const high52 = Math.max(...highs.slice(-252))
  const low52  = Math.min(...lows.slice(-252))
  const near52High = (high52 - last) / high52 < 0.05  // within 5% of 52-week high
  const near52Low  = (last - low52) / low52 < 0.05    // within 5% of 52-week low

  // Breakout check: is price above 20-day high (for CALL) or below 20-day low (for PUT)?
  const breakout = isBull
    ? last >= high20 * 0.99  // within 1% of 20-day high = breakout zone
    : last <= low20  * 1.01  // within 1% of 20-day low

  let score
  let details = []
  if (isBull) {
    score = pos >= 0.75 ? 5 : pos >= 0.60 ? 4 : pos >= 0.45 ? 3 : pos >= 0.30 ? 2 : 1
    details.push(`${(pos * 100).toFixed(0)}% of 20-day range — ${pos >= 0.6 ? 'upper range ✓' : 'lower/mid range'}`)
    if (breakout) details.push('At/near 20-day high — breakout potential')
    if (near52Low)  { score = Math.min(5, score + 1); details.push('Near 52-week low — strong support') }
    if (near52High) details.push('Near 52-week high — resistance ahead')
  } else {
    score = pos <= 0.25 ? 5 : pos <= 0.40 ? 4 : pos <= 0.55 ? 3 : pos <= 0.70 ? 2 : 1
    details.push(`${(pos * 100).toFixed(0)}% of 20-day range — ${pos <= 0.4 ? 'lower range ✓' : 'upper/mid range'}`)
    if (breakout) details.push('At/near 20-day low — breakdown potential')
    if (near52High) { score = Math.min(5, score + 1); details.push('Near 52-week high — strong resistance') }
    if (near52Low)  details.push('Near 52-week low — support approaching')
  }

  return {
    category: 'Key Price Level',
    score,
    maxScore: 5,
    detail: details.join(' | '),
    supporting: score >= 3,
    interpretation: score >= 4
      ? `Price at ideal ${direction} entry zone`
      : score >= 3
        ? 'Acceptable entry level'
        : 'Price position not ideal for this direction',
  }
}

function evidenceMultiTimeframe(candles, direction) {
  // Approximate weekly bars by sampling every 5th daily candle
  const weekly = candles.filter((_, i) => i % 5 === 0)
  if (weekly.length < 20) {
    return { category: 'Multi-Timeframe (Weekly)', score: 2, maxScore: 5,
      detail: 'Insufficient weekly data', supporting: false,
      interpretation: 'Cannot confirm on weekly timeframe' }
  }

  const closes = weekly.map(c => c.close)
  const s10    = sma(closes, 10)  // ~10 weeks ≈ 50 trading days
  const s40    = sma(closes, Math.min(40, closes.length - 1))  // ~200 trading days
  const last   = closes.length - 1
  const isBull = direction === 'CALL'

  if (!s10[last] || !s40[last]) {
    return { category: 'Multi-Timeframe (Weekly)', score: 2, maxScore: 5,
      detail: 'Weekly SMA unavailable', supporting: false,
      interpretation: 'Cannot confirm on weekly timeframe' }
  }

  const weeklyBull = s10[last] > s40[last]
  const aligned    = isBull ? weeklyBull : !weeklyBull

  // 5-week rate of change
  const roc5w     = last >= 5 ? (closes[last] - closes[last - 5]) / closes[last - 5] * 100 : 0
  const rocAligned = isBull ? roc5w > 0 : roc5w < 0

  const score = aligned
    ? (rocAligned ? 5 : 3)
    : (rocAligned ? 2 : 0)

  const weeklyTrend = weeklyBull ? 'bullish' : 'bearish'
  const weeklyLabel = aligned ? 'confirms' : 'conflicts with'

  return {
    category: 'Multi-Timeframe (Weekly)',
    score,
    maxScore: 5,
    detail: `Weekly trend ${weeklyTrend} (10w/40w SMA) — ${weeklyLabel} ${direction} | 5w ROC: ${roc5w > 0 ? '+' : ''}${roc5w.toFixed(1)}%`,
    supporting: score >= 3,
    interpretation: aligned
      ? `Weekly trend aligns with ${direction} — higher-timeframe confirmation`
      : `Weekly trend conflicts with ${direction} — counter-trend trade, elevated risk`,
  }
}

function evidenceAgentHistory(pick, tickerMemory) {
  const stats = tickerMemory?.[pick.ticker]
  if (!stats || stats.total < 3) {
    return {
      category: 'Agent Track Record',
      score: 2, maxScore: 5,
      detail: stats ? `Only ${stats.total} agent trades — building history` : 'No agent trade history yet',
      supporting: false,
      interpretation: 'Insufficient history — neutral weight',
    }
  }

  const score = stats.winRate >= 65 ? 5
    : stats.winRate >= 58 ? 4
    : stats.winRate >= 52 ? 3
    : stats.winRate >= 45 ? 2 : 1

  return {
    category: 'Agent Track Record',
    score,
    maxScore: 5,
    detail: `${stats.total} agent trades on ${pick.ticker}: ${stats.winRate.toFixed(0)}% win rate (${stats.wins}W / ${stats.losses}L)`,
    supporting: stats.winRate >= 52,
    interpretation: stats.winRate >= 58
      ? `Agents historically profitable on ${pick.ticker} — strong prior`
      : stats.winRate >= 48
        ? `Break-even agent history — neutral prior`
        : `Agents have struggled with ${pick.ticker} — caution`,
  }
}

// ─── Summary narrative ────────────────────────────────────────────────────────

function buildNarrative(pick, evidenceItems, convictionScore) {
  const bull   = pick.direction === 'CALL'
  const strong = evidenceItems.filter(e => e.supporting && e.score >= e.maxScore * 0.7)
  const weak   = evidenceItems.filter(e => !e.supporting)

  const parts = []

  // Lead with strongest supporting factor
  if (strong.length > 0) {
    parts.push(strong[0].detail.split('|')[0].trim())
  }

  // Add 1-2 more supporting factors
  for (const e of strong.slice(1, 3)) {
    const snippet = e.detail.split('|')[0].trim()
    if (snippet && snippet !== parts[0]) parts.push(snippet)
  }

  // Add key concern if any
  if (weak.length > 0) {
    parts.push(`⚠ ${weak[0].detail.split('|')[0].trim()}`)
  }

  const labelMap = { HIGH: 'strong', MODERATE: 'moderate', LOW: 'limited', WEAK: 'weak' }
  const label    = convictionScore >= 75 ? 'HIGH' : convictionScore >= 55 ? 'MODERATE' : convictionScore >= 35 ? 'LOW' : 'WEAK'
  const prefix   = `${labelMap[label]} conviction ${bull ? 'bullish' : 'bearish'} on ${pick.ticker}`

  return parts.length > 0
    ? `${prefix}: ${parts.join(' • ')}`
    : prefix
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function assessConviction(pick, candles, tickerMemory, signalHistory) {
  const items = [
    evidenceSignalPersistence(candles, pick.direction, signalHistory),
    evidenceTrendAge(candles, pick.direction),
    evidenceVolumeProfile(candles, pick.direction),
    evidencePriceMomentum(candles, pick.direction),
    evidenceRSIRegime(candles, pick.direction),
    evidenceKeyLevel(candles, pick.direction),
    evidenceMultiTimeframe(candles, pick.direction),
    evidenceAgentHistory(pick, tickerMemory),
  ]

  const totalScore = items.reduce((s, e) => s + e.score, 0)
  const maxPossible = items.reduce((s, e) => s + e.maxScore, 0)
  const convictionScore = Math.round((totalScore / maxPossible) * 100)

  const label = convictionScore >= 75 ? 'HIGH'
    : convictionScore >= 55 ? 'MODERATE'
    : convictionScore >= 35 ? 'LOW'
    : 'WEAK'

  const supporting = items.filter(e => e.supporting)
  const concerns   = items.filter(e => !e.supporting)

  return {
    convictionScore,
    convictionLabel: label,
    evidence: items,
    supporting: supporting.map(e => ({ category: e.category, detail: e.detail.split('|')[0].trim(), interpretation: e.interpretation })),
    concerns:   concerns.map(e => ({ category: e.category, detail: e.detail.split('|')[0].trim(), interpretation: e.interpretation })),
    narrative:  buildNarrative(pick, items, convictionScore),
  }
}
