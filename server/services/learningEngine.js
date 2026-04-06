import * as fs from 'fs'
import * as path from 'path'
import { runOptimization, compareWithDefaults } from './parameterOptimizer.js'
import { analyzeOptimizationResults } from './mlAgent.js'
import { runBacktest } from './backtest.js'

/**
 * Real-Time Learning Engine
 * Continuously optimizes the trading strategy by:
 * 1. Tracking live trade performance
 * 2. Running periodic optimization
 * 3. Generating AI-powered recommendations
 * 4. Allowing user-approved parameter updates
 */

const STATE_FILE = './server/cache/learningState.json'
const HISTORY_FILE = './server/cache/optimizationHistory.json'

// In-memory state — 8-model ensemble weights + execution params
let activeParameters = {
  weights: { sma: 0.18, rsi: 0.15, macd: 0.18, volatility: 0.15, bollinger: 0.10, obv: 0.06, rs: 0.12, sr: 0.06 },
  entryThreshold: 0.65,
  exitThreshold: 0.35,
  stopLossPercent: 15,
  profitTargetPercent: 15,
  maxHoldDays: 15,
  riskPerTrade: 2.0,
}

let tradeHistory = []
let optimizationHistory = []
let pendingRecommendation = null

// Load persisted state on startup
function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'))
      if (state.activeParameters) {
        // Merge saved params — weights are merged so old 4-key saves gain the new 4 model keys
        activeParameters = {
          ...activeParameters,
          ...state.activeParameters,
          weights: { ...activeParameters.weights, ...(state.activeParameters.weights || {}) },
        }
      }
      tradeHistory = state.tradeHistory || []
      pendingRecommendation = state.pendingRecommendation || null
      console.log(`Loaded learning state: ${tradeHistory.length} trades, params version ${state.version || 1}`)
    }
    if (fs.existsSync(HISTORY_FILE)) {
      optimizationHistory = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8'))
      console.log(`Loaded ${optimizationHistory.length} optimization history entries`)
    }
  } catch (error) {
    console.error('Error loading learning state:', error)
  }
}

// Save state to disk
function saveState() {
  try {
    const cacheDir = path.dirname(STATE_FILE)
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true })
    }

    fs.writeFileSync(STATE_FILE, JSON.stringify({
      activeParameters,
      tradeHistory,
      pendingRecommendation,
      version: optimizationHistory.length + 1,
      lastUpdated: new Date().toISOString(),
    }, null, 2))

    fs.writeFileSync(HISTORY_FILE, JSON.stringify(optimizationHistory, null, 2))
  } catch (error) {
    console.error('Error saving learning state:', error)
  }
}

// Initialize on module load
loadState()

/**
 * Get the current active trading parameters.
 */
export function getActiveParameters() {
  return { ...activeParameters }
}

/**
 * Record a completed trade for learning purposes.
 */
export function recordTrade(trade) {
  tradeHistory.push({
    ...trade,
    parametersUsed: { ...activeParameters },
    timestamp: new Date().toISOString(),
  })
  saveState()

  // Check if we should trigger re-optimization
  const recentTrades = tradeHistory.slice(-5)
  if (recentTrades.length >= 5) {
    const recentWinRate = (recentTrades.filter(t => t.profitable).length / recentTrades.length) * 100
    console.log(`Recent 5-trade win rate: ${recentWinRate}%`)

    // If recent performance is dropping, flag for re-optimization
    if (recentWinRate < 40) {
      console.log('⚠️ Performance dropping — consider re-optimization')
      return { shouldOptimize: true, reason: 'Recent win rate below 40%' }
    }
  }

  return { shouldOptimize: false }
}

/**
 * Run a full optimization cycle for a given stock.
 * This is the main entry point for the learning system.
 */
export async function runLearningCycle(historicalData, ticker) {
  console.log(`\n🧠 Starting learning cycle for ${ticker}...`)

  // Step 1: Run backtest with current parameters to get baseline
  console.log('Step 1: Running baseline backtest with current parameters...')
  const baselineResult = runBacktest(historicalData, activeParameters)
  const currentMetrics = baselineResult.metrics

  // Step 2: Run parameter optimization (grid search + fine-tuning)
  console.log('Step 2: Running parameter grid search...')
  const optimizationResult = runOptimization(historicalData, {
    maxCombinations: 500,
    topN: 10,
    fineTuneCount: 200,
  })

  // Step 3: Get AI analysis of the results
  console.log('Step 3: Analyzing results with ML agent...')
  const analysis = await analyzeOptimizationResults(optimizationResult, currentMetrics)

  // Step 4: Compare optimized vs current
  const comparison = compareWithDefaults(optimizationResult)
  if (comparison && currentMetrics) {
    comparison.improvements.winRate.current = currentMetrics.winRate
    comparison.improvements.winRate.change =
      parseFloat((optimizationResult.bestResult.metrics.winRate - currentMetrics.winRate).toFixed(1))
    comparison.improvements.totalReturn.current = currentMetrics.totalReturnPercent
    comparison.improvements.totalReturn.change =
      parseFloat((optimizationResult.bestResult.metrics.totalReturnPercent - currentMetrics.totalReturnPercent).toFixed(1))
    comparison.improvements.sharpeRatio.current = currentMetrics.sharpeRatio
    comparison.improvements.sharpeRatio.change =
      parseFloat((optimizationResult.bestResult.metrics.sharpeRatio - currentMetrics.sharpeRatio).toFixed(2))
  }

  // Step 5: Generate recommendation
  const recommendation = {
    id: `opt_${Date.now()}`,
    ticker,
    timestamp: new Date().toISOString(),
    analysis,
    comparison,
    currentParameters: { ...activeParameters },
    suggestedParameters: optimizationResult.bestResult?.params || activeParameters,
    currentMetrics,
    optimizedMetrics: optimizationResult.bestResult?.metrics,
    status: 'pending', // pending, approved, rejected
  }

  pendingRecommendation = recommendation
  saveState()

  console.log(`\n✅ Learning cycle complete for ${ticker}`)
  console.log(`   Current win rate: ${currentMetrics.winRate}%`)
  console.log(`   Optimized win rate: ${optimizationResult.bestResult?.metrics.winRate}%`)
  console.log(`   Combinations tested: ${optimizationResult.totalCombinationsTested}`)

  return recommendation
}

/**
 * Approve a pending recommendation — update active parameters.
 */
export function approveRecommendation(recommendationId) {
  if (!pendingRecommendation || pendingRecommendation.id !== recommendationId) {
    return { success: false, error: 'No matching pending recommendation found' }
  }

  const oldParams = { ...activeParameters }
  activeParameters = {
    ...pendingRecommendation.suggestedParameters,
    weights: { ...pendingRecommendation.suggestedParameters.weights },
  }

  // Record in history
  optimizationHistory.push({
    id: recommendationId,
    timestamp: new Date().toISOString(),
    action: 'approved',
    oldParameters: oldParams,
    newParameters: { ...activeParameters },
    expectedMetrics: pendingRecommendation.optimizedMetrics,
    analysis: pendingRecommendation.analysis,
  })

  pendingRecommendation.status = 'approved'
  pendingRecommendation = null
  saveState()

  console.log('✅ Recommendation approved — parameters updated')
  return {
    success: true,
    newParameters: { ...activeParameters },
    message: 'Parameters updated successfully. Strategy will use new settings.',
  }
}

/**
 * Reject a pending recommendation — keep current parameters.
 */
export function rejectRecommendation(recommendationId) {
  if (!pendingRecommendation || pendingRecommendation.id !== recommendationId) {
    return { success: false, error: 'No matching pending recommendation found' }
  }

  optimizationHistory.push({
    id: recommendationId,
    timestamp: new Date().toISOString(),
    action: 'rejected',
    parameters: { ...activeParameters },
    rejectedSuggestion: pendingRecommendation.suggestedParameters,
  })

  pendingRecommendation.status = 'rejected'
  pendingRecommendation = null
  saveState()

  console.log('❌ Recommendation rejected — keeping current parameters')
  return {
    success: true,
    currentParameters: { ...activeParameters },
    message: 'Recommendation rejected. Keeping current parameters.',
  }
}

/**
 * Get the current pending recommendation (if any).
 */
export function getPendingRecommendation() {
  return pendingRecommendation
}

/**
 * Get optimization history.
 */
export function getOptimizationHistory() {
  return optimizationHistory
}

/**
 * Get trade history.
 */
export function getTradeHistory() {
  return tradeHistory
}

/**
 * Get learning statistics.
 */
export function getLearningStats() {
  const approvedCount = optimizationHistory.filter(h => h.action === 'approved').length
  const rejectedCount = optimizationHistory.filter(h => h.action === 'rejected').length

  return {
    totalOptimizations: optimizationHistory.length,
    approved: approvedCount,
    rejected: rejectedCount,
    totalTradesRecorded: tradeHistory.length,
    currentParameters: { ...activeParameters },
    hasPendingRecommendation: !!pendingRecommendation,
    lastOptimization: optimizationHistory.length > 0
      ? optimizationHistory[optimizationHistory.length - 1].timestamp
      : null,
  }
}
