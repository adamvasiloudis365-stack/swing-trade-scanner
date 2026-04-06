/**
 * Risk Manager
 * Circuit breaker: monitors paper-trade outcomes and suspends new picks
 * after consecutive stop-outs — protecting capital during adverse regimes.
 *
 * Rules:
 *   • 3+ consecutive STOP_HIT outcomes  → circuit breaker ACTIVE (24-hour cooldown)
 *   • After 24 hours, circuit breaker resets automatically
 *   • Recent win rate < 30% over last 10 resolved trades → WARNING (not a full pause)
 */

import { getTrackedPicks } from './pickTracker.js'

// ─── Config ───────────────────────────────────────────────────────────────────

const CONSECUTIVE_LOSS_THRESHOLD = 3
const COOLDOWN_MS                = 24 * 60 * 60 * 1000   // 24 hours
const RECENT_SAMPLE_SIZE         = 10

// ─── State ────────────────────────────────────────────────────────────────────

let triggeredAt = null   // timestamp when circuit breaker last fired

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getResolvedSorted() {
  return getTrackedPicks()
    .filter(p => p.outcome !== 'PENDING' && p.outcome !== 'EXPIRED' && p.resolvedAt)
    .sort((a, b) => new Date(b.resolvedAt) - new Date(a.resolvedAt))
}

// ─── Exports ─────────────────────────────────────────────────────────────────

/**
 * Full circuit-breaker status object.
 *
 * @returns {{
 *   active: boolean,
 *   reason: string|null,
 *   consecutiveLosses: number,
 *   recentWinRate: number|null,
 *   recentResolved: number,
 *   warning: boolean,
 *   triggeredAt: string|null,
 *   resumesAt: string|null,
 * }}
 */
export function getCircuitBreakerStatus() {
  const resolved = getResolvedSorted()

  // Count consecutive STOP_HIT from most recent
  let consecutive = 0
  for (const pick of resolved) {
    if (pick.outcome === 'STOP_HIT') consecutive++
    else break
  }

  // Recent win rate
  const sample      = resolved.slice(0, RECENT_SAMPLE_SIZE)
  const wins        = sample.filter(p => p.outcome === 'TARGET_HIT').length
  const recentWinRate = sample.length >= 3
    ? parseFloat(((wins / sample.length) * 100).toFixed(1))
    : null

  const warning = recentWinRate !== null && recentWinRate < 30

  // If threshold hit and no timer set yet, arm it
  if (consecutive >= CONSECUTIVE_LOSS_THRESHOLD && triggeredAt === null) {
    triggeredAt = Date.now()
    console.warn(`[riskManager] ⛔ Circuit breaker TRIGGERED — ${consecutive} consecutive stop-outs`)
  }

  // Check if cooldown has elapsed
  if (triggeredAt !== null) {
    const elapsed = Date.now() - triggeredAt
    if (elapsed >= COOLDOWN_MS) {
      console.log('[riskManager] ✅ Circuit breaker cooldown elapsed — trading resumed')
      triggeredAt = null
    }
  }

  const active      = triggeredAt !== null
  const resumesAt   = active
    ? new Date(triggeredAt + COOLDOWN_MS).toISOString()
    : null

  return {
    active,
    reason: active
      ? `${consecutive} consecutive stop-outs — 24-hour cooldown active`
      : null,
    consecutiveLosses: consecutive,
    recentWinRate,
    recentResolved:    sample.length,
    warning,
    triggeredAt:  triggeredAt ? new Date(triggeredAt).toISOString() : null,
    resumesAt,
  }
}

/**
 * Quick check — returns true if picks should be suppressed.
 */
export function isCircuitBreakerActive() {
  return getCircuitBreakerStatus().active
}
