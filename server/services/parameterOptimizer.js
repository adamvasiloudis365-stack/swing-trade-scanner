import { getSignalHistory, DEFAULT_WEIGHTS } from './signals.js'

/**
 * Parameter Optimizer - Grid Search Engine
 * Tests hundreds of parameter combinations to find optimal trading settings.
 * Uses a two-pass approach: coarse random search → fine-tuning around winners.
 * Now supports all 8 ensemble model weights (sma, rsi, macd, volatility,
 * bollinger, obv, rs, sr) plus the usual trade execution parameters.
 */

const WEIGHT_KEYS = ['sma', 'rsi', 'macd', 'volatility', 'bollinger', 'obv', 'rs', 'sr']
const MIN_WEIGHT  = 0.03   // no model gets less than 3%
const MAX_WEIGHT  = 0.35   // no model dominates more than 35%

const PARAM_RANGES = {
  entryThreshold:      [0.50, 0.55, 0.58, 0.60, 0.63, 0.65, 0.68, 0.70, 0.75],
  exitThreshold:       [0.20, 0.25, 0.30, 0.35, 0.40],
  stopLossPercent:     [8, 10, 12, 15, 18],
  profitTargetPercent: [10, 12, 15, 18, 20, 25],
  maxHoldDays:         [8, 10, 12, 15, 18],
  riskPerTrade:        [1.5, 2.0, 2.5, 3.0],
}

/**
 * Generate N random weight vectors for the 8-model ensemble.
 * Each vector sums to 1.0, with each weight in [MIN_WEIGHT, MAX_WEIGHT].
 * Always includes the current default as the first entry.
 */
function generateWeightSets(count = 30) {
  const sets = [{ ...DEFAULT_WEIGHTS }]   // default is always tested

  while (sets.length < count) {
    const raw = {}
    let remaining = 1.0
    for (let i = 0; i < WEIGHT_KEYS.length - 1; i++) {
      const k = WEIGHT_KEYS[i]
      const otherCount = WEIGHT_KEYS.length - i - 1
      const maxAllowed = Math.min(MAX_WEIGHT, remaining - MIN_WEIGHT * otherCount)
      const minAllowed = Math.max(MIN_WEIGHT, remaining - MAX_WEIGHT * otherCount)
      if (minAllowed > maxAllowed) { raw[k] = MIN_WEIGHT } else {
        raw[k] = parseFloat((minAllowed + Math.random() * (maxAllowed - minAllowed)).toFixed(3))
      }
      remaining = parseFloat((remaining - raw[k]).toFixed(3))
    }
    raw[WEIGHT_KEYS[WEIGHT_KEYS.length - 1]] = Math.max(MIN_WEIGHT, remaining)

    // Renormalise to exactly 1.0
    const total = Object.values(raw).reduce((a, b) => a + b, 0)
    const ws = {}
    for (const k of WEIGHT_KEYS) ws[k] = parseFloat((raw[k] / total).toFixed(3))
    sets.push(ws)
  }
  return sets
}

/**
 * Generate a set of parameter combinations for grid search.
 * Weight dimension uses random sampling; execution params use grid.
 */
function generateParameterCombinations(maxCombinations = 500) {
  const combos = []
  const weightSets = generateWeightSets(Math.min(30, Math.ceil(maxCombinations / 20)))

  for (const weights of weightSets) {
    for (const entry of PARAM_RANGES.entryThreshold) {
      for (const exit of PARAM_RANGES.exitThreshold) {
        if (exit >= entry) continue
        for (const sl of PARAM_RANGES.stopLossPercent) {
          for (const pt of PARAM_RANGES.profitTargetPercent) {
            for (const hold of PARAM_RANGES.maxHoldDays) {
              for (const risk of PARAM_RANGES.riskPerTrade) {
                combos.push({ weights, entryThreshold: entry, exitThreshold: exit,
                  stopLossPercent: sl, profitTargetPercent: pt, maxHoldDays: hold, riskPerTrade: risk })
              }
            }
          }
        }
      }
    }
  }

  if (combos.length > maxCombinations) {
    combos.sort(() => Math.random() - 0.5)
    return combos.slice(0, maxCombinations)
  }
  return combos
}

/**
 * Run a single backtest with specific parameters.
 * Lightweight version optimized for bulk testing.
 */
function runFastBacktest(historicalData, signalHistory, params) {
  const {
    weights,
    entryThreshold,
    exitThreshold,
    stopLossPercent,
    profitTargetPercent,
    maxHoldDays,
    riskPerTrade,
  } = params

  let capital = 10000
  const initialCapital = 10000
  const trades = []
  let position = null
  let entryIdx = -1

  // Merge provided weights over defaults so old 4-key states still work
  const w = { ...DEFAULT_WEIGHTS, ...weights }

  for (let i = 0; i < signalHistory.length; i++) {
    const currentDay = historicalData[i + 50]
    const rawSignals = signalHistory[i].models

    // Weighted ensemble using all available models (new keys default to 0.5 if absent)
    const signal =
      (rawSignals.sma        ?? 0.5) * w.sma        +
      (rawSignals.rsi        ?? 0.5) * w.rsi        +
      (rawSignals.macd       ?? 0.5) * w.macd       +
      (rawSignals.volatility ?? 0.5) * w.volatility +
      (rawSignals.bollinger  ?? 0.5) * w.bollinger  +
      (rawSignals.obv        ?? 0.5) * w.obv        +
      (rawSignals.rs         ?? 0.5) * w.rs         +
      (rawSignals.sr         ?? 0.5) * w.sr

    if (position) {
      const daysSinceEntry = i - entryIdx
      const entryPrice = position.entryPrice
      const currentPrice = currentDay.close
      const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100

      let exitPrice = null
      let exitReason = null

      if (priceChange <= -stopLossPercent) {
        exitPrice = entryPrice * (1 - stopLossPercent / 100)
        exitReason = 'stop_loss'
      } else if (priceChange >= profitTargetPercent) {
        exitPrice = entryPrice * (1 + profitTargetPercent / 100)
        exitReason = 'profit_target'
      } else if (signal <= exitThreshold) {
        exitPrice = currentPrice
        exitReason = 'signal_exit'
      } else if (daysSinceEntry >= maxHoldDays) {
        exitPrice = currentPrice
        exitReason = 'max_hold'
      }

      if (exitPrice) {
        const pnl = (exitPrice - entryPrice) * position.shares
        capital += pnl
        trades.push({
          pnl,
          pnlPercent: ((exitPrice - entryPrice) / entryPrice) * 100,
          duration: daysSinceEntry,
          exitReason,
          profitable: pnl > 0,
        })
        position = null
        entryIdx = -1
      }
    }

    if (!position && signal >= entryThreshold) {
      const riskAmount = (capital * riskPerTrade) / 100
      const entryPrice = currentDay.close
      const shares = Math.floor(riskAmount / (entryPrice * stopLossPercent / 100) * 100) / 100
      if (shares > 0 && capital > 0) {
        position = { entryPrice: currentDay.close, shares }
        entryIdx = i
      }
    }
  }

  // Close open position
  if (position) {
    const lastPrice = historicalData[historicalData.length - 1].close
    const pnl = (lastPrice - position.entryPrice) * position.shares
    capital += pnl
    trades.push({
      pnl,
      pnlPercent: ((lastPrice - position.entryPrice) / position.entryPrice) * 100,
      duration: signalHistory.length - entryIdx,
      exitReason: 'end_of_data',
      profitable: pnl > 0,
    })
  }

  // Quick metrics
  const wins = trades.filter(t => t.profitable).length
  const totalReturn = capital - initialCapital
  const winRate = trades.length > 0 ? (wins / trades.length) * 100 : 0
  const avgDuration = trades.length > 0
    ? trades.reduce((s, t) => s + t.duration, 0) / trades.length
    : 0

  // Sharpe ratio
  const returns = trades.map(t => t.pnlPercent)
  const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0
  const variance = returns.length > 0
    ? returns.reduce((s, r) => s + (r - avgReturn) ** 2, 0) / returns.length
    : 0
  const sharpe = variance > 0 ? (avgReturn / Math.sqrt(variance)) * Math.sqrt(252) : 0

  // Max drawdown
  let maxDD = 0, peak = initialCapital, equity = initialCapital
  for (const t of trades) {
    equity += t.pnl
    if (equity > peak) peak = equity
    const dd = ((equity - peak) / peak) * 100
    if (dd < maxDD) maxDD = dd
  }

  return {
    params,
    metrics: {
      winRate: parseFloat(winRate.toFixed(1)),
      totalReturn: parseFloat(totalReturn.toFixed(2)),
      totalReturnPercent: parseFloat(((totalReturn / initialCapital) * 100).toFixed(2)),
      totalTrades: trades.length,
      winningTrades: wins,
      losingTrades: trades.length - wins,
      sharpeRatio: parseFloat(sharpe.toFixed(2)),
      maxDrawdown: parseFloat(maxDD.toFixed(2)),
      avgDuration: parseFloat(avgDuration.toFixed(1)),
    },
  }
}

/**
 * Run the full optimization pipeline.
 * Pass 1: Coarse grid search
 * Pass 2: Fine-tune around top results
 */
export function runOptimization(historicalData, options = {}) {
  const {
    maxCombinations = 500,
    topN = 10,
    fineTuneCount = 200,
  } = options

  console.log(`Starting optimization with up to ${maxCombinations} combinations...`)
  const startTime = Date.now()

  // Pre-compute signal history once (expensive part)
  const signalHistory = getSignalHistory(historicalData)

  // --- Pass 1: Coarse grid search ---
  const coarseCombos = generateParameterCombinations(maxCombinations)
  console.log(`Pass 1: Testing ${coarseCombos.length} parameter combinations...`)

  const coarseResults = coarseCombos.map(params =>
    runFastBacktest(historicalData, signalHistory, params)
  )

  // Rank by composite score: 60% win rate + 25% return + 15% Sharpe
  const scored = coarseResults
    .filter(r => r.metrics.totalTrades >= 3) // Need at least 3 trades
    .map(r => ({
      ...r,
      score:
        r.metrics.winRate * 0.60 +
        Math.min(r.metrics.totalReturnPercent, 100) * 0.25 +
        Math.min(r.metrics.sharpeRatio * 10, 30) * 0.15,
    }))
    .sort((a, b) => b.score - a.score)

  const topResults = scored.slice(0, topN)

  // --- Pass 2: Fine-tune around top results ---
  console.log(`Pass 2: Fine-tuning around top ${topN} results...`)
  const fineTuneCombos = []

  for (const result of topResults) {
    const base = result.params
    // Generate small variations around the winner
    const variations = generateFineTuneVariations(base, Math.floor(fineTuneCount / topN))
    fineTuneCombos.push(...variations)
  }

  const fineTuneResults = fineTuneCombos.map(params =>
    runFastBacktest(historicalData, signalHistory, params)
  )

  // Combine and re-rank all results
  const allResults = [...scored, ...fineTuneResults.map(r => ({
    ...r,
    score:
      r.metrics.winRate * 0.60 +
      Math.min(r.metrics.totalReturnPercent, 100) * 0.25 +
      Math.min(r.metrics.sharpeRatio * 10, 30) * 0.15,
  }))]
    .filter(r => r.metrics.totalTrades >= 3)
    .sort((a, b) => b.score - a.score)

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log(`Optimization complete in ${elapsed}s. Tested ${coarseCombos.length + fineTuneCombos.length} combinations.`)

  // Return top 20 results
  const finalTop = allResults.slice(0, 20)

  return {
    totalCombinationsTested: coarseCombos.length + fineTuneCombos.length,
    elapsedSeconds: parseFloat(elapsed),
    topResults: finalTop.map((r, idx) => ({
      rank: idx + 1,
      score: parseFloat(r.score.toFixed(2)),
      params: r.params,
      metrics: r.metrics,
    })),
    bestResult: finalTop[0] ? {
      params: finalTop[0].params,
      metrics: finalTop[0].metrics,
      score: parseFloat(finalTop[0].score.toFixed(2)),
    } : null,
    currentDefaults: {
      weights: { ...DEFAULT_WEIGHTS },
      entryThreshold: 0.65,
      exitThreshold: 0.35,
      stopLossPercent: 15,
      profitTargetPercent: 15,
      maxHoldDays: 15,
      riskPerTrade: 2.0,
    },
  }
}

/**
 * Generate fine-tuning variations around a base parameter set.
 */
function generateFineTuneVariations(base, count) {
  const variations = []
  const baseWeights = { ...DEFAULT_WEIGHTS, ...base.weights }

  for (let i = 0; i < count; i++) {
    const nudge = (val, step) => val + (Math.random() > 0.5 ? 1 : -1) * step * (Math.random() * 0.5 + 0.5)

    // Nudge all 8 weights then renormalise
    const raw = {}
    for (const k of WEIGHT_KEYS) {
      raw[k] = Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, nudge(baseWeights[k], 0.03)))
    }
    const total = Object.values(raw).reduce((a, b) => a + b, 0)
    const newWeights = {}
    for (const k of WEIGHT_KEYS) newWeights[k] = parseFloat((raw[k] / total).toFixed(3))
    // Fix floating-point rounding on last key
    const wSum = Object.values(newWeights).reduce((a, b) => a + b, 0)
    newWeights[WEIGHT_KEYS[WEIGHT_KEYS.length - 1]] =
      parseFloat((newWeights[WEIGHT_KEYS[WEIGHT_KEYS.length - 1]] + (1.0 - wSum)).toFixed(3))

    variations.push({
      weights: newWeights,
      entryThreshold:      Math.max(0.50, Math.min(0.80, parseFloat(nudge(base.entryThreshold, 0.025).toFixed(3)))),
      exitThreshold:       Math.max(0.20, Math.min(0.45, parseFloat(nudge(base.exitThreshold, 0.025).toFixed(3)))),
      stopLossPercent:     Math.max(15, Math.min(45, Math.round(nudge(base.stopLossPercent, 2.5)))),
      profitTargetPercent: Math.max(8,  Math.min(30, Math.round(nudge(base.profitTargetPercent, 1.5)))),
      maxHoldDays:         Math.max(5,  Math.min(20, Math.round(nudge(base.maxHoldDays, 1)))),
      riskPerTrade:        Math.max(1.0, Math.min(4.0, parseFloat(nudge(base.riskPerTrade, 0.25).toFixed(2)))),
    })
  }

  return variations
}

/**
 * Compare optimized parameters vs current defaults.
 */
export function compareWithDefaults(optimizationResult) {
  const best = optimizationResult.bestResult
  const defaults = optimizationResult.currentDefaults

  if (!best) return null

  return {
    improvements: {
      winRate: {
        current: null, // Will be filled by caller
        optimized: best.metrics.winRate,
        change: null,
      },
      totalReturn: {
        current: null,
        optimized: best.metrics.totalReturnPercent,
        change: null,
      },
      sharpeRatio: {
        current: null,
        optimized: best.metrics.sharpeRatio,
        change: null,
      },
    },
    parameterChanges: {
      weights: {
        current: defaults.weights,
        optimized: best.params.weights,
      },
      entryThreshold: {
        current: defaults.entryThreshold,
        optimized: best.params.entryThreshold,
      },
      exitThreshold: {
        current: defaults.exitThreshold,
        optimized: best.params.exitThreshold,
      },
      stopLossPercent: {
        current: defaults.stopLossPercent,
        optimized: best.params.stopLossPercent,
      },
      profitTargetPercent: {
        current: defaults.profitTargetPercent,
        optimized: best.params.profitTargetPercent,
      },
      maxHoldDays: {
        current: defaults.maxHoldDays,
        optimized: best.params.maxHoldDays,
      },
    },
  }
}
