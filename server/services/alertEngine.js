/**
 * Alert Engine
 * Monitors pick scans and market state, generates actionable alerts.
 *
 * Alert types:
 *   NEW_HIGH_CONVICTION  — A new HIGH conviction + VERIFIED pick appeared
 *   REGIME_CHANGE        — Market regime label changed (e.g. BULL -> BEAR)
 *   SECTOR_THEME         — 3+ aligned picks in one sector appeared for the first time this session
 *   PICK_RESOLVED        — A tracked pick hit its target or stop (injected externally)
 */

import { randomUUID } from 'crypto'

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/** @type {Alert[]} */
let alerts = []

/** Tickers we've already fired a NEW_HIGH_CONVICTION alert for this session */
let previousPickTickers = new Set()

/** The regime label from the last scan */
let previousRegime = null

/** Sector+direction combos we've already fired a SECTOR_THEME for this session */
let previousSectorThemes = new Set()

const MAX_ALERTS = 50

// ---------------------------------------------------------------------------
// Alert factory
// ---------------------------------------------------------------------------

/**
 * @param {{
 *   type: string, title: string, body: string,
 *   ticker?: string, severity?: 'info'|'warning'|'critical'
 * }} params
 * @returns {Alert}
 */
function createAlert({ type, title, body, ticker = null, severity = 'info' }) {
  return {
    id: randomUUID(),
    type,
    title,
    body,
    ticker,
    severity,
    createdAt: new Date().toISOString(),
    acknowledged: false,
  }
}

/**
 * Add an alert, deduplicating by title and preventing overflow.
 * @param {Alert} alert
 */
function addAlert(alert) {
  // Deduplicate: skip if an unacknowledged alert with the same title already exists
  const duplicate = alerts.find(
    (a) => !a.acknowledged && a.title === alert.title && a.type === alert.type
  )
  if (duplicate) return

  alerts.unshift(alert) // newest first

  // Trim to max
  if (alerts.length > MAX_ALERTS) {
    alerts = alerts.slice(0, MAX_ALERTS)
  }
}

// ---------------------------------------------------------------------------
// Main check
// ---------------------------------------------------------------------------

/**
 * Compare the latest scan results against the previous state and generate alerts.
 *
 * @param {Array<{ticker: string, direction: string, convictionLabel: string, validationStatus: string}>} picks
 * @param {{label: string, score: number, description: string}} regime
 * @param {{rotationThemes: Array<{sector: string, direction: string, count: number}>}} sectorAnalysis
 */
export function checkForAlerts(picks, regime, sectorAnalysis) {
  // --- NEW_HIGH_CONVICTION ---
  if (Array.isArray(picks)) {
    for (const pick of picks) {
      const isHighConviction =
        pick.convictionLabel === 'HIGH' ||
        pick.convictionLabel === 'VERY_HIGH' ||
        pick.convictionLabel === 'EXTREME'

      const isVerified =
        pick.validationStatus === 'VERIFIED' ||
        pick.validationStatus === 'STRONG_VERIFIED'

      if (isHighConviction && isVerified && !previousPickTickers.has(pick.ticker)) {
        addAlert(
          createAlert({
            type: 'NEW_HIGH_CONVICTION',
            title: `New High Conviction Pick: ${pick.ticker}`,
            body: `${pick.ticker} ${pick.direction} — ${pick.convictionLabel} conviction, status: ${pick.validationStatus}`,
            ticker: pick.ticker,
            severity: 'critical',
          })
        )
        previousPickTickers.add(pick.ticker)
      }
    }
  }

  // --- REGIME_CHANGE ---
  if (regime?.label && previousRegime !== null && previousRegime !== regime.label) {
    const severity =
      regime.label === 'STRONG_BEAR' || regime.label === 'BEAR' ? 'warning' : 'info'

    addAlert(
      createAlert({
        type: 'REGIME_CHANGE',
        title: `Market Regime Changed: ${previousRegime} → ${regime.label}`,
        body: regime.description || `Market shifted from ${previousRegime} to ${regime.label}`,
        ticker: null,
        severity,
      })
    )
  }

  if (regime?.label) {
    previousRegime = regime.label
  }

  // --- SECTOR_THEME ---
  const themes = sectorAnalysis?.rotationThemes || []
  for (const theme of themes) {
    const key = `${theme.sector}:${theme.direction}`
    if (!previousSectorThemes.has(key)) {
      addAlert(
        createAlert({
          type: 'SECTOR_THEME',
          title: `Sector Theme: ${theme.sector} ${theme.direction}`,
          body: `${theme.count} picks aligned ${theme.direction} in ${theme.sector} — potential rotation signal`,
          ticker: null,
          severity: 'info',
        })
      )
      previousSectorThemes.add(key)
    }
  }
}

// ---------------------------------------------------------------------------
// External alert injection (for pick resolved events from pickTracker)
// ---------------------------------------------------------------------------

/**
 * Inject a PICK_RESOLVED alert when a pick hits target or stop.
 * Called externally by pickTracker or the main scan loop.
 *
 * @param {{
 *   ticker: string,
 *   outcome: 'TARGET_HIT'|'STOP_HIT'|'EXPIRED',
 *   exitPrice: number,
 *   pnlPct: number,
 *   direction: string
 * }} resolvedPick
 */
export function addPickResolvedAlert(resolvedPick) {
  if (!resolvedPick?.ticker || !resolvedPick?.outcome) return

  const { ticker, outcome, exitPrice, pnlPct, direction } = resolvedPick

  const outcomeLabel = {
    TARGET_HIT: 'Target Hit',
    STOP_HIT: 'Stop Hit',
    EXPIRED: 'Expired',
  }[outcome] || outcome

  const pnlStr = pnlPct != null ? ` (${pnlPct >= 0 ? '+' : ''}${pnlPct}%)` : ''
  const severity = outcome === 'TARGET_HIT' ? 'info' : outcome === 'STOP_HIT' ? 'warning' : 'info'

  addAlert(
    createAlert({
      type: 'PICK_RESOLVED',
      title: `${ticker} ${outcomeLabel}${pnlStr}`,
      body: `${ticker} ${direction} exited at $${exitPrice}${pnlStr} — ${outcomeLabel}`,
      ticker,
      severity,
    })
  )
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

/**
 * Acknowledge an alert by ID.
 * @param {string} id
 */
export function acknowledgeAlert(id) {
  const alert = alerts.find((a) => a.id === id)
  if (alert) {
    alert.acknowledged = true
  }
}

/**
 * Acknowledge all alerts at once.
 */
export function acknowledgeAllAlerts() {
  for (const alert of alerts) {
    alert.acknowledged = true
  }
}

/**
 * Return all alerts and the unread count.
 * @returns {{ alerts: Alert[], unreadCount: number }}
 */
export function getAlerts() {
  const unreadCount = alerts.filter((a) => !a.acknowledged).length
  return { alerts, unreadCount }
}

/**
 * Return the number of unacknowledged alerts (for badge display).
 * @returns {number}
 */
export function getUnreadCount() {
  return alerts.filter((a) => !a.acknowledged).length
}

// ---------------------------------------------------------------------------
// Session reset (useful for testing or server restart)
// ---------------------------------------------------------------------------

/**
 * Reset session state without clearing the alert list.
 * Call this when the server restarts mid-session.
 */
export function resetSessionState() {
  previousPickTickers = new Set()
  previousRegime = null
  previousSectorThemes = new Set()
}

/**
 * @typedef {{
 *   id: string,
 *   type: 'NEW_HIGH_CONVICTION'|'REGIME_CHANGE'|'SECTOR_THEME'|'PICK_RESOLVED',
 *   title: string,
 *   body: string,
 *   ticker: string|null,
 *   severity: 'info'|'warning'|'critical',
 *   createdAt: string,
 *   acknowledged: boolean,
 * }} Alert
 */
