import * as fs from 'fs'
import * as path from 'path'
import { getCachedData } from './dataFetcher.js'
import { runBacktest } from './backtest.js'
import { getSignalHistory } from './signals.js'
import { auditAgentTrades } from './barthomuel.js'

// ─── Ticker universe ─────────────────────────────────────────────────────────

const ALL_TICKERS = [
  // Technology — mega-cap + high-momentum
  'NVDA','AAPL','MSFT','GOOGL','META','TSLA','AVGO','AMD','NFLX','CRM',
  // Technology — high-ADR breakout plays (cloud, security, AI infra)
  'PLTR','CRWD','PANW','ZS','NET','SNOW','DDOG','MDB','SMCI','FTNT',
  // Technology — AI chips + semiconductor equipment (strong performers)
  'MRVL','AMAT','LRCX','ARM',
  // Technology — high-momentum SaaS + ad tech
  'NOW','APP','AXON','TTD','HUBS','INTU',
  // Healthcare — large-cap quality
  'JNJ','UNH','LLY','ABBV','PFE','MRK','AMGN','GILD','BIIB','VRTX',
  // Healthcare — high-ADR biotech + medical devices
  'MRNA','BNTX','REGN','ILMN','ISRG','DXCM',
  // Financials — banks + payments + high-vol fintech
  'JPM','BAC','WFC','GS','MS','AXP','BLK','SCHW','ICE','CME',
  'V','MA','PYPL','COIN','HOOD','MELI',
  // Consumer Discretionary — growth + momentum retail
  'AMZN','TM','F','GM','RCL','LVS','WYNN','MCD','SHOP','UBER','W',
  'LULU','CMG','ONON',
  // Communication Services — research shows 35.8% WR (above average)
  'CMCSA','DIS','CHTR','TMUS','SPOT',
  // Industrials + Defense (strong performers)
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
  // Materials — research shows 39.4% WR (best performing sector)
  'LIN','APD','NEM','FCX','AA','PPG','SCCO','CLF','NUE',
]

// Sectors with above-average WR based on research KB (Materials 39.4%, CommServices 35.8%, Energy 33.7%)
const HIGH_WR_TICKERS = [
  'LIN','APD','NEM','FCX','AA','PPG','SCCO','CLF','NUE',   // Materials
  'CMCSA','DIS','CHTR','TMUS','SPOT',                        // Communication Services
  'XOM','CVX','COP','SLB','EOG','MPC','PSX','VLO','HAL','OKE','DVN','OXY','ENPH', // Energy
  'RCL','LVS','WYNN','SHOP','UBER','LULU','CMG','ONON',     // Consumer Discretionary
]

// ─── Constants ───────────────────────────────────────────────────────────────

const STATE_FILE = './server/cache/simulationTeam.json'
const BACKTEST_DELAY_MS = 10           // minimal yield between backtests — agents run as fast as possible
const PROMOTION_INTERVAL = 50          // promote best every N completed backtests
const MAX_EVENT_LOG = 50               // combined event log length
const MAX_LAST_TRADES = 10             // last N trades per agent
const MAX_TRADE_FEED = 200             // global rolling trade feed length
const MAX_AUDIT_LOG = 100              // sanity audit log length

// ─── Agent definitions ───────────────────────────────────────────────────────

/**
 * Base parameters shared across all agents (can be overridden per-agent).
 * runBacktest expects: entryThreshold, exitThreshold, stopLossPercent,
 * profitTargetPercent, maxHoldDays, initialCapital
 */
const AGENT_DEFINITIONS = [
  {
    id: 'momentum_max',
    name: 'Momentum Max',
    specialty: 'Trend follower — heavy SMA/MACD weighting',
    params: {
      // 8-model ensemble: emphasise trend indicators (SMA, MACD)
      weights: { sma: 0.25, rsi: 0.08, macd: 0.25, volatility: 0.10, bollinger: 0.12, obv: 0.08, rs: 0.08, sr: 0.04 },
      entryThreshold: 0.60,
      exitThreshold: 0.35,
      stopLossPercent: 15,      // hard max per user preference
      profitTargetPercent: 20,  // 1.33:1 R:R — let trends run
      maxHoldDays: 15,
      initialCapital: 10000,
    },
  },
  {
    id: 'reversal_rita',
    name: 'Reversal Rita',
    specialty: 'Mean reversion — heavy RSI/Bollinger weighting',
    params: {
      // 8-model ensemble: emphasise mean-reversion indicators
      weights: { sma: 0.08, rsi: 0.30, macd: 0.10, volatility: 0.10, bollinger: 0.22, obv: 0.06, rs: 0.08, sr: 0.06 },
      entryThreshold: 0.58,
      exitThreshold: 0.35,
      stopLossPercent: 15,      // 1:1.2 R:R — mean reversions snap back quickly
      profitTargetPercent: 18,
      maxHoldDays: 10,
      initialCapital: 10000,
    },
  },
  {
    id: 'breakout_blake',
    name: 'Breakout Blake',
    specialty: 'Volatility specialist — vol+obv+sr breakout signals (KB-tuned)',
    params: {
      // Research KB: vol+obv+sr = 41.9% WR (best combo). Heavy vol, obv, sr weighting.
      weights: { sma: 0.06, rsi: 0.06, macd: 0.08, volatility: 0.30, bollinger: 0.10, obv: 0.22, rs: 0.06, sr: 0.12 },
      entryThreshold: 0.58,
      exitThreshold: 0.35,
      stopLossPercent: 15,
      profitTargetPercent: 22,
      maxHoldDays: 12,
      initialCapital: 10000,
    },
  },
  {
    id: 'safe_sam',
    name: 'Safe Sam',
    specialty: 'Conservative — equal weights, tighter entry bar',
    params: {
      // 8-model ensemble: balanced equal weights across all models
      weights: { sma: 0.125, rsi: 0.125, macd: 0.125, volatility: 0.125, bollinger: 0.125, obv: 0.125, rs: 0.125, sr: 0.125 },
      entryThreshold: 0.63,    // higher bar — only take the best setups
      exitThreshold: 0.35,
      stopLossPercent: 12,     // 1.25:1 R:R — tighter stop, still positive R:R
      profitTargetPercent: 15,
      maxHoldDays: 10,
      initialCapital: 10000,
    },
  },
  {
    id: 'adaptive_alex',
    name: 'Adaptive Alex',
    specialty: 'Adaptive — updates weights based on cross-agent learnings',
    params: {
      // 8-model ensemble: starts equal, adapts over time
      weights: { sma: 0.125, rsi: 0.125, macd: 0.125, volatility: 0.125, bollinger: 0.125, obv: 0.125, rs: 0.125, sr: 0.125 },
      entryThreshold: 0.60,
      exitThreshold: 0.35,
      stopLossPercent: 15,     // 1.2:1 R:R — balanced adaptive approach
      profitTargetPercent: 18,
      maxHoldDays: 15,
      initialCapital: 10000,
    },
  },
  // ─── Breakout-focused agents ─────────────────────────────────────────────
  {
    id: 'volume_breakout_vic',
    name: 'Volume Breakout Vic',
    specialty: 'vol+obv combo — research KB best signal (44.5% WR)',
    params: {
      // Research KB: vol+obv alone = 44.5% WR (highest single combo). Max vol+obv weight.
      weights: { sma: 0.04, rsi: 0.04, macd: 0.08, volatility: 0.32, bollinger: 0.08, obv: 0.32, rs: 0.06, sr: 0.06 },
      entryThreshold: 0.62,
      exitThreshold: 0.35,
      stopLossPercent: 15,
      profitTargetPercent: 25,
      maxHoldDays: 10,
      initialCapital: 10000,
    },
  },
  {
    id: 'squeeze_sarah',
    name: 'Squeeze Sarah',
    specialty: 'Bollinger squeeze breakouts — tight consolidation then expansion',
    params: {
      // Squeeze detection: Bollinger (0.30) + volatility (0.26) = 56% squeeze/expansion weight
      weights: { sma: 0.08, rsi: 0.06, macd: 0.10, volatility: 0.26, bollinger: 0.30, obv: 0.08, rs: 0.06, sr: 0.06 },
      entryThreshold: 0.62,    // selective — only when squeeze fires
      exitThreshold: 0.35,
      stopLossPercent: 12,     // 1.67:1 R:R — squeezes are decisive
      profitTargetPercent: 20,
      maxHoldDays: 8,          // squeezers move fast or fizzle
      initialCapital: 10000,
    },
  },
  {
    id: 'range_break_ray',
    name: 'Range Break Ray',
    specialty: 'vol+obv+sr combo — research KB 41.9% WR',
    params: {
      // Research KB: vol+obv+sr = 41.9% WR, vol+boll+obv+sr = 40.2% WR. Balanced all-signals breakout.
      weights: { sma: 0.06, rsi: 0.06, macd: 0.08, volatility: 0.24, bollinger: 0.10, obv: 0.22, rs: 0.08, sr: 0.16 },
      entryThreshold: 0.60,
      exitThreshold: 0.35,
      stopLossPercent: 15,
      profitTargetPercent: 22,
      maxHoldDays: 12,
      initialCapital: 10000,
    },
  },
]

// ─── Ticker performance memory ───────────────────────────────────────────────

const tickerMemory = new Map() // ticker -> { wins, losses }

// ─── Runtime state ────────────────────────────────────────────────────────────

/**
 * Per-agent runtime state. Keyed by agent id.
 * @type {Map<string, AgentState>}
 */
const agentStates = new Map()

/**
 * Combined event log (last MAX_EVENT_LOG entries, newest first).
 * @type {Array<{time: string, message: string}>}
 */
let eventLog = []

/**
 * Global rolling feed of all trades from all agents (newest first).
 * Each entry has full trade details for display and auditing.
 */
let recentTradesFeed = []

/**
 * Sanity audit log — flags data bugs found in individual trades.
 */
let auditLog = []

/**
 * Current team leader — the agent with the best all-time win rate
 * among agents that have run >= 5 backtests.
 */
let teamLeader = null

/** Whether the simulation team is globally running */
let teamRunning = false

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function addEvent(agentName, message) {
  const entry = { time: new Date().toISOString(), message: `[${agentName}] ${message}` }
  eventLog.unshift(entry)
  if (eventLog.length > MAX_EVENT_LOG) eventLog.length = MAX_EVENT_LOG
  console.log(`[SimTeam] ${entry.message}`)
}

function smartTicker() {
  const rand = Math.random()
  // 45%: pick from proven tickers (>=8 trades, >52% WR)
  if (rand < 0.45) {
    const proven = ALL_TICKERS.filter(t => {
      const m = tickerMemory.get(t)
      return m && (m.wins + m.losses) >= 8 && m.wins / (m.wins + m.losses) > 0.52
    })
    if (proven.length > 0) return proven[Math.floor(Math.random() * proven.length)]
  }
  // 25%: pick from high-WR sectors (research KB: Materials 39%, CommServices 36%, Energy 34%)
  if (rand < 0.70) return HIGH_WR_TICKERS[Math.floor(Math.random() * HIGH_WR_TICKERS.length)]
  // 20%: fully random across all tickers
  if (rand < 0.90) return ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
  // 10%: underexplored (<8 trades)
  const fresh = ALL_TICKERS.filter(t => { const m = tickerMemory.get(t); return !m || (m.wins + m.losses) < 8 })
  return fresh.length > 0 ? fresh[Math.floor(Math.random() * fresh.length)] : ALL_TICKERS[Math.floor(Math.random() * ALL_TICKERS.length)]
}

/**
 * Build a fresh AgentState for a given definition, optionally seeding from
 * persisted data.
 */
function buildAgentState(def, persisted = null) {
  return {
    id: def.id,
    name: def.name,
    specialty: def.specialty,
    params: { ...def.params },          // current params (may adapt for Alex)
    baseParams: { ...def.params },       // original definition params
    isRunning: false,
    currentTicker: null,
    phase: 'idle',                       // idle | fetching | backtesting
    allTimeStats: {
      totalTrades:  persisted?.allTimeStats?.totalTrades  ?? 0,
      wins:         persisted?.allTimeStats?.wins         ?? 0,
      losses:       persisted?.allTimeStats?.losses       ?? 0,
      winRate:      persisted?.allTimeStats?.winRate      ?? 0,
      totalReturn:  0,   // rolling avg option P&L % per trade (session only, always recalculates)
      returnCount:  0,
    },
    last10Trades: persisted?.last10Trades ?? [],
    backtestsCompleted: persisted?.backtestsCompleted ?? 0,
    errors: persisted?.errors ?? 0,
    lastUpdate: persisted?.lastUpdate ?? null,
  }
}

/** Initialise all agent states (load from disk if available). */
function initAgentStates() {
  let persisted = {}
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'))
      persisted = raw.agents || {}
      teamLeader = raw.teamLeader || null
      eventLog = raw.eventLog || []
      console.log('[SimTeam] Loaded persisted simulation team state')
    }
  } catch (err) {
    console.error('[SimTeam] Could not load persisted state:', err.message)
  }

  for (const def of AGENT_DEFINITIONS) {
    agentStates.set(def.id, buildAgentState(def, persisted[def.id] || null))
  }
}

/** Persist current state to disk (fire-and-forget, non-blocking). */
function saveState() {
  try {
    const cacheDir = path.dirname(STATE_FILE)
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true })
    }
    const agents = {}
    for (const [id, state] of agentStates) {
      agents[id] = {
        allTimeStats: state.allTimeStats,
        last10Trades: state.last10Trades,
        backtestsCompleted: state.backtestsCompleted,
        errors: state.errors,
        lastUpdate: state.lastUpdate,
        params: state.params,
      }
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(
      { agents, teamLeader, eventLog, savedAt: new Date().toISOString() },
      null,
      2,
    ))
  } catch (err) {
    console.error('[SimTeam] Save state error:', err.message)
  }
}

// ─── Team leader promotion ────────────────────────────────────────────────────

/**
 * Re-evaluate which agent is the current team leader.
 * Eligibility: >= 5 completed backtests.
 * Score: winRate (primary) + total trades tiebreaker.
 */
function promoteTeamLeader() {
  let best = null
  let bestScore = -Infinity

  for (const [, state] of agentStates) {
    if (state.backtestsCompleted < 5) continue
    const { winRate, totalTrades } = state.allTimeStats
    // Score = winRate + tiny bonus for sample size (max +5 pts)
    const score = winRate + Math.min(totalTrades / 100, 5)
    if (score > bestScore) {
      bestScore = score
      best = state
    }
  }

  if (best) {
    const prevLeader = teamLeader?.name
    teamLeader = {
      name: best.name,
      id: best.id,
      specialty: best.specialty,
      params: { ...best.params },
      stats: { ...best.allTimeStats },
      promotedAt: new Date().toISOString(),
    }
    if (prevLeader !== best.name) {
      addEvent('TeamLeader', `New leader: ${best.name} (win rate ${best.allTimeStats.winRate.toFixed(1)}%)`)
    }
  }
}

// ─── Adaptive Alex logic ─────────────────────────────────────────────────────

/**
 * Update Adaptive Alex's weights based on which signal dimension
 * (sma/macd/rsi/volatility) correlates with winning trades across ALL agents.
 */
function updateAdaptiveAlexParams() {
  const alex = agentStates.get('adaptive_alex')
  if (!alex) return

  // Collect all recent trades from all agents (last10Trades)
  const allTrades = []
  for (const [, state] of agentStates) {
    if (state.id === 'adaptive_alex') continue
    allTrades.push(...state.last10Trades)
  }

  if (allTrades.length < 10) return // not enough data yet

  // Each agent has characteristic params — use winner agent's weights as signal
  // Strategy: look at which agents have the highest win rates recently and
  // blend their weight profiles proportionally.
  const agentWinRates = []
  for (const [, state] of agentStates) {
    if (state.id === 'adaptive_alex') continue
    if (state.backtestsCompleted < 3) continue
    agentWinRates.push({ params: state.params, winRate: state.allTimeStats.winRate })
  }

  if (agentWinRates.length === 0) return

  const WEIGHT_KEYS_8 = ['sma', 'rsi', 'macd', 'volatility', 'bollinger', 'obv', 'rs', 'sr']
  const defaultEach = parseFloat((1 / WEIGHT_KEYS_8.length).toFixed(3))

  const totalWR = agentWinRates.reduce((s, a) => s + Math.max(a.winRate, 0.1), 0)
  const blended = Object.fromEntries(WEIGHT_KEYS_8.map(k => [k, 0]))

  for (const { params, winRate } of agentWinRates) {
    const w = Math.max(winRate, 0.1) / totalWR
    for (const k of WEIGHT_KEYS_8) {
      blended[k] += (params.weights?.[k] ?? defaultEach) * w
    }
  }

  // Normalise to sum=1
  const wSum = Object.values(blended).reduce((a, b) => a + b, 0)
  for (const k of WEIGHT_KEYS_8) {
    blended[k] = parseFloat((blended[k] / wSum).toFixed(3))
  }

  // Blend entry threshold from best agents (weighted average)
  let blendedEntry = 0
  for (const { params, winRate } of agentWinRates) {
    blendedEntry += params.entryThreshold * (Math.max(winRate, 0.1) / totalWR)
  }

  alex.params = {
    ...alex.params,
    weights: blended,
    entryThreshold: parseFloat(Math.min(0.75, Math.max(0.45, blendedEntry)).toFixed(2)),
  }

  addEvent('Adaptive Alex', `Weights updated (8-model) → sma:${blended.sma} rsi:${blended.rsi} macd:${blended.macd} vol:${blended.volatility} boll:${blended.bollinger} entry:${alex.params.entryThreshold}`)
}

// ─── Parameter evolution ──────────────────────────────────────────────────────

function evolveAgentParams(state) {
  if (state.id === 'adaptive_alex') return // Alex has its own logic
  const recent = state.last10Trades
  const baseThreshold = state.baseParams.entryThreshold

  // Recovery: if threshold is elevated but no trades are firing, walk it back
  // This prevents agents from self-locking at 0.72 with 0 opportunities
  if (recent.length < 5 && state.params.entryThreshold > baseThreshold + 0.02) {
    state.params.entryThreshold = parseFloat(Math.max(baseThreshold, state.params.entryThreshold - 0.02).toFixed(2))
    addEvent(state.name, `🔧 Auto-tune: no trades firing → stepping threshold back to ${state.params.entryThreshold}`)
    return
  }
  if (recent.length < 5) return

  const recentWR = recent.filter(t => t.profitable).length / recent.length
  const maxHoldRate = recent.filter(t => t.exitReason === 'max_hold_days').length / recent.length

  // Too many max_hold exits: tighten targets until profitable exits happen more
  if (maxHoldRate > 0.65) {
    state.params.profitTargetPercent = parseFloat(Math.max(4, state.params.profitTargetPercent * 0.88).toFixed(1))
    state.params.stopLossPercent = parseFloat(Math.max(5, state.params.stopLossPercent * 0.90).toFixed(1))
    addEvent(state.name, `🔧 Auto-tune: ${(maxHoldRate*100).toFixed(0)}% max-hold → target=${state.params.profitTargetPercent}% stop=${state.params.stopLossPercent}%`)
  }
  // Win rate too low: be more selective (raise entry threshold), capped at base+0.04
  else if (recentWR < 0.42) {
    const cap = parseFloat(Math.min(baseThreshold + 0.04, 0.70).toFixed(2))
    state.params.entryThreshold = parseFloat(Math.min(cap, state.params.entryThreshold + 0.01).toFixed(2))
    addEvent(state.name, `🔧 Auto-tune: WR ${(recentWR*100).toFixed(0)}% → raising entry bar to ${state.params.entryThreshold}`)
  }
  // Win rate acceptable: ease threshold back toward base to stay active
  else if (recentWR >= 0.48 && state.params.entryThreshold > baseThreshold) {
    state.params.entryThreshold = parseFloat(Math.max(baseThreshold, state.params.entryThreshold - 0.01).toFixed(2))
    addEvent(state.name, `🔧 Auto-tune: WR ${(recentWR*100).toFixed(0)}% — easing threshold to ${state.params.entryThreshold}`)
  }
  // Win rate excellent: expand profit target to capture bigger moves
  if (recentWR >= 0.62) {
    state.params.profitTargetPercent = parseFloat(Math.min(16, state.params.profitTargetPercent * 1.08).toFixed(1))
    addEvent(state.name, `🔧 Auto-tune: WR ${(recentWR*100).toFixed(0)}% → expanding target to ${state.params.profitTargetPercent}%`)
  }
}

// ─── Per-agent backtest loop ──────────────────────────────────────────────────

/**
 * Sanity-check a single trade for data bugs.
 * Returns array of issue strings (empty = clean).
 */
function auditTrade(trade) {
  const issues = []
  if (!['CALL', 'PUT'].includes(trade.direction)) issues.push(`bad direction: ${trade.direction}`)
  if (!trade.strikePrice || trade.strikePrice <= 0) issues.push('invalid strike')
  if (!trade.contractPremium || trade.contractPremium <= 0) issues.push('invalid premium')
  if (trade.optionPnlPercent > 250) issues.push(`option P&L too high: ${trade.optionPnlPercent}%`)
  if (trade.optionPnlPercent < -100) issues.push(`option P&L below -100%: ${trade.optionPnlPercent}%`)
  if (trade.duration < 0) issues.push(`negative duration: ${trade.duration}`)
  if (!trade.entryPrice || trade.entryPrice <= 0) issues.push('invalid entry price')
  if (!trade.exitPrice || trade.exitPrice <= 0) issues.push('invalid exit price')
  if (!trade.exitReason) issues.push('missing exit reason')
  return issues
}

/**
 * Record the results of a completed backtest into the agent state.
 */
function recordBacktestResult(agentState, ticker, result) {
  const { metrics, trades } = result

  // Accumulate all-time stats
  agentState.allTimeStats.totalTrades += metrics.totalTrades
  agentState.allTimeStats.wins        += metrics.winningTrades
  agentState.allTimeStats.losses      += metrics.losingTrades

  // Rolling avg option P&L% per trade — measures per-trade signal quality
  const optionTrades = trades.filter(t => t.optionPnlPercent != null)
  const avgOptionPnl = optionTrades.length > 0
    ? optionTrades.reduce((s, t) => s + t.optionPnlPercent, 0) / optionTrades.length
    : 0
  const n = agentState.allTimeStats.returnCount  // session-only counter — avoids stale backtestsCompleted dilution
  agentState.allTimeStats.totalReturn = parseFloat((
    (agentState.allTimeStats.totalReturn * n + avgOptionPnl) / (n + 1)
  ).toFixed(2))
  agentState.allTimeStats.returnCount = n + 1

  const total = agentState.allTimeStats.wins + agentState.allTimeStats.losses
  agentState.allTimeStats.winRate = total > 0
    ? parseFloat(((agentState.allTimeStats.wins / total) * 100).toFixed(1))
    : 0

  // Build FULL trade summaries — every field visible in the UI
  const now = new Date().toISOString()
  const tradeSummaries = trades.map(t => ({
    // Identity
    agentName: agentState.name,
    ticker,
    timestamp: now,
    // Contract details
    direction: t.direction,
    strikePrice: t.strikePrice,
    contractPremium: t.contractPremium,
    contracts: t.contracts,
    optionCost: t.optionCost,
    impliedVol: t.impliedVol,
    // Entry / exit
    entryDate: t.entryDate,
    exitDate: t.exitDate,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    exitReason: t.exitReason,
    duration: t.duration,
    // P&L
    pnlPercent: t.pnlPercent,
    optionPnlPercent: t.optionPnlPercent,
    optionPnl: t.optionPnl,
    profitable: t.profitable,
    // Why it entered
    signalScore: t.entryReason?.score,
    entryReasons: t.entryReason?.reasons,
    // Lesson if it lost
    mistakeAnalysis: t.mistakeAnalysis || null,
  }))

  // Sanity-audit every trade — log bugs immediately
  for (const t of tradeSummaries) {
    const issues = auditTrade(t)
    if (issues.length > 0) {
      const entry = {
        time: now,
        agentName: agentState.name,
        ticker,
        direction: t.direction,
        issues,
      }
      auditLog.unshift(entry)
      if (auditLog.length > MAX_AUDIT_LOG) auditLog.length = MAX_AUDIT_LOG
      addEvent(agentState.name, `🔍 Data bug on ${ticker} ${t.direction}: ${issues.join(', ')}`)
    }
  }

  // Push to global rolling feed (newest first)
  for (const t of [...tradeSummaries].reverse()) {
    recentTradesFeed.unshift(t)
  }
  if (recentTradesFeed.length > MAX_TRADE_FEED) recentTradesFeed.length = MAX_TRADE_FEED

  // Update ticker performance memory
  if (!tickerMemory.has(ticker)) tickerMemory.set(ticker, { wins: 0, losses: 0 })
  const mem = tickerMemory.get(ticker)
  for (const t of tradeSummaries) {
    if (t.profitable) mem.wins++; else mem.losses++
  }

  agentState.last10Trades = [...agentState.last10Trades, ...tradeSummaries].slice(-MAX_LAST_TRADES)
  agentState.backtestsCompleted++
  agentState.lastUpdate = new Date().toISOString()
}

/**
 * Run the continuous backtest loop for a single agent.
 * Each iteration: pick random ticker → fetch → backtest → record → sleep 2s.
 */
async function runAgentLoop(agentId) {
  const state = agentStates.get(agentId)
  if (!state) return

  state.isRunning = true
  addEvent(state.name, `Starting simulation loop`)

  while (teamRunning && state.isRunning) {
    const ticker = smartTicker()
    state.currentTicker = ticker
    state.phase = 'fetching'
    state.lastUpdate = new Date().toISOString()

    // 1. Fetch data
    let data
    try {
      data = await getCachedData(ticker, 250)
    } catch (err) {
      addEvent(state.name, `Data fetch failed for ${ticker}: ${err.message}`)
      state.errors++
      state.phase = 'idle'
      await sleep(500)   // back off on network errors only
      continue
    }

    if (!data || data.length < 100) {
      addEvent(state.name, `Skipping ${ticker} — only ${data?.length ?? 0} days available`)
      state.phase = 'idle'
      await sleep(BACKTEST_DELAY_MS)
      continue
    }

    // 2. Run backtest
    state.phase = 'backtesting'
    let result
    try {
      result = runBacktest(data, state.params)
    } catch (err) {
      addEvent(state.name, `Backtest error on ${ticker}: ${err.message}`)
      state.errors++
      state.phase = 'idle'
      await sleep(BACKTEST_DELAY_MS)
      continue
    }

    // 3. Record result
    recordBacktestResult(state, ticker, result)

    const { metrics } = result
    addEvent(
      state.name,
      `${ticker} — ${metrics.totalTrades} trades | win rate ${metrics.winRate}% | return ${metrics.totalReturnPercent >= 0 ? '+' : ''}${metrics.totalReturnPercent}%`,
    )

    // 4. Every PROMOTION_INTERVAL backtests, trigger promotions / adaptations / risk audit
    if (state.backtestsCompleted % PROMOTION_INTERVAL === 0) {
      promoteTeamLeader()
      evolveAgentParams(state)
      if (agentId === 'adaptive_alex') {
        updateAdaptiveAlexParams()
      }
      // Let Barthomuel audit this agent's recent trades
      try {
        const allTrades = result.trades || []
        const audit = auditAgentTrades(state.name, allTrades)
        if (!audit.passed) {
          addEvent(state.name, `⚠️ Barthomuel flag: ${audit.flags.map(f => f.message).join(' | ')}`)
        }
        if (audit.agentHalted) {
          addEvent(state.name, `🛑 Barthomuel has halted ${state.name} — too many consecutive losses`)
        }
      } catch (err) {
        // don't let audit errors crash the loop
      }
      saveState()
    }

    // 5. Wait before next iteration
    state.phase = 'idle'
    await sleep(BACKTEST_DELAY_MS)
  }

  state.isRunning = false
  state.phase = 'idle'
  state.currentTicker = null
  addEvent(state.name, `Simulation loop stopped`)
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Start all 8 agent loops in parallel.
 */
export function startSimulationTeam() {
  if (teamRunning) {
    return { success: false, message: 'Simulation team is already running' }
  }

  initAgentStates()
  teamRunning = true

  for (const def of AGENT_DEFINITIONS) {
    // Each agent runs in its own independent async loop — errors are caught
    runAgentLoop(def.id).catch(err => {
      console.error(`[SimTeam] Fatal error in agent ${def.id}:`, err)
      const state = agentStates.get(def.id)
      if (state) {
        state.isRunning = false
        state.phase = 'idle'
      }
      addEvent(def.name, `Fatal loop error: ${err.message}`)
    })
  }

  addEvent('System', `Simulation team started — ${AGENT_DEFINITIONS.length} agents launched`)
  return { success: true, message: `Simulation team started with ${AGENT_DEFINITIONS.length} agents` }
}

/**
 * Stop all agent loops.
 */
export function stopSimulationTeam() {
  if (!teamRunning) {
    return { success: false, message: 'Simulation team is not running' }
  }
  teamRunning = false
  for (const [, state] of agentStates) {
    state.isRunning = false
  }
  saveState()
  addEvent('System', 'Simulation team stopping...')
  return { success: true, message: 'Simulation team stopping' }
}

/**
 * Return the full status of all 5 agents.
 */
export function getSimulationTeamStatus() {
  const agents = []
  for (const [, state] of agentStates) {
    agents.push({
      id: state.id,
      name: state.name,
      specialty: state.specialty,
      isRunning: state.isRunning,
      currentTicker: state.currentTicker,
      phase: state.phase,
      allTimeStats: { ...state.allTimeStats },
      last10Trades: [...state.last10Trades],
      backtestsCompleted: state.backtestsCompleted,
      errors: state.errors,
      lastUpdate: state.lastUpdate,
      params: {
        entryThreshold: state.params.entryThreshold,
        exitThreshold: state.params.exitThreshold,
        stopLossPercent: state.params.stopLossPercent,
        profitTargetPercent: state.params.profitTargetPercent,
        maxHoldDays: state.params.maxHoldDays,
        weights: { ...state.params.weights },
      },
    })
  }

  return {
    isRunning: teamRunning,
    teamLeader: teamLeader ? { ...teamLeader } : null,
    agents,
    recentEvents: eventLog.slice(0, 30),
    totalBacktestsCompleted: agents.reduce((s, a) => s + a.backtestsCompleted, 0),
    lastUpdated: new Date().toISOString(),
  }
}

/**
 * Return the global rolling trade feed (newest first).
 * @param {number} limit - max trades to return
 */
export function getRecentTrades(limit = 100) {
  return recentTradesFeed.slice(0, limit)
}

/**
 * Return the sanity audit log (data bugs found in trades).
 */
export function getAuditLog() {
  return auditLog.slice(0, 50)
}

/**
 * Return the current team leader (best agent) with its params and stats.
 */
export function getTeamLeader() {
  if (!teamLeader) {
    // Compute on-demand if we haven't promoted yet
    promoteTeamLeader()
  }
  return teamLeader
    ? { ...teamLeader }
    : { name: null, message: 'No leader yet — agents need at least 5 backtests each' }
}

/**
 * Return the ticker performance memory with computed win rates.
 */
export function getTickerMemory() {
  const result = {}
  for (const [ticker, data] of tickerMemory) {
    const total = data.wins + data.losses
    result[ticker] = { ...data, total, winRate: total > 0 ? parseFloat((data.wins/total*100).toFixed(1)) : 0 }
  }
  return result
}

// ─── Initialise on module load (load persisted state only — do not auto-start) ─

initAgentStates()
