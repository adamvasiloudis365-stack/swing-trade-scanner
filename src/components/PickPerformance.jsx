// PickPerformance.jsx
// Props: performance object {
//   totalTracked, resolved, pending, winRate, wins, losses, expired,
//   avgWinPct, avgLossPct, avgDaysHeld, recentOutcomes
// }

const OUTCOME_CONFIG = {
  TARGET_HIT: { icon: '✅', label: 'TARGET HIT', color: '#00ff78', bg: 'rgba(0,255,120,0.10)' },
  STOP_HIT:   { icon: '❌', label: 'STOP HIT',   color: '#ff4444', bg: 'rgba(255,60,60,0.10)' },
  EXPIRED:    { icon: '⏰', label: 'EXPIRED',    color: '#888888', bg: 'rgba(140,140,140,0.10)' },
  PENDING:    { icon: '⏳', label: 'PENDING',    color: '#ffc83c', bg: 'rgba(255,200,60,0.10)' },
}

function StatBox({ label, value, color, small }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 8,
      padding: small ? '8px 12px' : '10px 14px',
      textAlign: 'center',
      flex: 1,
      minWidth: 70,
    }}>
      <div style={{ fontSize: 9, color: '#555', marginBottom: 3, fontWeight: 600, textTransform: 'uppercase' }}>
        {label}
      </div>
      <div style={{ fontSize: small ? 16 : 20, fontWeight: 800, color: color || '#fff' }}>
        {value ?? '—'}
      </div>
    </div>
  )
}

export default function PickPerformance({ performance }) {
  if (!performance) return null

  const { totalTracked, resolved, pending, winRate, wins, losses, expired,
          avgWinPct, avgLossPct, avgDaysHeld, recentOutcomes } = performance

  const hasData = resolved > 0

  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 10,
      padding: '14px 16px',
      marginBottom: 16,
    }}>
      <div style={{ fontSize: 11, color: '#888', fontWeight: 600, marginBottom: 12 }}>
        📊 PICK PERFORMANCE TRACKER
        {totalTracked != null && (
          <span style={{ color: '#555', fontWeight: 400, marginLeft: 8 }}>
            {totalTracked} tracked · {pending ?? 0} pending
          </span>
        )}
      </div>

      {!hasData ? (
        <div style={{ textAlign: 'center', padding: '20px 0', color: '#555', fontSize: 12 }}>
          No resolved picks yet — tracking in progress
        </div>
      ) : (
        <>
          {/* Top row: 4 main stats */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
            <StatBox
              label="Win Rate"
              value={winRate != null ? `${winRate.toFixed(1)}%` : '—'}
              color={winRate >= 60 ? '#00ff78' : winRate >= 45 ? '#64b4ff' : '#ffc83c'}
            />
            <StatBox label="Wins"   value={wins}   color="#00ff78" />
            <StatBox label="Losses" value={losses}  color="#ff4444" />
            <StatBox label="Avg Days" value={avgDaysHeld != null ? avgDaysHeld.toFixed(1) : '—'} color="#ccc" />
          </div>

          {/* Second row: 2 avg pct stats */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <StatBox
              label="Avg Win %"
              value={avgWinPct != null ? `+${avgWinPct.toFixed(1)}%` : '—'}
              color="#00ff78"
              small
            />
            <StatBox
              label="Avg Loss %"
              value={avgLossPct != null ? `${avgLossPct.toFixed(1)}%` : '—'}
              color="#ff4444"
              small
            />
            {expired > 0 && (
              <StatBox label="Expired" value={expired} color="#888" small />
            )}
          </div>

          {/* Recent outcomes list */}
          {recentOutcomes?.length > 0 && (
            <div>
              <div style={{ fontSize: 10, color: '#555', fontWeight: 600, marginBottom: 7 }}>
                RECENT OUTCOMES
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {recentOutcomes.map((o, i) => {
                  const oc = OUTCOME_CONFIG[o.outcome] || OUTCOME_CONFIG.PENDING
                  const pnlColor = o.pnlPct > 0 ? '#00ff78' : o.pnlPct < 0 ? '#ff4444' : '#888'
                  const isCall = o.direction === 'CALL'

                  return (
                    <div key={i} style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 10px',
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.05)',
                      borderRadius: 6,
                      flexWrap: 'wrap',
                    }}>
                      {/* Ticker + direction */}
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', minWidth: 44 }}>
                        {o.ticker}
                      </span>
                      <span style={{
                        fontSize: 9, fontWeight: 700,
                        color: isCall ? '#00b4ff' : '#ff3c64',
                        background: isCall ? 'rgba(0,180,255,0.15)' : 'rgba(255,60,100,0.15)',
                        border: `1px solid ${isCall ? '#00b4ff' : '#ff3c64'}`,
                        borderRadius: 3,
                        padding: '1px 5px',
                        letterSpacing: 0.5,
                      }}>{o.direction}</span>

                      {/* Outcome badge */}
                      <span style={{
                        fontSize: 9, fontWeight: 700,
                        color: oc.color,
                        background: oc.bg,
                        border: `1px solid ${oc.color}44`,
                        borderRadius: 3,
                        padding: '1px 6px',
                      }}>{oc.icon} {oc.label}</span>

                      {/* P&L */}
                      {o.pnlPct != null && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: pnlColor, minWidth: 48 }}>
                          {o.pnlPct > 0 ? '+' : ''}{o.pnlPct.toFixed(1)}%
                        </span>
                      )}

                      {/* Days held */}
                      {o.daysHeld != null && (
                        <span style={{ fontSize: 10, color: '#555' }}>
                          {o.daysHeld}d
                        </span>
                      )}

                      {/* Date */}
                      {o.date && (
                        <span style={{ fontSize: 9, color: '#444', marginLeft: 'auto' }}>
                          {new Date(o.date).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
