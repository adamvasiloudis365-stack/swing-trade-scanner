import { useState } from 'react'
import { ParameterRecommendation } from './ParameterRecommendation'

export function OptimizationDashboard({
  selectedStock,
  onRunOptimization,
  recommendation,
  optimizing,
  parameters,
  learningStats,
  history,
  onApprove,
  onReject,
  autoLearnStatus,
  onToggleAutoLearn,
}) {
  const [activeTab, setActiveTab] = useState('optimize')

  const tabs = [
    { id: 'optimize', label: '🧠 Optimize' },
    { id: 'parameters', label: '⚙️ Parameters' },
    { id: 'history', label: '📜 History' },
  ]

  return (
    <div style={{
      backgroundColor: '#0f0f1e',
      color: '#fff',
      minHeight: '100vh',
      fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
    }}>
      {/* Header */}
      <div style={{
        padding: '24px 32px',
        borderBottom: '1px solid #333',
        backgroundColor: '#151520',
      }}>
        <h2 style={{ margin: 0, fontSize: '24px', color: '#00ff00' }}>🧠 ML Strategy Optimizer</h2>
        <p style={{ margin: '6px 0 0', color: '#666', fontSize: '13px' }}>
          AI agent tests 500+ parameter combinations and learns to improve your win rate
        </p>
      </div>

      {/* Stats Bar */}
      {learningStats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '1px',
          backgroundColor: '#333',
          borderBottom: '1px solid #333',
        }}>
          {[
            { label: 'Optimizations Run', value: learningStats.totalOptimizations },
            { label: 'Approved', value: learningStats.approved },
            { label: 'Rejected', value: learningStats.rejected },
            { label: 'Trades Recorded', value: learningStats.totalTradesRecorded },
          ].map(stat => (
            <div key={stat.label} style={{
              backgroundColor: '#151520',
              padding: '12px 20px',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: '11px', color: '#666' }}>{stat.label}</div>
              <div style={{ fontSize: '20px', fontWeight: 'bold', color: '#00ff00', marginTop: '4px' }}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '0',
        borderBottom: '1px solid #333',
        backgroundColor: '#151520',
      }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '12px 24px',
              backgroundColor: 'transparent',
              color: activeTab === tab.id ? '#00ff00' : '#666',
              border: 'none',
              borderBottom: activeTab === tab.id ? '2px solid #00ff00' : '2px solid transparent',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: activeTab === tab.id ? 'bold' : 'normal',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ padding: '24px 32px' }}>

        {/* ── Optimize Tab ── */}
        {activeTab === 'optimize' && (
          <div>

            {/* Auto-Learner Panel */}
            {autoLearnStatus && (
              <div style={{
                backgroundColor: '#1a1a2e',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '20px',
                border: `1px solid ${autoLearnStatus.isRunning ? '#00ff00' : '#333'}`,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: autoLearnStatus.isRunning ? '#00ff00' : '#aaa' }}>
                      {autoLearnStatus.isRunning ? '🤖 Auto-Learner Running' : '🤖 Auto-Learner Stopped'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>
                      {autoLearnStatus.isRunning
                        ? autoLearnStatus.phase === 'waiting'
                          ? `Next cycle in ${autoLearnStatus.nextCycleInMinutes} min`
                          : `Analyzing ${autoLearnStatus.currentTicker || '...'} (${autoLearnStatus.currentIndex}/${autoLearnStatus.totalTickers})`
                        : 'Automatically tests all stocks and improves strategy 24/7'}
                    </div>
                  </div>
                  <button
                    onClick={onToggleAutoLearn}
                    style={{
                      padding: '8px 18px',
                      backgroundColor: autoLearnStatus.isRunning ? '#ff4444' : '#00ff00',
                      color: '#000',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 'bold',
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {autoLearnStatus.isRunning ? '⏹ Stop' : '▶ Start'}
                  </button>
                </div>

                {/* Progress bar */}
                {autoLearnStatus.isRunning && autoLearnStatus.phase !== 'waiting' && (
                  <div style={{ marginBottom: '12px' }}>
                    <div style={{ height: '4px', backgroundColor: '#333', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${autoLearnStatus.progressPercent}%`,
                        backgroundColor: '#00ff00',
                        transition: 'width 0.5s ease',
                      }} />
                    </div>
                    <div style={{ fontSize: '10px', color: '#666', marginTop: '4px', textAlign: 'right' }}>
                      {autoLearnStatus.progressPercent}% of cycle complete
                    </div>
                  </div>
                )}

                {/* Stats row */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '12px' }}>
                  {[
                    { label: 'Cycles', value: autoLearnStatus.completedCycles },
                    { label: 'Optimized', value: autoLearnStatus.totalOptimizations },
                    { label: 'Approved', value: autoLearnStatus.autoApproved },
                    { label: 'Errors', value: autoLearnStatus.errors },
                  ].map(stat => (
                    <div key={stat.label} style={{ backgroundColor: '#0f0f1e', padding: '8px', borderRadius: '6px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#666' }}>{stat.label}</div>
                      <div style={{ fontSize: '16px', fontWeight: 'bold', color: stat.label === 'Errors' && stat.value > 0 ? '#ff6b6b' : '#00ff00' }}>
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live log */}
                {autoLearnStatus.log && autoLearnStatus.log.length > 0 && (
                  <div style={{
                    backgroundColor: '#0a0a15',
                    borderRadius: '6px',
                    padding: '10px',
                    maxHeight: '140px',
                    overflowY: 'auto',
                    fontFamily: 'monospace',
                  }}>
                    {autoLearnStatus.log.slice(0, 8).map((entry, i) => (
                      <div key={i} style={{ fontSize: '11px', color: i === 0 ? '#fff' : '#555', marginBottom: '3px' }}>
                        <span style={{ color: '#444', marginRight: '6px' }}>
                          {new Date(entry.time).toLocaleTimeString()}
                        </span>
                        {entry.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Run optimization */}
            <div style={{
              backgroundColor: '#1a1a2e',
              borderRadius: '12px',
              padding: '20px',
              marginBottom: '20px',
            }}>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', marginBottom: '8px' }}>
                Run ML Optimization
              </div>
              <div style={{ fontSize: '12px', color: '#666', marginBottom: '16px', lineHeight: '1.5' }}>
                The agent will test <strong style={{ color: '#aaa' }}>500+ parameter combinations</strong> on{' '}
                {selectedStock
                  ? <strong style={{ color: '#00ff00' }}>{selectedStock.ticker}</strong>
                  : 'the selected stock'}
                , then use AI to analyze results and recommend improvements.
              </div>

              {!selectedStock && (
                <div style={{
                  padding: '10px',
                  backgroundColor: 'rgba(255, 170, 0, 0.1)',
                  border: '1px solid #ffaa00',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#ffaa00',
                  marginBottom: '12px',
                }}>
                  ⚠️ Select a stock first from the scanner
                </div>
              )}

              <button
                onClick={() => selectedStock && onRunOptimization(selectedStock.ticker)}
                disabled={optimizing || !selectedStock}
                style={{
                  width: '100%',
                  padding: '14px',
                  backgroundColor: optimizing || !selectedStock ? '#333' : '#00ff00',
                  color: optimizing || !selectedStock ? '#666' : '#000',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: 'bold',
                  fontSize: '14px',
                  cursor: optimizing || !selectedStock ? 'not-allowed' : 'pointer',
                }}
              >
                {optimizing
                  ? '⏳ Running optimization (~15 seconds)...'
                  : `🚀 Run ML Optimization${selectedStock ? ` on ${selectedStock.ticker}` : ''}`}
              </button>
            </div>

            {/* Pending recommendation */}
            {recommendation && (
              <ParameterRecommendation
                recommendation={recommendation}
                onApprove={onApprove}
                onReject={onReject}
              />
            )}

            {/* How it works */}
            {!recommendation && !optimizing && (
              <div style={{
                backgroundColor: '#1a1a2e',
                borderRadius: '12px',
                padding: '20px',
              }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#aaa', marginBottom: '12px' }}>
                  How the ML Agent Works
                </div>
                {[
                  { step: '1', title: 'Grid Search', desc: 'Tests 500+ combinations of model weights, entry/exit thresholds, stop loss, profit target' },
                  { step: '2', title: 'Fine-Tuning', desc: 'Narrows in around the best results with 200+ additional precision tests' },
                  { step: '3', title: 'AI Analysis', desc: 'Claude analyzes patterns across top performers and explains WHY they work' },
                  { step: '4', title: 'Recommendation', desc: 'Agent generates actionable changes with confidence scores and expected impact' },
                  { step: '5', title: 'You Decide', desc: 'Approve to update live strategy, or reject to keep current settings' },
                ].map(item => (
                  <div key={item.step} style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      backgroundColor: '#00ff00',
                      color: '#000',
                      fontWeight: 'bold',
                      fontSize: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>{item.step}</div>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#fff' }}>{item.title}</div>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Parameters Tab ── */}
        {activeTab === 'parameters' && parameters && (
          <div>
            <div style={{ fontSize: '13px', color: '#666', marginBottom: '16px' }}>
              Current active trading parameters
            </div>

            {/* Model Weights */}
            <div style={{ backgroundColor: '#1a1a2e', borderRadius: '12px', padding: '20px', marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#00ff00', marginBottom: '16px' }}>
                ENSEMBLE MODEL WEIGHTS
              </div>
              {Object.entries(parameters.weights || {}).map(([model, weight]) => (
                <div key={model} style={{ marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', color: '#aaa', textTransform: 'uppercase' }}>{model}</span>
                    <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#fff' }}>
                      {(weight * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div style={{ height: '6px', backgroundColor: '#333', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%',
                      width: `${weight * 100}%`,
                      backgroundColor: '#00ff00',
                      transition: 'width 0.3s ease',
                    }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Other Parameters */}
            <div style={{ backgroundColor: '#1a1a2e', borderRadius: '12px', padding: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#00ff00', marginBottom: '16px' }}>
                TRADE PARAMETERS
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {[
                  { label: 'Entry Threshold', value: parameters.entryThreshold },
                  { label: 'Exit Threshold', value: parameters.exitThreshold },
                  { label: 'Stop Loss', value: `${parameters.stopLossPercent}%` },
                  { label: 'Profit Target', value: `${parameters.profitTargetPercent}%` },
                  { label: 'Max Hold Days', value: `${parameters.maxHoldDays}d` },
                  { label: 'Risk Per Trade', value: `${parameters.riskPerTrade}%` },
                ].map(param => (
                  <div key={param.label} style={{ backgroundColor: '#0f0f1e', padding: '12px', borderRadius: '8px' }}>
                    <div style={{ fontSize: '11px', color: '#666' }}>{param.label}</div>
                    <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#fff', marginTop: '4px' }}>
                      {param.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── History Tab ── */}
        {activeTab === 'history' && (
          <div>
            {(!history || history.length === 0) ? (
              <div style={{ textAlign: 'center', padding: '40px', color: '#666' }}>
                No optimization history yet. Run your first optimization above.
              </div>
            ) : (
              history.slice().reverse().map((entry, idx) => (
                <div key={idx} style={{
                  backgroundColor: '#1a1a2e',
                  borderRadius: '8px',
                  padding: '16px',
                  marginBottom: '12px',
                  borderLeft: `3px solid ${entry.action === 'approved' ? '#00ff00' : '#ff6b6b'}`,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{
                      fontSize: '12px',
                      fontWeight: 'bold',
                      color: entry.action === 'approved' ? '#00ff00' : '#ff6b6b',
                    }}>
                      {entry.action === 'approved' ? '✅ APPROVED' : '❌ REJECTED'}
                    </span>
                    <span style={{ fontSize: '11px', color: '#666' }}>
                      {new Date(entry.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                  {entry.action === 'approved' && entry.expectedMetrics && (
                    <div style={{ fontSize: '12px', color: '#aaa' }}>
                      Expected win rate: {entry.expectedMetrics.winRate}% •
                      Return: {entry.expectedMetrics.totalReturnPercent}%
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
