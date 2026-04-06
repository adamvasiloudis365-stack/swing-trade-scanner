export function BacktestResults({ results, loading, onClose }) {
  if (loading) {
    return (
      <div style={{
        position: 'fixed', top: 0, right: 0, width: '680px', height: '100vh',
        backgroundColor: '#0f0f1e', borderLeft: '3px solid #00ff00',
        overflowY: 'auto', zIndex: 1000, padding: '30px', color: '#fff',
      }}>
        <div style={{ textAlign: 'center', marginTop: '100px' }}>
          <div style={{ fontSize: '32px', marginBottom: '20px' }}>⏳</div>
          <div style={{ fontSize: '18px', color: '#aaa' }}>Running backtest...</div>
        </div>
      </div>
    )
  }

  if (!results) return null

  const { ticker, backtest, metrics, trades } = results

  const winColor = v => v >= 60 ? '#00ff00' : v >= 50 ? '#ffaa00' : '#ff6b6b'
  const pnlColor = v => v >= 0 ? '#00ff00' : '#ff6b6b'

  const exitLabel = reason => {
    switch (reason) {
      case 'profit_target': return { label: '🎯 PROFIT TARGET', color: '#00ff00' }
      case 'stop_loss':     return { label: '🛑 STOP LOSS', color: '#ff4444' }
      case 'signal_exit':   return { label: '📡 SIGNAL EXIT', color: '#60a5fa' }
      case 'max_hold_days': return { label: '⏰ MAX HOLD', color: '#ffaa00' }
      case 'end_of_data':   return { label: '📅 END OF DATA', color: '#888' }
      default:              return { label: reason.toUpperCase(), color: '#888' }
    }
  }

  return (
    <div style={{
      position: 'fixed', top: 0, right: 0, width: '680px', height: '100vh',
      backgroundColor: '#0f0f1e', borderLeft: '3px solid #00ff00',
      overflowY: 'auto', zIndex: 1000, boxShadow: '-5px 0 20px rgba(0,0,0,0.5)',
    }}>
      {/* Header */}
      <div style={{
        padding: '20px', borderBottom: '1px solid #333',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        backgroundColor: '#151520', position: 'sticky', top: 0, zIndex: 10,
      }}>
        <div>
          <div style={{ fontSize: '20px', fontWeight: 'bold', color: '#00ff00' }}>
            📊 {ticker} Backtest — Options Simulation
          </div>
          <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
            {backtest.startDate} → {backtest.endDate} • CALL options, 45 DTE
          </div>
        </div>
        <button onClick={onClose} style={{
          backgroundColor: 'transparent', border: 'none',
          color: '#fff', fontSize: '22px', cursor: 'pointer',
        }}>✕</button>
      </div>

      <div style={{ padding: '20px' }}>
        {/* Summary Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
          <div style={{
            backgroundColor: '#1a1a2e', padding: '18px', borderRadius: '10px',
            border: `2px solid ${winColor(metrics.winRate)}`,
          }}>
            <div style={{ fontSize: '11px', color: '#666', marginBottom: '6px' }}>WIN RATE</div>
            <div style={{ fontSize: '34px', fontWeight: 'bold', color: winColor(metrics.winRate) }}>
              {metrics.winRate.toFixed(1)}%
            </div>
            <div style={{ fontSize: '11px', color: '#aaa', marginTop: '4px' }}>
              {metrics.winningTrades}W / {metrics.losingTrades}L of {metrics.totalTrades} trades
            </div>
          </div>
          <div style={{
            backgroundColor: '#1a1a2e', padding: '18px', borderRadius: '10px',
            border: `2px solid ${pnlColor(metrics.totalReturn)}`,
          }}>
            <div style={{ fontSize: '11px', color: '#666', marginBottom: '6px' }}>TOTAL RETURN</div>
            <div style={{ fontSize: '34px', fontWeight: 'bold', color: pnlColor(metrics.totalReturn) }}>
              {metrics.totalReturnPercent > 0 ? '+' : ''}{metrics.totalReturnPercent.toFixed(1)}%
            </div>
            <div style={{ fontSize: '11px', color: '#aaa', marginTop: '4px' }}>
              ${backtest.initialCapital.toLocaleString()} → ${backtest.finalCapital.toLocaleString()}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '24px' }}>
          <MetricBox label="Avg Win" value={`$${metrics.averageWin.toFixed(0)}`} color="#00ff00" />
          <MetricBox label="Avg Loss" value={`$${Math.abs(metrics.averageLoss).toFixed(0)}`} color="#ff6b6b" />
          <MetricBox label="Profit Factor" value={metrics.profitFactor === Infinity ? '∞' : metrics.profitFactor.toFixed(2)} color="#ffaa00" />
          <MetricBox label="Sharpe" value={metrics.sharpeRatio.toFixed(2)} color={metrics.sharpeRatio > 1 ? '#00ff00' : '#aaa'} />
        </div>

        {/* Trade List */}
        <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#00ff00', marginBottom: '12px', borderBottom: '1px solid #333', paddingBottom: '8px' }}>
          TRADE LOG — {trades.length} OPTIONS TRADES
        </div>

        {trades.map((trade, idx) => {
          const exit = exitLabel(trade.exitReason)
          return (
            <div key={idx} style={{
              backgroundColor: '#1a1a2e', borderRadius: '8px', marginBottom: '12px',
              borderLeft: `4px solid ${trade.profitable ? '#00ff00' : '#ff4444'}`,
              overflow: 'hidden',
            }}>
              {/* Trade header */}
              <div style={{
                padding: '12px 16px', backgroundColor: '#151520',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{
                    backgroundColor: trade.direction === 'PUT' ? '#ff6b6b' : '#00aaff',
                    color: '#000', fontWeight: 'bold',
                    fontSize: '11px', padding: '2px 8px', borderRadius: '4px',
                  }}>
                    {trade.direction === 'PUT' ? '📉 PUT' : '📈 CALL'}
                  </span>
                  <span style={{ fontWeight: 'bold', color: '#fff', fontSize: '13px' }}>
                    Trade #{idx + 1} — ${trade.strikePrice} Strike
                  </span>
                  <span style={{ fontSize: '11px', color: '#666' }}>
                    Exp: {trade.expiryDate}
                  </span>
                </div>
                <div style={{
                  fontWeight: 'bold', fontSize: '16px',
                  color: trade.profitable ? '#00ff00' : '#ff4444',
                }}>
                  {trade.optionPnlPercent >= 0 ? '+' : ''}{trade.optionPnlPercent}%
                </div>
              </div>

              <div style={{ padding: '12px 16px' }}>
                {/* Options contract details */}
                <div style={{
                  display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px',
                  marginBottom: '10px',
                }}>
                  <div style={{ backgroundColor: '#0a0a15', padding: '8px', borderRadius: '6px' }}>
                    <div style={{ fontSize: '10px', color: '#555' }}>PREMIUM / CONTRACT</div>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', marginTop: '2px' }}>
                      ${trade.contractPremium}
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#0a0a15', padding: '8px', borderRadius: '6px' }}>
                    <div style={{ fontSize: '10px', color: '#555' }}>CONTRACTS BOUGHT</div>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', marginTop: '2px' }}>
                      {trade.contracts}x (${(trade.contracts * trade.contractPremium * 100).toFixed(0)} total)
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#0a0a15', padding: '8px', borderRadius: '6px' }}>
                    <div style={{ fontSize: '10px', color: '#555' }}>IMPL. VOLATILITY</div>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#ffaa00', marginTop: '2px' }}>
                      {trade.impliedVol}%
                    </div>
                  </div>
                </div>

                {/* Stock price movement */}
                <div style={{
                  display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px',
                  marginBottom: '10px', fontSize: '12px',
                }}>
                  <div>
                    <div style={{ color: '#555', fontSize: '10px' }}>ENTRY (STOCK)</div>
                    <div style={{ color: '#aaa' }}>${trade.entryPrice.toFixed(2)}</div>
                    <div style={{ color: '#666', fontSize: '10px' }}>{trade.entryDate}</div>
                  </div>
                  <div>
                    <div style={{ color: '#555', fontSize: '10px' }}>EXIT (STOCK)</div>
                    <div style={{ color: '#aaa' }}>${trade.exitPrice.toFixed(2)}</div>
                    <div style={{ color: '#666', fontSize: '10px' }}>{trade.exitDate}</div>
                  </div>
                  <div>
                    <div style={{ color: '#555', fontSize: '10px' }}>STOCK MOVE</div>
                    <div style={{ color: pnlColor(trade.pnlPercent), fontWeight: 'bold' }}>
                      {trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent.toFixed(2)}%
                    </div>
                    <div style={{ color: '#666', fontSize: '10px' }}>{trade.duration}d held</div>
                  </div>
                </div>

                {/* Option P&L */}
                <div style={{
                  backgroundColor: trade.profitable ? 'rgba(0,255,0,0.05)' : 'rgba(255,68,68,0.05)',
                  border: `1px solid ${trade.profitable ? 'rgba(0,255,0,0.2)' : 'rgba(255,68,68,0.2)'}`,
                  borderRadius: '6px', padding: '8px 12px',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  marginBottom: '10px',
                }}>
                  <div style={{ fontSize: '12px', color: '#aaa' }}>
                    Option P&L: <strong style={{ color: pnlColor(trade.optionPnl) }}>
                      {trade.optionPnl >= 0 ? '+' : ''}${Math.abs(trade.optionPnl).toFixed(0)}
                    </strong> ({trade.optionPnlPercent >= 0 ? '+' : ''}{trade.optionPnlPercent}%)
                  </div>
                  <span style={{
                    fontSize: '11px', fontWeight: 'bold', color: exit.color,
                  }}>
                    {exit.label}
                  </span>
                </div>

                {/* Why the trade was entered */}
                {trade.entryReason && (
                  <div style={{ fontSize: '11px' }}>
                    <div style={{ color: '#555', marginBottom: '4px' }}>
                      WHY ENTERED — Signal score: <span style={{ color: trade.direction === 'PUT' ? '#ff6b6b' : '#00ff00' }}>{trade.entryReason.score}</span>
                      {' '}<span style={{ color: '#444' }}>({trade.direction === 'PUT' ? 'bearish — bought PUT' : 'bullish — bought CALL'})</span>
                    </div>
                    {trade.entryReason.reasons.map((r, i) => (
                      <div key={i} style={{ color: '#666', marginBottom: '2px' }}>• {r}</div>
                    ))}
                  </div>
                )}

                {/* What went wrong on losers */}
                {!trade.profitable && trade.mistakeAnalysis && (
                  <div style={{
                    marginTop: '8px', padding: '8px', borderRadius: '4px',
                    backgroundColor: 'rgba(255,68,68,0.08)', border: '1px solid rgba(255,68,68,0.2)',
                    fontSize: '11px', color: '#ff8888',
                  }}>
                    📚 <strong>Lesson:</strong> {trade.mistakeAnalysis}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MetricBox({ label, value, color }) {
  return (
    <div style={{
      backgroundColor: '#1a1a2e', padding: '10px', borderRadius: '6px', textAlign: 'center',
    }}>
      <div style={{ fontSize: '10px', color: '#666', marginBottom: '6px' }}>{label}</div>
      <div style={{ fontSize: '18px', fontWeight: 'bold', color }}>{value}</div>
    </div>
  )
}
