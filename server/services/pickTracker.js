/**
 * Pick Tracker
 * Paper-trades every pick from the moment it's generated.
 * Persists state to server/cache/pick-tracker.json.
 */

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STATE_FILE = path.resolve(__dirname, '../../server/cache/pick-tracker.json')

// ---------------------------------------------------------------------------
// In-memory state
// ---------------------------------------------------------------------------

/**
 * @type {Map<string, TrackedPick>}
 * Key: pick id (ticker + timestamp)
 */
let trackedPicks = new Map()

/** Resolved retention period — prune resolved picks older than 7 days */
const RESOLVED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

/** Expiry: picks that are still PENDING after 10 days are marked EXPIRED */
const MAX_PENDING_DAYS = 10

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8')
      const arr = JSON.parse(raw)
      if (Array.isArray(arr)) {
        trackedPicks = new Map(arr.map((p) => [p.id, p]))
        console.log(`[pickTracker] Loaded ${trackedPicks.size} tracked picks from disk`)
      }
    }
  } catch (err) {
    console.warn('[pickTracker] Could not load state from disk:', err.message)
    trackedPicks = new Map()
  }
}

function saveState() {
  try {
    const dir = path.dirname(STATE_FILE)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    const arr = Array.from(trackedPicks.values())
    fs.writeFileSync(STATE_FILE, JSON.stringify(arr, null, 2), 'utf8')
  } catch (err) {
    console.warn('[pickTracker] Could not save state to disk:', err.message)
  }
}

// Load immediately on module import
loadState()

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a stable ID for a pick: ticker + date string.
 * Two picks for the same ticker on the same day share an ID, preventing duplicates.
 * @param {string} ticker
 * @returns {string}
 */
function buildPickId(ticker) {
  const today = new Date().toISOString().slice(0, 10)
  return `${ticker.toUpperCase()}_${today}`
}

/**
 * Calculate the number of whole calendar days between two ISO date strings.
 * @param {string} isoStart
 * @param {string} isoEnd
 * @returns {number}
 */
function daysBetween(isoStart, isoEnd) {
  const a = new Date(isoStart)
  const b = new Date(isoEnd)
  return Math.round(Math.abs(b - a) / (1000 * 60 * 60 * 24))
}

/**
 * Prune resolved picks that are older than RESOLVED_RETENTION_MS.
 */
function pruneOldResolved() {
  const cutoff = Date.now() - RESOLVED_RETENTION_MS
  for (const [id, pick] of trackedPicks.entries()) {
    if (
      pick.outcome !== null &&
      pick.outcome !== 'PENDING' &&
      pick.resolvedAt &&
      new Date(pick.resolvedAt).getTime() < cutoff
    ) {
      trackedPicks.delete(id)
    }
  }
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Add new picks to the tracker if they are not already tracked.
 * Prunes old resolved picks as a side-effect.
 *
 * @param {Array<{
 *   ticker: string, direction: string, entryPrice: number,
 *   stopLoss: number, target1: number, target2: number,
 *   confidence: number, validationStatus: string,
 *   convictionLabel: string, convictionScore: number
 * }>} picks
 */
export function trackNewPicks(picks) {
  if (!picks?.length) return

  pruneOldResolved()

  let added = 0
  for (const pick of picks) {
    if (!pick.ticker) continue

    // Quality filter: only track MODERATE or higher conviction picks
    // LOW (35-54) and WEAK (<35) are too uncertain to paper trade
    if (pick.conviction?.convictionScore < 55) continue

    const id = buildPickId(pick.ticker)

    // Don't re-add if already tracking this ticker today
    if (trackedPicks.has(id)) continue

    /** @type {TrackedPick} */
    const tracked = {
      id,
      ticker: pick.ticker,
      direction: pick.direction,
      entryPrice: pick.entryPrice,
      stopLoss: pick.stopLoss,
      target1: pick.target1,
      target2: pick.target2 || null,
      confidence: pick.confidence ?? null,
      validationStatus: pick.validationStatus ?? null,
      convictionLabel: pick.convictionLabel ?? null,
      convictionScore: pick.convictionScore ?? null,
      signal: pick.signal ?? null,
      models: pick.models ?? null,   // store signal model values for feedback loop
      ivRank: pick.ivRank ?? null,
      adx: pick.adx ?? null,
      trackedAt: new Date().toISOString(),
      resolvedAt: null,
      outcome: 'PENDING',
      exitPrice: null,
      pnlPct: null,
      daysHeld: null,
    }

    trackedPicks.set(id, tracked)
    added++
  }

  if (added > 0) {
    saveState()
    console.log(`[pickTracker] Added ${added} new pick(s) to tracker`)
  }
}

/**
 * Update outcomes for all PENDING picks based on current prices.
 *
 * @param {Map<string, number>|Record<string, number>} currentPricesMap
 *   Map/object of ticker -> current price
 */
export function updateOutcomes(currentPricesMap) {
  const priceMap =
    currentPricesMap instanceof Map
      ? currentPricesMap
      : new Map(Object.entries(currentPricesMap || {}))

  let updated = 0
  let liveUpdated = 0
  const now = new Date()

  for (const [id, pick] of trackedPicks.entries()) {
    if (pick.outcome !== 'PENDING') continue

    const currentPrice = priceMap.get(pick.ticker) ?? priceMap.get(pick.ticker?.toUpperCase())

    if (!currentPrice && !pick.entryPrice) continue

    const price = currentPrice || pick.entryPrice
    const daysHeld = daysBetween(pick.trackedAt, now.toISOString())

    // Check expiry first
    if (daysHeld >= MAX_PENDING_DAYS) {
      trackedPicks.set(id, {
        ...pick,
        outcome: 'EXPIRED',
        resolvedAt: now.toISOString(),
        exitPrice: parseFloat(price.toFixed(2)),
        pnlPct: _calcPnlPct(pick.direction, pick.entryPrice, price),
        optionPnlPct: _calcOptionPnlPct(pick.direction, pick.entryPrice, price, daysHeld),
        currentPrice: null,
        daysHeld,
      })
      updated++
      continue
    }

    if (!currentPrice) continue // can't evaluate without a live price

    // Always stamp live current price and unrealized P&L on PENDING picks
    const stockPnlPct = _calcPnlPct(pick.direction, pick.entryPrice, currentPrice)
    const optionPnlPct = _calcOptionPnlPct(pick.direction, pick.entryPrice, currentPrice, daysHeld)

    // Check if target1 hit
    const targetHit =
      pick.direction === 'CALL'
        ? price >= pick.target1
        : price <= pick.target1

    // Check if stop hit
    const stopHit =
      pick.direction === 'CALL'
        ? price <= pick.stopLoss
        : price >= pick.stopLoss

    if (targetHit) {
      trackedPicks.set(id, {
        ...pick,
        outcome: 'TARGET_HIT',
        resolvedAt: now.toISOString(),
        exitPrice: parseFloat(price.toFixed(2)),
        pnlPct: _calcPnlPct(pick.direction, pick.entryPrice, price),
        optionPnlPct: _calcOptionPnlPct(pick.direction, pick.entryPrice, price, daysHeld),
        currentPrice: null,
        daysHeld,
      })
      updated++
    } else if (stopHit) {
      const stopExitPrice = parseFloat(pick.stopLoss.toFixed(2))
      trackedPicks.set(id, {
        ...pick,
        outcome: 'STOP_HIT',
        resolvedAt: now.toISOString(),
        exitPrice: stopExitPrice,
        pnlPct: _calcPnlPct(pick.direction, pick.entryPrice, stopExitPrice),
        optionPnlPct: _calcOptionPnlPct(pick.direction, pick.entryPrice, stopExitPrice, daysHeld),
        currentPrice: null,
        daysHeld,
      })
      updated++
    } else {
      // Still open — stamp live price + unrealized P&L
      trackedPicks.set(id, {
        ...pick,
        currentPrice: parseFloat(currentPrice.toFixed(2)),
        pnlPct: stockPnlPct,
        optionPnlPct,
        priceUpdatedAt: now.toISOString(),
        daysHeld,
      })
      liveUpdated++
    }
  }

  if (updated > 0) {
    saveState()
    console.log(`[pickTracker] Resolved ${updated} pick(s)`)
  } else if (liveUpdated > 0) {
    saveState()
  }
}

/**
 * Return aggregate performance statistics.
 *
 * @returns {{
 *   totalTracked: number, resolved: number, pending: number,
 *   winRate: number, wins: number, losses: number, expired: number,
 *   avgWinPct: number, avgLossPct: number, avgDaysHeld: number,
 *   recentOutcomes: TrackedPick[]
 * }}
 */
/**
 * Return all tracked picks (pending + resolved), newest first.
 */
export function getTrackedPicks() {
  return Array.from(trackedPicks.values())
    .sort((a, b) => new Date(b.trackedAt) - new Date(a.trackedAt))
}

export function getPickPerformance() {
  const all = Array.from(trackedPicks.values())

  const resolved = all.filter((p) => p.outcome !== 'PENDING')
  const pending = all.filter((p) => p.outcome === 'PENDING')

  const wins = resolved.filter((p) => p.outcome === 'TARGET_HIT')
  const losses = resolved.filter((p) => p.outcome === 'STOP_HIT')
  const expired = resolved.filter((p) => p.outcome === 'EXPIRED')

  const decidedCount = wins.length + losses.length
  const winRate =
    decidedCount > 0 ? parseFloat(((wins.length / decidedCount) * 100).toFixed(1)) : 0

  const avgWinPct =
    wins.length > 0
      ? parseFloat(
          (wins.reduce((sum, p) => sum + (p.pnlPct || 0), 0) / wins.length).toFixed(2)
        )
      : 0

  const avgLossPct =
    losses.length > 0
      ? parseFloat(
          (losses.reduce((sum, p) => sum + (p.pnlPct || 0), 0) / losses.length).toFixed(2)
        )
      : 0

  const heldPicks = resolved.filter((p) => p.daysHeld != null)
  const avgDaysHeld =
    heldPicks.length > 0
      ? parseFloat(
          (heldPicks.reduce((sum, p) => sum + p.daysHeld, 0) / heldPicks.length).toFixed(1)
        )
      : 0

  // Most recent 20 resolved picks
  const recentOutcomes = resolved
    .filter((p) => p.resolvedAt)
    .sort((a, b) => new Date(b.resolvedAt) - new Date(a.resolvedAt))
    .slice(0, 20)

  return {
    totalTracked: all.length,
    resolved: resolved.length,
    pending: pending.length,
    winRate,
    wins: wins.length,
    losses: losses.length,
    expired: expired.length,
    avgWinPct,
    avgLossPct,
    avgDaysHeld,
    recentOutcomes,
  }
}

/**
 * Signal Feedback Loop
 * Analyses resolved picks to learn which signal profiles (ensemble value,
 * individual model values) have historically produced wins vs losses.
 * tradePicker uses this to give a small boost to picks that match winning profiles.
 *
 * @returns {{
 *   sampleSize: number,
 *   callProfile: { avgSignal: number, winRate: number, count: number } | null,
 *   putProfile:  { avgSignal: number, winRate: number, count: number } | null,
 *   modelCorrelations: Record<string, number>,   // per-model Pearson-ish win correlation
 * }}
 */
export function getSignalFeedback() {
  const resolved = Array.from(trackedPicks.values())
    .filter(p => p.outcome === 'TARGET_HIT' || p.outcome === 'STOP_HIT')

  if (resolved.length < 3) {
    return { sampleSize: 0, callProfile: null, putProfile: null, modelCorrelations: {} }
  }

  const toProfile = (picks) => {
    if (!picks.length) return null
    const wins   = picks.filter(p => p.outcome === 'TARGET_HIT')
    const avgSig = picks.reduce((s, p) => s + (p.signal ?? 0.5), 0) / picks.length
    return {
      avgSignal: parseFloat(avgSig.toFixed(3)),
      winRate:   parseFloat((wins.length / picks.length * 100).toFixed(1)),
      count:     picks.length,
    }
  }

  const calls = resolved.filter(p => p.direction === 'CALL')
  const puts  = resolved.filter(p => p.direction === 'PUT')

  // Per-model win correlation: avg model value for wins vs losses
  const modelKeys = ['sma', 'rsi', 'macd', 'volatility', 'bollinger', 'obv', 'rs', 'sr']
  const modelCorrelations = {}
  for (const key of modelKeys) {
    const withData = resolved.filter(p => p.models && p.models[key] != null)
    if (withData.length < 5) continue
    const wins   = withData.filter(p => p.outcome === 'TARGET_HIT')
    const losses = withData.filter(p => p.outcome === 'STOP_HIT')
    const avgWin = wins.length   > 0 ? wins.reduce((s, p)   => s + p.models[key], 0) / wins.length   : null
    const avgLos = losses.length > 0 ? losses.reduce((s, p) => s + p.models[key], 0) / losses.length : null
    if (avgWin !== null && avgLos !== null) {
      // Positive = higher value wins more; negative = lower value wins more
      modelCorrelations[key] = parseFloat((avgWin - avgLos).toFixed(3))
    }
  }

  return {
    sampleSize:         resolved.length,
    callProfile:        toProfile(calls),
    putProfile:         toProfile(puts),
    modelCorrelations,
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Calculate P&L percentage for a pick given entry and exit prices.
 * For CALL picks: positive when price went up.
 * For PUT picks: positive when price went down.
 * @param {string} direction
 * @param {number} entryPrice
 * @param {number} exitPrice
 * @returns {number}
 */
function _calcPnlPct(direction, entryPrice, exitPrice) {
  if (!entryPrice || entryPrice === 0) return 0
  const raw = ((exitPrice - entryPrice) / entryPrice) * 100
  const directed = direction === 'PUT' ? -raw : raw
  return parseFloat(directed.toFixed(2))
}

/**
 * Estimate option contract P&L% using 0.65-delta leverage model.
 * Same formula as backtest.js — delta * stockPrice / premium, capped at 12x.
 * Uses a simplified IV estimate of 35% annualized for the premium estimate.
 */
function _calcOptionPnlPct(direction, entryPrice, currentPrice, daysHeld = 0) {
  if (!entryPrice || entryPrice === 0) return 0
  const stockPnlPct = _calcPnlPct(direction, entryPrice, currentPrice)

  // Estimate premium: S × IV × sqrt(T) × 0.4 × 0.85 + small intrinsic
  const iv = 0.35
  const dte = 60
  const sqrtT = Math.sqrt(dte / 252)
  const timeValue = entryPrice * iv * sqrtT * 0.4 * 0.85
  const moneyness = Math.exp(-0.385 * iv * sqrtT)
  const intrinsic = Math.max(0, entryPrice * (1 - moneyness))
  const premium = Math.max(1, timeValue + intrinsic)

  const delta = 0.65
  const rawLeverage = (delta * entryPrice) / premium
  const leverage = Math.min(12, rawLeverage)

  let optionPnl = stockPnlPct * leverage

  // Theta: ~50% of premium decays over 60 DTE
  if (daysHeld > 0) {
    optionPnl -= (daysHeld / dte) * 50
  }

  return parseFloat(Math.min(250, Math.max(-92, optionPnl)).toFixed(1))
}

/**
 * @typedef {{
 *   id: string,
 *   ticker: string,
 *   direction: string,
 *   entryPrice: number,
 *   stopLoss: number,
 *   target1: number,
 *   target2: number|null,
 *   confidence: number|null,
 *   validationStatus: string|null,
 *   convictionLabel: string|null,
 *   convictionScore: number|null,
 *   trackedAt: string,
 *   resolvedAt: string|null,
 *   outcome: 'PENDING'|'TARGET_HIT'|'STOP_HIT'|'EXPIRED'|null,
 *   exitPrice: number|null,
 *   pnlPct: number|null,
 *   daysHeld: number|null,
 * }} TrackedPick
 */
