// SectorRotation.jsx
// Props:
//   sectorGroups: [{ sector, direction, count, avgConfidence, picks: [...tickers] }]
//   balance: { callCount, putCount, callPct, putPct, bias, warnings, sectorConcentration }

function PortfolioBalanceBar({ balance }) {
  if (!balance) return null

  const { callCount, putCount, callPct, putPct, bias, warnings } = balance
  const cp = callPct ?? 50
  const pp = putPct  ?? 50

  // Color: heavy calls = blue, heavy puts = red, balanced = gradient
  let barStyle
  if (cp >= 80) {
    barStyle = { background: 'linear-gradient(90deg, #0090d0 0%, #00b4ff 100%)' }
  } else if (pp >= 80) {
    barStyle = { background: 'linear-gradient(90deg, #cc2244 0%, #ff3c64 100%)' }
  } else {
    barStyle = { background: 'linear-gradient(90deg, #00b4ff 0%, #5533bb 50%, #ff3c64 100%)' }
  }

  const biasColor = bias === 'BALANCED'
    ? '#00ff78'
    : bias === 'CALL_HEAVY' || bias === 'CALL_DOMINANT'
      ? '#00b4ff'
      : '#ff3c64'

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ fontSize: 10, color: '#555', fontWeight: 600 }}>PORTFOLIO BALANCE</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: '#00b4ff' }}>
            {callCount ?? 0} CALL ({cp.toFixed(0)}%)
          </span>
          <span style={{ fontSize: 10, color: '#ff3c64' }}>
            {putCount ?? 0} PUT ({pp.toFixed(0)}%)
          </span>
          {bias && (
            <span style={{
              fontSize: 9, fontWeight: 700, color: biasColor,
              background: `${biasColor}18`,
              border: `1px solid ${biasColor}44`,
              borderRadius: 3, padding: '1px 6px',
            }}>{bias.replace(/_/g, ' ')}</span>
          )}
        </div>
      </div>

      {/* Split bar */}
      <div style={{
        height: 10, borderRadius: 5,
        background: '#111', overflow: 'hidden',
        position: 'relative',
      }}>
        {/* CALL portion */}
        <div style={{
          position: 'absolute', left: 0, top: 0, bottom: 0,
          width: `${cp}%`,
          background: 'rgba(0,180,255,0.7)',
          borderRadius: '5px 0 0 5px',
          transition: 'width 0.4s',
        }} />
        {/* PUT portion */}
        <div style={{
          position: 'absolute', right: 0, top: 0, bottom: 0,
          width: `${pp}%`,
          background: 'rgba(255,60,100,0.65)',
          borderRadius: '0 5px 5px 0',
          transition: 'width 0.4s',
        }} />
        {/* Center divider */}
        <div style={{
          position: 'absolute', left: '50%', top: 0, bottom: 0,
          width: 1, background: 'rgba(255,255,255,0.12)',
        }} />
      </div>

      {/* Warning chips */}
      {warnings?.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 7, flexWrap: 'wrap' }}>
          {warnings.map((w, i) => (
            <div key={i} style={{
              fontSize: 10, color: '#ffc83c',
              background: 'rgba(255,200,60,0.10)',
              border: '1px solid rgba(255,200,60,0.25)',
              borderRadius: 4, padding: '2px 8px',
            }}>
              ⚠️ {w}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SectorCard({ group }) {
  const isCall = group.direction === 'CALL'
  const color  = isCall ? '#00b4ff' : '#ff3c64'
  const bg     = isCall ? 'rgba(0,180,255,0.07)' : 'rgba(255,60,100,0.07)'
  const border = isCall ? 'rgba(0,180,255,0.20)' : 'rgba(255,60,100,0.20)'
  const arrow  = isCall ? '↑' : '↓'

  return (
    <div style={{
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 8,
      padding: '10px 12px',
      minWidth: 140,
      flex: '1 1 140px',
    }}>
      {/* Sector name + direction */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#ccc', lineHeight: 1.2 }}>
          {group.sector}
        </div>
        <div style={{
          fontSize: 12, fontWeight: 800, color,
          background: `${color}18`,
          border: `1px solid ${color}44`,
          borderRadius: 4, padding: '1px 6px',
        }}>
          {arrow} {group.direction}
        </div>
      </div>

      {/* Pick count + avg confidence */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 7, fontSize: 9, color: '#555' }}>
        <span style={{ color: '#888' }}>{group.count} pick{group.count !== 1 ? 's' : ''}</span>
        {group.avgConfidence != null && (
          <span>
            avg conf: <span style={{ color }}>{group.avgConfidence.toFixed(0)}</span>
          </span>
        )}
      </div>

      {/* Ticker chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(group.picks || []).map((ticker, i) => (
          <span key={i} style={{
            fontSize: 10, fontWeight: 700,
            color,
            background: `${color}12`,
            border: `1px solid ${color}33`,
            borderRadius: 3, padding: '1px 5px',
          }}>{ticker}</span>
        ))}
      </div>
    </div>
  )
}

export default function SectorRotation({ sectorGroups, balance }) {
  if (!sectorGroups?.length && !balance) return null

  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      border: '1px solid rgba(255,255,255,0.07)',
      borderRadius: 10,
      padding: '14px 16px',
      marginBottom: 16,
    }}>
      <div style={{ fontSize: 11, color: '#888', fontWeight: 600, marginBottom: 12 }}>
        🏭 SECTOR ROTATION
      </div>

      <PortfolioBalanceBar balance={balance} />

      {sectorGroups?.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {sectorGroups.map((group, i) => (
            <SectorCard key={i} group={group} />
          ))}
        </div>
      )}
    </div>
  )
}
