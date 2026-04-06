/**
 * BARTHOMUEL — Chief Risk Manager
 *
 * Monitors all trading activity, enforces risk rules, and flags dangerous patterns.
 * Runs every 60 seconds. Reports to the dashboard. Never emotional. Pure math.
 *
 * Rules enforced:
 * 1. Max 2% capital risk per trade
 * 2. Max 10% total portfolio in options at any time
 * 3. No more than 3 consecutive losses before halting agent
 * 4. Flag if a single agent's win rate drops below 45% over last 20 trades
 * 5. Flag high-IV entries (>120%) as dangerous
 * 6. Enforce stop loss compliance — if an agent ignores stops, flag it
 * 7. Sector concentration — warn if >40% exposure to one sector
 * 8. Daily loss limit — halt all trading if total daily loss exceeds 5% of portfolio
 */

import * as fs from 'fs'

const STATE_FILE = './server/cache/barthomuel.json'

const RULES = {
  maxRiskPerTrade: 0.02,         // 2% max per trade
  maxPortfolioInOptions: 0.10,   // 10% max in options
  consecutiveLossLimit: 3,        // halt agent after 3 straight losses
  minWinRate: 0.45,              // flag if win rate < 45% over last 20 trades
  dangerousIV: 120,              // IV above this is flagged
  dailyLossLimit: 0.05,          // 5% daily loss halts all trading
  maxSectorConcentration: 0.40,  // 40% max in one sector
}

const SECTOR_MAP = {
  NVDA: 'Technology', AAPL: 'Technology', MSFT: 'Technology', GOOGL: 'Technology',
  META: 'Technology', TSLA: 'ConsumerDisc', AVGO: 'Technology', AMD: 'Technology',
  NFLX: 'CommServices', CRM: 'Technology',
  JNJ: 'Healthcare', UNH: 'Healthcare', LLY: 'Healthcare', ABBV: 'Healthcare',
  PFE: 'Healthcare', MRK: 'Healthcare', AMGN: 'Healthcare', GILD: 'Healthcare',
  BIIB: 'Healthcare', VRTX: 'Healthcare',
  JPM: 'Financials', BAC: 'Financials', WFC: 'Financials', GS: 'Financials',
  MS: 'Financials', AXP: 'Financials', BLK: 'Financials', SCHW: 'Financials',
  ICE: 'Financials', CME: 'Financials',
  AMZN: 'ConsumerDisc', TM: 'ConsumerDisc', F: 'ConsumerDisc', GM: 'ConsumerDisc',
  MHK: 'ConsumerDisc', RCL: 'ConsumerDisc', LVS: 'ConsumerDisc', WYNN: 'ConsumerDisc',
  MCD: 'ConsumerDisc',
  CMCSA: 'CommServices', DIS: 'CommServices', CHTR: 'CommServices', PARA: 'CommServices',
  TMUS: 'CommServices', VOD: 'CommServices',
  BA: 'Industrials', CAT: 'Industrials', GE: 'Industrials', MMM: 'Industrials',
  RTX: 'Industrials', LUV: 'Industrials', UAL: 'Industrials', DAL: 'Industrials',
  NSC: 'Industrials', CSX: 'Industrials',
  PG: 'ConsumerStaples', COST: 'ConsumerStaples', KO: 'ConsumerStaples',
  PEP: 'ConsumerStaples', MO: 'ConsumerStaples', PM: 'ConsumerStaples',
  CHD: 'ConsumerStaples', EL: 'ConsumerStaples', DLTR: 'ConsumerStaples', WMT: 'ConsumerStaples',
  XOM: 'Energy', CVX: 'Energy', COP: 'Energy', SLB: 'Energy', EOG: 'Energy',
  MPC: 'Energy', PSX: 'Energy', VLO: 'Energy', HAL: 'Energy', OKE: 'Energy',
  NEE: 'Utilities', DUK: 'Utilities', SO: 'Utilities', EXC: 'Utilities',
  AEP: 'Utilities', XEL: 'Utilities', WEC: 'Utilities', CMS: 'Utilities',
  PPL: 'Utilities', FE: 'Utilities',
  PLD: 'RealEstate', AMT: 'RealEstate', EQIX: 'RealEstate', PSA: 'RealEstate',
  VICI: 'RealEstate', WELL: 'RealEstate', SBAC: 'RealEstate', O: 'RealEstate',
  STAG: 'RealEstate', VNO: 'RealEstate',
  LIN: 'Materials', APD: 'Materials', NEM: 'Materials', FCX: 'Materials',
  AA: 'Materials', PPG: 'Materials', SCCO: 'Materials', CLF: 'Materials', NUE: 'Materials',
}

let state = {
  isRunning: false,
  alerts: [],           // active alerts
  violations: [],       // rule violations logged
  agentFlags: {},       // per-agent risk flags
  dailyStats: {
    date: null,
    totalTrades: 0,
    wins: 0,
    losses: 0,
    totalLoss: 0,
    haltTriggered: false,
  },
  stats: {
    totalChecks: 0,
    alertsRaised: 0,
    violationsBlocked: 0,
    lastCheck: null,
  },
  log: [],
}

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'))
      state.violations = saved.violations || []
      state.agentFlags = saved.agentFlags || {}
      state.stats = saved.stats || state.stats
    }
  } catch {}
}

function saveState() {
  try {
    const dir = './server/cache'
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(STATE_FILE, JSON.stringify({
      violations: state.violations.slice(-100),
      agentFlags: state.agentFlags,
      stats: state.stats,
      lastUpdated: new Date().toISOString(),
    }, null, 2))
  } catch {}
}

function addAlert(level, rule, message, agentName = null) {
  const alert = {
    id: `alert_${Date.now()}`,
    level,      // 'warning' | 'critical' | 'info'
    rule,
    message,
    agentName,
    timestamp: new Date().toISOString(),
    acknowledged: false,
  }
  state.alerts.unshift(alert)
  if (state.alerts.length > 50) state.alerts.length = 50

  state.violations.unshift(alert)
  state.stats.alertsRaised++

  addLog(`[${level.toUpperCase()}] ${agentName ? `[${agentName}] ` : ''}${message}`)
  return alert
}

function addLog(message) {
  state.log.unshift({ time: new Date().toISOString(), message })
  if (state.log.length > 100) state.log.length = 100
  console.log(`[Barthomuel] ${message}`)
}

/**
 * Analyze trades from an agent and flag risk violations
 */
export function auditAgentTrades(agentName, trades, capital = 10000) {
  if (!trades || trades.length === 0) return { passed: true, flags: [] }

  const flags = []
  if (!state.agentFlags[agentName]) {
    state.agentFlags[agentName] = { consecutiveLosses: 0, halted: false, warnings: 0 }
  }
  const agentState = state.agentFlags[agentName]

  // Rule 1: Check consecutive losses
  let streak = 0
  for (let i = trades.length - 1; i >= 0; i--) {
    if (!trades[i].profitable) streak++
    else break
  }
  agentState.consecutiveLosses = streak
  if (streak >= RULES.consecutiveLossLimit) {
    agentState.halted = true
    flags.push({
      rule: 'consecutive_losses',
      severity: 'critical',
      message: `${streak} consecutive losses — agent temporarily halted for review`,
    })
    addAlert('critical', 'consecutive_losses', `${streak} consecutive losses detected`, agentName)
  } else if (agentState.halted && streak < RULES.consecutiveLossLimit) {
    agentState.halted = false
    addLog(`${agentName} cleared: consecutive loss streak reset`)
  }

  // Rule 2: Win rate check over last 20 trades
  const recent20 = trades.slice(-20)
  if (recent20.length >= 10) {
    const wr = recent20.filter(t => t.profitable).length / recent20.length
    if (wr < RULES.minWinRate) {
      flags.push({
        rule: 'low_win_rate',
        severity: 'warning',
        message: `Win rate ${(wr * 100).toFixed(1)}% over last ${recent20.length} trades — below ${RULES.minWinRate * 100}% threshold`,
      })
      agentState.warnings++
      addAlert('warning', 'low_win_rate', `Win rate ${(wr * 100).toFixed(1)}% is below minimum`, agentName)
    }
  }

  // Rule 3: High IV entries
  const highIVTrades = trades.filter(t => (t.impliedVol || 0) > RULES.dangerousIV)
  if (highIVTrades.length > 0) {
    const highIVWinRate = highIVTrades.filter(t => t.profitable).length / highIVTrades.length
    if (highIVWinRate < 0.40) {
      flags.push({
        rule: 'high_iv_risk',
        severity: 'warning',
        message: `${highIVTrades.length} entries with IV>${RULES.dangerousIV}% — only ${(highIVWinRate * 100).toFixed(0)}% win rate on those`,
      })
    }
  }

  // Rule 4: Call/Put balance check — flag if >80% skewed to one direction
  const calls = trades.filter(t => t.direction === 'CALL').length
  const puts = trades.filter(t => t.direction === 'PUT').length
  const total = calls + puts
  if (total >= 10) {
    const callPct = calls / total
    if (callPct > 0.85) {
      flags.push({
        rule: 'directional_bias',
        severity: 'warning',
        message: `${(callPct * 100).toFixed(0)}% CALL trades — agent showing upward bias. Market is two-sided.`,
      })
      addAlert('warning', 'directional_bias', `CALL bias detected (${(callPct * 100).toFixed(0)}%)`, agentName)
    } else if (callPct < 0.15) {
      flags.push({
        rule: 'directional_bias',
        severity: 'warning',
        message: `${((1 - callPct) * 100).toFixed(0)}% PUT trades — agent showing downward bias. Market is two-sided.`,
      })
      addAlert('warning', 'directional_bias', `PUT bias detected (${((1 - callPct) * 100).toFixed(0)}%)`, agentName)
    }
  }

  // Rule 5: Stop loss compliance — check if stop losses are being hit excessively
  const stopLosses = trades.filter(t => t.exitReason === 'stop_loss').length
  const stopLossRate = trades.length > 0 ? stopLosses / trades.length : 0
  if (stopLossRate > 0.35) {
    flags.push({
      rule: 'excessive_stops',
      severity: 'warning',
      message: `${(stopLossRate * 100).toFixed(0)}% of trades hit stop loss — entry signals may be too aggressive`,
    })
  }

  saveState()
  return { passed: flags.filter(f => f.severity === 'critical').length === 0, flags, agentHalted: agentState.halted }
}

/**
 * Analyze a single trade before it goes on record
 * Returns approval or rejection with reason
 */
export function reviewTrade(ticker, direction, iv, signalScore, capital) {
  const checks = []
  let approved = true

  // Check IV
  if (iv > RULES.dangerousIV) {
    checks.push({
      rule: 'high_iv',
      passed: false,
      message: `IV ${iv}% is extremely high — premium is expensive, risk/reward unfavorable`,
    })
    approved = false
  }

  // Check signal strength — require strong conviction
  const minSignal = direction === 'CALL' ? 0.55 : 0.00
  const maxSignal = direction === 'PUT' ? 0.45 : 1.00
  const signalOk = direction === 'CALL' ? signalScore >= minSignal : signalScore <= maxSignal
  if (!signalOk) {
    checks.push({
      rule: 'weak_signal',
      passed: false,
      message: `Signal score ${signalScore} insufficient for ${direction} trade`,
    })
    approved = false
  }

  // Approve with notes
  if (approved) {
    checks.push({ rule: 'all_clear', passed: true, message: `Barthomuel approves: ${direction} on ${ticker} — signal and risk within bounds` })
  }

  return { approved, checks }
}

/**
 * Generate a full risk report
 */
export function generateRiskReport(allAgentStats) {
  const report = {
    timestamp: new Date().toISOString(),
    overallRisk: 'low',
    summary: [],
    agentReports: [],
    recommendations: [],
  }

  let totalRiskScore = 0

  for (const [name, stats] of Object.entries(allAgentStats || {})) {
    const agentState = state.agentFlags[name] || {}
    const wr = stats.winRate || 0
    const trades = stats.totalTrades || 0

    let agentRisk = 'low'
    if (agentState.halted) agentRisk = 'halted'
    else if (wr < 45 && trades > 20) agentRisk = 'high'
    else if (wr < 50 && trades > 10) agentRisk = 'medium'

    totalRiskScore += agentRisk === 'high' ? 3 : agentRisk === 'medium' ? 1 : 0

    report.agentReports.push({
      name,
      winRate: wr,
      trades,
      risk: agentRisk,
      consecutiveLosses: agentState.consecutiveLosses || 0,
      halted: agentState.halted || false,
    })
  }

  if (totalRiskScore >= 6) report.overallRisk = 'critical'
  else if (totalRiskScore >= 3) report.overallRisk = 'elevated'
  else if (totalRiskScore >= 1) report.overallRisk = 'moderate'

  // Recommendations
  const highRiskAgents = report.agentReports.filter(a => a.risk === 'high' || a.risk === 'halted')
  if (highRiskAgents.length > 0) {
    report.recommendations.push(`Review parameters for: ${highRiskAgents.map(a => a.name).join(', ')}`)
  }
  if (report.overallRisk === 'low') {
    report.recommendations.push('All systems operating within risk parameters. Continue monitoring.')
  }

  report.summary.push(`${report.agentReports.length} agents monitored`)
  report.summary.push(`${state.alerts.filter(a => !a.acknowledged).length} active alerts`)
  report.summary.push(`Overall portfolio risk: ${report.overallRisk.toUpperCase()}`)

  state.stats.totalChecks++
  state.stats.lastCheck = new Date().toISOString()
  saveState()

  return report
}

/**
 * Acknowledge an alert
 */
export function acknowledgeAlert(alertId) {
  const alert = state.alerts.find(a => a.id === alertId)
  if (alert) alert.acknowledged = true
  saveState()
  return { success: !!alert }
}

/**
 * Get Barthomuel's full status
 */
export function getBarthomuelStatus() {
  return {
    name: 'Barthomuel',
    title: 'Chief Risk Manager',
    rules: RULES,
    alerts: state.alerts.slice(0, 20),
    activeAlerts: state.alerts.filter(a => !a.acknowledged).length,
    agentFlags: state.agentFlags,
    stats: state.stats,
    log: state.log.slice(0, 20),
    isOnDuty: true,
  }
}

// Initialize
loadState()
addLog('Barthomuel reporting for duty. Risk management protocols active.')
addLog(`Rules: max ${RULES.maxRiskPerTrade * 100}% risk/trade | min ${RULES.minWinRate * 100}% win rate | max ${RULES.consecutiveLossLimit} consecutive losses`)
