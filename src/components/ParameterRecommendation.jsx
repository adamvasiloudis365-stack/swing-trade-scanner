export function ParameterRecommendation({ recommendation, onApprove, onReject }) {
  if (!recommendation) return null

  const { analysis, currentParameters, suggestedParameters, currentMetrics, optimizedMetrics } = recommendation
  const rec = analysis?.recommendation
  const aiAnalysis = analysis?.analysis

  const getConfidenceColor = (score) => {
    if (score >= 0.7) return '#00ff00'
    if (score >= 0.5) return '#ffaa00'
    return '#ff6b6b'
  }

  const getRiskColor = (risk) => {
    if (risk === 'low') return '#00ff00'
    if (risk === 'medium') return '#ffaa00'
    return '#ff6b6b'
  }

  const formatChange = (val) => {
    if (typeof val === 'number') return val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)
    return val || '—'
  }

  return (
    <div style={{
      backgroundColor: '#1a1a2e',
      border: '2px solid #00ff00',
      borderRadius: '12px',
      padding: '20px',
      marginBottom: '20px',
      boxShadow: '0 0 20px rgba(0, 255, 0, 0.15)',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
        <div>
          <div style={{ fontSize: '13px', color: '#00ff00', fontWeight: 'bold', letterSpacing: '1px' }}>
            🧠 ML AGENT RECOMMENDATION
          </div>
          <div style={{ fontSize: '15px', color: '#fff', marginTop: '6px', lineHeight: '1.4' }}>
            {rec?.summary || 'Analyzing optimization results...'}
          </div>
        </div>
        <div style={{
          backgroundColor: 'rgba(0, 255, 0, 0.1)',
          border: `1px solid ${getConfidenceColor(rec?.confidenceScore || 0)}`,
          borderRadius: '6px',
          padding: '8px 12px',
          textAlign: 'center',
          minWidth: '80px',
        }}>
          <div style={{ fontSize: '10px', color: '#666' }}>CONFIDENCE</div>
          <div style={{ fontSize: '18px', fontWeight: 'bold', color: getConfidenceColor(rec?.confidenceScore || 0) }}>
            {((rec?.confidenceScore || 0) * 100).toFixed(0)}%
          </div>
        </div>
      </div>

      {/* Expected Impact */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr 1fr',
        gap: '10px',
        marginBottom: '16px',
      }}>
        <div style={{ backgroundColor: '#0f0f1e', padding: '10px', borderRadius: '8px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', color: '#666' }}>WIN RATE</div>
          <div style={{ fontSize: '13px', color: '#aaa', marginTop: '4px' }}>
            {currentMetrics?.winRate?.toFixed(1)}%
          </div>
          <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#00ff00', marginTop: '2px' }}>
            → {optimizedMetrics?.winRate?.toFixed(1)}%
          </div>
        </div>
        <div style={{ backgroundColor: '#0f0f1e', padding: '10px', borderRadius: '8px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', color: '#666' }}>RETURN</div>
          <div style={{ fontSize: '13px', color: '#aaa', marginTop: '4px' }}>
            {currentMetrics?.totalReturnPercent?.toFixed(1)}%
          </div>
          <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#00ff00', marginTop: '2px' }}>
            → {optimizedMetrics?.totalReturnPercent?.toFixed(1)}%
          </div>
        </div>
        <div style={{ backgroundColor: '#0f0f1e', padding: '10px', borderRadius: '8px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', color: '#666' }}>RISK</div>
          <div style={{ fontSize: '20px', fontWeight: 'bold', color: getRiskColor(rec?.riskLevel), marginTop: '4px' }}>
            {(rec?.riskLevel || 'med').toUpperCase()}
          </div>
        </div>
      </div>

      {/* Parameter Changes */}
      {rec?.changes?.length > 0 && (
        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '11px', color: '#666', marginBottom: '8px', letterSpacing: '1px' }}>
            SUGGESTED CHANGES
          </div>
          {rec.changes.map((change, idx) => (
            <div key={idx} style={{
              backgroundColor: '#0f0f1e',
              padding: '10px',
              borderRadius: '6px',
              marginBottom: '6px',
              borderLeft: '3px solid #00ff00',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#fff' }}>
                  {change.parameter}
                </span>
                <span style={{ fontSize: '12px', color: '#00ff00' }}>
                  {change.from} → {change.to}
                </span>
              </div>
              <div style={{ fontSize: '11px', color: '#666' }}>{change.reason}</div>
            </div>
          ))}
        </div>
      )}

      {/* AI Insight */}
      {aiAnalysis?.keyInsight && (
        <div style={{
          backgroundColor: '#0f0f1e',
          padding: '12px',
          borderRadius: '8px',
          marginBottom: '16px',
          borderLeft: '3px solid #60a5fa',
        }}>
          <div style={{ fontSize: '10px', color: '#60a5fa', marginBottom: '6px', letterSpacing: '1px' }}>
            KEY INSIGHT
          </div>
          <div style={{ fontSize: '12px', color: '#aaa', lineHeight: '1.5' }}>
            {aiAnalysis.keyInsight}
          </div>
          {aiAnalysis.overfitRisk && (
            <div style={{ fontSize: '11px', marginTop: '8px', color: getRiskColor(aiAnalysis.overfitRisk) }}>
              ⚠️ Overfit risk: {aiAnalysis.overfitRisk} — {aiAnalysis.overfitExplanation}
            </div>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <button
          onClick={() => onApprove(recommendation.id)}
          style={{
            padding: '12px',
            backgroundColor: '#00ff00',
            color: '#000',
            border: 'none',
            borderRadius: '6px',
            fontWeight: 'bold',
            fontSize: '13px',
            cursor: 'pointer',
          }}
          onMouseOver={e => e.target.style.backgroundColor = '#00dd00'}
          onMouseOut={e => e.target.style.backgroundColor = '#00ff00'}
        >
          ✅ Approve & Update
        </button>
        <button
          onClick={() => onReject(recommendation.id)}
          style={{
            padding: '12px',
            backgroundColor: 'transparent',
            color: '#ff6b6b',
            border: '1px solid #ff6b6b',
            borderRadius: '6px',
            fontWeight: 'bold',
            fontSize: '13px',
            cursor: 'pointer',
          }}
          onMouseOver={e => { e.target.style.backgroundColor = 'rgba(255, 107, 107, 0.1)' }}
          onMouseOut={e => { e.target.style.backgroundColor = 'transparent' }}
        >
          ❌ Reject
        </button>
      </div>
    </div>
  )
}
