import { useState, useEffect } from 'react'
import { getPaperTrades } from '../services/api'

const OUTCOME_CONFIG = {
  TARGET_HIT: { icon: '✅', label: 'TARGET HIT', color: '#00ff78', bg: 'rgba(0,255,120,0.10)', border: 'rgba(0,255,120,0.25)' },
  STOP_HIT:   { icon: '❌', label: 'STOP HIT',   color: '#ff4444', bg: 'rgba(255,60,60,0.10)',  border: 'rgba(255,60,60,0.25)' },
  EXPIRED:    { icon: '⏰', label: 'EXPIRED',    color: '#888888', bg: 'rgba(140,140,140,0.10)', border: 'rgba(140,140,140,0.25)' },
  PENDING:    { icon: '⏳', label: 'IN TRADE',   color: '#ffc83c', bg: 'rgba(255,200,60,0.10)', border: 'rgba(255,200,60,0.25)' },
}

function DirBadge({ dir }) {
  const isCall = dir === 'CALL'
  return (
    <span style={{
      fontSize: 9, fontWeight: 700, letterSpacing: 0.5,
      color: isCall ? '#00b4ff' : '#ff3c64',
      background: isCall ? 'rgba(0,180,255,0.15)' : 'rgba(255,60,100,0.15)',
      border: `1px solid ${isCall ? '#00b4ff44' : '#ff3c6444'}`,
      borderRadius: 3, padding: '2px 6px',
    }}>{dir}</span>
  )
}

function PnlBadge({ pnl, large }) {
  if (pnl == null) return <span style={{ color: '#444', fontSize: large ? 14 : 11 }}>—</span>
  const color = pnl > 0 ? '#00ff78' : pnl < 0 ? '#ff4444' : '#888'
  return (
    <span style={{ color, fontWeight: 700, fontSize: large ? 16 : 12 }}>
      {pnl > 0 ? '+' : ''}{pnl.toFixed(2)}%
    </span>
  )
}

function StatCard({ label, value, sub, color }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 8, padding: '10px 12px', flex: 1, minWidth: 80, textAlign: 'center',
    }}>
      <div style={{ fontSize: 8, color: '#555', fontWeight: 700, textTransform: 'uppercase', marginBottom: 4, letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: color || '#fff', lineHeight: 1 }}>{value ?? '—'}</div>
      {sub && <div style={{ fontSize: 9, color: '#444', marginTop: 3 }}>{sub}</div>}
    </div>
  )
}

function TradeRow({ trade, isActive }) {
  const oc = OUTCOME_CONFIG[trade.outcome] || OUTCOME_CONFIG.PENDING
  const isCall = trade.direction === 'CALL'
  const daysSince = Math.round((Date.now() - new Date(trade.trackedAt)) / 86400000)

  const optPnl = trade.optionPnlPct
  const stockPnl = trade.pnlPct
  const pnlVal = optPnl ?? stockPnl
  const pnlColor = pnlVal > 0 ? '#00ff78' : pnlVal < 0 ? '#ff4444' : '#888'
  const pnlStr = pnlVal != null ? `${pnlVal > 0 ? '+' : ''}${pnlVal.toFixed(1)}%` : '—'
  const days = trade.daysHeld != null ? trade.daysHeld : daysSince

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '58px 42px 62px 62px 62px 62px 76px 66px',
      alignItems: 'center',
      gap: 3,
      padding: '7px 8px',
      background: isActive ? 'rgba(255,200,60,0.04)' : 'rgba(255,255,255,0.02)',
      borderBottom: '1px solid rgba(255,255,255,0.04)',
      fontSize: 11,
      minWidth: 480,
    }}>
      {/* Ticker + days */}
      <div>
        <div style={{ fontWeight: 800, color: '#fff', fontSize: 13 }}>{trade.ticker}</div>
        <div style={{ fontSize: 9, color: '#444' }}>{days}d</div>
      </div>

      {/* Direction */}
      <div><DirBadge dir={trade.direction} /></div>

      {/* Entry */}
      <div style={{ color: '#ccc' }}>${trade.entryPrice?.toFixed(2)}</div>

      {/* Stop */}
      <div style={{ color: '#ff4444' }}>${trade.stopLoss?.toFixed(2)}</div>

      {/* Target */}
      <div style={{ color: '#00ff78' }}>${trade.target1?.toFixed(2)}</div>

      {/* Live / Exit price */}
      <div style={{ color: trade.exitPrice ? '#aaa' : '#ffc83c', fontWeight: trade.currentPrice ? 600 : 400 }}>
        {trade.exitPrice
          ? `$${trade.exitPrice.toFixed(2)}`
          : trade.currentPrice
            ? `$${trade.currentPrice.toFixed(2)}`
            : '—'}
      </div>

      {/* Outcome badge */}
      <div>
        <span style={{
          fontSize: 8, fontWeight: 700,
          color: oc.color, background: oc.bg,
          border: `1px solid ${oc.border}`,
          borderRadius: 3, padding: '2px 4px', whiteSpace: 'nowrap',
        }}>
          {oc.icon} {oc.label}
        </span>
      </div>

      {/* Option P&L */}
      <div style={{ fontWeight: 700, color: pnlVal != null ? pnlColor : '#444' }}>
        {pnlStr}
        {optPnl != null && <div style={{ fontSize: 8, color: '#444', fontWeight: 400 }}>option</div>}
      </div>
    </div>
  )
}

function WinRateRing({ winRate, size = 72 }) {
  const pct = Math.min(100, Math.max(0, winRate || 0))
  const r = (size - 12) / 2
  const circ = 2 * Math.PI * r
  const filled = (pct / 100) * circ
  const color = pct >= 60 ? '#00ff78' : pct >= 45 ? '#64b4ff' : '#ffc83c'

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={8} />
        <circle
          cx={size/2} cy={size/2} r={r} fill="none"
          stroke={color} strokeWidth={8}
          strokeDasharray={`${filled} ${circ - filled}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size/2} ${size/2})`}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color, lineHeight: 1 }}>{pct.toFixed(0)}<span style={{ fontSize: 9 }}>%</span></div>
        <div style={{ fontSize: 8, color: '#555', marginTop: 1 }}>WIN</div>
      </div>
    </div>
  )
}

export default function PaperTrading() {
  const [data, setData]         = useState(null)
  const [filter, setFilter]     = useState('all')  // all | active | wins | losses | expired
  const [sortBy, setSortBy]     = useState('date') // date | pnl | ticker
  const [loading, setLoading]   = useState(true)
  const [lastUpdate, setLastUpdate] = useState(null)

  useEffect(() => {
    const load = async () => {
      try {
        const d = await getPaperTrades()
        setData(d)
        setLastUpdate(new Date())
      } catch (e) {
        console.error('PaperTrading load error:', e)
      } finally {
        setLoading(false)
      }
    }
    load()
    const t = setInterval(load, 10000)  // refresh every 10s — live P&L
    return () => clearInterval(t)
  }, [])

  if (loading) return (
    <div style={{ padding: 40, textAlign: 'center', color: '#555' }}>Loading paper trades...</div>
  )

  const { trades = [], performance = {} } = data || {}
  const { totalTracked = 0, pending = 0, resolved = 0, winRate = 0,
          wins = 0, losses = 0, expired = 0, avgWinPct = 0, avgLossPct = 0, avgDaysHeld = 0 } = performance

  const active    = trades.filter(t => t.outcome === 'PENDING')
  const completed = trades.filter(t => t.outcome !== 'PENDING')
  const wonTrades = trades.filter(t => t.outcome === 'TARGET_HIT')
  const lostTrades= trades.filter(t => t.outcome === 'STOP_HIT')
  const expTrades = trades.filter(t => t.outcome === 'EXPIRED')

  const baseFiltered = filter === 'all'     ? trades
    : filter === 'active'  ? active
    : filter === 'wins'    ? wonTrades
    : filter === 'losses'  ? lostTrades
    : filter === 'expired' ? expTrades
    : trades

  const filtered = [...baseFiltered].sort((a, b) => {
    if (sortBy === 'pnl') {
      const va = a.optionPnlPct ?? a.pnlPct ?? -999
      const vb = b.optionPnlPct ?? b.pnlPct ?? -999
      return vb - va
    }
    if (sortBy === 'ticker') return a.ticker.localeCompare(b.ticker)
    return new Date(b.trackedAt) - new Date(a.trackedAt)  // date: newest first
  })

  const hasResolved = resolved > 0
  const totalPnl = completed
    .filter(t => t.pnlPct != null)
    .reduce((s, t) => s + t.pnlPct, 0)
  const avgPnl = completed.length > 0 ? totalPnl / completed.length : null

  return (
    <div style={{ padding: '0 4px' }}>

      {/* ── Header ── */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#a78bfa' }}>📝 Paper Trading Journal</h3>
          {lastUpdate && (
            <span style={{ fontSize: 10, color: '#444' }}>
              Updated {lastUpdate.toLocaleTimeString()}
            </span>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 12, color: '#555' }}>
          Every pick from the Trade Engine is automatically paper-traded. Outcomes resolve when price hits Target 1, Stop Loss, or after 10 days.
        </p>
      </div>

      {/* ── Summary row ── */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <WinRateRing winRate={winRate} size={60} />
        <div style={{ display: 'flex', gap: 10, flex: 1, flexWrap: 'wrap' }}>
          <StatCard label="Active Trades"  value={pending}   color="#ffc83c" sub={`of ${totalTracked} total`} />
          <StatCard label="Wins"           value={wins}      color="#00ff78" sub={avgWinPct > 0 ? `avg +${avgWinPct.toFixed(1)}%` : undefined} />
          <StatCard label="Losses"         value={losses}    color="#ff4444" sub={avgLossPct < 0 ? `avg ${avgLossPct.toFixed(1)}%` : undefined} />
          <StatCard
            label="Net W/L"
            value={resolved > 0 ? `${wins - losses > 0 ? '+' : ''}${wins - losses}` : '—'}
            color={wins - losses > 0 ? '#00ff78' : wins - losses < 0 ? '#ff4444' : '#888'}
            sub={resolved > 0 ? `${resolved} resolved` : 'pending'}
          />
          {avgPnl != null && (
            <StatCard label="Avg P&L"
              value={`${avgPnl > 0 ? '+' : ''}${avgPnl.toFixed(1)}%`}
              color={avgPnl > 0 ? '#00ff78' : avgPnl < 0 ? '#ff4444' : '#888'}
              sub={avgDaysHeld > 0 ? `avg ${avgDaysHeld.toFixed(1)}d held` : undefined}
            />
          )}
          {expired > 0 && <StatCard label="Expired" value={expired} color="#888" />}
        </div>
      </div>

      {!hasResolved && pending === 0 && (
        <div style={{ textAlign: 'center', padding: '30px 0', color: '#555', fontSize: 13 }}>
          No paper trades yet — picks will appear here after the next scan.
        </div>
      )}

      {(hasResolved || pending > 0) && (
        <>
          {/* ── Filter + Sort bar ── */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            {[
              { id: 'all',     label: `ALL (${trades.length})` },
              { id: 'active',  label: `⏳ ACTIVE (${active.length})` },
              { id: 'wins',    label: `✅ WINS (${wonTrades.length})` },
              { id: 'losses',  label: `❌ LOSSES (${lostTrades.length})` },
              ...(expired > 0 ? [{ id: 'expired', label: `⏰ EXPIRED (${expTrades.length})` }] : []),
            ].map(f => (
              <button key={f.id} onClick={() => setFilter(f.id)} style={{
                padding: '4px 10px', borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                border: filter === f.id ? '1px solid #a78bfa' : '1px solid rgba(255,255,255,0.1)',
                background: filter === f.id ? 'rgba(167,139,250,0.15)' : 'rgba(255,255,255,0.03)',
                color: filter === f.id ? '#a78bfa' : '#666',
                letterSpacing: 0.5,
              }}>{f.label}</button>
            ))}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center' }}>
              <span style={{ fontSize: 9, color: '#444', marginRight: 2 }}>SORT</span>
              {[
                { id: 'date',   label: 'Date' },
                { id: 'pnl',    label: 'P&L' },
                { id: 'ticker', label: 'A–Z' },
              ].map(s => (
                <button key={s.id} onClick={() => setSortBy(s.id)} style={{
                  padding: '3px 8px', borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                  border: sortBy === s.id ? '1px solid #64b4ff' : '1px solid rgba(255,255,255,0.08)',
                  background: sortBy === s.id ? 'rgba(100,180,255,0.12)' : 'transparent',
                  color: sortBy === s.id ? '#64b4ff' : '#555',
                }}>{s.label}</button>
              ))}
            </div>
          </div>

          {/* ── Table (scrollable) ── */}
          <div style={{ overflowX: 'auto' }}>
          {/* ── Table header ── */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '58px 42px 62px 62px 62px 62px 76px 66px',
            gap: 3, padding: '5px 8px',
            fontSize: 9, color: '#444', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5,
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            minWidth: 480,
          }}>
            <div>Ticker</div>
            <div>Side</div>
            <div>Entry</div>
            <div>Stop</div>
            <div>Target 1</div>
            <div>Exit</div>
            <div>Outcome</div>
            <div>Opt P&L</div>
          </div>

          {/* ── Trade rows ── */}
          <div style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.06)', minWidth: 480 }}>
            {filtered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '20px 0', color: '#555', fontSize: 12 }}>
                No trades in this filter
              </div>
            ) : (
              filtered.map(trade => (
                <TradeRow
                  key={trade.id}
                  trade={trade}
                  isActive={trade.outcome === 'PENDING'}
                />
              ))
            )}
          </div>
          </div>{/* end scrollable */}

          {/* ── Legend ── */}
          <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
            {Object.entries(OUTCOME_CONFIG).map(([key, cfg]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: '#555' }}>
                <span style={{ color: cfg.color }}>{cfg.icon}</span>
                <span>{cfg.label}</span>
              </div>
            ))}
            <div style={{ fontSize: 10, color: '#444', marginLeft: 'auto' }}>
              Option P&L = leveraged contract return (0.65Δ · ~60 DTE) · live price every 60s
            </div>
          </div>
        </>
      )}
    </div>
  )
}
