import { useState, useEffect, useCallback } from 'react'
import { getTradePicks, forceRefreshPicks } from '../services/api.js'
import { getMarketRegime, getPickPerformance, getPickAlerts, acknowledgePickAlert } from '../services/api.js'
import RegimeBanner from './RegimeBanner.jsx'
import PickPerformance from './PickPerformance.jsx'
import SectorRotation from './SectorRotation.jsx'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n, dec = 2) { return n != null ? n.toFixed(dec) : '—' }
function fmtPct(n) { return n != null ? `${n.toFixed(1)}%` : '—' }

function timeUntil(isoStr) {
  if (!isoStr) return null
  const ms = new Date(isoStr) - Date.now()
  if (ms <= 0) return 'now'
  const m = Math.floor(ms / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function timeSince(isoStr) {
  if (!isoStr) return '—'
  const ms = Date.now() - new Date(isoStr)
  const m  = Math.floor(ms / 60000)
  if (m < 1)  return 'just now'
  if (m < 60) return `${m}m ago`
  return `${Math.floor(m / 60)}h ago`
}

const FACT_CHECK_COLORS = {
  VERIFIED:        { icon: '✅', color: '#00ff78',  label: 'VERIFIED'       },
  PASS_WITH_NOTES: { icon: '🔍', color: '#64b4ff',  label: 'PASS + NOTES'   },
  WARN:            { icon: '⚠️', color: '#ffc83c',  label: 'WARNINGS'       },
  FAIL:            { icon: '❌', color: '#ff4444',  label: 'DATA ISSUES'    },
}

const CONVICTION_COLORS = {
  HIGH:     { color: '#00ff78', bg: 'rgba(0,255,120,0.10)'  },
  MODERATE: { color: '#64b4ff', bg: 'rgba(100,180,255,0.10)'},
  LOW:      { color: '#ffc83c', bg: 'rgba(255,200,60,0.10)' },
  WEAK:     { color: '#ff4444', bg: 'rgba(255,60,60,0.08)'  },
}

const STATUS_COLORS = {
  STRONG:  { bg: 'rgba(0,255,120,0.12)', border: '#00ff78', text: '#00ff78' },
  PASSED:  { bg: 'rgba(100,180,255,0.12)', border: '#64b4ff', text: '#64b4ff' },
  CAUTION: { bg: 'rgba(255,200,60,0.12)',  border: '#ffc83c', text: '#ffc83c' },
  FAIL:    { bg: 'rgba(255,60,60,0.10)',   border: '#ff3c3c', text: '#ff3c3c' },
}

const MODEL_LABELS = {
  sma: 'SMA', rsi: 'RSI', macd: 'MACD',
  volatility: 'MTUM', bollinger: 'BOLL',
  obv: 'OBV', rs: 'RS vs SPY', sr: 'S/R',
}

// ─── Model mini-bar ───────────────────────────────────────────────────────────

function ModelBar({ label, value, direction }) {
  const bull    = direction === 'CALL'
  const aligned = bull ? value >= 0.5 : value < 0.5
  const pct     = (value * 100).toFixed(0)
  const color   = aligned ? '#00ff78' : '#ff4444'

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
      <span style={{ width: 32, color: '#888', textAlign: 'right' }}>{label}</span>
      <div style={{ flex: 1, height: 4, background: '#1a1a2e', borderRadius: 2, position: 'relative' }}>
        {/* center line */}
        <div style={{
          position: 'absolute', left: '50%', top: 0, bottom: 0,
          width: 1, background: '#333',
        }} />
        {/* fill from center */}
        <div style={{
          position: 'absolute',
          left:   value >= 0.5 ? '50%' : `${pct}%`,
          width:  `${Math.abs(value - 0.5) * 100}%`,
          top: 0, bottom: 0,
          background: color, borderRadius: 2, opacity: 0.8,
        }} />
      </div>
      <span style={{ width: 28, color, fontSize: 9 }}>{pct}</span>
    </div>
  )
}

// ─── Confidence ring (SVG) ────────────────────────────────────────────────────

function ConfidenceRing({ value, direction }) {
  const r    = 22
  const circ = 2 * Math.PI * r
  const dash = (value / 100) * circ
  const color = value >= 70 ? '#00ff78' : value >= 50 ? '#64b4ff' : '#ffc83c'

  return (
    <div style={{ position: 'relative', width: 56, height: 56, flexShrink: 0 }}>
      <svg width="56" height="56" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="28" cy="28" r={r} fill="none" stroke="#1a1a2e" strokeWidth="4" />
        <circle
          cx="28" cy="28" r={r} fill="none"
          stroke={color} strokeWidth="4"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}>
        <span style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{value}</span>
        <span style={{ fontSize: 8, color: '#666' }}>conf</span>
      </div>
    </div>
  )
}

// ─── Flag badge ───────────────────────────────────────────────────────────────

function Flag({ flag }) {
  const colors = {
    good: { bg: 'rgba(0,255,120,0.10)', text: '#00ff78', icon: '✅' },
    warn: { bg: 'rgba(255,200,60,0.12)', text: '#ffc83c', icon: '⚠️' },
    fail: { bg: 'rgba(255,60,60,0.10)', text: '#ff4444', icon: '❌' },
  }
  const c = colors[flag.type] || colors.warn
  return (
    <div style={{
      background: c.bg, color: c.text,
      borderRadius: 4, padding: '2px 6px', fontSize: 10,
      display: 'flex', gap: 4, alignItems: 'center',
    }}>
      <span>{c.icon}</span>
      <span>{flag.msg}</span>
    </div>
  )
}

// ─── Evidence bar (conviction assessor) ──────────────────────────────────────

function EvidenceBar({ item }) {
  const pct    = Math.round((item.score / item.maxScore) * 100)
  const color  = pct >= 70 ? '#00ff78' : pct >= 45 ? '#64b4ff' : '#ffc83c'
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginBottom: 3 }}>
        <span style={{ color: '#888' }}>{item.category}</span>
        <span style={{ color, fontWeight: 600 }}>{item.score}/{item.maxScore}</span>
      </div>
      <div style={{ height: 4, background: '#1a1a2e', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 2, transition: 'width 0.4s' }} />
      </div>
      <div style={{ fontSize: 9, color: '#555', marginTop: 2 }}>{item.detail?.split('|')[0]?.trim()}</div>
      {item.interpretation && (
        <div style={{ fontSize: 9, color: pct >= 70 ? '#00cc55' : pct >= 45 ? '#5599cc' : '#cc9900', marginTop: 1, fontStyle: 'italic' }}>
          {item.interpretation}
        </div>
      )}
    </div>
  )
}

function ConvictionPanel({ conviction }) {
  if (!conviction) return null
  const cc = CONVICTION_COLORS[conviction.convictionLabel] || CONVICTION_COLORS.MODERATE
  const [showEvidence, setShowEvidence] = useState(false)

  return (
    <div style={{
      background: cc.bg, border: `1px solid ${cc.color}33`,
      borderRadius: 8, padding: '12px 14px',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: '#888', fontWeight: 600 }}>CONVICTION ASSESSMENT</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            background: cc.bg, color: cc.color,
            border: `1px solid ${cc.color}`, borderRadius: 4,
            padding: '2px 8px', fontSize: 11, fontWeight: 700,
          }}>{conviction.convictionLabel}</div>
          <span style={{ fontSize: 16, fontWeight: 800, color: cc.color }}>{conviction.convictionScore}%</span>
        </div>
      </div>

      {/* AI Narrative — detailed analyst commentary */}
      {conviction.aiNarrative ? (
        <div style={{
          marginBottom: 12, borderRadius: 6, overflow: 'hidden',
          border: `1px solid ${cc.color}44`,
        }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '4px 10px', background: `${cc.color}18`,
            borderBottom: `1px solid ${cc.color}33`,
          }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: cc.color, letterSpacing: '0.05em' }}>AI ANALYSIS</span>
            <span style={{ fontSize: 9, color: '#555' }}>claude-haiku</span>
          </div>
          <div style={{
            fontSize: 11.5, color: '#d0d0d0', lineHeight: 1.65,
            padding: '9px 12px', background: 'rgba(0,0,0,0.25)',
          }}>
            {conviction.aiNarrative}
          </div>
        </div>
      ) : (
        /* Fallback: simple rule-based narrative */
        <div style={{
          fontSize: 11, color: '#ccc', lineHeight: 1.5, marginBottom: 12,
          padding: '6px 10px', background: 'rgba(0,0,0,0.2)', borderRadius: 6,
          borderLeft: `3px solid ${cc.color}`,
        }}>
          {conviction.narrative}
        </div>
      )}

      {/* Supporting / Concerns summary (always visible) */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
        {conviction.supporting?.length > 0 && (
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 9, color: '#00ff78', fontWeight: 700, marginBottom: 4, letterSpacing: '0.05em' }}>SUPPORTING ({conviction.supporting.length})</div>
            {conviction.supporting.map((s, i) => (
              <div key={i} style={{
                fontSize: 10, color: '#aaa', padding: '2px 0 2px 7px',
                borderLeft: '2px solid rgba(0,255,120,0.35)', marginBottom: 3,
              }}>
                <span style={{ color: '#00cc55', fontWeight: 600 }}>{s.category}</span>
                <span style={{ color: '#666' }}> — </span>
                {s.detail}
              </div>
            ))}
          </div>
        )}
        {conviction.concerns?.length > 0 && (
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 9, color: '#ffc83c', fontWeight: 700, marginBottom: 4, letterSpacing: '0.05em' }}>RISKS ({conviction.concerns.length})</div>
            {conviction.concerns.map((c, i) => (
              <div key={i} style={{
                fontSize: 10, color: '#aaa', padding: '2px 0 2px 7px',
                borderLeft: '2px solid rgba(255,200,60,0.35)', marginBottom: 3,
              }}>
                <span style={{ color: '#cc9900', fontWeight: 600 }}>{c.category}</span>
                <span style={{ color: '#666' }}> — </span>
                {c.detail}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Evidence bars — collapsible */}
      <div
        onClick={e => { e.stopPropagation(); setShowEvidence(v => !v) }}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          cursor: 'pointer', padding: '4px 0', marginBottom: showEvidence ? 8 : 0,
          borderTop: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <span style={{ fontSize: 9, color: '#555', fontWeight: 600, letterSpacing: '0.05em' }}>
          EVIDENCE BREAKDOWN (8 FACTORS)
        </span>
        <span style={{ fontSize: 9, color: '#555' }}>{showEvidence ? '▲ hide' : '▼ show'}</span>
      </div>
      {showEvidence && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginTop: 4 }}>
          {conviction.evidence?.map((item, i) => <EvidenceBar key={i} item={item} />)}
        </div>
      )}
    </div>
  )
}

function FactCheckPanel({ factCheck }) {
  if (!factCheck) return null
  const colors = { VERIFIED: '#00ff78', PASS_WITH_NOTES: '#64b4ff', WARN: '#ffc83c', FAIL: '#ff4444' }
  const icons  = { VERIFIED: '✅', PASS_WITH_NOTES: '🔍', WARN: '⚠️', FAIL: '❌' }
  const color  = colors[factCheck.status] || '#888'
  const icon   = icons[factCheck.status]  || '🔍'
  const [open, setOpen] = useState(false)

  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)',
      borderRadius: 8, padding: '10px 14px',
    }}>
      <div
        onClick={e => { e.stopPropagation(); setOpen(o => !o) }}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13 }}>{icon}</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#888' }}>FACT CHECK</span>
          <span style={{
            fontSize: 10, fontWeight: 700, color,
            background: `${color}18`, border: `1px solid ${color}44`,
            borderRadius: 4, padding: '1px 6px',
          }}>{factCheck.status?.replace('_', ' ')}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 10, color: '#555' }}>
          <span style={{ color: '#00ff78' }}>{factCheck.passes} pass</span>
          {factCheck.warnings > 0 && <span style={{ color: '#ffc83c' }}>{factCheck.warnings} warn</span>}
          {factCheck.failures > 0 && <span style={{ color: '#ff4444' }}>{factCheck.failures} fail</span>}
          <span>{open ? '▲' : '▼'}</span>
        </div>
      </div>

      {!open && (
        <div style={{ fontSize: 10, color: '#555', marginTop: 4 }}>{factCheck.summary}</div>
      )}

      {open && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {factCheck.checks?.map((c, i) => (
            <div key={i} style={{
              display: 'flex', gap: 8, alignItems: 'flex-start',
              fontSize: 10, padding: '3px 0',
              borderBottom: i < factCheck.checks.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none',
            }}>
              <span style={{ flexShrink: 0 }}>
                {c.passed ? '✅' : c.severity === 'fail' ? '❌' : '⚠️'}
              </span>
              <div>
                <span style={{ color: '#777', fontWeight: 600 }}>{c.name}: </span>
                <span style={{ color: c.passed ? '#666' : c.severity === 'fail' ? '#ff6666' : '#ffcc44' }}>
                  {c.detail}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Pick card ────────────────────────────────────────────────────────────────

function PickCard({ pick, expanded, onToggle }) {
  const sc    = STATUS_COLORS[pick.validationStatus] || STATUS_COLORS.PASSED
  const isCall = pick.direction === 'CALL'

  return (
    <div
      onClick={onToggle}
      style={{
        background: sc.bg,
        border:     `1px solid ${sc.border}`,
        borderRadius: 10,
        padding: '14px 16px',
        cursor: 'pointer',
        transition: 'all 0.15s',
        userSelect: 'none',
      }}
    >
      {/* ── Header row ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <ConfidenceRing value={pick.confidence} direction={pick.direction} />

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 20, fontWeight: 800, color: '#fff' }}>{pick.ticker}</span>

            {/* CALL / PUT badge */}
            <span style={{
              background: isCall ? 'rgba(0,180,255,0.2)' : 'rgba(255,60,100,0.2)',
              color:       isCall ? '#00b4ff' : '#ff3c64',
              border:      `1px solid ${isCall ? '#00b4ff' : '#ff3c64'}`,
              borderRadius: 4, padding: '2px 8px',
              fontSize: 11, fontWeight: 700, letterSpacing: 1,
            }}>{pick.direction}</span>

            {/* Status pill */}
            <span style={{
              background: sc.bg, color: sc.text, border: `1px solid ${sc.border}`,
              borderRadius: 4, padding: '1px 7px', fontSize: 10, fontWeight: 600,
            }}>{pick.validationStatus}</span>

            {/* Fact check badge */}
            {pick.factCheck && (() => {
              const fc = FACT_CHECK_COLORS[pick.factCheck.status]
              return fc ? (
                <span style={{
                  fontSize: 9, fontWeight: 700, color: fc.color,
                  background: `${fc.color}15`, border: `1px solid ${fc.color}44`,
                  borderRadius: 4, padding: '1px 6px',
                }}>{fc.icon} {fc.label}</span>
              ) : null
            })()}

            {/* Conviction badge */}
            {pick.conviction && (() => {
              const cc = CONVICTION_COLORS[pick.conviction.convictionLabel]
              return cc ? (
                <span style={{
                  fontSize: 9, fontWeight: 700, color: cc.color,
                  background: cc.bg, border: `1px solid ${cc.color}44`,
                  borderRadius: 4, padding: '1px 6px',
                }}>◆ {pick.conviction.convictionLabel} {pick.conviction.convictionScore}%</span>
              ) : null
            })()}

            {pick.agentWinRate && (
              <span style={{ fontSize: 10, color: '#888' }}>
                Agents: {pick.agentWinRate}% WR ({pick.agentTrades} trades)
              </span>
            )}
          </div>

          {/* Price row */}
          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            {[
              { label: 'Entry',    val: `$${fmt(pick.entryPrice)}`,  color: '#fff'     },
              { label: 'Stop',     val: `$${fmt(pick.stopLoss)}`,    color: '#ff4444'  },
              { label: 'Target 1', val: `$${fmt(pick.target1)}`,     color: '#00ff78'  },
              { label: 'Target 2', val: `$${fmt(pick.target2)}`,     color: '#00cc60'  },
            ].map(({ label, val, color }) => (
              <div key={label} style={{
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 6, padding: '4px 10px', textAlign: 'center',
              }}>
                <div style={{ fontSize: 9, color: '#666', marginBottom: 1 }}>{label}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color }}>{val}</div>
              </div>
            ))}
          </div>

          {/* Earnings warning (collapsed view) */}
          {pick.earningsWarning && (
            <div style={{ fontSize: 10, color: '#ff8c00', marginTop: 4 }}>
              ⚠️ {pick.earningsWarning}
            </div>
          )}
        </div>

        {/* Right meta */}
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 11, color: '#888' }}>ADR</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: pick.adr >= 3 ? '#00ff78' : '#ccc' }}>
            {fmtPct(pick.adr)}
          </div>
          <div style={{ fontSize: 10, color: '#666', marginTop: 4 }}>R/R {fmt(pick.riskReward)}:1</div>
          <div style={{ fontSize: 10, color: '#555', marginTop: 2 }}>
            {pick.modelAgreement}% models
          </div>
          <div style={{ fontSize: 9, color: '#444', marginTop: 4 }}>
            {expanded ? '▲ less' : '▼ more'}
          </div>
        </div>
      </div>

      {/* ── Top reasoning preview (collapsed) ──────────────────────────── */}
      {!expanded && pick.reasoning.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11, color: '#888', fontStyle: 'italic' }}>
          {pick.reasoning[0]}
          {pick.reasoning.length > 1 && ` +${pick.reasoning.length - 1} more`}
        </div>
      )}

      {/* ── Expanded detail ─────────────────────────────────────────────── */}
      {expanded && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Options suggestion */}
          <div style={{
            background: 'rgba(100,180,255,0.08)', border: '1px solid rgba(100,180,255,0.2)',
            borderRadius: 8, padding: '10px 14px',
          }}>
            <div style={{ fontSize: 11, color: '#64b4ff', marginBottom: 6, fontWeight: 600 }}>
              OPTIONS SETUP
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 12 }}>
              <span><span style={{ color: '#555' }}>Strike: </span><strong style={{ color: '#fff' }}>${pick.suggestedStrike}</strong></span>
              <span><span style={{ color: '#555' }}>Expiry: </span><strong style={{ color: '#fff' }}>{pick.suggestedExpiry}</strong></span>
              <span><span style={{ color: '#555' }}>ATR: </span><strong style={{ color: '#fff' }}>${fmt(pick.atr)}</strong></span>
              <span><span style={{ color: '#555' }}>Vol ratio: </span>
                <strong style={{ color: pick.volRatio >= 1.3 ? '#00ff78' : '#ccc' }}>
                  {fmt(pick.volRatio)}×
                </strong>
              </span>
              {pick.adx != null && (
                <span><span style={{ color: '#555' }}>ADX: </span>
                  <strong style={{ color: pick.adx >= 30 ? '#00ff78' : pick.adx >= 20 ? '#ffc83c' : '#ff4444' }}>
                    {pick.adx}
                  </strong>
                </span>
              )}
              {pick.ivRank != null && (
                <span><span style={{ color: '#555' }}>IV Rank: </span>
                  <strong style={{ color: pick.ivRank < 30 ? '#00ff78' : pick.ivRank > 70 ? '#ff4444' : '#ffc83c' }}>
                    {pick.ivRank}
                  </strong>
                </span>
              )}
              {pick.recentCatalyst && (
                <span style={{ color: '#a78bfa' }}>⚡ Catalyst {pick.recentCatalyst.daysAgo}d ago</span>
              )}
              {pick.feedbackAligned && (
                <span style={{ color: '#00ff78' }}>✓ Signal pattern match</span>
              )}
            </div>
          </div>

          {/* Estimated pricing */}
          {pick.pricing && (
            <div style={{ background: 'rgba(255,200,60,0.08)', border: '1px solid rgba(255,200,60,0.2)', borderRadius: 8, padding: '10px 14px' }}>
              <div style={{ fontSize: 11, color: '#ffc83c', marginBottom: 6, fontWeight: 600 }}>ESTIMATED PRICING</div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
                <span><span style={{ color: '#555' }}>IV est: </span><strong style={{ color: '#fff' }}>{pick.pricing.estimatedIV}</strong></span>
                <span><span style={{ color: '#555' }}>Premium: </span><strong style={{ color: '#ffc83c' }}>${pick.pricing.estimatedPremium}</strong></span>
                <span><span style={{ color: '#555' }}>Contract: </span><strong style={{ color: '#fff' }}>${pick.pricing.contractCost}</strong></span>
                <span><span style={{ color: '#555' }}>Max loss: </span><strong style={{ color: '#ff4444' }}>${pick.pricing.maxLoss}</strong></span>
                <span><span style={{ color: '#555' }}>Breakeven: </span><strong style={{ color: '#fff' }}>${pick.pricing.breakeven}</strong></span>
                <span><span style={{ color: '#555' }}>Target P&L: </span><strong style={{ color: '#00ff78' }}>{pick.pricing.expectedPnlAtTarget1}</strong></span>
              </div>
            </div>
          )}

          {/* Model breakdown */}
          <div>
            <div style={{ fontSize: 11, color: '#888', marginBottom: 6, fontWeight: 600 }}>
              MODEL BREAKDOWN
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {Object.entries(pick.models).map(([k, v]) => (
                <ModelBar key={k} label={MODEL_LABELS[k] || k} value={v} direction={pick.direction} />
              ))}
            </div>
          </div>

          {/* Reasoning */}
          <div>
            <div style={{ fontSize: 11, color: '#888', marginBottom: 5, fontWeight: 600 }}>
              WHY THIS PICK
            </div>
            {pick.reasoning.map((line, i) => (
              <div key={i} style={{
                fontSize: 11, color: '#aaa', padding: '2px 0',
                borderLeft: '2px solid rgba(100,180,255,0.3)', paddingLeft: 8, marginBottom: 3,
              }}>
                {line}
              </div>
            ))}
          </div>

          {/* Validation flags */}
          {pick.flags.length > 0 && (
            <div>
              <div style={{ fontSize: 11, color: '#888', marginBottom: 5, fontWeight: 600 }}>
                VALIDATION FLAGS
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {pick.flags.map((f, i) => <Flag key={i} flag={f} />)}
              </div>
            </div>
          )}

          {/* Conviction assessment */}
          <ConvictionPanel conviction={pick.conviction} />

          {/* Fact check */}
          <FactCheckPanel factCheck={pick.factCheck} />

          <div style={{ fontSize: 10, color: '#444', textAlign: 'right' }}>
            Updated {timeSince(pick.lastUpdated)}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function TradePicks() {
  const [data,        setData]        = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [refreshing,  setRefreshing]  = useState(false)
  const [filter,      setFilter]      = useState('ALL')
  const [statusFilter,setStatusFilter]= useState('ALL')
  const [expandedIdx, setExpandedIdx] = useState(null)
  const [countdown,   setCountdown]   = useState(null)
  const [error,       setError]       = useState(null)

  // New state
  const [regime,      setRegime]      = useState(null)
  const [performance, setPerformance] = useState(null)
  const [sectorData,  setSectorData]  = useState(null)
  const [alerts,      setAlerts]      = useState([])
  const [alertCount,  setAlertCount]  = useState(0)
  const [perfTab,     setPerfTab]     = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const d = await getTradePicks()
      setData(d)
      setError(null)
      if (d.sectorAnalysis) setSectorData(d.sectorAnalysis)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }

    // Fetch supplemental data in parallel, non-blocking
    const [regData, perfData, alertData] = await Promise.allSettled([
      getMarketRegime(),
      getPickPerformance(),
      getPickAlerts(),
    ])
    if (regData.status === 'fulfilled' && regData.value) setRegime(regData.value)
    if (perfData.status === 'fulfilled') setPerformance(perfData.value)
    if (alertData.status === 'fulfilled') {
      setAlerts(alertData.value.alerts || [])
      setAlertCount(alertData.value.unreadCount || 0)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Poll every 60s (server refreshes every 10 min internally)
  useEffect(() => {
    const iv = setInterval(() => load(true), 60_000)
    return () => clearInterval(iv)
  }, [load])

  // Countdown ticker
  useEffect(() => {
    const iv = setInterval(() => {
      if (data?.nextRefresh) setCountdown(timeUntil(data.nextRefresh))
    }, 1000)
    return () => clearInterval(iv)
  }, [data])

  const handleForceRefresh = async () => {
    setRefreshing(true)
    try {
      const d = await forceRefreshPicks()
      setData(d)
      setError(null)
      if (d.sectorAnalysis) setSectorData(d.sectorAnalysis)
    } catch (e) {
      setError(e.message)
    } finally {
      setRefreshing(false)
    }
  }

  const handleDismissAlert = async (e, alertId) => {
    e.stopPropagation()
    try {
      await acknowledgePickAlert(alertId)
      setAlerts(prev => prev.filter(a => a.id !== alertId))
      setAlertCount(prev => Math.max(0, prev - 1))
    } catch {
      // silently ignore
    }
  }

  const allPicks = data?.picks || []
  const filtered = allPicks
    .filter(p => filter === 'ALL'  || p.direction === filter)
    .filter(p => statusFilter === 'ALL' || p.validationStatus === statusFilter)

  return (
    <div style={{ padding: '0 0 40px' }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(0,180,255,0.08), rgba(100,0,255,0.08))',
        border: '1px solid rgba(100,180,255,0.2)',
        borderRadius: 12, padding: '16px 20px', marginBottom: 14,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#fff' }}>
            🎯 Trade Recommendation Engine
          </div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 3 }}>
            Scanning {allPicks.length > 0 ? '60+' : '—'} stocks every 10 min — agent-learned signals + live validation
          </div>
        </div>

        {/* Stats pills */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {[
            { label: 'Total',   val: data?.total,  color: '#ccc'     },
            { label: 'CALL',    val: data?.calls,   color: '#00b4ff'  },
            { label: 'PUT',     val: data?.puts,    color: '#ff3c64'  },
            { label: 'Strong',  val: data?.strong,  color: '#00ff78'  },
          ].map(({ label, val, color }) => (
            <div key={label} style={{
              background: 'rgba(255,255,255,0.05)',
              borderRadius: 8, padding: '5px 12px', textAlign: 'center',
            }}>
              <div style={{ fontSize: 9, color: '#555' }}>{label}</div>
              <div style={{ fontSize: 16, fontWeight: 700, color }}>{val ?? '—'}</div>
            </div>
          ))}

          {/* Performance toggle */}
          <button
            onClick={() => setPerfTab(t => !t)}
            style={{
              background: perfTab ? 'rgba(100,180,255,0.18)' : 'rgba(255,255,255,0.05)',
              border: `1px solid ${perfTab ? '#64b4ff' : 'rgba(255,255,255,0.1)'}`,
              borderRadius: 8,
              color: perfTab ? '#64b4ff' : '#666',
              padding: '8px 14px', cursor: 'pointer',
              fontSize: 12, fontWeight: 600,
            }}
          >
            📊 Performance
          </button>

          <button
            onClick={handleForceRefresh}
            disabled={refreshing || data?.isRefreshing}
            style={{
              background: refreshing ? 'rgba(100,180,255,0.1)' : 'rgba(0,180,255,0.15)',
              border: '1px solid #64b4ff', borderRadius: 8,
              color: '#64b4ff', padding: '8px 14px', cursor: 'pointer',
              fontSize: 12, fontWeight: 600,
              opacity: (refreshing || data?.isRefreshing) ? 0.6 : 1,
            }}
          >
            {refreshing || data?.isRefreshing ? '⟳ Scanning...' : '⟳ Refresh Now'}
          </button>
        </div>
      </div>

      {/* ── Regime banner ──────────────────────────────────────────────── */}
      <RegimeBanner regime={regime} />

      {/* ── Circuit breaker warning ─────────────────────────────────────── */}
      {data?.circuitBreaker?.active && (
        <div style={{
          background: 'rgba(255,60,60,0.10)',
          border: '1px solid rgba(255,60,60,0.35)',
          borderRadius: 8, padding: '12px 16px', marginBottom: 14,
          display: 'flex', alignItems: 'flex-start', gap: 12,
        }}>
          <span style={{ fontSize: 20, lineHeight: 1 }}>⛔</span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#ff4444', marginBottom: 3 }}>
              CIRCUIT BREAKER ACTIVE — New picks suppressed for 24 hours
            </div>
            <div style={{ fontSize: 11, color: '#cc3333' }}>
              {data.circuitBreaker.reason}
              {data.circuitBreaker.resumesAt && (
                <> &mdash; Resumes {new Date(data.circuitBreaker.resumesAt).toLocaleTimeString()}</>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Low win rate warning ─────────────────────────────────────────── */}
      {!data?.circuitBreaker?.active && data?.circuitBreaker?.warning && (
        <div style={{
          background: 'rgba(255,150,30,0.08)',
          border: '1px solid rgba(255,150,30,0.25)',
          borderRadius: 8, padding: '10px 14px', marginBottom: 14,
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <span style={{ fontSize: 16 }}>⚠️</span>
          <div style={{ fontSize: 11, color: '#ff9500' }}>
            <strong>Caution:</strong> Recent win rate {data.circuitBreaker.recentWinRate}% over last {data.circuitBreaker.recentResolved} resolved trades — size positions conservatively.
          </div>
        </div>
      )}

      {/* ── Alerts ─────────────────────────────────────────────────────── */}
      {alertCount > 0 && alerts.length > 0 && (
        <div style={{
          background: 'rgba(255,200,60,0.07)',
          border: '1px solid rgba(255,200,60,0.20)',
          borderRadius: 8, padding: '10px 14px', marginBottom: 14,
        }}>
          <div style={{ fontSize: 10, color: '#ffc83c', fontWeight: 600, marginBottom: 7 }}>
            🔔 ALERTS ({alertCount})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {alerts.map(alert => (
              <div key={alert.id} style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: 'rgba(255,200,60,0.10)',
                border: '1px solid rgba(255,200,60,0.25)',
                borderRadius: 6, padding: '4px 10px',
                fontSize: 11, color: '#ffc83c',
              }}>
                <span>{alert.message || alert.msg || String(alert.id)}</span>
                <button
                  onClick={e => handleDismissAlert(e, alert.id)}
                  style={{
                    background: 'none', border: 'none',
                    color: '#996600', cursor: 'pointer',
                    fontSize: 13, lineHeight: 1, padding: '0 2px',
                  }}
                >×</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Performance panel (toggle) ──────────────────────────────────── */}
      {perfTab && <PickPerformance performance={performance} />}

      {/* ── Refresh info ───────────────────────────────────────────────── */}
      <div style={{ fontSize: 11, color: '#555', marginBottom: 14, display: 'flex', gap: 16 }}>
        <span>Last scan: <span style={{ color: '#888' }}>{timeSince(data?.lastRefresh)}</span></span>
        {countdown && <span>Next auto-refresh: <span style={{ color: '#64b4ff' }}>{countdown}</span></span>}
      </div>

      {/* ── Sector rotation ────────────────────────────────────────────── */}
      {sectorData && (
        <SectorRotation
          sectorGroups={sectorData.groups || sectorData.sectorGroups}
          balance={sectorData.balance}
        />
      )}

      {/* ── Filter bar ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {['ALL', 'CALL', 'PUT'].map(f => (
          <button
            key={f}
            onClick={() => { setFilter(f); setExpandedIdx(null) }}
            style={{
              background: filter === f
                ? (f === 'CALL' ? 'rgba(0,180,255,0.25)' : f === 'PUT' ? 'rgba(255,60,100,0.25)' : 'rgba(255,255,255,0.15)')
                : 'rgba(255,255,255,0.05)',
              border: `1px solid ${filter === f
                ? (f === 'CALL' ? '#00b4ff' : f === 'PUT' ? '#ff3c64' : '#888')
                : 'rgba(255,255,255,0.1)'}`,
              borderRadius: 6, padding: '5px 14px',
              color: filter === f ? '#fff' : '#666',
              cursor: 'pointer', fontSize: 12, fontWeight: 600,
            }}
          >{f}</button>
        ))}

        <div style={{ width: 1, background: '#222', margin: '0 4px' }} />

        {['ALL', 'STRONG', 'PASSED', 'CAUTION'].map(s => {
          const c = STATUS_COLORS[s]
          return (
            <button
              key={s}
              onClick={() => { setStatusFilter(s); setExpandedIdx(null) }}
              style={{
                background: statusFilter === s ? (c?.bg || 'rgba(255,255,255,0.1)') : 'rgba(255,255,255,0.03)',
                border: `1px solid ${statusFilter === s ? (c?.border || '#888') : 'rgba(255,255,255,0.08)'}`,
                borderRadius: 6, padding: '5px 12px',
                color: statusFilter === s ? (c?.text || '#fff') : '#555',
                cursor: 'pointer', fontSize: 11, fontWeight: 600,
              }}
            >{s}</button>
          )
        })}
      </div>

      {/* ── Loading / error / empty states ─────────────────────────────── */}
      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: '#555' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🔍</div>
          <div>Scanning markets...</div>
        </div>
      )}

      {error && !loading && (
        <div style={{
          background: 'rgba(255,60,60,0.1)', border: '1px solid rgba(255,60,60,0.3)',
          borderRadius: 8, padding: '12px 16px', color: '#ff6666', marginBottom: 16,
        }}>
          ⚠️ {error} — server may still be initializing. Retrying automatically.
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: 60, color: '#555' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📭</div>
          <div>
            {allPicks.length === 0
              ? 'No picks yet — the engine is scanning. Results appear in ~30s after first startup.'
              : 'No picks match the current filters.'}
          </div>
        </div>
      )}

      {/* ── Picks list ─────────────────────────────────────────────────── */}
      {!loading && filtered.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((pick, i) => (
            <PickCard
              key={pick.ticker}
              pick={pick}
              expanded={expandedIdx === i}
              onToggle={() => setExpandedIdx(expandedIdx === i ? null : i)}
            />
          ))}
        </div>
      )}

      {/* ── Scan log ───────────────────────────────────────────────────── */}
      {data?.scanLog?.length > 0 && (
        <div style={{
          marginTop: 28,
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 8, padding: '12px 16px',
        }}>
          <div style={{ fontSize: 11, color: '#555', marginBottom: 8, fontWeight: 600 }}>
            SCAN LOG
          </div>
          {data.scanLog.map((entry, i) => (
            <div key={i} style={{
              fontSize: 10, color: '#444', padding: '2px 0',
              borderBottom: i < data.scanLog.length - 1 ? '1px solid rgba(255,255,255,0.03)' : 'none',
            }}>
              <span style={{ color: '#333', marginRight: 8 }}>
                {new Date(entry.time).toLocaleTimeString()}
              </span>
              {entry.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
