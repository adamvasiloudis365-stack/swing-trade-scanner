import { getCachedData } from './dataFetcher.js'
import {
  runLearningCycle,
  approveRecommendation,
  rejectRecommendation,
} from './learningEngine.js'

// All unique tickers across all sectors
const ALL_TICKERS = [
  // Technology
  'NVDA', 'AAPL', 'MSFT', 'GOOGL', 'META', 'TSLA', 'AVGO', 'AMD', 'NFLX', 'CRM',
  // Healthcare
  'JNJ', 'UNH', 'LLY', 'ABBV', 'PFE', 'MRK', 'AMGN', 'GILD', 'BIIB', 'VRTX',
  // Financials
  'JPM', 'BAC', 'WFC', 'GS', 'MS', 'AXP', 'BLK', 'SCHW', 'ICE', 'CME',
  // Consumer Discretionary
  'AMZN', 'TM', 'F', 'GM', 'MHK', 'RCL', 'LVS', 'WYNN', 'MCD',
  // Communication Services
  'CMCSA', 'DIS', 'CHTR', 'PARA', 'TMUS', 'VOD',
  // Industrials
  'BA', 'CAT', 'GE', 'MMM', 'RTX', 'LUV', 'UAL', 'DAL', 'NSC', 'CSX',
  // Consumer Staples
  'PG', 'COST', 'KO', 'PEP', 'MO', 'PM', 'CHD', 'EL', 'DLTR', 'WMT',
  // Energy
  'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'MPC', 'PSX', 'VLO', 'HAL', 'OKE',
  // Utilities
  'NEE', 'DUK', 'SO', 'EXC', 'AEP', 'XEL', 'WEC', 'CMS', 'PPL', 'FE',
  // Real Estate
  'PLD', 'AMT', 'EQIX', 'PSA', 'VICI', 'WELL', 'SBAC', 'O', 'STAG', 'VNO',
  // Materials
  'LIN', 'APD', 'NEM', 'FCX', 'AA', 'PPG', 'SCCO', 'CLF', 'NUE',
]

const CYCLE_WAIT_MS = 60 * 60 * 1000  // 1 hour between full cycles
const TICKER_DELAY_MS = 3000           // 3 seconds between tickers

let state = {
  isRunning: false,
  currentTicker: null,
  currentIndex: 0,
  totalTickers: ALL_TICKERS.length,
  completedCycles: 0,
  totalOptimizations: 0,
  autoApproved: 0,
  autoSkipped: 0,
  errors: 0,
  lastUpdate: null,
  nextCycleInMinutes: null,
  phase: 'idle', // idle | fetching | optimizing | waiting
  log: [],
}

let loopRunning = false

function addLog(message) {
  const entry = { time: new Date().toISOString(), message }
  state.log.unshift(entry)
  if (state.log.length > 100) state.log.length = 100
  console.log(`[AutoLearner] ${message}`)
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function processTicker(ticker) {
  state.currentTicker = ticker
  state.phase = 'fetching'
  state.lastUpdate = new Date().toISOString()

  let data
  try {
    data = await getCachedData(ticker, 250)
  } catch (err) {
    addLog(`⚠️ ${ticker}: data fetch failed — ${err.message}`)
    state.errors++
    return
  }

  if (!data || data.length < 100) {
    addLog(`⏭️ ${ticker}: skipped — only ${data?.length || 0} days of data`)
    state.autoSkipped++
    return
  }

  state.phase = 'optimizing'
  state.lastUpdate = new Date().toISOString()

  let recommendation
  try {
    recommendation = await runLearningCycle(data, ticker)
    state.totalOptimizations++
  } catch (err) {
    addLog(`❌ ${ticker}: optimization failed — ${err.message}`)
    state.errors++
    return
  }

  // Decide whether to auto-approve
  const source = recommendation?.analysis?.source // 'claude' or 'rule-based'
  const confidence = recommendation?.analysis?.recommendation?.confidenceScore || 0
  const overfitRisk = recommendation?.analysis?.analysis?.overfitRisk
  const winRateChange = recommendation?.comparison?.improvements?.winRate?.change ?? 0
  const returnChange = recommendation?.comparison?.improvements?.totalReturn?.change ?? 0
  const optimizedWinRate = recommendation?.optimizedMetrics?.winRate ?? 0
  const optimizedTrades = recommendation?.optimizedMetrics?.totalTrades ?? 0
  const hasBestResult = !!recommendation?.suggestedParameters &&
    JSON.stringify(recommendation.suggestedParameters) !== JSON.stringify(recommendation.currentParameters)

  // For Claude analysis: use confidence score
  // For rule-based: use actual metrics improvement (Claude isn't available)
  let shouldApprove = false
  let reason = ''

  if (optimizedTrades < 5) {
    reason = `too few trades (${optimizedTrades})`
  } else if (overfitRisk === 'high' && optimizedTrades < 15) {
    reason = 'overfit risk with few trades'
  } else if (source === 'claude' && confidence < 0.55) {
    reason = `Claude confidence too low (${(confidence * 100).toFixed(0)}%)`
  } else if (!hasBestResult) {
    reason = 'no parameter change found'
  } else if (winRateChange > 0 || returnChange > 0) {
    shouldApprove = true
  } else if (optimizedWinRate >= 55) {
    // Even if not an improvement vs current, if absolute win rate is good, apply it
    shouldApprove = true
  } else {
    reason = `no improvement (win rate change: ${winRateChange}%)`
  }

  if (shouldApprove) {
    try {
      approveRecommendation(recommendation.id)
      state.autoApproved++
      const confStr = source === 'claude' ? ` conf:${(confidence * 100).toFixed(0)}%` : ''
      addLog(`✅ ${ticker}: approved — win rate ${winRateChange >= 0 ? '+' : ''}${winRateChange}% (${optimizedWinRate}% abs)${confStr}`)
    } catch (err) {
      addLog(`⚠️ ${ticker}: approve failed — ${err.message}`)
    }
  } else {
    try { rejectRecommendation(recommendation.id) } catch {}
    addLog(`⏭️ ${ticker}: skipped — ${reason}`)
    state.autoSkipped++
  }
}

async function runLoop() {
  loopRunning = true
  addLog(`🚀 Auto-learner started — ${ALL_TICKERS.length} stocks queued`)

  while (state.isRunning) {
    // Process all tickers one by one
    for (let i = 0; i < ALL_TICKERS.length; i++) {
      if (!state.isRunning) break

      state.currentIndex = i + 1
      await processTicker(ALL_TICKERS[i])

      if (!state.isRunning) break
      if (i < ALL_TICKERS.length - 1) await sleep(TICKER_DELAY_MS)
    }

    if (!state.isRunning) break

    state.completedCycles++
    addLog(`🔄 Cycle ${state.completedCycles} complete — ${state.autoApproved} total approvals. Resting 1 hour.`)

    // Wait 1 hour, checking every 10 seconds if stopped
    state.phase = 'waiting'
    const waitSteps = CYCLE_WAIT_MS / 10000
    for (let step = 0; step < waitSteps; step++) {
      if (!state.isRunning) break
      state.nextCycleInMinutes = Math.ceil(((waitSteps - step) * 10000) / 60000)
      state.lastUpdate = new Date().toISOString()
      await sleep(10000)
    }
    state.nextCycleInMinutes = null
  }

  state.phase = 'idle'
  state.currentTicker = null
  loopRunning = false
  addLog('Auto-learner stopped')
}

export function startAutoLearner() {
  if (state.isRunning || loopRunning) return { success: false, message: 'Already running' }
  state.isRunning = true
  state.currentIndex = 0
  runLoop().catch(err => {
    console.error('[AutoLearner] Fatal error:', err)
    state.isRunning = false
    loopRunning = false
    addLog(`💥 Fatal error: ${err.message}`)
  })
  return { success: true, message: 'Auto-learner started' }
}

export function stopAutoLearner() {
  state.isRunning = false
  return { success: true, message: 'Auto-learner stopping...' }
}

export function getAutoLearnerStatus() {
  return {
    isRunning: state.isRunning,
    currentTicker: state.currentTicker,
    currentIndex: state.currentIndex,
    totalTickers: state.totalTickers,
    completedCycles: state.completedCycles,
    totalOptimizations: state.totalOptimizations,
    autoApproved: state.autoApproved,
    autoSkipped: state.autoSkipped,
    errors: state.errors,
    lastUpdate: state.lastUpdate,
    nextCycleInMinutes: state.nextCycleInMinutes,
    phase: state.phase,
    log: state.log.slice(0, 30),
    progressPercent: state.totalTickers > 0
      ? Math.round((state.currentIndex / state.totalTickers) * 100)
      : 0,
  }
}
