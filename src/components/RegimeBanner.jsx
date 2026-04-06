// RegimeBanner.jsx
// Props: regime object { label, score, description, spySignal, qqqSignal }

const REGIME_CONFIG = {
  STRONG_BULL: {
    emoji: '🐂',
    text: 'STRONG BULL MARKET',
    bg: 'rgba(0,180,60,0.22)',
    border: 'rgba(0,220,80,0.45)',
    color: '#00e060',
    labelBg: 'rgba(0,180,60,0.35)',
  },
  BULL: {
    emoji: '📈',
    text: 'BULL MARKET',
    bg: 'rgba(0,200,80,0.10)',
    border: 'rgba(0,200,80,0.25)',
    color: '#00c850',
    labelBg: 'rgba(0,200,80,0.18)',
  },
  NEUTRAL: {
    emoji: '〰️',
    text: 'NEUTRAL MARKET',
    bg: 'rgba(80,120,200,0.10)',
    border: 'rgba(80,140,220,0.25)',
    color: '#6488cc',
    labelBg: 'rgba(80,120,200,0.18)',
  },
  BEAR: {
    emoji: '📉',
    text: 'BEAR MARKET',
    bg: 'rgba(220,100,30,0.12)',
    border: 'rgba(240,120,40,0.30)',
    color: '#ff7a30',
    labelBg: 'rgba(220,100,30,0.22)',
  },
  STRONG_BEAR: {
    emoji: '🐻',
    text: 'STRONG BEAR MARKET',
    bg: 'rgba(200,30,30,0.18)',
    border: 'rgba(255,50,50,0.40)',
    color: '#ff4444',
    labelBg: 'rgba(200,30,30,0.32)',
  },
}

function SignalBar({ label, signal }) {
  if (!signal) return null
  const bullish = signal === 'BULL' || signal === 'STRONG_BULL' || signal === 'ABOVE_200MA'
  const bearish = signal === 'BEAR' || signal === 'STRONG_BEAR' || signal === 'BELOW_200MA'
  const color = bullish ? '#00c850' : bearish ? '#ff4444' : '#6488cc'
  const dot = bullish ? '▲' : bearish ? '▼' : '—'

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
      <span style={{ color: '#555', fontWeight: 600 }}>{label}</span>
      <span style={{
        color,
        background: `${color}18`,
        border: `1px solid ${color}44`,
        borderRadius: 3,
        padding: '1px 5px',
        fontSize: 9,
        fontWeight: 700,
      }}>{dot} {signal.replace(/_/g, ' ')}</span>
    </div>
  )
}

function ensembleToLabel(signal) {
  if (!signal) return null
  // signal may be a plain string (label) or an object { ensemble }
  if (typeof signal === 'string') return signal
  const score = signal.ensemble ?? signal.score ?? 0.5
  if (score >= 0.65) return 'STRONG_BULL'
  if (score >= 0.55) return 'BULL'
  if (score >= 0.45) return 'NEUTRAL'
  if (score >= 0.35) return 'BEAR'
  return 'STRONG_BEAR'
}

export default function RegimeBanner({ regime }) {
  if (!regime) return null

  const cfg = REGIME_CONFIG[regime.label] || REGIME_CONFIG.NEUTRAL
  const isBearish = regime.label === 'BEAR' || regime.label === 'STRONG_BEAR'

  return (
    <div style={{
      background: cfg.bg,
      border: `1px solid ${cfg.border}`,
      borderRadius: 8,
      padding: '8px 14px',
      marginBottom: 14,
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      flexWrap: 'wrap',
      minHeight: 48,
    }}>
      {/* Regime label pill */}
      <div style={{
        background: cfg.labelBg,
        border: `1px solid ${cfg.border}`,
        borderRadius: 6,
        padding: '3px 10px',
        fontSize: 11,
        fontWeight: 800,
        color: cfg.color,
        letterSpacing: 0.5,
        flexShrink: 0,
        whiteSpace: 'nowrap',
      }}>
        {cfg.emoji} {cfg.text}
      </div>

      {/* Score */}
      {regime.score != null && (
        <div style={{
          fontSize: 10,
          color: '#555',
          flexShrink: 0,
        }}>
          <span style={{ color: cfg.color, fontWeight: 700 }}>{regime.score}</span>
          <span style={{ color: '#444' }}>/100</span>
        </div>
      )}

      {/* Description */}
      {regime.description && (
        <div style={{
          fontSize: 11,
          color: '#888',
          flex: 1,
          minWidth: 120,
        }}>
          {regime.description}
        </div>
      )}

      {/* Signals */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
        <SignalBar label="SPY" signal={ensembleToLabel(regime.spySignal)} />
        <SignalBar label="QQQ" signal={ensembleToLabel(regime.qqqSignal)} />
      </div>

      {/* Bearish note */}
      {isBearish && (
        <div style={{
          fontSize: 10,
          color: '#ff7a30',
          borderLeft: '2px solid rgba(255,120,48,0.4)',
          paddingLeft: 7,
          flexShrink: 0,
        }}>
          Signals adjusted for market conditions
        </div>
      )}
    </div>
  )
}
