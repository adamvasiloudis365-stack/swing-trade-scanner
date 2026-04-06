const C = {
  surface: '#141820',
  surfaceHov: '#1a2030',
  border: '#1e2a3a',
  borderLight: '#2a3a4a',
  text: '#e8eaed',
  textSec: '#8b949e',
  textMuted: '#484f58',
  green: '#10b981',
  greenDim: 'rgba(16,185,129,0.10)',
  red: '#ef4444',
  redDim: 'rgba(239,68,68,0.10)',
}

export function StockCard({ stock, onClick }) {
  const isHighVolatility = stock.adr >= 3
  const rsiSignal = stock.rsi > 70 ? 'overbought' : stock.rsi < 30 ? 'oversold' : 'neutral'

  return (
    <div
      onClick={onClick}
      style={{
        padding: '14px 16px',
        border: `1px solid ${isHighVolatility ? C.borderLight : C.border}`,
        borderRadius: '8px',
        backgroundColor: C.surface,
        color: C.text,
        cursor: 'pointer',
        transition: 'border-color 0.15s ease, background-color 0.15s ease',
      }}
      onMouseOver={(e) => {
        e.currentTarget.style.backgroundColor = C.surfaceHov
        e.currentTarget.style.borderColor = C.borderLight
      }}
      onMouseOut={(e) => {
        e.currentTarget.style.backgroundColor = C.surface
        e.currentTarget.style.borderColor = isHighVolatility ? C.borderLight : C.border
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <div>
          <div style={{ fontWeight: '600', fontSize: '14px', color: C.text }}>{stock.ticker}</div>
          {stock.priceLabel && stock.priceLabel !== 'regular' && (
            <div style={{
              fontSize: '9px', color: stock.priceLabel === 'premarket' ? '#60a5fa' : '#fbbf24',
              fontWeight: '600', letterSpacing: '0.5px', marginTop: '1px',
            }}>
              {stock.priceLabel === 'premarket' ? 'PRE-MARKET' : 'AFTER HOURS'}
            </div>
          )}
        </div>
        <div style={{
          color: stock.change >= 0 ? C.green : C.red,
          fontWeight: '600', fontSize: '13px',
        }}>
          {stock.change > 0 ? '+' : ''}{stock.change.toFixed(1)}%
        </div>
      </div>

      {/* Name + Price */}
      <div style={{ fontSize: '11px', color: C.textMuted, marginBottom: '4px' }}>{stock.name}</div>
      <div style={{ fontSize: '16px', fontWeight: '600', marginBottom: '10px' }}>${stock.price.toFixed(2)}</div>

      {/* ADR */}
      <div style={{
        backgroundColor: isHighVolatility ? C.greenDim : 'rgba(100,100,100,0.08)',
        padding: '5px 8px', borderRadius: '4px', marginBottom: '10px',
        fontSize: '11px', fontWeight: '600',
        color: isHighVolatility ? C.green : C.textMuted,
      }}>
        ADR {stock.adr.toFixed(1)}%{isHighVolatility && ' — High'}
      </div>

      {/* Indicators */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '11px' }}>
        <div style={{ backgroundColor: 'rgba(100,100,100,0.06)', padding: '5px 6px', borderRadius: '4px' }}>
          <div style={{ color: C.textMuted, fontSize: '9px', marginBottom: '2px' }}>RSI</div>
          <div style={{
            fontWeight: '600',
            color: rsiSignal === 'overbought' ? C.red : rsiSignal === 'oversold' ? C.green : C.textSec,
          }}>{stock.rsi}</div>
        </div>
        <div style={{ backgroundColor: 'rgba(100,100,100,0.06)', padding: '5px 6px', borderRadius: '4px' }}>
          <div style={{ color: C.textMuted, fontSize: '9px', marginBottom: '2px' }}>MACD</div>
          <div style={{ fontWeight: '600', color: stock.macd > 0 ? C.green : C.red }}>{stock.macd.toFixed(1)}</div>
        </div>
      </div>

      {/* Moving Averages */}
      <div style={{ fontSize: '10px', color: C.textMuted, marginTop: '8px', paddingTop: '8px', borderTop: `1px solid ${C.border}` }}>
        <div style={{ marginBottom: '1px' }}>MA50 ${stock.ma50.toFixed(2)}</div>
        <div>MA200 ${stock.ma200.toFixed(2)}</div>
      </div>
    </div>
  )
}
