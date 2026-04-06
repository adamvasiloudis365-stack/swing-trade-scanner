import * as fs from 'fs'
import * as path from 'path'
import { getCachedData } from './dataFetcher.js'
import { runBacktest } from './backtest.js'
import { getSignalHistory } from './signals.js'

// ─── Ticker universe ─────────────────────────────────────────────────────────

const ALL_TICKERS = [
  // Technology — mega-cap + high-momentum
  'NVDA','AAPL','MSFT','GOOGL','META','TSLA','AVGO','AMD','NFLX','CRM',
  // Technology — high-ADR breakout plays (cloud, security, AI infra)
  'PLTR','CRWD','PANW','ZS','NET','SNOW','DDOG','MDB','SMCI','FTNT',
  // Technology — AI chips + semiconductor equipment
  'MRVL','AMAT','LRCX','ARM',
  // Technology — high-momentum SaaS + ad tech
  'NOW','APP','AXON','TTD','HUBS','INTU',
  // Healthcare — large-cap quality
  'JNJ','UNH','LLY','ABBV','PFE','MRK','AMGN','GILD','BIIB','VRTX',
  // Healthcare — high-ADR biotech + medical devices
  'MRNA','BNTX','REGN','ILMN','ISRG','DXCM',
  // Financials — banks + payments + high-vol fintech
  'JPM','BAC','WFC','GS','MS','AXP','BLK','SCHW','ICE','CME',
  'V','MA','PYPL','COIN','SQ','MELI',
  // Consumer Discretionary — growth + momentum retail
  'AMZN','TM','F','GM','RCL','LVS','WYNN','MCD','SHOP','UBER','W',
  'LULU','CMG','ONON',
  // Communication Services
  'CMCSA','DIS','CHTR','TMUS','SPOT',
  // Industrials + Defense
  'BA','CAT','GE','MMM','RTX','LUV','UAL','DAL','NSC','CSX',
  'LMT','NOC',
  // Consumer Staples — quality movers only
  'PG','COST','CHD','EL','DLTR','WMT',
  // Energy — large-cap + high-ADR volatility plays
  'XOM','CVX','COP','SLB','EOG','MPC','PSX','VLO','HAL','OKE','DVN','OXY',
  // Clean Energy — high-ADR
  'ENPH',
  // Real Estate — infrastructure REITs only
  'AMT','EQIX',
  // Materials
  'LIN','APD','NEM','FCX','AA','PPG','SCCO','CLF','NUE',
]

// ─── Sector map ───────────────────────────────────────────────────────────────

const TICKER_SECTOR = {
  // Technology — mega-cap
  NVDA:'Technology', AAPL:'Technology', MSFT:'Technology', GOOGL:'Technology',
  META:'Technology', TSLA:'Technology', AVGO:'Technology', AMD:'Technology',
  NFLX:'Technology', CRM:'Technology',
  // Technology — high-ADR breakout plays
  PLTR:'Technology', CRWD:'Technology', PANW:'Technology', ZS:'Technology',
  NET:'Technology', SNOW:'Technology', DDOG:'Technology', MDB:'Technology',
  SMCI:'Technology', FTNT:'Technology', ENPH:'Technology',
  // Technology — AI chips + semiconductor equipment
  MRVL:'Technology', AMAT:'Technology', LRCX:'Technology', ARM:'Technology',
  // Technology — high-momentum SaaS + ad tech
  NOW:'Technology', APP:'Technology', AXON:'Technology', TTD:'Technology',
  HUBS:'Technology', INTU:'Technology',
  // Healthcare
  JNJ:'Healthcare', UNH:'Healthcare', LLY:'Healthcare', ABBV:'Healthcare',
  PFE:'Healthcare', MRK:'Healthcare', AMGN:'Healthcare', GILD:'Healthcare',
  BIIB:'Healthcare', VRTX:'Healthcare',
  MRNA:'Healthcare', BNTX:'Healthcare', REGN:'Healthcare', ILMN:'Healthcare',
  ISRG:'Healthcare', DXCM:'Healthcare',
  // Financials
  JPM:'Financials', BAC:'Financials', WFC:'Financials', GS:'Financials',
  MS:'Financials', AXP:'Financials', BLK:'Financials', SCHW:'Financials',
  ICE:'Financials', CME:'Financials',
  V:'Financials', MA:'Financials', PYPL:'Financials',
  COIN:'Financials', HOOD:'Financials', MELI:'ConsumerDiscretionary',
  // Consumer Discretionary
  AMZN:'ConsumerDiscretionary', TM:'ConsumerDiscretionary', F:'ConsumerDiscretionary',
  GM:'ConsumerDiscretionary', RCL:'ConsumerDiscretionary',
  LVS:'ConsumerDiscretionary', WYNN:'ConsumerDiscretionary', MCD:'ConsumerDiscretionary',
  SHOP:'ConsumerDiscretionary', UBER:'ConsumerDiscretionary', W:'ConsumerDiscretionary',
  LULU:'ConsumerDiscretionary', CMG:'ConsumerDiscretionary', ONON:'ConsumerDiscretionary',
  // Communication Services
  CMCSA:'CommunicationServices', DIS:'CommunicationServices', CHTR:'CommunicationServices',
  SPOT:'CommunicationServices', TMUS:'CommunicationServices',
  // Industrials
  BA:'Industrials', CAT:'Industrials', GE:'Industrials', MMM:'Industrials',
  RTX:'Industrials', LUV:'Industrials', UAL:'Industrials', DAL:'Industrials',
  NSC:'Industrials', CSX:'Industrials',
  LMT:'Industrials', NOC:'Industrials',
  // Consumer Staples — quality movers only
  PG:'ConsumerStaples', COST:'ConsumerStaples', CHD:'ConsumerStaples',
  EL:'ConsumerStaples', DLTR:'ConsumerStaples', WMT:'ConsumerStaples',
  // Energy
  XOM:'Energy', CVX:'Energy', COP:'Energy', SLB:'Energy', EOG:'Energy',
  MPC:'Energy', PSX:'Energy', VLO:'Energy', HAL:'Energy', OKE:'Energy',
  DVN:'Energy', OXY:'Energy',
  // Real Estate — infrastructure only
  AMT:'RealEstate', EQIX:'RealEstate',
  // Materials
  LIN:'Materials', APD:'Materials', NEM:'Materials', FCX:'Materials', AA:'Materials',
  PPG:'Materials', SCCO:'Materials', CLF:'Materials', NUE:'Materials',
}

// ─── Constants ────────────────────────────────────────────────────────────────

const KB_FILE          = './server/cache/researchKnowledge.json'
const RESEARCH_INTERVAL_MS = 10_000  // each researcher fires every 10 s
const MAX_INSIGHT_AGE  = 1000        // max samples per insight bucket before we trim old data

// ─── Knowledge base ───────────────────────────────────────────────────────────

/**
 * Central accumulation store.
 * All fields are plain JSON-serialisable objects so they round-trip through disk.
 */
let knowledgeBase = {
  // IV Researcher
  iv: {
    // buckets: { 'LOW(<30%)': {wins,losses}, 'MID(30-60%)': {...}, 'HIGH(60-80%)': {...}, 'EXTREME(>80%)': {...} }
    buckets: {},
    avgIVAtEntry: null,
    avgIVAtExit: null,
    // trend samples: array of { expanding: bool, winRate }
    trendSamples: [],
    expandingWinRate: null,
    contractingWinRate: null,
    samplesAnalyzed: 0,
  },
  // Greeks Researcher
  greeks: {
    // deltaRangeBuckets: { '0.2-0.3': {wins,losses}, ... }
    deltaRangeBuckets: {},
    // dteBuckets: { '0-15': avgReturn, '15-30': ..., '30-45': ..., '>45': ... }
    dteBuckets: {},
    // gammaSamples for gamma risk insight
    gammaSamples: [],
    idealDeltaRange: null,
    bestDTE: null,
    samplesAnalyzed: 0,
  },
  // Sector Researcher
  sectors: {
    // { sectorName: { wins, losses, totalReturn, recentWins, recentLosses } }
    performance: {},
    ranking: [],        // sorted by recent win rate
    hottestSector: null,
    samplesAnalyzed: 0,
  },
  // Pattern Researcher
  patterns: {
    // { 'SMA+MACD': { wins, losses }, 'RSI+Volatility': {...}, ... }
    combos: {},
    // top patterns sorted by win rate (min 5 samples)
    library: [],
    samplesAnalyzed: 0,
  },
  // Timing Researcher
  timing: {
    // dayOfWeek buckets: { '1': {wins,losses}, ... } (0=Sun,1=Mon,...,6=Sat)
    dayOfWeek: {},
    // month buckets: { '1': {wins,losses}, ... } (1=Jan...12=Dec)
    month: {},
    bestDayOfWeek: null,
    bestMonth: null,
    samplesAnalyzed: 0,
  },
  // DeltaTheta Researcher (deep Greeks — high delta, low theta optimization)
  deltaTheta: {
    // DTE bucket at entry: how long-dated options performed
    // key: '0-21d' | '21-30d' | '30-45d' | '45-60d' | '60+d'
    dteBuckets: {},
    // Hold duration vs option P&L: does theta eat the profit?
    holdDurationBuckets: {},
    // Combined delta × DTE insight
    idealDTE: null,
    idealDeltaRange: null,
    avgThetaBurnPerDay: null,   // estimated option % lost per day held
    bestExitReason: null,       // which exit reason preserves most option value
    samplesAnalyzed: 0,
  },
  // Momentum Researcher
  momentum: {
    // RSI at entry: { '30-40': {wins,losses}, '40-50': ..., '50-60': ..., '60-70': ..., '70+': ... }
    rsiBuckets: {},
    // Trend: above50ma, above200ma, golden/death cross
    trendBuckets: {},
    // Consecutive up-day streaks before entry
    streakBuckets: {},
    bestRsiRange: null,
    bestTrend: null,
    samplesAnalyzed: 0,
  },
  // Volume Researcher
  volume: {
    // Relative volume buckets: <0.5x, 0.5-1x, 1-1.5x, 1.5-2x, 2x+
    relVolBuckets: {},
    // Volume trend at entry: increasing, flat, decreasing
    volTrendBuckets: {},
    idealRelVol: null,
    samplesAnalyzed: 0,
  },
  // Risk/Reward Researcher
  riskReward: {
    // R:R ratio buckets (profitTarget / stopLoss)
    rrBuckets: {},
    // Which stop sizes work best
    stopSizeBuckets: {},
    // Which target sizes work best
    targetSizeBuckets: {},
    optimalStopPct: null,
    optimalTargetPct: null,
    optimalRR: null,
    samplesAnalyzed: 0,
  },
  // Breakout Pattern Researcher
  breakoutPatterns: {
    // Signal combo buckets: which breakout signals (volatility, bollinger, obv, sr) fire together
    // e.g. 'vol+boll+obv': { wins, losses }
    signalComboBuckets: {},
    // Volatility signal strength at entry: '0.6-0.7', '0.7-0.8', '0.8-0.9', '0.9+'
    volSignalBuckets: {},
    // Best combo and best volatility signal range
    bestCombo: null,
    bestVolSignal: null,
    samplesAnalyzed: 0,
  },
  // Consolidation Researcher
  consolidation: {
    // Range width before entry (ATR ratio): 'tight(<1.5%)', 'normal(1.5-3%)', 'wide(3-5%)', 'very_wide(>5%)'
    rangeBuckets: {},
    // Days in consolidation before breakout
    consolidationDaysBuckets: {},
    // Best range width and ideal consolidation length
    bestRangeWidth: null,
    idealConsolidationDays: null,
    samplesAnalyzed: 0,
  },
  // Cross-researcher summary
  lastUpdated: null,
  totalStudiesRun: 0,
}

/**
 * Discovered insights — array of:
 * { id, researchArea, finding, evidence, confidence, impactScore, discoveredAt, updatedAt }
 */
let researchInsights = []

// ─── Runtime state ────────────────────────────────────────────────────────────

let engineRunning = false

/** Per-researcher timers (setInterval handles) */
const researchTimers = {}

/** Activity log (newest first) */
let activityLog = []

// ─── Persistence ─────────────────────────────────────────────────────────────

function loadKnowledgeBase() {
  try {
    if (fs.existsSync(KB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(KB_FILE, 'utf-8'))
      // Merge persisted KB over defaults so new sections survive
      const persisted = raw.knowledgeBase ?? {}
      for (const key of Object.keys(persisted)) {
        if (key in knowledgeBase) {
          knowledgeBase[key] = persisted[key]
        }
      }
      researchInsights = raw.researchInsights ?? []
      activityLog      = raw.activityLog      ?? []
      console.log(`[ResearchEngine] Loaded knowledge base (${researchInsights.length} insights)`)
    }
  } catch (err) {
    console.error('[ResearchEngine] Could not load KB:', err.message)
  }
}

function saveKnowledgeBase() {
  try {
    const dir = path.dirname(KB_FILE)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(KB_FILE, JSON.stringify(
      { knowledgeBase, researchInsights, activityLog, savedAt: new Date().toISOString() },
      null,
      2,
    ))
  } catch (err) {
    console.error('[ResearchEngine] Save KB error:', err.message)
  }
}

// ─── Logging ──────────────────────────────────────────────────────────────────

function addActivity(researcher, message) {
  const entry = { time: new Date().toISOString(), researcher, message }
  activityLog.unshift(entry)
  if (activityLog.length > 100) activityLog.length = 100
  console.log(`[ResearchEngine][${researcher}] ${message}`)
}

// ─── Utility: calculate historical volatility ─────────────────────────────────

/**
 * Calculate annualised historical volatility from a slice of OHLCV data,
 * using the same approach as backtest.js → estimateOptionPremium.
 * Returns value in decimal form (e.g. 0.35 = 35%).
 */
function calcHistoricalVol(candles, fromIdx, lookback = 20) {
  const slice = candles.slice(Math.max(0, fromIdx - lookback), fromIdx + 1)
  if (slice.length < 5) return 0.35 // default

  const returns = []
  for (let i = 1; i < slice.length; i++) {
    if (slice[i - 1].close > 0) {
      returns.push(Math.log(slice[i].close / slice[i - 1].close))
    }
  }
  if (returns.length < 2) return 0.35

  const mean     = returns.reduce((a, b) => a + b, 0) / returns.length
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
  const vol      = Math.sqrt(variance * 252)
  return Math.max(0.10, Math.min(3.0, vol))
}

/**
 * Bucket a volatility percentage into a readable label.
 */
function ivBucket(volDecimal) {
  const pct = volDecimal * 100
  if (pct < 30) return 'LOW(<30%)'
  if (pct < 60) return 'MID(30-60%)'
  if (pct < 80) return 'HIGH(60-80%)'
  return 'EXTREME(>80%)'
}

/**
 * Increment wins/losses in a named bucket object.
 */
function accumulateBucket(bucketMap, key, profitable) {
  if (!bucketMap[key]) bucketMap[key] = { wins: 0, losses: 0 }
  if (profitable) bucketMap[key].wins++
  else            bucketMap[key].losses++
}

/**
 * Compute win rate (0-100) from a bucket { wins, losses }.
 */
function bucketWinRate(bucket) {
  const total = bucket.wins + bucket.losses
  return total === 0 ? 0 : parseFloat(((bucket.wins / total) * 100).toFixed(1))
}

// ─── Insight helpers ──────────────────────────────────────────────────────────

function upsertInsight({ id, researchArea, finding, evidence, confidence, impactScore }) {
  const now = new Date().toISOString()
  const existing = researchInsights.find(i => i.id === id)
  if (existing) {
    existing.finding    = finding
    existing.evidence   = evidence
    existing.confidence = confidence
    existing.impactScore = impactScore
    existing.updatedAt  = now
  } else {
    researchInsights.push({ id, researchArea, finding, evidence, confidence, impactScore, discoveredAt: now, updatedAt: now })
  }
}

// ─── Researcher 1: IV Researcher ─────────────────────────────────────────────

async function runIVResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('IVResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('IVResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.55, exitThreshold: 0.35,
      stopLossPercent: 30, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    let sumIVEntry = 0, sumIVExit = 0, count = 0
    let expandingWins = 0, expandingTotal = 0
    let contractingWins = 0, contractingTotal = 0

    for (const trade of result.trades) {
      // Find the entry index in the original data
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      const exitIdx  = data.findIndex(c => c.date === trade.exitDate)
      if (entryIdx < 0 || exitIdx < 0) continue

      const ivEntry = calcHistoricalVol(data, entryIdx)
      const ivExit  = calcHistoricalVol(data, exitIdx)

      sumIVEntry += ivEntry
      sumIVExit  += ivExit
      count++

      const bucket = ivBucket(ivEntry)
      accumulateBucket(knowledgeBase.iv.buckets, bucket, trade.profitable)

      // IV trend
      const expanding = ivExit > ivEntry
      if (expanding) {
        expandingTotal++
        if (trade.profitable) expandingWins++
      } else {
        contractingTotal++
        if (trade.profitable) contractingWins++
      }
    }

    if (count > 0) {
      // Rolling average (exponential blend with existing)
      const alpha = 0.2
      knowledgeBase.iv.avgIVAtEntry = knowledgeBase.iv.avgIVAtEntry === null
        ? sumIVEntry / count
        : (1 - alpha) * knowledgeBase.iv.avgIVAtEntry + alpha * (sumIVEntry / count)
      knowledgeBase.iv.avgIVAtExit = knowledgeBase.iv.avgIVAtExit === null
        ? sumIVExit / count
        : (1 - alpha) * knowledgeBase.iv.avgIVAtExit + alpha * (sumIVExit / count)
    }

    if (expandingTotal > 0) {
      const eWR = (expandingWins / expandingTotal) * 100
      knowledgeBase.iv.expandingWinRate = knowledgeBase.iv.expandingWinRate === null
        ? eWR : 0.85 * knowledgeBase.iv.expandingWinRate + 0.15 * eWR
    }
    if (contractingTotal > 0) {
      const cWR = (contractingWins / contractingTotal) * 100
      knowledgeBase.iv.contractingWinRate = knowledgeBase.iv.contractingWinRate === null
        ? cWR : 0.85 * knowledgeBase.iv.contractingWinRate + 0.15 * cWR
    }

    knowledgeBase.iv.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Generate insights from accumulated data
    const buckets = knowledgeBase.iv.buckets
    const bucketInsights = Object.entries(buckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (bucketInsights.length >= 2) {
      const best  = bucketInsights[0]
      const worst = bucketInsights[bucketInsights.length - 1]
      const diff  = parseFloat((best.wr - worst.wr).toFixed(1))
      const confidence = Math.min(0.95, 0.5 + (best.n + worst.n) / 200)
      upsertInsight({
        id: 'iv_bucket_spread',
        researchArea: 'IV',
        finding: `${best.label} IV has ${best.wr}% win rate vs ${worst.wr}% for ${worst.label} (${diff}pp spread)`,
        evidence: `n=${best.n + worst.n} trades across ${knowledgeBase.iv.samplesAnalyzed} stocks`,
        confidence: parseFloat(confidence.toFixed(2)),
        impactScore: parseFloat((diff / 10).toFixed(2)),
      })
    }

    if (knowledgeBase.iv.expandingWinRate !== null && knowledgeBase.iv.contractingWinRate !== null) {
      const eWR = parseFloat(knowledgeBase.iv.expandingWinRate.toFixed(1))
      const cWR = parseFloat(knowledgeBase.iv.contractingWinRate.toFixed(1))
      const diff = Math.abs(eWR - cWR)
      upsertInsight({
        id: 'iv_trend_direction',
        researchArea: 'IV',
        finding: `IV ${eWR > cWR ? 'expanding' : 'contracting'} at entry correlates with higher win rate (${Math.max(eWR, cWR).toFixed(1)}% vs ${Math.min(eWR, cWR).toFixed(1)}%)`,
        evidence: `${knowledgeBase.iv.samplesAnalyzed} stocks studied`,
        confidence: parseFloat(Math.min(0.9, 0.4 + knowledgeBase.iv.samplesAnalyzed / 50).toFixed(2)),
        impactScore: parseFloat((diff / 15).toFixed(2)),
      })
    }

    addActivity('IVResearcher', `${ticker}: ${result.trades.length} trades analyzed | avgIVEntry=${(knowledgeBase.iv.avgIVAtEntry * 100).toFixed(1)}%`)
  } catch (err) {
    addActivity('IVResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 2: Greeks Researcher ─────────────────────────────────────────

async function runGreeksResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('GreeksResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('GreeksResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.55, exitThreshold: 0.35,
      stopLossPercent: 30, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    for (const trade of result.trades) {
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      if (entryIdx < 0) continue

      const iv = calcHistoricalVol(data, entryIdx)

      // Approximate ATM delta using simplified Black-Scholes: delta ≈ N(d1)
      // For rough bucketing, use iv to estimate delta spread
      // ATM call delta ~ 0.5; higher IV → wider range
      // Use stockPrice volatility to estimate delta deviation from 0.5
      const dte = 45
      const t = dte / 252
      const sigSqrtT = iv * Math.sqrt(t)
      // d1 = log(S/K) / (sigSqrtT) + 0.5*sigSqrtT  (ATM: log(S/K)~0)
      const d1 = 0.5 * sigSqrtT
      // delta ≈ N(d1) approximation with quick lookup
      const delta = 0.5 + 0.4 * Math.tanh(d1 * 2) // rough approximation

      const deltaBucket =
        delta < 0.3  ? '0.1-0.3' :
        delta < 0.4  ? '0.3-0.4' :
        delta < 0.5  ? '0.4-0.5' :
        delta < 0.6  ? '0.5-0.6' :
        delta < 0.7  ? '0.6-0.7' : '0.7-0.9'

      accumulateBucket(knowledgeBase.greeks.deltaRangeBuckets, deltaBucket, trade.profitable)

      // DTE bucket (using trade duration as proxy for time in trade)
      const duration = trade.duration ?? 7
      const dteBucketKey =
        duration < 5  ? '1-5d' :
        duration < 10 ? '5-10d' :
        duration < 15 ? '10-15d' : '>15d'

      if (!knowledgeBase.greeks.dteBuckets[dteBucketKey]) {
        knowledgeBase.greeks.dteBuckets[dteBucketKey] = { wins: 0, losses: 0, totalReturn: 0, count: 0 }
      }
      const dteB = knowledgeBase.greeks.dteBuckets[dteBucketKey]
      dteB.count++
      dteB.totalReturn += trade.pnlPercent ?? 0
      if (trade.profitable) dteB.wins++
      else dteB.losses++
    }

    knowledgeBase.greeks.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive insights
    const deltaBuckets = knowledgeBase.greeks.deltaRangeBuckets
    const deltaInsights = Object.entries(deltaBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (deltaInsights.length >= 1) {
      const best = deltaInsights[0]
      knowledgeBase.greeks.idealDeltaRange = best.label
      upsertInsight({
        id: 'greeks_ideal_delta',
        researchArea: 'Greeks',
        finding: `Delta range ${best.label} achieves highest win rate (${best.wr}%) — ${best.label.includes('0.4') || best.label.includes('0.5') ? 'ATM options confirm ideal' : 'consider repositioning strikes'}`,
        evidence: `n=${best.n} trades, ${knowledgeBase.greeks.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.9, 0.45 + best.n / 100).toFixed(2)),
        impactScore: parseFloat((best.wr / 100).toFixed(2)),
      })
    }

    const dteInsights = Object.entries(knowledgeBase.greeks.dteBuckets)
      .filter(([, b]) => b.count >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), avgReturn: parseFloat((b.totalReturn / b.count).toFixed(2)), n: b.count }))
      .sort((a, b) => b.avgReturn - a.avgReturn)

    if (dteInsights.length >= 1) {
      const best = dteInsights[0]
      knowledgeBase.greeks.bestDTE = best.label
      upsertInsight({
        id: 'greeks_optimal_hold_duration',
        researchArea: 'Greeks',
        finding: `Trades held ${best.label} achieve best avg return (${best.avgReturn >= 0 ? '+' : ''}${best.avgReturn}%) with ${best.wr}% win rate`,
        evidence: `n=${best.n} trades across ${knowledgeBase.greeks.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.9, 0.4 + best.n / 80).toFixed(2)),
        impactScore: parseFloat((Math.abs(best.avgReturn) / 20).toFixed(2)),
      })
    }

    addActivity('GreeksResearcher', `${ticker}: delta buckets updated | ideal range ${knowledgeBase.greeks.idealDeltaRange || 'TBD'}`)
  } catch (err) {
    addActivity('GreeksResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 3: Sector Researcher ─────────────────────────────────────────

async function runSectorResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  const sector = TICKER_SECTOR[ticker] ?? 'Unknown'
  addActivity('SectorResearcher', `Studying ${ticker} (${sector})`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('SectorResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.55, exitThreshold: 0.35,
      stopLossPercent: 30, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    if (!knowledgeBase.sectors.performance[sector]) {
      knowledgeBase.sectors.performance[sector] = {
        wins: 0, losses: 0, totalReturn: 0,
        recentWins: 0, recentLosses: 0,
        tickersStudied: 0,
      }
    }

    const perf = knowledgeBase.sectors.performance[sector]
    const { metrics } = result

    perf.wins        += metrics.winningTrades
    perf.losses      += metrics.losingTrades
    perf.totalReturn += metrics.totalReturn
    perf.tickersStudied++

    // "Recent" approximation: exponential blend of per-study win rates
    const studyWinRate = metrics.totalTrades > 0 ? (metrics.winningTrades / metrics.totalTrades) : 0
    const recentWeight = 0.3 // 30% current study, 70% historical
    if (perf.recentWins + perf.recentLosses === 0) {
      perf.recentWins   = metrics.winningTrades
      perf.recentLosses = metrics.losingTrades
    } else {
      const prevTotal  = perf.recentWins + perf.recentLosses
      const prevWR     = perf.recentWins / prevTotal
      const blendedWR  = (1 - recentWeight) * prevWR + recentWeight * studyWinRate
      const newTotal   = prevTotal + metrics.totalTrades
      perf.recentWins   = Math.round(blendedWR * newTotal)
      perf.recentLosses = newTotal - perf.recentWins
    }

    knowledgeBase.sectors.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Rebuild sector ranking
    const ranking = Object.entries(knowledgeBase.sectors.performance)
      .filter(([, p]) => p.recentWins + p.recentLosses >= 5)
      .map(([name, p]) => ({
        sector: name,
        winRate: bucketWinRate({ wins: p.recentWins, losses: p.recentLosses }),
        totalTrades: p.wins + p.losses,
        avgReturn: p.tickersStudied > 0 ? parseFloat((p.totalReturn / p.tickersStudied).toFixed(2)) : 0,
        tickersStudied: p.tickersStudied,
      }))
      .sort((a, b) => b.winRate - a.winRate)

    knowledgeBase.sectors.ranking = ranking
    knowledgeBase.sectors.hottestSector = ranking[0]?.sector ?? null

    if (ranking.length >= 2) {
      const best  = ranking[0]
      const worst = ranking[ranking.length - 1]
      const diff  = parseFloat((best.winRate - worst.winRate).toFixed(1))
      upsertInsight({
        id: 'sector_hottest',
        researchArea: 'Sector',
        finding: `${best.sector} is the hottest sector (${best.winRate}% win rate), ${diff}pp ahead of weakest (${worst.sector} at ${worst.winRate}%)`,
        evidence: `${knowledgeBase.sectors.samplesAnalyzed} stocks across ${ranking.length} sectors`,
        confidence: parseFloat(Math.min(0.9, 0.4 + knowledgeBase.sectors.samplesAnalyzed / 60).toFixed(2)),
        impactScore: parseFloat((diff / 20).toFixed(2)),
      })
    }

    addActivity('SectorResearcher', `${ticker} (${sector}): win rate ${metrics.winRate}% | hot sector: ${knowledgeBase.sectors.hottestSector ?? 'TBD'}`)
  } catch (err) {
    addActivity('SectorResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 4: Pattern Researcher ────────────────────────────────────────

/**
 * Determine which signal combination fired at entry for a given trade.
 * Uses the signal models from the last day before entry.
 */
function detectSignalCombo(data, tradeEntryDate) {
  const entryIdx = data.findIndex(c => c.date === tradeEntryDate)
  if (entryIdx < 50) return null

  // Re-compute ensemble signal for this point to get model scores
  // Import-free: use getSignalHistory on a slice ending at entry
  const slice = data.slice(0, entryIdx + 1)
  let signals
  try {
    signals = getSignalHistory(slice)
  } catch {
    return null
  }
  if (!signals || signals.length === 0) return null

  const last = signals[signals.length - 1]
  const models = last.models

  // Determine which models fired bullishly (score >= 0.7)
  const BULLISH_THRESHOLD = 0.65
  const fired = []
  if (models.sma        >= BULLISH_THRESHOLD) fired.push('SMA')
  if (models.rsi        >= BULLISH_THRESHOLD) fired.push('RSI')
  if (models.macd       >= BULLISH_THRESHOLD) fired.push('MACD')
  if (models.volatility >= BULLISH_THRESHOLD) fired.push('VOL')

  if (fired.length === 0) return 'NoStrongSignal'
  if (fired.length === 1) return fired[0]
  return fired.sort().join('+')
}

async function runPatternResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('PatternResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('PatternResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.55, exitThreshold: 0.35,
      stopLossPercent: 30, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    let combosDetected = 0
    for (const trade of result.trades) {
      const combo = detectSignalCombo(data, trade.entryDate)
      if (!combo) continue
      accumulateBucket(knowledgeBase.patterns.combos, combo, trade.profitable)
      combosDetected++
    }

    knowledgeBase.patterns.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Rebuild pattern library: combos with >= 5 samples, sorted by win rate
    knowledgeBase.patterns.library = Object.entries(knowledgeBase.patterns.combos)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([combo, b]) => ({
        combo,
        winRate: bucketWinRate(b),
        totalTrades: b.wins + b.losses,
        wins: b.wins,
        losses: b.losses,
      }))
      .sort((a, b) => b.winRate - a.winRate)

    const lib = knowledgeBase.patterns.library
    if (lib.length >= 2) {
      const best  = lib[0]
      const worst = lib[lib.length - 1]
      const diff  = parseFloat((best.winRate - worst.winRate).toFixed(1))
      upsertInsight({
        id: 'pattern_best_combo',
        researchArea: 'Pattern',
        finding: `${best.combo} signal combo has ${best.winRate}% win rate (${diff}pp above weakest: ${worst.combo} at ${worst.winRate}%)`,
        evidence: `${best.totalTrades} trades for best combo, ${knowledgeBase.patterns.samplesAnalyzed} stocks studied`,
        confidence: parseFloat(Math.min(0.92, 0.45 + best.totalTrades / 80).toFixed(2)),
        impactScore: parseFloat((diff / 15).toFixed(2)),
      })
    }

    if (lib.length >= 1) {
      upsertInsight({
        id: 'pattern_library_size',
        researchArea: 'Pattern',
        finding: `Pattern library contains ${lib.length} signal combos. Top combo: ${lib[0]?.combo ?? 'N/A'} (${lib[0]?.winRate ?? 0}% WR)`,
        evidence: `${knowledgeBase.patterns.samplesAnalyzed} stocks, ${Object.keys(knowledgeBase.patterns.combos).length} distinct patterns`,
        confidence: parseFloat(Math.min(0.85, 0.4 + lib.length / 20).toFixed(2)),
        impactScore: 0.5,
      })
    }

    addActivity('PatternResearcher', `${ticker}: ${combosDetected} combos tagged | top pattern: ${lib[0]?.combo ?? 'TBD'} (${lib[0]?.winRate ?? 0}%)`)
  } catch (err) {
    addActivity('PatternResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 5: Timing Researcher ─────────────────────────────────────────

const DAY_NAMES   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

async function runTimingResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('TimingResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('TimingResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.55, exitThreshold: 0.35,
      stopLossPercent: 30, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    for (const trade of result.trades) {
      const entryDate = new Date(trade.entryDate)
      if (isNaN(entryDate.getTime())) continue

      const dow   = String(entryDate.getUTCDay())   // 0-6
      const month = String(entryDate.getUTCMonth() + 1) // 1-12

      accumulateBucket(knowledgeBase.timing.dayOfWeek, dow,   trade.profitable)
      accumulateBucket(knowledgeBase.timing.month,     month, trade.profitable)
    }

    knowledgeBase.timing.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Best day of week (min 5 trades)
    const dayRanking = Object.entries(knowledgeBase.timing.dayOfWeek)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([dow, b]) => ({ dow, name: DAY_NAMES[parseInt(dow)] ?? dow, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (dayRanking.length >= 1) {
      knowledgeBase.timing.bestDayOfWeek = dayRanking[0].name
      const best  = dayRanking[0]
      const worst = dayRanking[dayRanking.length - 1]
      const diff  = parseFloat((best.wr - worst.wr).toFixed(1))
      upsertInsight({
        id: 'timing_best_day',
        researchArea: 'Timing',
        finding: `${best.name} entries outperform: ${best.wr}% win rate vs ${worst.wr}% on ${worst.name} (${diff}pp difference)`,
        evidence: `${dayRanking.reduce((s, d) => s + d.n, 0)} total trades, ${knowledgeBase.timing.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.85, 0.4 + dayRanking.reduce((s, d) => s + d.n, 0) / 150).toFixed(2)),
        impactScore: parseFloat((diff / 20).toFixed(2)),
      })
    }

    // Best month (min 3 trades)
    const monthRanking = Object.entries(knowledgeBase.timing.month)
      .filter(([, b]) => b.wins + b.losses >= 3)
      .map(([m, b]) => ({ month: m, name: MONTH_NAMES[parseInt(m) - 1] ?? m, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (monthRanking.length >= 2) {
      knowledgeBase.timing.bestMonth = monthRanking[0].name
      const best  = monthRanking[0]
      const worst = monthRanking[monthRanking.length - 1]
      const diff  = parseFloat((best.wr - worst.wr).toFixed(1))
      upsertInsight({
        id: 'timing_best_month',
        researchArea: 'Timing',
        finding: `${best.name} is the strongest entry month (${best.wr}% WR), ${diff}pp above weakest: ${worst.name} (${worst.wr}%)`,
        evidence: `${monthRanking.reduce((s, m) => s + m.n, 0)} trades across ${monthRanking.length} months`,
        confidence: parseFloat(Math.min(0.82, 0.35 + monthRanking.reduce((s, m) => s + m.n, 0) / 200).toFixed(2)),
        impactScore: parseFloat((diff / 25).toFixed(2)),
      })
    }

    addActivity('TimingResearcher', `${ticker}: best day ${knowledgeBase.timing.bestDayOfWeek ?? 'TBD'}, best month ${knowledgeBase.timing.bestMonth ?? 'TBD'}`)
  } catch (err) {
    addActivity('TimingResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 6: DeltaTheta Researcher ─────────────────────────────────────
// Goal: find the ideal DTE at entry + delta range that maximises P&L while
// minimising theta decay.  High delta (0.60-0.80) + longer DTE (45-60d) =
// option moves strongly with the stock AND decays slowly.

async function runDeltaThetaResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('DeltaThetaResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('DeltaThetaResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    // Run with tight 15% stop to match current real-money settings
    const result = runBacktest(data, {
      entryThreshold: 0.58, exitThreshold: 0.35,
      stopLossPercent: 15, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    const kb = knowledgeBase.deltaTheta

    for (const trade of result.trades) {
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      if (entryIdx < 0) continue

      const iv = calcHistoricalVol(data, entryIdx)

      // ── Delta at entry (ATM approximation) ──
      const sigSqrtT45 = iv * Math.sqrt(45 / 252)
      const d1_45 = 0.5 * sigSqrtT45
      const delta45 = 0.5 + 0.4 * Math.tanh(d1_45 * 2)

      const deltaKey =
        delta45 < 0.40 ? '0.2-0.4 (low)' :
        delta45 < 0.55 ? '0.4-0.55 (ATM)' :
        delta45 < 0.65 ? '0.55-0.65 (target)' :
        delta45 < 0.75 ? '0.65-0.75 (ideal)' : '0.75+ (deep ITM)'

      accumulateBucket(kb.deltaRangeBuckets || (kb.deltaRangeBuckets = {}), deltaKey, trade.profitable)

      // ── DTE at entry (simulate different expirations) ──
      // Compare theta burn: theta ≈ (premium × iv) / (2 × √DTE/252)
      // We test 4 DTE scenarios and see which hold-duration + DTE combo wins
      const duration = trade.duration ?? 7
      const holdKey =
        duration <= 3  ? '1-3d (quick)'  :
        duration <= 7  ? '4-7d (short)'  :
        duration <= 12 ? '8-12d (medium)' : '13+d (long)'

      if (!kb.holdDurationBuckets[holdKey]) {
        kb.holdDurationBuckets[holdKey] = { wins: 0, losses: 0, totalOptionPnl: 0, count: 0 }
      }
      const hb = kb.holdDurationBuckets[holdKey]
      hb.count++
      hb.totalOptionPnl += trade.optionPnl ?? 0
      if (trade.profitable) hb.wins++
      else hb.losses++

      // ── DTE simulation: estimate theta decay for 21, 30, 45, 60 DTE ──
      // Theta (daily) ≈ (stock × iv) / (2 × 252 × √(DTE/252)) × (1/√DTE)
      // Simplified: theta_pct_per_day ≈ iv / (2 × √(DTE/252) × DTE)
      for (const dte of [21, 30, 45, 60]) {
        const thetaPctPerDay = (iv / (2 * Math.sqrt(dte / 252) * dte)) * 100
        const totalThetaBurn = thetaPctPerDay * duration

        const dteKey = `${dte}d DTE`
        if (!kb.dteBuckets[dteKey]) {
          kb.dteBuckets[dteKey] = { wins: 0, losses: 0, totalOptionPnl: 0, totalThetaBurn: 0, count: 0 }
        }
        const db = kb.dteBuckets[dteKey]
        db.count++
        db.totalThetaBurn += totalThetaBurn
        db.totalOptionPnl += trade.optionPnl ?? 0
        if (trade.profitable) db.wins++
        else db.losses++
      }
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // ── Derive: ideal DTE (lowest theta burn, best option P&L) ──
    const dteInsights = Object.entries(kb.dteBuckets)
      .filter(([, b]) => b.count >= 5)
      .map(([label, b]) => ({
        label,
        avgOptionPnl: parseFloat((b.totalOptionPnl / b.count).toFixed(2)),
        avgThetaBurn: parseFloat((b.totalThetaBurn / b.count).toFixed(2)),
        wr: bucketWinRate(b),
        n: b.count,
      }))
      .sort((a, b) => b.avgOptionPnl - a.avgOptionPnl)

    if (dteInsights.length >= 2) {
      const best = dteInsights[0]
      const worst = dteInsights[dteInsights.length - 1]
      kb.idealDTE = best.label
      upsertInsight({
        id: 'deltaTheta_ideal_dte',
        researchArea: 'DeltaTheta',
        finding: `${best.label} options yield best avg option P&L (${best.avgOptionPnl >= 0 ? '+' : ''}${best.avgOptionPnl}%) with only ${best.avgThetaBurn.toFixed(1)}% theta burn vs ${worst.avgThetaBurn.toFixed(1)}% for ${worst.label}`,
        evidence: `${kb.samplesAnalyzed} stocks, ${dteInsights.reduce((s, d) => s + d.n, 0)} trade samples`,
        confidence: parseFloat(Math.min(0.92, 0.45 + kb.samplesAnalyzed / 40).toFixed(2)),
        impactScore: parseFloat((Math.abs(best.avgOptionPnl - worst.avgOptionPnl) / 30).toFixed(2)),
      })
    }

    // ── Derive: hold duration impact ──
    const holdInsights = Object.entries(kb.holdDurationBuckets)
      .filter(([, b]) => b.count >= 5)
      .map(([label, b]) => ({
        label,
        avgOptionPnl: parseFloat((b.totalOptionPnl / b.count).toFixed(2)),
        wr: bucketWinRate(b),
        n: b.count,
      }))
      .sort((a, b) => b.avgOptionPnl - a.avgOptionPnl)

    if (holdInsights.length >= 1) {
      const best = holdInsights[0]
      upsertInsight({
        id: 'deltaTheta_hold_duration',
        researchArea: 'DeltaTheta',
        finding: `${best.label} holds achieve best avg option P&L (${best.avgOptionPnl >= 0 ? '+' : ''}${best.avgOptionPnl}%) — cut losers fast, let winners run short`,
        evidence: `${kb.samplesAnalyzed} stocks studied`,
        confidence: parseFloat(Math.min(0.88, 0.40 + kb.samplesAnalyzed / 50).toFixed(2)),
        impactScore: parseFloat((Math.abs(best.avgOptionPnl) / 25).toFixed(2)),
      })
    }

    // ── Derive: ideal delta range ──
    const deltaInsights = Object.entries(kb.deltaRangeBuckets || {})
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (deltaInsights.length >= 1) {
      const best = deltaInsights[0]
      kb.idealDeltaRange = best.label
      upsertInsight({
        id: 'deltaTheta_ideal_delta',
        researchArea: 'DeltaTheta',
        finding: `Delta ${best.label} achieves ${best.wr}% win rate — high delta options move strongly with the stock and reduce reliance on large moves`,
        evidence: `n=${best.n} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.90, 0.45 + best.n / 80).toFixed(2)),
        impactScore: parseFloat((best.wr / 100).toFixed(2)),
      })
    }

    addActivity('DeltaThetaResearcher', `${ticker}: ideal DTE=${kb.idealDTE ?? 'TBD'} | ideal delta=${kb.idealDeltaRange ?? 'TBD'}`)
  } catch (err) {
    addActivity('DeltaThetaResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 7: Momentum Researcher ───────────────────────────────────────

async function runMomentumResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('MomentumResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('MomentumResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.58, exitThreshold: 0.35,
      stopLossPercent: 15, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    const kb = knowledgeBase.momentum

    for (const trade of result.trades) {
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      if (entryIdx < 50) continue

      const slice = data.slice(0, entryIdx + 1)
      const close = slice.map(c => c.close)

      // ── RSI at entry ──
      const gains = [], losses = []
      for (let i = close.length - 14; i < close.length; i++) {
        const diff = close[i] - close[i - 1]
        if (diff > 0) gains.push(diff); else losses.push(Math.abs(diff))
      }
      const avgGain = gains.reduce((a, b) => a + b, 0) / 14 || 0
      const avgLoss = losses.reduce((a, b) => a + b, 0) / 14 || 0.001
      const rs = avgGain / avgLoss
      const rsi = 100 - 100 / (1 + rs)
      const rsiKey = rsi < 35 ? 'RSI<35 (oversold)' : rsi < 45 ? 'RSI 35-45' : rsi < 55 ? 'RSI 45-55' : rsi < 65 ? 'RSI 55-65' : rsi < 75 ? 'RSI 65-75' : 'RSI>75 (overbought)'
      accumulateBucket(kb.rsiBuckets, rsiKey, trade.profitable)

      // ── Trend: price vs 50-day MA ──
      const ma50 = close.slice(-50).reduce((a, b) => a + b, 0) / 50
      const ma20 = close.slice(-20).reduce((a, b) => a + b, 0) / 20
      const price = close[close.length - 1]
      const trendKey =
        price > ma50 * 1.05 ? 'Strong uptrend (5%+ above 50MA)' :
        price > ma50        ? 'Uptrend (above 50MA)' :
        price > ma50 * 0.95 ? 'Near 50MA (±5%)' : 'Downtrend (below 50MA)'
      accumulateBucket(kb.trendBuckets, trendKey, trade.profitable)

      // ── Consecutive up days before entry ──
      let streak = 0
      for (let i = close.length - 1; i > close.length - 6 && i > 0; i--) {
        if (close[i] > close[i - 1]) streak++
        else break
      }
      const streakKey = streak === 0 ? '0 (down day)' : streak === 1 ? '1 up day' : streak <= 3 ? '2-3 up days' : '4+ up days'
      accumulateBucket(kb.streakBuckets, streakKey, trade.profitable)
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive: best RSI range
    const rsiInsights = Object.entries(kb.rsiBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (rsiInsights.length >= 2) {
      const best = rsiInsights[0]
      const worst = rsiInsights[rsiInsights.length - 1]
      kb.bestRsiRange = best.label
      upsertInsight({
        id: 'momentum_rsi_range',
        researchArea: 'Momentum',
        finding: `${best.label} at entry yields ${best.wr}% win rate vs ${worst.wr}% for ${worst.label} — enter when momentum is building, not exhausted`,
        evidence: `${rsiInsights.reduce((s, r) => s + r.n, 0)} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.88, 0.42 + kb.samplesAnalyzed / 50).toFixed(2)),
        impactScore: parseFloat(((best.wr - worst.wr) / 20).toFixed(2)),
      })
    }

    // Derive: best trend condition
    const trendInsights = Object.entries(kb.trendBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (trendInsights.length >= 1) {
      const best = trendInsights[0]
      kb.bestTrend = best.label
      upsertInsight({
        id: 'momentum_trend',
        researchArea: 'Momentum',
        finding: `"${best.label}" entries have ${best.wr}% win rate — trade with the trend, not against it`,
        evidence: `n=${best.n} trades, ${kb.samplesAnalyzed} stocks studied`,
        confidence: parseFloat(Math.min(0.87, 0.40 + best.n / 100).toFixed(2)),
        impactScore: parseFloat((best.wr / 120).toFixed(2)),
      })
    }

    addActivity('MomentumResearcher', `${ticker}: best RSI=${kb.bestRsiRange ?? 'TBD'} | best trend: ${kb.bestTrend ?? 'TBD'}`)
  } catch (err) {
    addActivity('MomentumResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 8: Volume Researcher ─────────────────────────────────────────

async function runVolumeResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('VolumeResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('VolumeResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      entryThreshold: 0.58, exitThreshold: 0.35,
      stopLossPercent: 15, profitTargetPercent: 15, maxHoldDays: 15,
    })

    if (result.trades.length === 0) return

    const kb = knowledgeBase.volume

    for (const trade of result.trades) {
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      if (entryIdx < 20) continue

      const entryVol = data[entryIdx].volume
      if (!entryVol) continue

      const avgVol20 = data.slice(entryIdx - 20, entryIdx).reduce((s, c) => s + (c.volume || 0), 0) / 20
      if (avgVol20 === 0) continue

      const relVol = entryVol / avgVol20
      const relVolKey =
        relVol < 0.5  ? '<0.5x (very low)' :
        relVol < 0.8  ? '0.5-0.8x (below avg)' :
        relVol < 1.2  ? '0.8-1.2x (avg)' :
        relVol < 1.8  ? '1.2-1.8x (elevated)' :
        relVol < 2.5  ? '1.8-2.5x (high)' : '2.5x+ (spike)'
      accumulateBucket(kb.relVolBuckets, relVolKey, trade.profitable)

      // Volume trend: is volume increasing or decreasing over last 5 days?
      const recentVols = data.slice(entryIdx - 5, entryIdx).map(c => c.volume || 0)
      const firstHalf = (recentVols[0] + recentVols[1]) / 2
      const secondHalf = (recentVols[3] + recentVols[4]) / 2
      const trend = secondHalf > firstHalf * 1.1 ? 'Increasing volume' : secondHalf < firstHalf * 0.9 ? 'Decreasing volume' : 'Flat volume'
      accumulateBucket(kb.volTrendBuckets, trend, trade.profitable)
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive: ideal relative volume
    const rvInsights = Object.entries(kb.relVolBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (rvInsights.length >= 2) {
      const best = rvInsights[0]
      const worst = rvInsights[rvInsights.length - 1]
      kb.idealRelVol = best.label
      upsertInsight({
        id: 'volume_ideal_relVol',
        researchArea: 'Volume',
        finding: `${best.label} relative volume at entry → ${best.wr}% win rate vs ${worst.wr}% for ${worst.label} — institutional interest confirms the signal`,
        evidence: `${rvInsights.reduce((s, r) => s + r.n, 0)} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.88, 0.42 + kb.samplesAnalyzed / 50).toFixed(2)),
        impactScore: parseFloat(((best.wr - worst.wr) / 20).toFixed(2)),
      })
    }

    // Volume trend insight
    const vtInsights = Object.entries(kb.volTrendBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (vtInsights.length >= 2) {
      const best = vtInsights[0]
      upsertInsight({
        id: 'volume_trend',
        researchArea: 'Volume',
        finding: `"${best.label}" before entry produces ${best.wr}% win rate — follow the money flow`,
        evidence: `n=${best.n} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.85, 0.40 + best.n / 80).toFixed(2)),
        impactScore: parseFloat((best.wr / 120).toFixed(2)),
      })
    }

    addActivity('VolumeResearcher', `${ticker}: ideal rel-vol=${kb.idealRelVol ?? 'TBD'} | ${result.trades.length} trades analyzed`)
  } catch (err) {
    addActivity('VolumeResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 9: Risk/Reward Researcher ────────────────────────────────────

async function runRiskRewardResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('RiskRewardResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('RiskRewardResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const kb = knowledgeBase.riskReward

    // Test multiple stop/target combinations and measure outcome
    const stopOptions   = [8, 10, 12, 15, 18]
    const targetOptions = [10, 12, 15, 18, 20]

    for (const stop of stopOptions) {
      for (const target of targetOptions) {
        if (target <= stop * 0.5) continue // skip very unfavorable R:R
        const result = runBacktest(data, {
          entryThreshold: 0.58, exitThreshold: 0.35,
          stopLossPercent: stop, profitTargetPercent: target, maxHoldDays: 15,
        })
        if (result.trades.length < 3) continue

        const rrRatio = parseFloat((target / stop).toFixed(2))
        const rrKey = `R:R ${rrRatio.toFixed(1)} (${stop}%/${target}%)`

        if (!kb.rrBuckets[rrKey]) kb.rrBuckets[rrKey] = { wins: 0, losses: 0, totalReturn: 0, count: 0 }
        const b = kb.rrBuckets[rrKey]
        b.count++
        b.totalReturn += result.metrics.totalReturnPercent
        b.wins += result.metrics.winningTrades
        b.losses += result.metrics.losingTrades

        // Stop size bucket
        const stopKey = `${stop}% stop`
        if (!kb.stopSizeBuckets[stopKey]) kb.stopSizeBuckets[stopKey] = { count: 0, totalReturn: 0, wins: 0, losses: 0 }
        const sb = kb.stopSizeBuckets[stopKey]
        sb.count++
        sb.totalReturn += result.metrics.totalReturnPercent
        sb.wins += result.metrics.winningTrades
        sb.losses += result.metrics.losingTrades

        // Target size bucket
        const targetKey = `${target}% target`
        if (!kb.targetSizeBuckets[targetKey]) kb.targetSizeBuckets[targetKey] = { count: 0, totalReturn: 0, wins: 0, losses: 0 }
        const tb = kb.targetSizeBuckets[targetKey]
        tb.count++
        tb.totalReturn += result.metrics.totalReturnPercent
        tb.wins += result.metrics.winningTrades
        tb.losses += result.metrics.losingTrades
      }
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive: best R:R combo by avg total return
    const rrInsights = Object.entries(kb.rrBuckets)
      .filter(([, b]) => b.count >= 3)
      .map(([label, b]) => ({
        label,
        avgReturn: parseFloat((b.totalReturn / b.count).toFixed(2)),
        wr: bucketWinRate(b),
        n: b.count,
      }))
      .sort((a, b) => b.avgReturn - a.avgReturn)

    if (rrInsights.length >= 2) {
      const best = rrInsights[0]
      kb.optimalRR = best.label
      upsertInsight({
        id: 'rr_optimal_ratio',
        researchArea: 'RiskReward',
        finding: `${best.label} produces best avg return (${best.avgReturn >= 0 ? '+' : ''}${best.avgReturn}%) with ${best.wr}% win rate — discipline on the R:R matters more than win rate`,
        evidence: `${rrInsights.length} R:R combos tested on ${kb.samplesAnalyzed} tickers`,
        confidence: parseFloat(Math.min(0.90, 0.45 + kb.samplesAnalyzed / 40).toFixed(2)),
        impactScore: parseFloat((Math.abs(best.avgReturn) / 20).toFixed(2)),
      })
    }

    // Best stop size
    const stopInsights = Object.entries(kb.stopSizeBuckets)
      .filter(([, b]) => b.count >= 3)
      .map(([label, b]) => ({ label, avgReturn: parseFloat((b.totalReturn / b.count).toFixed(2)), wr: bucketWinRate(b) }))
      .sort((a, b) => b.avgReturn - a.avgReturn)

    if (stopInsights.length >= 2) {
      const best = stopInsights[0]
      kb.optimalStopPct = best.label
      upsertInsight({
        id: 'rr_optimal_stop',
        researchArea: 'RiskReward',
        finding: `${best.label} yields best avg return (${best.avgReturn >= 0 ? '+' : ''}${best.avgReturn}%) — tight stops let you take more trades and preserve capital`,
        evidence: `${stopInsights.length} stop sizes tested, ${kb.samplesAnalyzed} tickers`,
        confidence: parseFloat(Math.min(0.88, 0.43 + kb.samplesAnalyzed / 45).toFixed(2)),
        impactScore: parseFloat((Math.abs(best.avgReturn) / 25).toFixed(2)),
      })
    }

    addActivity('RiskRewardResearcher', `${ticker}: optimal R:R=${kb.optimalRR ?? 'TBD'} | ${Object.keys(kb.rrBuckets).length} combos tested`)
  } catch (err) {
    addActivity('RiskRewardResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 10: Breakout Pattern Researcher ─────────────────────────────

/**
 * Studies which breakout signal combinations (volatility, bollinger, OBV, S/R)
 * produce the most profitable trades. Identifies the ideal signal profile
 * for entering a breakout.
 */
async function runBreakoutPatternResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('BreakoutPatternResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('BreakoutPatternResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    // Run with breakout-heavy weights to find breakout-style entries
    const result = runBacktest(data, {
      weights: { sma: 0.08, rsi: 0.06, macd: 0.10, volatility: 0.26, bollinger: 0.22, obv: 0.14, rs: 0.08, sr: 0.06 },
      entryThreshold: 0.58, exitThreshold: 0.35,
      stopLossPercent: 15, profitTargetPercent: 22, maxHoldDays: 12,
    })

    if (result.trades.length === 0) return

    const kb = knowledgeBase.breakoutPatterns
    const signalHist = getSignalHistory(data)

    for (const trade of result.trades) {
      // Find entry day in signal history
      const sigIdx = signalHist.findIndex(s => s.date === trade.entryDate)
      if (sigIdx < 0 || !signalHist[sigIdx].models) continue

      const m = signalHist[sigIdx].models
      const BREAKOUT_THRESHOLD = 0.6 // signal > 0.6 = "firing"

      // Which breakout signals fired at entry?
      const firing = []
      if (m.volatility >= BREAKOUT_THRESHOLD) firing.push('vol')
      if (m.bollinger >= BREAKOUT_THRESHOLD)  firing.push('boll')
      if (m.obv >= BREAKOUT_THRESHOLD)        firing.push('obv')
      if (m.sr >= BREAKOUT_THRESHOLD)         firing.push('sr')

      const comboKey = firing.length > 0 ? firing.join('+') : 'none'
      accumulateBucket(kb.signalComboBuckets, comboKey, trade.profitable)

      // Volatility signal strength bucket
      const volSig = m.volatility
      const volKey =
        volSig < 0.5 ? '<0.50 (weak)' :
        volSig < 0.6 ? '0.50-0.60 (mild)' :
        volSig < 0.7 ? '0.60-0.70 (moderate)' :
        volSig < 0.8 ? '0.70-0.80 (strong)' :
        volSig < 0.9 ? '0.80-0.90 (very strong)' : '0.90+ (extreme)'
      accumulateBucket(kb.volSignalBuckets, volKey, trade.profitable)
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive: best signal combo
    const comboInsights = Object.entries(kb.signalComboBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (comboInsights.length >= 2) {
      const best = comboInsights[0]
      const worst = comboInsights[comboInsights.length - 1]
      kb.bestCombo = best.label
      upsertInsight({
        id: 'breakout_best_combo',
        researchArea: 'BreakoutPatterns',
        finding: `Signal combo [${best.label}] firing at entry → ${best.wr}% win rate vs ${worst.wr}% for [${worst.label}] — multiple breakout confirmations matter`,
        evidence: `${comboInsights.reduce((s, r) => s + r.n, 0)} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.90, 0.42 + kb.samplesAnalyzed / 40).toFixed(2)),
        impactScore: parseFloat(((best.wr - worst.wr) / 15).toFixed(2)),
      })
    }

    // Derive: best volatility signal range
    const volInsights = Object.entries(kb.volSignalBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (volInsights.length >= 2) {
      const best = volInsights[0]
      kb.bestVolSignal = best.label
      upsertInsight({
        id: 'breakout_best_vol_signal',
        researchArea: 'BreakoutPatterns',
        finding: `Volatility signal at ${best.label} produces ${best.wr}% win rate — strongest breakout entries need real momentum behind them`,
        evidence: `n=${best.n} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.88, 0.40 + best.n / 60).toFixed(2)),
        impactScore: parseFloat((best.wr / 110).toFixed(2)),
      })
    }

    addActivity('BreakoutPatternResearcher', `${ticker}: best combo=${kb.bestCombo ?? 'TBD'} | best vol signal=${kb.bestVolSignal ?? 'TBD'}`)
  } catch (err) {
    addActivity('BreakoutPatternResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher 11: Consolidation Researcher ────────────────────────────────

/**
 * Studies whether tight consolidation (narrow range / low volatility) before
 * entry leads to better breakout moves. Measures range width and consolidation
 * duration before each trade entry.
 */
async function runConsolidationResearch() {
  const ticker = ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  addActivity('ConsolidationResearcher', `Studying ${ticker}`)

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addActivity('ConsolidationResearcher', `Fetch failed for ${ticker}: ${err.message}`)
    return
  }

  if (!data || data.length < 100) return

  try {
    const result = runBacktest(data, {
      weights: { sma: 0.08, rsi: 0.06, macd: 0.10, volatility: 0.26, bollinger: 0.22, obv: 0.14, rs: 0.08, sr: 0.06 },
      entryThreshold: 0.58, exitThreshold: 0.35,
      stopLossPercent: 15, profitTargetPercent: 22, maxHoldDays: 12,
    })

    if (result.trades.length === 0) return

    const kb = knowledgeBase.consolidation

    for (const trade of result.trades) {
      const entryIdx = data.findIndex(c => c.date === trade.entryDate)
      if (entryIdx < 20) continue

      // Measure 10-day range width before entry as % of price
      const lookback = data.slice(entryIdx - 10, entryIdx)
      if (lookback.length < 10) continue
      const highRange = Math.max(...lookback.map(c => c.high))
      const lowRange = Math.min(...lookback.map(c => c.low))
      const price = lookback[lookback.length - 1].close
      if (price <= 0) continue

      const rangeWidthPct = ((highRange - lowRange) / price) * 100

      const rangeKey =
        rangeWidthPct < 1.5  ? 'tight (<1.5%)' :
        rangeWidthPct < 3    ? 'normal (1.5-3%)' :
        rangeWidthPct < 5    ? 'wide (3-5%)' :
        rangeWidthPct < 8    ? 'very wide (5-8%)' : 'extreme (>8%)'
      accumulateBucket(kb.rangeBuckets, rangeKey, trade.profitable)

      // Count consecutive days of narrow range before entry (consolidation length)
      // A "narrow day" = daily range < 1.5% of close
      let consolDays = 0
      for (let i = entryIdx - 1; i >= Math.max(0, entryIdx - 20); i--) {
        const dayRange = ((data[i].high - data[i].low) / data[i].close) * 100
        if (dayRange < 1.5) {
          consolDays++
        } else {
          break
        }
      }

      const consolKey =
        consolDays < 2 ? '0-1 days (no consolidation)' :
        consolDays < 4 ? '2-3 days (brief)' :
        consolDays < 7 ? '4-6 days (moderate)' :
        consolDays < 11 ? '7-10 days (extended)' : '11+ days (deep consolidation)'
      accumulateBucket(kb.consolidationDaysBuckets, consolKey, trade.profitable)
    }

    kb.samplesAnalyzed++
    knowledgeBase.totalStudiesRun++

    // Derive: best range width
    const rangeInsights = Object.entries(kb.rangeBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (rangeInsights.length >= 2) {
      const best = rangeInsights[0]
      const worst = rangeInsights[rangeInsights.length - 1]
      kb.bestRangeWidth = best.label
      upsertInsight({
        id: 'consolidation_range_width',
        researchArea: 'Consolidation',
        finding: `${best.label} pre-entry range → ${best.wr}% win rate vs ${worst.wr}% for ${worst.label} — tighter setups produce cleaner breakouts`,
        evidence: `${rangeInsights.reduce((s, r) => s + r.n, 0)} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.88, 0.42 + kb.samplesAnalyzed / 45).toFixed(2)),
        impactScore: parseFloat(((best.wr - worst.wr) / 18).toFixed(2)),
      })
    }

    // Derive: ideal consolidation days
    const consolInsights = Object.entries(kb.consolidationDaysBuckets)
      .filter(([, b]) => b.wins + b.losses >= 5)
      .map(([label, b]) => ({ label, wr: bucketWinRate(b), n: b.wins + b.losses }))
      .sort((a, b) => b.wr - a.wr)

    if (consolInsights.length >= 2) {
      const best = consolInsights[0]
      kb.idealConsolidationDays = best.label
      upsertInsight({
        id: 'consolidation_duration',
        researchArea: 'Consolidation',
        finding: `${best.label} of consolidation before entry → ${best.wr}% win rate — coiled springs break harder`,
        evidence: `n=${best.n} trades, ${kb.samplesAnalyzed} stocks`,
        confidence: parseFloat(Math.min(0.85, 0.40 + best.n / 70).toFixed(2)),
        impactScore: parseFloat((best.wr / 115).toFixed(2)),
      })
    }

    addActivity('ConsolidationResearcher', `${ticker}: best range=${kb.bestRangeWidth ?? 'TBD'} | best consol=${kb.idealConsolidationDays ?? 'TBD'}`)
  } catch (err) {
    addActivity('ConsolidationResearcher', `Error processing ${ticker}: ${err.message}`)
  }
}

// ─── Researcher scheduler ─────────────────────────────────────────────────────

/**
 * Wrap a researcher function to catch errors, stagger timing, and persist.
 */
function wrapResearcher(name, fn) {
  return async () => {
    try {
      await fn()
      knowledgeBase.lastUpdated = new Date().toISOString()
      saveKnowledgeBase()
    } catch (err) {
      addActivity(name, `Unhandled error: ${err.message}`)
    }
  }
}

const RESEARCHERS = [
  { name: 'IVResearcher',              fn: runIVResearch              },
  { name: 'GreeksResearcher',          fn: runGreeksResearch          },
  { name: 'SectorResearcher',          fn: runSectorResearch          },
  { name: 'PatternResearcher',         fn: runPatternResearch         },
  { name: 'TimingResearcher',          fn: runTimingResearch          },
  { name: 'DeltaThetaResearcher',      fn: runDeltaThetaResearch      },
  { name: 'MomentumResearcher',        fn: runMomentumResearch        },
  { name: 'VolumeResearcher',          fn: runVolumeResearch          },
  { name: 'RiskRewardResearcher',      fn: runRiskRewardResearch      },
  { name: 'BreakoutPatternResearcher', fn: runBreakoutPatternResearch },
  { name: 'ConsolidationResearcher',   fn: runConsolidationResearch   },
]

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Start all 5 researcher loops (each on RESEARCH_INTERVAL_MS).
 * Researchers are staggered by 6 s to avoid simultaneous data fetches.
 */
export function startResearchEngine() {
  if (engineRunning) {
    return { success: false, message: 'Research engine is already running' }
  }
  engineRunning = true

  RESEARCHERS.forEach(({ name, fn }, idx) => {
    if (researchTimers[name]) clearInterval(researchTimers[name])

    // Stagger initial run by 3 s per researcher (9 agents × 3s = 27s total spread)
    const staggerMs = idx * 3000
    setTimeout(() => {
      if (!engineRunning) return
      // Run immediately after stagger, then on interval
      wrapResearcher(name, fn)()
      researchTimers[name] = setInterval(wrapResearcher(name, fn), RESEARCH_INTERVAL_MS)
    }, staggerMs)
  })

  addActivity('System', `Research engine started — ${RESEARCHERS.length} researchers scheduled (interval: ${RESEARCH_INTERVAL_MS / 1000}s)`)
  return { success: true, message: `Research engine started with ${RESEARCHERS.length} researchers` }
}

/**
 * Stop all researcher loops.
 */
export function stopResearchEngine() {
  if (!engineRunning) {
    return { success: false, message: 'Research engine is not running' }
  }
  engineRunning = false

  for (const name of Object.keys(researchTimers)) {
    clearInterval(researchTimers[name])
    delete researchTimers[name]
  }

  saveKnowledgeBase()
  addActivity('System', 'Research engine stopped')
  return { success: true, message: 'Research engine stopped' }
}

/**
 * Return runtime status of all researchers.
 */
export function getResearchStatus() {
  return {
    isRunning: engineRunning,
    researchers: RESEARCHERS.map(({ name }) => ({
      name,
      isScheduled: !!researchTimers[name],
      intervalSeconds: RESEARCH_INTERVAL_MS / 1000,
    })),
    totalStudiesRun: knowledgeBase.totalStudiesRun,
    totalInsights: researchInsights.length,
    lastUpdated: knowledgeBase.lastUpdated,
    activityLog: activityLog.slice(0, 30),
  }
}

/**
 * Return the full accumulated knowledge base.
 */
export function getKnowledgeBase() {
  return {
    iv: { ...knowledgeBase.iv },
    greeks: { ...knowledgeBase.greeks },
    sectors: { ...knowledgeBase.sectors },
    patterns: { ...knowledgeBase.patterns },
    timing: { ...knowledgeBase.timing },
    deltaTheta: { ...knowledgeBase.deltaTheta },
    momentum: { ...knowledgeBase.momentum },
    volume: { ...knowledgeBase.volume },
    riskReward: { ...knowledgeBase.riskReward },
    breakoutPatterns: { ...knowledgeBase.breakoutPatterns },
    consolidation: { ...knowledgeBase.consolidation },
    totalStudiesRun: knowledgeBase.totalStudiesRun,
    lastUpdated: knowledgeBase.lastUpdated,
  }
}

/**
 * Return the top 10 most impactful insights, sorted by impactScore * confidence.
 */
export function getTopInsights(limit = 10) {
  return [...researchInsights]
    .sort((a, b) => (b.impactScore * b.confidence) - (a.impactScore * a.confidence))
    .slice(0, limit)
    .map(i => ({ ...i }))
}

/**
 * Return all insights optionally filtered by research area.
 */
export function getAllInsights(area = null) {
  const filtered = area
    ? researchInsights.filter(i => i.researchArea === area)
    : researchInsights
  return filtered.map(i => ({ ...i }))
}

// ─── Initialise on module load (load persisted KB — do not auto-start) ────────

loadKnowledgeBase()
