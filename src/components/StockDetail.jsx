import { useState } from 'react'
import { runBacktest } from '../services/api'
import { BacktestResults } from './BacktestResults'

export function StockDetail({ stock, analysis, loading, onClose, sectorColor }) {
  const [backtestResults, setBacktestResults] = useState(null)
  const [backtestLoading, setBacktestLoading] = useState(false)
  const [showBacktest, setShowBacktest] = useState(false)
  const getRecommendationColor = (rec) => {
    switch (rec) {
      case 'STRONG BUY':
        return '#00ff00';
      case 'BUY':
        return '#00dd00';
      case 'HOLD':
        return '#ffaa00';
      case 'SELL':
        return '#ff6600';
      case 'STRONG SELL':
        return '#ff0000';
      default:
        return '#aaa';
    }
  };

  const percentToHigh = ((stock.high52w - stock.price) / stock.price * 100).toFixed(1);
  const percentToLow = ((stock.price - stock.low52w) / stock.low52w * 100).toFixed(1);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      right: 0,
      width: '500px',
      height: '100vh',
      backgroundColor: '#0f0f1e',
      borderLeft: `3px solid ${sectorColor}`,
      overflowY: 'auto',
      zIndex: 1000,
      animation: 'slideIn 0.3s ease',
      boxShadow: '-5px 0 20px rgba(0, 0, 0, 0.5)',
    }}>
      <style>{`
        @keyframes slideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
      `}</style>

      {/* Header */}
      <div style={{
        padding: '20px',
        borderBottom: '1px solid #333',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: sectorColor }}>
            {stock.ticker}
          </div>
          <div style={{ fontSize: '14px', color: '#aaa' }}>{stock.name}</div>
        </div>
        <button
          onClick={onClose}
          style={{
            backgroundColor: 'transparent',
            border: 'none',
            color: '#fff',
            fontSize: '24px',
            cursor: 'pointer',
            padding: '0',
          }}
        >
          ✕
        </button>
      </div>

      {/* Price Section */}
      <div style={{ padding: '20px', borderBottom: '1px solid #333' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <div>
            <div style={{ fontSize: '12px', color: '#666' }}>PRICE</div>
            <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#fff' }}>
              ${stock.price.toFixed(2)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>24H CHANGE</div>
            <div style={{
              fontSize: '24px',
              fontWeight: 'bold',
              color: stock.change >= 0 ? '#00ff00' : '#ff0000',
            }}>
              {stock.change > 0 ? '+' : ''}{stock.change.toFixed(2)}%
            </div>
          </div>
        </div>

        {/* Price Range */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '15px',
          fontSize: '12px',
        }}>
          <div style={{ backgroundColor: '#1a1a2e', padding: '10px', borderRadius: '6px' }}>
            <div style={{ color: '#666' }}>52W HIGH</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#aaa', marginTop: '5px' }}>
              ${stock.high52w.toFixed(2)}
            </div>
            <div style={{ color: '#00ff00', fontSize: '11px', marginTop: '3px' }}>
              +{percentToHigh}% away
            </div>
          </div>
          <div style={{ backgroundColor: '#1a1a2e', padding: '10px', borderRadius: '6px' }}>
            <div style={{ color: '#666' }}>52W LOW</div>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#aaa', marginTop: '5px' }}>
              ${stock.low52w.toFixed(2)}
            </div>
            <div style={{ color: '#ff6b6b', fontSize: '11px', marginTop: '3px' }}>
              +{percentToLow}% from low
            </div>
          </div>
        </div>
      </div>

      {/* AI Analysis Section */}
      <div style={{ padding: '20px', borderBottom: '1px solid #333' }}>
        <div style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '15px', color: sectorColor }}>
          AI ANALYSIS
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '20px', color: '#666' }}>
            Analyzing with AI... ⏳
          </div>
        ) : analysis ? (
          <>
            {/* Recommendation Badge */}
            <div style={{
              backgroundColor: getRecommendationColor(analysis.recommendation),
              color: '#000',
              padding: '12px',
              borderRadius: '6px',
              fontWeight: 'bold',
              textAlign: 'center',
              marginBottom: '15px',
              fontSize: '16px',
            }}>
              {analysis.recommendation}
            </div>

            {/* Probability */}
            <div style={{ marginBottom: '15px' }}>
              <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>
                3%+ MOVE PROBABILITY
              </div>
              <div style={{
                height: '8px',
                backgroundColor: '#333',
                borderRadius: '4px',
                overflow: 'hidden',
              }}>
                <div style={{
                  height: '100%',
                  width: `${analysis.probability}%`,
                  backgroundColor: analysis.probability > 65 ? '#00ff00' : analysis.probability > 50 ? '#ffaa00' : '#ff6b6b',
                  transition: 'width 0.3s ease',
                }}></div>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', marginTop: '5px', color: '#fff' }}>
                {analysis.probability}%
              </div>
            </div>

            {/* Reason */}
            <div style={{
              backgroundColor: '#1a1a2e',
              padding: '12px',
              borderRadius: '6px',
              fontSize: '13px',
              color: '#aaa',
              lineHeight: '1.5',
            }}>
              {analysis.reason}
            </div>
          </>
        ) : null}
      </div>

      {/* Technical Indicators */}
      <div style={{ padding: '20px', borderBottom: '1px solid #333' }}>
        <div style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '15px', color: sectorColor }}>
          TECHNICAL INDICATORS
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px',
          marginBottom: '15px',
        }}>
          {/* RSI */}
          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>RSI (14)</div>
            <div style={{
              fontSize: '20px',
              fontWeight: 'bold',
              marginTop: '8px',
              color: stock.rsi > 70 ? '#ff6b6b' : stock.rsi < 30 ? '#00ff00' : '#aaa',
            }}>
              {stock.rsi}
            </div>
            <div style={{ fontSize: '10px', color: '#666', marginTop: '5px' }}>
              {stock.rsi > 70 ? 'Overbought' : stock.rsi < 30 ? 'Oversold' : 'Neutral'}
            </div>
          </div>

          {/* MACD */}
          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>MACD</div>
            <div style={{
              fontSize: '20px',
              fontWeight: 'bold',
              marginTop: '8px',
              color: stock.macd > 0 ? '#00ff00' : '#ff6b6b',
            }}>
              {stock.macd.toFixed(2)}
            </div>
            <div style={{ fontSize: '10px', color: '#666', marginTop: '5px' }}>
              {stock.macd > 0 ? 'Bullish' : 'Bearish'}
            </div>
          </div>

          {/* ADR */}
          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>ADR (Volatility)</div>
            <div style={{
              fontSize: '20px',
              fontWeight: 'bold',
              marginTop: '8px',
              color: stock.adr >= 3 ? '#00ff00' : '#aaa',
            }}>
              {stock.adr.toFixed(2)}%
            </div>
            <div style={{ fontSize: '10px', color: '#666', marginTop: '5px' }}>
              {stock.adr >= 3 ? 'High' : stock.adr >= 2 ? 'Moderate' : 'Low'}
            </div>
          </div>

          {/* Volume */}
          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>VOLUME</div>
            <div style={{ fontSize: '20px', fontWeight: 'bold', marginTop: '8px', color: '#aaa' }}>
              {(stock.volume / 1000000).toFixed(0)}M
            </div>
            <div style={{ fontSize: '10px', color: '#666', marginTop: '5px' }}>
              Daily average
            </div>
          </div>
        </div>

        {/* Moving Averages */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px',
        }}>
          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>50-Day MA</div>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '8px', color: '#aaa' }}>
              ${stock.ma50.toFixed(2)}
            </div>
            <div style={{
              fontSize: '10px',
              color: stock.price > stock.ma50 ? '#00ff00' : '#ff6b6b',
              marginTop: '5px',
            }}>
              {stock.price > stock.ma50 ? 'Above' : 'Below'} MA
            </div>
          </div>

          <div style={{ backgroundColor: '#1a1a2e', padding: '12px', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', color: '#666' }}>200-Day MA</div>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '8px', color: '#aaa' }}>
              ${stock.ma200.toFixed(2)}
            </div>
            <div style={{
              fontSize: '10px',
              color: stock.price > stock.ma200 ? '#00ff00' : '#ff6b6b',
              marginTop: '5px',
            }}>
              {stock.price > stock.ma200 ? 'Above' : 'Below'} MA
            </div>
          </div>
        </div>
      </div>

      {/* Backtest Button */}
      <div style={{
        padding: '20px',
        borderTop: '1px solid #333',
      }}>
        <button
          onClick={async () => {
            setShowBacktest(true)
            setBacktestLoading(true)
            try {
              const results = await runBacktest(stock.ticker)
              setBacktestResults(results)
            } catch (error) {
              console.error('Backtest error:', error)
              alert(`Backtest failed: ${error.message}`)
            } finally {
              setBacktestLoading(false)
            }
          }}
          style={{
            width: '100%',
            padding: '14px',
            backgroundColor: '#00ff00',
            color: '#000',
            border: 'none',
            borderRadius: '6px',
            fontWeight: 'bold',
            fontSize: '14px',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
          }}
          onMouseOver={(e) => {
            e.target.style.backgroundColor = '#00dd00'
            e.target.style.boxShadow = '0 0 20px rgba(0, 255, 0, 0.3)'
          }}
          onMouseOut={(e) => {
            e.target.style.backgroundColor = '#00ff00'
            e.target.style.boxShadow = 'none'
          }}
        >
          📊 Run 1-Year Backtest
        </button>
      </div>

      {/* Footer Note */}
      <div style={{
        padding: '20px',
        fontSize: '11px',
        color: '#666',
        textAlign: 'center',
        borderTop: '1px solid #333',
      }}>
        {analysis?.isMock ? (
          <>
            <div>📊 Analysis based on technical indicators</div>
            <div style={{ marginTop: '8px' }}>🔌 Set VITE_ANTHROPIC_API_KEY for real AI analysis</div>
          </>
        ) : (
          <div>🤖 Analysis provided by Claude AI</div>
        )}
      </div>

      {/* Backtest Results Panel */}
      {showBacktest && (
        <BacktestResults
          results={backtestResults}
          loading={backtestLoading}
          onClose={() => {
            setShowBacktest(false)
            setBacktestResults(null)
          }}
        />
      )}
    </div>
  );
}
