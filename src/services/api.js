const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001'

/**
 * Fetch real-time quotes for a list of tickers
 */
export async function fetchLivePrices(tickers) {
  const response = await fetch(`${BACKEND_URL}/api/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tickers }),
  })
  if (!response.ok) throw new Error('Failed to fetch live prices')
  return response.json()
}

/**
 * Fetch historical OHLCV data for a stock
 */
export async function fetchHistoricalData(ticker, days = 250) {
  try {
    const response = await fetch(
      `${BACKEND_URL}/api/historical/${ticker}?days=${days}`
    )
    if (!response.ok) {
      throw new Error(`Failed to fetch data: ${response.statusText}`)
    }
    const data = await response.json()
    return data.data
  } catch (error) {
    console.error(`Error fetching historical data for ${ticker}:`, error)
    throw error
  }
}

/**
 * Run backtest on a stock with given configuration
 */
export async function runBacktest(ticker, config = {}) {
  try {
    const response = await fetch(`${BACKEND_URL}/api/backtest/${ticker}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        days: config.days || 250,
        entryThreshold: config.entryThreshold || 0.65,
        stopLoss: config.stopLoss || 35, // 35% for options
        profitTarget: config.profitTarget || 15, // 15% target for options
        riskPerTrade: config.riskPerTrade || 2,
      }),
    })

    if (!response.ok) {
      throw new Error(`Backtest failed: ${response.statusText}`)
    }

    const data = await response.json()
    return data
  } catch (error) {
    console.error(`Error running backtest for ${ticker}:`, error)
    throw error
  }
}

/**
 * Get current trading signal for a stock
 */
export async function getSignal(ticker) {
  try {
    const response = await fetch(`${BACKEND_URL}/api/signal/${ticker}`)
    if (!response.ok) {
      throw new Error(`Failed to get signal: ${response.statusText}`)
    }
    return await response.json()
  } catch (error) {
    console.error(`Error getting signal for ${ticker}:`, error)
    throw error
  }
}

/**
 * Run ML optimization for a stock
 */
export async function runOptimization(ticker) {
  const response = await fetch(`${BACKEND_URL}/api/optimize/${ticker}`, { method: 'POST' })
  if (!response.ok) throw new Error(`Optimization failed: ${response.statusText}`)
  return response.json()
}

/**
 * Approve a pending recommendation
 */
export async function approveRecommendation(id) {
  const response = await fetch(`${BACKEND_URL}/api/optimize/approve/${id}`, { method: 'POST' })
  if (!response.ok) throw new Error(`Approve failed: ${response.statusText}`)
  return response.json()
}

/**
 * Reject a pending recommendation
 */
export async function rejectRecommendation(id) {
  const response = await fetch(`${BACKEND_URL}/api/optimize/reject/${id}`, { method: 'POST' })
  if (!response.ok) throw new Error(`Reject failed: ${response.statusText}`)
  return response.json()
}

/**
 * Get current active parameters and learning stats
 */
export async function getParameters() {
  const response = await fetch(`${BACKEND_URL}/api/parameters`)
  if (!response.ok) throw new Error(`Failed to get parameters: ${response.statusText}`)
  return response.json()
}

/**
 * Get optimization history
 */
export async function getOptimizationHistory() {
  const response = await fetch(`${BACKEND_URL}/api/optimize/history`)
  if (!response.ok) throw new Error(`Failed to get history: ${response.statusText}`)
  return response.json()
}

/**
 * Check if backend is running
 */
export async function checkBackendHealth() {
  try {
    const response = await fetch(`${BACKEND_URL}/health`)
    return response.ok
  } catch {
    return false
  }
}

/**
 * Get auto-learner status
 */
export async function getAutoLearnStatus() {
  const response = await fetch(`${BACKEND_URL}/api/autolearn/status`)
  if (!response.ok) throw new Error('Failed to get auto-learn status')
  return response.json()
}

/**
 * Start auto-learner
 */
export async function startAutoLearn() {
  const response = await fetch(`${BACKEND_URL}/api/autolearn/start`, { method: 'POST' })
  if (!response.ok) throw new Error('Failed to start auto-learner')
  return response.json()
}

/**
 * Stop auto-learner
 */
export async function stopAutoLearn() {
  const response = await fetch(`${BACKEND_URL}/api/autolearn/stop`, { method: 'POST' })
  if (!response.ok) throw new Error('Failed to stop auto-learner')
  return response.json()
}

// ── Simulation Team ──────────────────────────────────

export async function getTeamStatus() {
  const r = await fetch(`${BACKEND_URL}/api/team/status`)
  if (!r.ok) throw new Error('Failed to get team status')
  return r.json()
}

export async function getTeamLeader() {
  const r = await fetch(`${BACKEND_URL}/api/team/leader`)
  if (!r.ok) throw new Error('Failed to get team leader')
  return r.json()
}

export async function getRecentTrades(limit = 100) {
  const r = await fetch(`${BACKEND_URL}/api/team/trades?limit=${limit}`)
  if (!r.ok) throw new Error('Failed to get recent trades')
  return r.json()
}

export async function getAuditLog() {
  const r = await fetch(`${BACKEND_URL}/api/team/audit`)
  if (!r.ok) throw new Error('Failed to get audit log')
  return r.json()
}

// ── Research Engine ──────────────────────────────────

export async function getResearchInsights() {
  const r = await fetch(`${BACKEND_URL}/api/research/insights`)
  if (!r.ok) throw new Error('Failed to get research insights')
  return r.json()
}

export async function getResearchStatus() {
  const r = await fetch(`${BACKEND_URL}/api/research/status`)
  if (!r.ok) throw new Error('Failed to get research status')
  return r.json()
}

// ── Barthomuel Risk Manager ──────────────────────────

export async function getBarthomuelStatus() {
  const r = await fetch(`${BACKEND_URL}/api/barthomuel/status`)
  if (!r.ok) throw new Error('Failed to get Barthomuel status')
  return r.json()
}

export async function getBarthomuelReport() {
  const r = await fetch(`${BACKEND_URL}/api/barthomuel/report`)
  if (!r.ok) throw new Error('Failed to get risk report')
  return r.json()
}

export async function acknowledgeAlert(alertId) {
  const r = await fetch(`${BACKEND_URL}/api/barthomuel/acknowledge/${alertId}`, { method: 'POST' })
  if (!r.ok) throw new Error('Failed to acknowledge alert')
  return r.json()
}

// ── Trade Picks Engine ───────────────────────────────

export async function getTradePicks() {
  const r = await fetch(`${BACKEND_URL}/api/picks`)
  if (!r.ok) throw new Error('Failed to get trade picks')
  return r.json()
}

export async function forceRefreshPicks() {
  const r = await fetch(`${BACKEND_URL}/api/picks/refresh`, { method: 'POST' })
  if (!r.ok) throw new Error('Failed to refresh picks')
  return r.json()
}

// ── Market Regime ─────────────────────────────────────────────────────────────
export async function getMarketRegime() {
  const r = await fetch(`${BACKEND_URL}/api/regime`)
  if (!r.ok) return null
  return r.json()
}

// ── Pick Performance Tracker ──────────────────────────────────────────────────
export async function getPickPerformance() {
  const r = await fetch(`${BACKEND_URL}/api/picks/performance`)
  if (!r.ok) throw new Error('Failed to get pick performance')
  return r.json()
}

// ── Alerts ────────────────────────────────────────────────────────────────────
export async function getPickAlerts() {
  const r = await fetch(`${BACKEND_URL}/api/alerts`)
  if (!r.ok) return { alerts: [], unreadCount: 0 }
  return r.json()
}

export async function getPaperTrades() {
  const r = await fetch(`${BACKEND_URL}/api/picks/paper-trades`)
  if (!r.ok) throw new Error('Failed to get paper trades')
  return r.json()
}

export async function acknowledgePickAlert(id) {
  const r = await fetch(`${BACKEND_URL}/api/alerts/acknowledge/${id}`, { method: 'POST' })
  if (!r.ok) throw new Error('Failed to acknowledge alert')
  return r.json()
}

// ── Risk Manager / Circuit Breaker ────────────────────────────────────────────
export async function getRiskStatus() {
  const r = await fetch(`${BACKEND_URL}/api/risk/status`)
  if (!r.ok) return null
  return r.json()
}
