import { useState, useEffect } from 'react'
import { getTeamStatus, getTeamLeader, getResearchInsights, getResearchStatus, getBarthomuelStatus, getBarthomuelReport, acknowledgeAlert, getRecentTrades, getAuditLog } from '../services/api'
import TradePicks from './TradePicks.jsx'
import PaperTrading from './PaperTrading.jsx'

// ─── Professional color palette ──────────────────────────────────────────────
const C = {
  bg:         '#0b0e11',
  surface:    '#141820',
  surfaceAlt: '#1a2030',
  border:     '#1e2a3a',
  borderLight:'#2a3a4a',
  text:       '#e8eaed',
  textSec:    '#8b949e',
  textMuted:  '#484f58',
  accent:     '#3b82f6',
  green:      '#10b981',
  greenDim:   'rgba(16,185,129,0.12)',
  red:        '#ef4444',
  redDim:     'rgba(239,68,68,0.12)',
  purple:     '#8b5cf6',
  orange:     '#f59e0b',
  orangeDim:  'rgba(245,158,11,0.12)',
}

const AGENT_COLORS = {
  'Momentum Max':       '#3b82f6',
  'Reversal Rita':      '#ec4899',
  'Breakout Blake':     '#f59e0b',
  'Safe Sam':           '#6366f1',
  'Adaptive Alex':      '#8b5cf6',
  'Volume Breakout Vic':'#14b8a6',
  'Squeeze Sarah':      '#f97316',
  'Range Break Ray':    '#06b6d4',
}

export function TeamDashboard() {
  const [teamStatus, setTeamStatus] = useState(null)
  const [teamLeader, setTeamLeader] = useState(null)
  const [insights, setInsights] = useState([])
  const [researchStatus, setResearchStatus] = useState(null)
  const [barthStatus, setBarthStatus] = useState(null)
  const [barthReport, setBarthReport] = useState(null)
  const [recentTrades, setRecentTrades] = useState([])
  const [auditLog, setAuditLog] = useState([])
  const [tradeFilter, setTradeFilter] = useState('all')
  const [activeTab, setActiveTab] = useState('picks')

  useEffect(() => {
    const poll = async () => {
      try {
        const [ts, tl, ri, rs, bs, br, rt, al] = await Promise.all([
          getTeamStatus().catch(() => null),
          getTeamLeader().catch(() => null),
          getResearchInsights().catch(() => ({ insights: [] })),
          getResearchStatus().catch(() => null),
          getBarthomuelStatus().catch(() => null),
          getBarthomuelReport().catch(() => null),
          getRecentTrades(200).catch(() => ({ trades: [] })),
          getAuditLog().catch(() => ({ auditLog: [] })),
        ])
        if (ts) setTeamStatus(ts)
        if (tl) setTeamLeader(tl)
        if (ri?.insights) setInsights(ri.insights)
        if (rs) setResearchStatus(rs)
        if (bs) setBarthStatus(bs)
        if (br) setBarthReport(br)
        if (rt?.trades) setRecentTrades(rt.trades)
        if (al?.auditLog) setAuditLog(al.auditLog)
      } catch {}
    }
    poll()
    const interval = setInterval(poll, 5000)
    return () => clearInterval(interval)
  }, [])

  const tabs = [
    { id: 'picks',      label: 'Trade Picks' },
    { id: 'paper',      label: 'Paper Trades' },
    { id: 'team',       label: 'Simulation Team' },
    { id: 'trades',     label: `Live Trades${recentTrades.length > 0 ? ` (${recentTrades.length})` : ''}` },
    { id: 'research',   label: 'Research Lab' },
    { id: 'insights',   label: 'Insights' },
    { id: 'barthomuel', label: `Risk Manager${barthStatus?.activeAlerts > 0 ? ` (${barthStatus.activeAlerts})` : ''}` },
  ]

  return (
    <div style={{ backgroundColor: C.bg, color: C.text, minHeight: '100vh' }}>
      {/* Header */}
      <div style={{ padding: '16px 28px', borderBottom: `1px solid ${C.border}`, backgroundColor: C.bg }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: '600', color: C.text }}>AI Trading Team</h2>
            <p style={{ margin: '4px 0 0', color: C.textMuted, fontSize: '11px' }}>
              8 trading agents (3 breakout-focused) · 11 research agents
            </p>
          </div>
          <div style={{ display: 'flex', gap: '16px', fontSize: '11px', color: C.textMuted }}>
            <span>Backtests: <span style={{ color: C.text, fontWeight: '600' }}>{teamStatus?.totalBacktestsCompleted || '—'}</span></span>
            <span>Insights: <span style={{ color: C.text, fontWeight: '600' }}>{insights.length}</span></span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '2px', borderBottom: `1px solid ${C.border}`, padding: '0 28px', backgroundColor: C.bg }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            padding: '10px 16px', backgroundColor: 'transparent',
            color: activeTab === tab.id ? C.accent : C.textMuted,
            border: 'none', borderBottom: activeTab === tab.id ? `2px solid ${C.accent}` : '2px solid transparent',
            cursor: 'pointer', fontSize: '12px', fontWeight: activeTab === tab.id ? '600' : '400',
            transition: 'all 0.15s ease',
          }}>{tab.label}</button>
        ))}
      </div>

      <div style={{ padding: '20px 28px' }}>

        {activeTab === 'picks' && <TradePicks />}
        {activeTab === 'paper' && <PaperTrading />}

        {/* ── Team Tab ── */}
        {activeTab === 'team' && (
          <div>
            {/* Team leader */}
            {teamLeader?.name && (
              <div style={{
                backgroundColor: C.surface, border: `1px solid ${C.border}`,
                borderRadius: '8px', padding: '14px 18px', marginBottom: '16px',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <div>
                  <div style={{ fontSize: '10px', color: C.textMuted, marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Team Leader</div>
                  <div style={{ fontSize: '15px', fontWeight: '600', color: AGENT_COLORS[teamLeader.name] || C.text }}>
                    {teamLeader.name}
                  </div>
                  <div style={{ fontSize: '11px', color: C.textMuted, marginTop: '2px' }}>{teamLeader.specialty}</div>
                  <div style={{ fontSize: '11px', color: C.textSec, marginTop: '4px' }}>
                    Win rate {teamLeader.stats?.winRate?.toFixed(1) || '–'}% · {teamLeader.stats?.totalTrades || 0} trades
                  </div>
                  {teamLeader.stats?.totalReturn != null && (
                    <div style={{ fontSize: '12px', fontWeight: '600', marginTop: '4px', color: (teamLeader.stats.totalReturn ?? 0) >= 0 ? C.green : C.red }}>
                      {(teamLeader.stats.totalReturn ?? 0) >= 0 ? '+' : ''}{teamLeader.stats.totalReturn?.toFixed(1)}% avg option return/trade
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right', fontSize: '11px', color: C.textMuted }}>
                  <div>Entry {teamLeader.params?.entryThreshold}</div>
                  <div>Target {teamLeader.params?.profitTargetPercent}%</div>
                  <div>Stop {teamLeader.params?.stopLossPercent}%</div>
                </div>
              </div>
            )}

            {/* Agent grid */}
            {teamStatus ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '8px', marginBottom: '16px' }}>
                {teamStatus.agents?.map(agent => (
                  <AgentCard key={agent.name} agent={agent} isLeader={teamLeader?.name === agent.name} />
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px', color: C.textMuted }}>Connecting to simulation team...</div>
            )}

            {/* Activity log */}
            {teamStatus?.recentEvents?.length > 0 && (
              <div style={{ backgroundColor: C.surface, borderRadius: '8px', padding: '14px 16px', border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: '11px', fontWeight: '600', color: C.textMuted, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Activity Log — {teamStatus.totalBacktestsCompleted} backtests
                </div>
                <div style={{ maxHeight: '180px', overflowY: 'auto', fontFamily: "'SF Mono', 'Fira Code', monospace" }}>
                  {teamStatus.recentEvents.slice(0, 20).map((entry, i) => (
                    <div key={i} style={{ fontSize: '11px', color: i === 0 ? C.textSec : C.textMuted, marginBottom: '2px' }}>
                      <span style={{ color: C.textMuted, marginRight: '6px' }}>{new Date(entry.time).toLocaleTimeString()}</span>
                      {entry.message}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Live Trades Tab ── */}
        {activeTab === 'trades' && (
          <div>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '14px', flexWrap: 'wrap', alignItems: 'center' }}>
              {['all', 'CALL', 'PUT', 'wins', 'losses'].map(f => (
                <button key={f} onClick={() => setTradeFilter(f)} style={{
                  padding: '4px 10px', borderRadius: '4px', border: `1px solid ${tradeFilter === f ? C.accent : C.border}`,
                  cursor: 'pointer', fontSize: '11px',
                  backgroundColor: tradeFilter === f ? C.accent + '18' : 'transparent',
                  color: tradeFilter === f ? C.accent : C.textMuted, fontWeight: tradeFilter === f ? '600' : '400',
                }}>{f.toUpperCase()}</button>
              ))}
              <span style={{ marginLeft: 'auto', fontSize: '11px', color: C.textMuted }}>
                {recentTrades.length} trades · last 200
              </span>
            </div>

            {auditLog.length > 0 && (
              <div style={{
                backgroundColor: C.redDim, border: `1px solid ${C.red}33`, borderRadius: '6px',
                padding: '8px 12px', marginBottom: '12px', fontSize: '11px',
              }}>
                <span style={{ color: C.red, fontWeight: '600' }}>{auditLog.length} audit issue{auditLog.length > 1 ? 's' : ''}: </span>
                <span style={{ color: C.textSec }}>{auditLog[0]?.issues?.join(', ')} ({auditLog[0]?.agentName} / {auditLog[0]?.ticker})</span>
              </div>
            )}

            {recentTrades.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px', color: C.textMuted }}>
                <div style={{ fontSize: '13px' }}>Waiting for simulation trades...</div>
                <div style={{ fontSize: '11px', marginTop: '6px' }}>Trades appear as agents complete backtests</div>
              </div>
            ) : (
              <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, overflow: 'hidden' }}>
                {/* Header */}
                <div style={{
                  display: 'grid', gridTemplateColumns: '62px 40px 100px 60px 60px 68px 1fr',
                  padding: '5px 10px', fontSize: 9, fontWeight: 700, color: C.textMuted,
                  textTransform: 'uppercase', letterSpacing: 0.5,
                  borderBottom: `1px solid ${C.border}`, background: C.surfaceAlt,
                }}>
                  <div>Ticker</div><div>Side</div><div>Entry → Exit</div>
                  <div>Held</div><div>Stock</div><div>Option P&L</div><div>Exit</div>
                </div>
                {recentTrades
                  .filter(t => {
                    if (tradeFilter === 'CALL') return t.direction === 'CALL'
                    if (tradeFilter === 'PUT') return t.direction === 'PUT'
                    if (tradeFilter === 'wins') return t.profitable
                    if (tradeFilter === 'losses') return !t.profitable
                    return true
                  })
                  .map((t, i) => <TradeCard key={i} trade={t} />)
                }
              </div>
            )}
          </div>
        )}

        {/* ── Research Tab ── */}
        {activeTab === 'research' && (
          <div>
            {researchStatus ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '16px' }}>
                  {[
                    { label: 'Studies Run', value: researchStatus.totalStudiesRun || 0 },
                    { label: 'Insights', value: researchStatus.totalInsights || 0 },
                    { label: 'Researchers', value: researchStatus.researchers?.length || 0 },
                  ].map(s => (
                    <div key={s.label} style={{ backgroundColor: C.surface, padding: '14px', borderRadius: '8px', textAlign: 'center', border: `1px solid ${C.border}` }}>
                      <div style={{ fontSize: '10px', color: C.textMuted, marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.label}</div>
                      <div style={{ fontSize: '20px', fontWeight: '600', color: C.text }}>{s.value}</div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px' }}>
                  {researchStatus.researchers?.map(r => (
                    <div key={r.name} style={{
                      backgroundColor: C.surface, borderRadius: '6px', padding: '12px 14px',
                      borderLeft: `2px solid ${r.isScheduled ? C.green : C.textMuted}`, border: `1px solid ${C.border}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', fontWeight: '600', color: C.text }}>{r.name}</span>
                        <span style={{ fontSize: '10px', color: r.isScheduled ? C.green : C.textMuted }}>
                          {r.isScheduled ? 'Active' : 'Idle'}
                        </span>
                      </div>
                      <div style={{ fontSize: '10px', color: C.textMuted }}>Every {r.intervalSeconds}s</div>
                    </div>
                  ))}
                </div>

                {researchStatus.activityLog?.length > 0 && (
                  <div style={{ backgroundColor: C.surface, borderRadius: '8px', padding: '14px 16px', border: `1px solid ${C.border}` }}>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: C.textMuted, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Research Log</div>
                    <div style={{ maxHeight: '180px', overflowY: 'auto', fontFamily: "'SF Mono', 'Fira Code', monospace" }}>
                      {researchStatus.activityLog.slice(0, 15).map((entry, i) => (
                        <div key={i} style={{ fontSize: '11px', color: i === 0 ? C.textSec : C.textMuted, marginBottom: '2px' }}>
                          <span style={{ color: C.textMuted, marginRight: '6px' }}>{new Date(entry.time).toLocaleTimeString()}</span>
                          <span style={{ color: C.textMuted, marginRight: '6px' }}>[{entry.researcher}]</span>
                          {entry.message}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px', color: C.textMuted }}>Connecting to research engine...</div>
            )}
          </div>
        )}

        {/* ── Insights Tab ── */}
        {activeTab === 'insights' && (
          <div>
            {insights.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px', color: C.textMuted }}>
                <div style={{ fontSize: '13px' }}>Research agents are gathering data...</div>
                <div style={{ fontSize: '11px', marginTop: '6px' }}>Insights appear once enough samples are collected</div>
              </div>
            ) : (
              <>
                <div style={{ fontSize: '12px', color: C.textMuted, marginBottom: '14px' }}>
                  {insights.length} insights from options data analysis
                </div>
                {insights.map((insight, i) => <InsightCard key={i} insight={insight} rank={i + 1} />)}
              </>
            )}
          </div>
        )}

        {/* ── Barthomuel / Risk Manager Tab ── */}
        {activeTab === 'barthomuel' && (
          <div>
            {barthStatus ? (
              <>
                <div style={{
                  backgroundColor: C.surface, borderRadius: '8px', padding: '16px 18px',
                  marginBottom: '16px', border: `1px solid ${C.border}`,
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: '600', color: C.text }}>Risk Manager</div>
                    <div style={{ fontSize: '11px', color: C.textMuted, marginTop: '3px' }}>
                      Max 2% risk/trade · min 45% WR · max 3 consecutive losses
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '22px', fontWeight: '600', color: barthStatus.activeAlerts > 0 ? C.red : C.green }}>
                      {barthStatus.activeAlerts}
                    </div>
                    <div style={{ fontSize: '10px', color: C.textMuted }}>active alerts</div>
                  </div>
                </div>

                {barthReport && (
                  <div style={{
                    backgroundColor: C.surface, borderRadius: '8px', padding: '14px 16px',
                    marginBottom: '16px', border: `1px solid ${C.border}`,
                    borderLeft: `3px solid ${barthReport.overallRisk === 'critical' ? C.red : barthReport.overallRisk === 'elevated' ? C.red : barthReport.overallRisk === 'moderate' ? C.orange : C.green}`,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ fontSize: '12px', fontWeight: '600', color: C.text }}>Portfolio Risk Assessment</div>
                      <div style={{
                        fontSize: '10px', fontWeight: '600', padding: '3px 8px', borderRadius: '4px',
                        backgroundColor: barthReport.overallRisk === 'critical' ? C.redDim : barthReport.overallRisk === 'elevated' ? C.redDim : barthReport.overallRisk === 'moderate' ? C.orangeDim : C.greenDim,
                        color: barthReport.overallRisk === 'critical' ? C.red : barthReport.overallRisk === 'elevated' ? C.red : barthReport.overallRisk === 'moderate' ? C.orange : C.green,
                      }}>{barthReport.overallRisk?.toUpperCase()}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                      {barthReport.summary?.map((s, i) => (
                        <div key={i} style={{ fontSize: '10px', color: C.textSec, backgroundColor: C.bg, padding: '3px 8px', borderRadius: '4px' }}>{s}</div>
                      ))}
                    </div>
                    {barthReport.agentReports?.map(a => (
                      <div key={a.name} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '5px 0', borderTop: `1px solid ${C.border}`, fontSize: '11px',
                      }}>
                        <span style={{ color: C.textSec }}>{a.name}</span>
                        <div style={{ display: 'flex', gap: '14px', color: C.textMuted }}>
                          <span>{a.trades} trades</span>
                          <span style={{ color: a.winRate >= 50 ? C.green : C.red }}>{a.winRate?.toFixed(1)}% WR</span>
                          {a.consecutiveLosses > 0 && <span style={{ color: C.orange }}>{a.consecutiveLosses}L streak</span>}
                          <span style={{
                            padding: '1px 6px', borderRadius: '3px', fontSize: '10px',
                            backgroundColor: a.risk === 'halted' ? C.redDim : a.risk === 'high' ? C.redDim : a.risk === 'medium' ? C.orangeDim : C.greenDim,
                            color: a.risk === 'halted' ? C.red : a.risk === 'high' ? C.red : a.risk === 'medium' ? C.orange : C.green,
                          }}>{a.risk?.toUpperCase()}</span>
                        </div>
                      </div>
                    ))}
                    {barthReport.recommendations?.length > 0 && (
                      <div style={{ marginTop: '8px', fontSize: '10px', color: C.textMuted, borderTop: `1px solid ${C.border}`, paddingTop: '8px' }}>
                        {barthReport.recommendations.map((r, i) => <div key={i} style={{ marginBottom: '2px' }}>{r}</div>)}
                      </div>
                    )}
                  </div>
                )}

                {barthStatus.alerts?.length > 0 && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: C.textMuted, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Alerts ({barthStatus.alerts.filter(a => !a.acknowledged).length} unacknowledged)
                    </div>
                    {barthStatus.alerts.slice(0, 10).map(alert => (
                      <div key={alert.id} style={{
                        backgroundColor: C.surface, borderRadius: '6px', padding: '10px 14px',
                        marginBottom: '6px', opacity: alert.acknowledged ? 0.4 : 1,
                        borderLeft: `2px solid ${alert.level === 'critical' ? C.red : alert.level === 'warning' ? C.orange : C.accent}`,
                        border: `1px solid ${C.border}`,
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      }}>
                        <div>
                          <div style={{ fontSize: '10px', color: alert.level === 'critical' ? C.red : C.orange, fontWeight: '600', marginBottom: '2px' }}>
                            {alert.level?.toUpperCase()} — {alert.agentName || 'System'}
                          </div>
                          <div style={{ fontSize: '11px', color: C.textSec }}>{alert.message}</div>
                          <div style={{ fontSize: '10px', color: C.textMuted, marginTop: '2px' }}>{new Date(alert.timestamp).toLocaleTimeString()}</div>
                        </div>
                        {!alert.acknowledged && (
                          <button onClick={async () => { try { await acknowledgeAlert(alert.id) } catch {} }} style={{
                            padding: '4px 10px', backgroundColor: 'transparent', color: C.textMuted,
                            border: `1px solid ${C.border}`, borderRadius: '4px', cursor: 'pointer', fontSize: '10px',
                          }}>ACK</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {barthStatus.log?.length > 0 && (
                  <div style={{ backgroundColor: C.surface, borderRadius: '8px', padding: '14px 16px', border: `1px solid ${C.border}` }}>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: C.textMuted, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Risk Manager Log</div>
                    <div style={{ maxHeight: '180px', overflowY: 'auto', fontFamily: "'SF Mono', 'Fira Code', monospace" }}>
                      {barthStatus.log.map((entry, i) => (
                        <div key={i} style={{ fontSize: '11px', color: i === 0 ? C.textSec : C.textMuted, marginBottom: '2px' }}>
                          <span style={{ color: C.textMuted, marginRight: '6px' }}>{new Date(entry.time).toLocaleTimeString()}</span>
                          {entry.message}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '60px', color: C.textMuted }}>Connecting to risk manager...</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Sub-components ──────────────────────────────────────────────────────────

const EXIT_REASON_LABELS = {
  profit_target: { label: 'Profit Target', color: '#10b981' },
  stop_loss:     { label: 'Stop Loss',     color: '#ef4444' },
  option_stop:   { label: 'Option Stop',   color: '#f59e0b' },
  signal_exit:   { label: 'Signal Exit',   color: '#f59e0b' },
  max_hold_days: { label: 'Max Hold',      color: '#6366f1' },
  end_of_data:   { label: 'End of Data',   color: '#484f58' },
}

function TradeCard({ trade: t }) {
  const isCall = t.direction === 'CALL'
  const dirColor = isCall ? '#3b82f6' : '#ec4899'
  const pnlColor = t.profitable ? C.green : C.red
  const exit = EXIT_REASON_LABELS[t.exitReason] || { label: t.exitReason, color: C.textMuted }
  const agentColor = AGENT_COLORS[t.agentName] || C.textSec
  const dim = t.exitReason === 'end_of_data'

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '62px 40px 100px 60px 60px 68px 1fr',
      alignItems: 'center',
      padding: '7px 10px',
      borderBottom: `1px solid ${C.border}`,
      borderLeft: `2px solid ${pnlColor}`,
      fontSize: 11,
      opacity: dim ? 0.45 : 1,
      background: t.profitable ? 'rgba(16,185,129,0.03)' : 'rgba(239,68,68,0.03)',
    }}>
      {/* Ticker + agent */}
      <div>
        <div style={{ fontWeight: 700, color: C.text, fontSize: 12 }}>{t.ticker}</div>
        <div style={{ fontSize: 8, color: agentColor, marginTop: 1 }}>{t.agentName?.split(' ')[0]}</div>
      </div>
      {/* Direction */}
      <span style={{
        fontSize: 9, fontWeight: 700, padding: '2px 5px', borderRadius: 3,
        background: dirColor + '18', color: dirColor,
      }}>{t.direction}</span>
      {/* Entry → Exit */}
      <span style={{ color: C.textSec, fontSize: 10 }}>${t.entryPrice} → ${t.exitPrice}</span>
      {/* Held */}
      <span style={{ color: C.textMuted, fontSize: 10 }}>{t.duration}d</span>
      {/* Stock P&L */}
      <span style={{ fontWeight: 600, color: t.pnlPercent >= 0 ? C.green : C.red }}>
        {t.pnlPercent >= 0 ? '+' : ''}{t.pnlPercent?.toFixed(1)}%
      </span>
      {/* Option P&L */}
      <span style={{ fontWeight: 700, color: pnlColor }}>
        {t.optionPnlPercent >= 0 ? '+' : ''}{t.optionPnlPercent?.toFixed(1)}%
        <span style={{ fontSize: 8, color: C.textMuted, marginLeft: 3 }}>opt</span>
      </span>
      {/* Exit reason + signal */}
      <span style={{ fontSize: 9, color: exit.color }}>
        {exit.label}
        {t.signalScore != null && <span style={{ color: C.textMuted, marginLeft: 6 }}>sig {t.signalScore.toFixed(2)}</span>}
      </span>
    </div>
  )
}

function AgentCard({ agent, isLeader }) {
  const color = AGENT_COLORS[agent.name] || C.textSec
  const wr = agent.allTimeStats?.winRate ?? 0
  const trades = agent.allTimeStats?.totalTrades ?? 0

  return (
    <div style={{
      backgroundColor: C.surface, borderRadius: '8px', padding: '14px 16px',
      border: `1px solid ${isLeader ? color + '44' : C.border}`,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: '600', color }}>{agent.name}</span>
            {isLeader && (
              <span style={{ fontSize: '9px', fontWeight: '600', backgroundColor: color + '22', color, padding: '2px 6px', borderRadius: '3px' }}>LEADER</span>
            )}
          </div>
          <div style={{ fontSize: '10px', color: C.textMuted, marginTop: '2px' }}>
            {agent.isRunning ? (agent.phase === 'backtesting' ? `Testing ${agent.currentTicker || '...'}` : 'Active') : 'Stopped'}
          </div>
        </div>
        <div style={{
          width: '7px', height: '7px', borderRadius: '50%',
          backgroundColor: agent.isRunning ? C.green : C.textMuted, marginTop: '4px',
        }} />
      </div>

      {/* Win rate */}
      <div style={{ marginBottom: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
          <span style={{ color: C.textMuted }}>Win Rate</span>
          <span style={{ color: wr >= 60 ? C.green : wr >= 50 ? C.orange : C.red, fontWeight: '600' }}>{wr.toFixed(1)}%</span>
        </div>
        <div style={{ height: '3px', backgroundColor: C.border, borderRadius: '2px', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${Math.min(100, wr)}%`, backgroundColor: color, transition: 'width 0.5s', borderRadius: '2px' }} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '4px', fontSize: '11px' }}>
        {[
          { label: 'Trades', value: trades, color: C.text },
          { label: 'Avg/Trade', value: `${(agent.allTimeStats?.totalReturn ?? 0) >= 0 ? '+' : ''}${agent.allTimeStats?.totalReturn?.toFixed(1) ?? '–'}%`, color: (agent.allTimeStats?.totalReturn ?? 0) >= 0 ? C.green : C.red },
          { label: 'Backtests', value: agent.backtestsCompleted ?? 0, color: C.text },
        ].map(s => (
          <div key={s.label} style={{ backgroundColor: C.bg, padding: '5px', borderRadius: '4px', textAlign: 'center' }}>
            <div style={{ color: C.textMuted, fontSize: '9px' }}>{s.label}</div>
            <div style={{ color: s.color, fontWeight: '600' }}>{s.value}</div>
          </div>
        ))}
      </div>

      {agent.last10Trades?.length > 0 && (() => {
        const trades = agent.last10Trades
        const lastTicker = trades[trades.length - 1]?.ticker
        const wins = trades.filter(t => t.profitable).length
        const wr = Math.round(wins / trades.length * 100)
        const lastPnl = trades[trades.length - 1]?.optionPnlPercent
        return (
          <div style={{ marginTop: '8px', fontSize: '10px', color: C.textMuted, borderTop: `1px solid ${C.border}`, paddingTop: '6px' }}>
            Last: {lastTicker}
            {lastPnl != null && (
              <span style={{ color: lastPnl >= 0 ? C.green : C.red }}> {lastPnl >= 0 ? '+' : ''}{lastPnl.toFixed(0)}%</span>
            )}
            {' '}· <span style={{ color: wr >= 50 ? C.green : C.red }}>{wr}% WR</span> ({trades.length} trades)
          </div>
        )
      })()}
    </div>
  )
}

function InsightCard({ insight, rank }) {
  const impactColor = insight.impactScore >= 0.7 ? C.green : insight.impactScore >= 0.4 ? C.orange : C.accent
  const confPct = Math.round((insight.confidence || 0) * 100)

  return (
    <div style={{
      backgroundColor: C.surface, borderRadius: '6px', padding: '14px 16px', marginBottom: '8px',
      borderLeft: `2px solid ${impactColor}`, border: `1px solid ${C.border}`,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '11px', color: C.textMuted }}>#{rank}</span>
          <span style={{ fontSize: '10px', backgroundColor: C.bg, color: C.accent, padding: '2px 6px', borderRadius: '3px' }}>
            {insight.researcher || 'Research'}
          </span>
        </div>
        <div style={{ fontSize: '10px', color: impactColor, fontWeight: '600' }}>
          Impact {(insight.impactScore * 100).toFixed(0)}%
        </div>
      </div>

      <div style={{ fontSize: '12px', color: C.text, marginBottom: '4px', fontWeight: '600' }}>
        {insight.title || insight.id}
      </div>
      <div style={{ fontSize: '11px', color: C.textSec, marginBottom: '8px', lineHeight: '1.5' }}>
        {insight.description}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: C.textMuted }}>
        <span>Confidence {confPct}% · {insight.evidence || 0} data points</span>
        {insight.actionable && <span style={{ color: C.green }}>Actionable</span>}
      </div>
    </div>
  )
}
