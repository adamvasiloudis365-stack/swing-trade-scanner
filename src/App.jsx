import { useState, useMemo, useEffect } from 'react'
import { stocks } from './data/stocks'
import { sectors } from './data/sectors'
import { StockCard } from './components/StockCard'
import { StockDetail } from './components/StockDetail'
import { OptimizationDashboard } from './components/OptimizationDashboard'
import { TeamDashboard } from './components/TeamDashboard'
import { analyzeStock } from './services/aiAnalysis'
import {
  runOptimization,
  approveRecommendation,
  rejectRecommendation,
  getParameters,
  getOptimizationHistory,
  fetchLivePrices,
  getAutoLearnStatus,
  startAutoLearn,
  stopAutoLearn,
} from './services/api'

// ─── Professional color palette ──────────────────────────────────────────────
const C = {
  bg:          '#0b0e11',
  surface:     '#141820',
  surfaceAlt:  '#1a2030',
  border:      '#1e2a3a',
  borderLight: '#2a3a4a',
  text:        '#e8eaed',
  textSec:     '#8b949e',
  textMuted:   '#484f58',
  accent:      '#3b82f6',
  accentDim:   '#1d4ed8',
  green:       '#10b981',
  greenDim:    'rgba(16,185,129,0.12)',
  red:         '#ef4444',
  redDim:      'rgba(239,68,68,0.12)',
  purple:      '#8b5cf6',
  orange:      '#f59e0b',
  sidebar:     '#0d1117',
  sidebarHov:  '#161b22',
}

export { C as COLORS }

const NAV_ITEMS = [
  { id: 'scanner', label: 'Scanner',   icon: 'S' },
  { id: 'team',    label: 'AI Team',   icon: 'T' },
  { id: 'ml',      label: 'Optimizer', icon: 'O' },
]

export default function App() {
  const [activeView, setActiveView] = useState('scanner')
  const [selectedSector, setSelectedSector] = useState('Technology')
  const [selectedStock, setSelectedStock] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [livePrices, setLivePrices] = useState({})
  const [pricesLoading, setPricesLoading] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [sidebarHover, setSidebarHover] = useState(null)

  // ML / Optimization state
  const [mlRecommendation, setMlRecommendation] = useState(null)
  const [optimizing, setOptimizing] = useState(false)
  const [activeParameters, setActiveParameters] = useState(null)
  const [learningStats, setLearningStats] = useState(null)
  const [optimizationHistory, setOptimizationHistory] = useState([])
  const [autoLearnStatus, setAutoLearnStatus] = useState(null)

  useEffect(() => {
    getParameters()
      .then(data => { setActiveParameters(data.parameters); setLearningStats(data.stats) })
      .catch(() => {})

    getOptimizationHistory()
      .then(data => setOptimizationHistory(data.history || []))
      .catch(() => {})

    const allTickers = Object.values(stocks).flat().map(s => s.ticker)
    const uniqueTickers = [...new Set(allTickers)]
    const loadPrices = () => {
      setPricesLoading(true)
      fetchLivePrices(uniqueTickers)
        .then(quotes => { setLivePrices(quotes); setPricesLoading(false); setLastUpdated(new Date()) })
        .catch(() => setPricesLoading(false))
    }
    loadPrices()
    const priceInterval = setInterval(loadPrices, 60000)

    const pollAutoLearn = () => {
      getAutoLearnStatus().then(status => setAutoLearnStatus(status)).catch(() => {})
    }
    pollAutoLearn()
    const autoLearnInterval = setInterval(pollAutoLearn, 4000)

    return () => { clearInterval(priceInterval); clearInterval(autoLearnInterval) }
  }, [])

  const currentSectorStocks = useMemo(() => {
    const base = stocks[selectedSector] || []
    return base.map(stock => {
      const live = livePrices[stock.ticker]
      if (!live) return stock
      return { ...stock, price: live.price || stock.price, change: live.change || stock.change, volume: live.volume || stock.volume, high52w: live.high52w || stock.high52w, low52w: live.low52w || stock.low52w, name: live.name || stock.name }
    })
  }, [selectedSector, livePrices])
  const currentSectorObj = useMemo(() => sectors.find(s => s.name === selectedSector), [selectedSector])
  const highAdrCount = useMemo(() => currentSectorStocks.filter(s => s.adr >= 3).length, [currentSectorStocks])
  const sectorColor = currentSectorObj?.color || '#fff'

  const handleStockSelect = async (stock) => {
    setSelectedStock(stock)
    setAnalysis(null)
    setAnalysisLoading(true)
    try { const result = await analyzeStock(stock); setAnalysis(result) }
    catch (err) { console.error('Analysis failed:', err) }
    finally { setAnalysisLoading(false) }
  }

  const handleRunOptimization = async (ticker) => {
    setOptimizing(true); setMlRecommendation(null)
    try { const result = await runOptimization(ticker); setMlRecommendation(result) }
    catch (err) { console.error('Optimization failed:', err); alert(`Optimization failed: ${err.message}\n\nMake sure the backend is running:\nnpm run server`) }
    finally { setOptimizing(false) }
  }

  const handleApprove = async (id) => {
    try {
      const result = await approveRecommendation(id)
      setActiveParameters(result.newParameters); setMlRecommendation(null)
      const histData = await getOptimizationHistory(); setOptimizationHistory(histData.history || [])
      const paramData = await getParameters(); setLearningStats(paramData.stats)
    } catch (err) { alert(`Failed to approve: ${err.message}`) }
  }

  const handleReject = async (id) => {
    try { await rejectRecommendation(id); setMlRecommendation(null); const histData = await getOptimizationHistory(); setOptimizationHistory(histData.history || []) }
    catch (err) { alert(`Failed to reject: ${err.message}`) }
  }

  const handleToggleAutoLearn = async () => {
    try {
      if (autoLearnStatus?.isRunning) { await stopAutoLearn() } else { await startAutoLearn() }
      const status = await getAutoLearnStatus(); setAutoLearnStatus(status)
    } catch (err) { console.error('Auto-learn toggle failed:', err) }
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: C.bg, color: C.text, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" }}>

      {/* ── Left Sidebar ── */}
      <div style={{
        width: '56px', minHeight: '100vh', backgroundColor: C.sidebar,
        borderRight: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column',
        alignItems: 'center', paddingTop: '16px', position: 'fixed', left: 0, top: 0, zIndex: 100,
      }}>
        {/* Logo */}
        <div style={{
          width: '32px', height: '32px', borderRadius: '8px', backgroundColor: C.accent,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '14px', fontWeight: '700', color: '#fff', marginBottom: '24px',
        }}>ST</div>

        {/* Nav items */}
        {NAV_ITEMS.map(item => {
          const isActive = activeView === item.id
          return (
            <div
              key={item.id}
              onClick={() => setActiveView(item.id)}
              onMouseEnter={() => setSidebarHover(item.id)}
              onMouseLeave={() => setSidebarHover(null)}
              style={{
                width: '40px', height: '40px', borderRadius: '8px', marginBottom: '4px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', position: 'relative',
                backgroundColor: isActive ? C.surfaceAlt : sidebarHover === item.id ? C.sidebarHov : 'transparent',
                borderLeft: isActive ? `2px solid ${C.accent}` : '2px solid transparent',
                transition: 'all 0.15s ease',
              }}
            >
              <span style={{
                fontSize: '14px', fontWeight: '600',
                color: isActive ? C.accent : C.textMuted,
              }}>{item.icon}</span>

              {/* Tooltip */}
              {sidebarHover === item.id && (
                <div style={{
                  position: 'absolute', left: '52px', top: '50%', transform: 'translateY(-50%)',
                  backgroundColor: '#1f2937', color: C.text, padding: '5px 10px', borderRadius: '6px',
                  fontSize: '12px', fontWeight: '500', whiteSpace: 'nowrap', zIndex: 200,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                }}>{item.label}</div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Main Content ── */}
      <div style={{ flex: 1, marginLeft: '56px', display: 'flex', flexDirection: 'column' }}>

        {/* Top Status Bar */}
        <div style={{
          padding: '10px 28px', borderBottom: `1px solid ${C.border}`, backgroundColor: C.sidebar,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span style={{ fontSize: '14px', fontWeight: '600', color: C.text, letterSpacing: '-0.01em' }}>
              Swing Trade Scanner
            </span>
            <span style={{ fontSize: '11px', color: C.textMuted }}>
              {activeView === 'scanner' ? 'Stock Scanner' : activeView === 'ml' ? 'ML Optimizer' : 'AI Trading Team'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', fontSize: '11px' }}>
            {activeParameters && (
              <span style={{ color: C.textMuted }}>
                SL {activeParameters.stopLossPercent}% / Target {activeParameters.profitTargetPercent}%
              </span>
            )}
            {pricesLoading
              ? <span style={{ color: C.orange }}>Updating...</span>
              : Object.keys(livePrices).length > 0
                ? <span style={{ color: C.green }}>
                    <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', backgroundColor: C.green, marginRight: '6px' }} />
                    {Object.keys(livePrices).length} stocks
                    {lastUpdated && <span style={{ color: C.textMuted, marginLeft: '8px' }}>{lastUpdated.toLocaleTimeString()}</span>}
                  </span>
                : <span style={{ color: C.textMuted }}>Offline</span>
            }
          </div>
        </div>

        {/* ── Scanner View ── */}
        {activeView === 'scanner' && (
          <>
            {/* Sector bar */}
            <div style={{ padding: '12px 28px', borderBottom: `1px solid ${C.border}`, backgroundColor: C.sidebar }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', flex: 1 }}>
                  {sectors.map(sector => (
                    <button
                      key={sector.name}
                      onClick={() => { setSelectedSector(sector.name); setSelectedStock(null); setAnalysis(null) }}
                      style={{
                        padding: '6px 12px',
                        backgroundColor: selectedSector === sector.name ? C.surfaceAlt : 'transparent',
                        color: selectedSector === sector.name ? C.text : C.textMuted,
                        border: selectedSector === sector.name ? `1px solid ${C.borderLight}` : '1px solid transparent',
                        borderRadius: '6px', cursor: 'pointer', fontSize: '11px',
                        fontWeight: selectedSector === sector.name ? '600' : '400', whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease',
                      }}
                    >{sector.name}</button>
                  ))}
                </div>
                <div style={{ fontSize: '11px', color: C.textMuted, whiteSpace: 'nowrap' }}>
                  <span style={{ color: C.green, fontWeight: '600' }}>{highAdrCount}</span>/{currentSectorStocks.length} high ADR
                </div>
              </div>
            </div>

            {/* Stock Grid */}
            <div style={{ padding: '20px 28px', flex: 1 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '8px' }}>
                {currentSectorStocks.map(stock => (
                  <StockCard key={stock.ticker} stock={stock} onClick={() => handleStockSelect(stock)} sectorColor={sectorColor} />
                ))}
              </div>
            </div>

            {selectedStock && (
              <StockDetail stock={selectedStock} analysis={analysis} loading={analysisLoading}
                onClose={() => { setSelectedStock(null); setAnalysis(null) }} sectorColor={sectorColor} />
            )}
          </>
        )}

        {/* ── Team View ── */}
        {activeView === 'team' && <TeamDashboard />}

        {/* ── ML Optimizer View ── */}
        {activeView === 'ml' && (
          <OptimizationDashboard
            selectedStock={selectedStock} onRunOptimization={handleRunOptimization}
            recommendation={mlRecommendation} optimizing={optimizing}
            parameters={activeParameters} learningStats={learningStats}
            history={optimizationHistory} onApprove={handleApprove} onReject={handleReject}
            autoLearnStatus={autoLearnStatus} onToggleAutoLearn={handleToggleAutoLearn}
          />
        )}
      </div>
    </div>
  )
}
