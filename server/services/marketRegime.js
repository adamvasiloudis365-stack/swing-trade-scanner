/**
 * Market Regime Detector
 * Detects overall market condition from SPY and QQQ signals.
 * Refreshes every 30 minutes.
 */

import { getCachedData } from './dataFetcher.js'
import { calculateEnsembleSignal } from './signals.js'

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentRegime = {
  label: 'NEUTRAL',
  score: 0.5,
  spySignal: null,
  qqqSignal: null,
  updatedAt: null,
  description: '',
  trendStreak: null,
}

let regimeInterval = null

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Calculate how many consecutive days SPY has been above (positive streak)
 * or below (negative streak) its 50-day simple moving average.
 * @param {Array<{close: number}>} candles  — most-recent candle last
 * @returns {number}  positive = days above 50d SMA, negative = days below
 */
function calcTrendStreak(candles) {
  if (!candles || candles.length < 50) return 0

  const closes = candles.map((c) => c.close)

  // Build 50-day SMA for each bar
  const sma50 = []
  for (let i = 49; i < closes.length; i++) {
    const slice = closes.slice(i - 49, i + 1)
    sma50.push(slice.reduce((a, b) => a + b, 0) / 50)
  }

  // Walk backwards from the most recent bar to count the streak
  let streak = 0
  const latestClose = closes[closes.length - 1]
  const latestSma = sma50[sma50.length - 1]
  const aboveSma = latestClose > latestSma

  for (let i = sma50.length - 1; i >= 0; i--) {
    const barClose = closes[i + 49] // offset: sma50[i] corresponds to closes[i+49]
    const isAbove = barClose > sma50[i]
    if (isAbove === aboveSma) {
      streak++
    } else {
      break
    }
  }

  return aboveSma ? streak : -streak
}

/**
 * Map an average ensemble score to a regime label.
 * @param {number} avg  0–1
 * @returns {string}
 */
function scoreToLabel(avg) {
  if (avg >= 0.65) return 'STRONG_BULL'
  if (avg >= 0.55) return 'BULL'
  if (avg >= 0.45) return 'NEUTRAL'
  if (avg >= 0.35) return 'BEAR'
  return 'STRONG_BEAR'
}

/**
 * Build a human-readable description from a regime label and streak.
 * @param {string} label
 * @param {number} streak
 * @returns {string}
 */
function buildDescription(label, streak) {
  const absStreak = Math.abs(streak)
  const direction = streak >= 0 ? 'above' : 'below'

  const labelPhrases = {
    STRONG_BULL: 'SPY and QQQ in strong uptrend',
    BULL: 'SPY and QQQ in uptrend',
    NEUTRAL: 'SPY and QQQ in neutral / mixed trend',
    BEAR: 'SPY and QQQ in downtrend',
    STRONG_BEAR: 'SPY and QQQ in strong downtrend',
  }

  const base = labelPhrases[label] || 'Market trend unclear'

  if (absStreak > 0) {
    return `${base} — ${absStreak} day${absStreak !== 1 ? 's' : ''} ${direction} 50-day SMA`
  }

  return base
}

// ---------------------------------------------------------------------------
// Core detection
// ---------------------------------------------------------------------------

/**
 * Fetch SPY and QQQ data, compute ensemble signals, derive regime label.
 */
export async function detectMarketRegime() {
  try {
    const [spyCandles, qqqCandles] = await Promise.all([
      getCachedData('SPY'),
      getCachedData('QQQ'),
    ])

    if (!spyCandles?.length || !qqqCandles?.length) {
      console.warn('[marketRegime] No candle data for SPY or QQQ — skipping update')
      return currentRegime
    }

    const spySignal = calculateEnsembleSignal(spyCandles)
    const qqqSignal = calculateEnsembleSignal(qqqCandles)

    const spyEnsemble = spySignal?.ensemble ?? 0.5
    const qqqEnsemble = qqqSignal?.ensemble ?? 0.5
    const avgScore = (spyEnsemble + qqqEnsemble) / 2

    const label = scoreToLabel(avgScore)
    const trendStreak = calcTrendStreak(spyCandles)
    const description = buildDescription(label, trendStreak)

    currentRegime = {
      label,
      score: parseFloat(avgScore.toFixed(4)),
      spySignal: {
        ensemble: parseFloat(spyEnsemble.toFixed(4)),
        models: spySignal?.models ?? null,
      },
      qqqSignal: {
        ensemble: parseFloat(qqqEnsemble.toFixed(4)),
        models: qqqSignal?.models ?? null,
      },
      updatedAt: new Date().toISOString(),
      description,
      trendStreak,
    }

    console.log(`[marketRegime] Regime updated: ${label} (score=${avgScore.toFixed(3)}, streak=${trendStreak})`)
    return currentRegime
  } catch (err) {
    console.error('[marketRegime] Error detecting market regime:', err.message)
    return currentRegime
  }
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

export function getMarketRegime() {
  return currentRegime
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

const REFRESH_INTERVAL_MS = 30 * 60 * 1000 // 30 minutes

export function startRegimeDetector() {
  if (regimeInterval) return // already running

  // Detect immediately on startup
  detectMarketRegime().catch((err) =>
    console.error('[marketRegime] Initial detection failed:', err.message)
  )

  regimeInterval = setInterval(() => {
    detectMarketRegime().catch((err) =>
      console.error('[marketRegime] Scheduled detection failed:', err.message)
    )
  }, REFRESH_INTERVAL_MS)

  console.log('[marketRegime] Regime detector started (30-min refresh)')
}

export function stopRegimeDetector() {
  if (regimeInterval) {
    clearInterval(regimeInterval)
    regimeInterval = null
    console.log('[marketRegime] Regime detector stopped')
  }
}
