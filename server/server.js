import express from 'express'
import cors from 'cors'
import { fetchHistoricalData, getCachedData, fetchBulkQuotes, fetchQuote } from './services/dataFetcher.js'
import { runBacktest } from './services/backtest.js'
import {
  runLearningCycle,
  approveRecommendation,
  rejectRecommendation,
  getActiveParameters,
  getPendingRecommendation,
  getOptimizationHistory,
  getLearningStats,
} from './services/learningEngine.js'
import {
  startAutoLearner,
  stopAutoLearner,
  getAutoLearnerStatus,
} from './services/autoLearner.js'
import {
  startSimulationTeam,
  stopSimulationTeam,
  getSimulationTeamStatus,
  getTeamLeader,
  getRecentTrades,
  getAuditLog,
  getTickerMemory,
} from './services/simulationTeam.js'
import {
  startResearchEngine,
  stopResearchEngine,
  getResearchStatus,
  getKnowledgeBase,
  getTopInsights,
} from './services/researchEngine.js'
import {
  getBarthomuelStatus,
  generateRiskReport,
  acknowledgeAlert,
} from './services/barthomuel.js'
import {
  startPicker,
  stopPicker,
  getPicks,
  forceRefresh,
} from './services/tradePicker.js'
import {
  startRegimeDetector,
  stopRegimeDetector,
  getMarketRegime,
} from './services/marketRegime.js'
import { getPickPerformance, getTrackedPicks, getSignalFeedback, updateOutcomes } from './services/pickTracker.js'
import {
  getAlerts,
  acknowledgeAlert as acknowledgePickAlert,
} from './services/alertEngine.js'
import { getCircuitBreakerStatus } from './services/riskManager.js'

const app = express()
const PORT = process.env.PORT || 3001

// Middleware
app.use(cors())
app.use(express.json())

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Get historical OHLCV data for a stock
app.get('/api/historical/:ticker', async (req, res) => {
  try {
    const { ticker } = req.params
    const days = parseInt(req.query.days) || 250

    console.log(`Fetching historical data for ${ticker} (${days} days)`)

    // Try cache first
    const cachedData = await getCachedData(ticker, days)
    if (cachedData && cachedData.length > 0) {
      console.log(`Returning cached data for ${ticker}`)
      return res.json({
        ticker,
        days,
        dataPoints: cachedData.length,
        data: cachedData,
        source: 'cache',
      })
    }

    // Fetch from yfinance if not cached
    const data = await fetchHistoricalData(ticker, days)
    if (!data || data.length === 0) {
      return res.status(404).json({ error: `No data found for ${ticker}` })
    }

    console.log(`Fetched ${data.length} days of data for ${ticker}`)
    res.json({
      ticker,
      days,
      dataPoints: data.length,
      data,
      source: 'yfinance',
    })
  } catch (error) {
    console.error('Error fetching historical data:', error)
    res.status(500).json({ error: error.message })
  }
})

// Run backtest on a stock
app.post('/api/backtest/:ticker', async (req, res) => {
  try {
    const { ticker } = req.params
    const active = getActiveParameters()
    const {
      days = 250,
      entryThreshold = active.entryThreshold,
      exitThreshold = active.exitThreshold,
      stopLoss = active.stopLossPercent,
      profitTarget = active.profitTargetPercent,
      maxHoldDays = active.maxHoldDays,
      riskPerTrade = active.riskPerTrade,
    } = req.body

    console.log(`Running backtest for ${ticker}`)

    // Get historical data
    const historicalData = await getCachedData(ticker, days)
    if (!historicalData || historicalData.length === 0) {
      return res.status(404).json({ error: `No historical data for ${ticker}` })
    }

    // Run backtest with correctly named params
    const results = runBacktest(historicalData, {
      entryThreshold,
      exitThreshold,
      stopLossPercent: stopLoss,
      profitTargetPercent: profitTarget,
      maxHoldDays,
      riskPerTrade,
    })

    results.ticker = ticker
    console.log(`Backtest complete for ${ticker}: win rate ${results.metrics.winRate}%`)
    res.json(results)
  } catch (error) {
    console.error('Error running backtest:', error)
    res.status(500).json({ error: error.message })
  }
})

// Get current trading signal for a stock
app.get('/api/signal/:ticker', async (req, res) => {
  try {
    const { ticker } = req.params
    const historicalData = await getCachedData(ticker, 250)

    if (!historicalData || historicalData.length === 0) {
      return res.status(404).json({ error: `No data for ${ticker}` })
    }

    // Get last candle
    const lastCandle = historicalData[historicalData.length - 1]
    // Signals would be calculated here in a real implementation

    res.json({
      ticker,
      lastPrice: lastCandle.close,
      signal: 0.5, // Placeholder
      timestamp: lastCandle.date,
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// =====================================================
// REAL-TIME PRICE ENDPOINTS
// =====================================================

// Get live quote for a single ticker
app.get('/api/quote/:ticker', async (req, res) => {
  try {
    const quote = await fetchQuote(req.params.ticker)
    if (!quote) return res.status(404).json({ error: 'Quote not found' })
    res.json(quote)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Get live quotes for multiple tickers
app.post('/api/quotes', async (req, res) => {
  try {
    const { tickers } = req.body
    if (!tickers || !Array.isArray(tickers)) {
      return res.status(400).json({ error: 'tickers array required' })
    }
    const quotes = await fetchBulkQuotes(tickers)
    res.json(quotes)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// =====================================================
// ML OPTIMIZATION & LEARNING ENDPOINTS
// =====================================================

// Run ML optimization for a stock
app.post('/api/optimize/:ticker', async (req, res) => {
  try {
    const { ticker } = req.params
    const days = parseInt(req.query.days) || 250

    console.log(`\n🧠 ML optimization requested for ${ticker}`)

    // Get historical data
    const historicalData = await getCachedData(ticker, days)
    if (!historicalData || historicalData.length < 100) {
      return res.status(400).json({
        error: `Need at least 100 days of data. Got ${historicalData?.length || 0}.`,
      })
    }

    // Run the full learning cycle
    const recommendation = await runLearningCycle(historicalData, ticker)

    res.json(recommendation)
  } catch (error) {
    console.error('Optimization error:', error)
    res.status(500).json({ error: error.message })
  }
})

// Approve a pending recommendation
app.post('/api/optimize/approve/:id', (req, res) => {
  try {
    const result = approveRecommendation(req.params.id)
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Reject a pending recommendation
app.post('/api/optimize/reject/:id', (req, res) => {
  try {
    const result = rejectRecommendation(req.params.id)
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Get current active parameters
app.get('/api/parameters', (req, res) => {
  res.json({
    parameters: getActiveParameters(),
    stats: getLearningStats(),
  })
})

// Get pending recommendation
app.get('/api/optimize/pending', (req, res) => {
  const pending = getPendingRecommendation()
  res.json({ hasPending: !!pending, recommendation: pending })
})

// Get optimization history
app.get('/api/optimize/history', (req, res) => {
  res.json({
    history: getOptimizationHistory(),
    stats: getLearningStats(),
  })
})

// =====================================================
// AUTO-LEARNER ENDPOINTS
// =====================================================

app.get('/api/autolearn/status', (req, res) => {
  res.json(getAutoLearnerStatus())
})

app.post('/api/autolearn/start', (req, res) => {
  res.json(startAutoLearner())
})

app.post('/api/autolearn/stop', (req, res) => {
  res.json(stopAutoLearner())
})

// =====================================================
// SIMULATION TEAM ENDPOINTS
// =====================================================

app.get('/api/team/status', (req, res) => res.json(getSimulationTeamStatus()))
app.get('/api/team/leader', (req, res) => res.json(getTeamLeader()))
app.get('/api/team/trades', (req, res) => {
  const limit = parseInt(req.query.limit) || 100
  res.json({ trades: getRecentTrades(limit), total: getRecentTrades(200).length })
})
app.get('/api/team/audit', (req, res) => res.json({ auditLog: getAuditLog() }))
app.get('/api/team/tickers', (req, res) => res.json({ tickers: getTickerMemory() }))
app.post('/api/team/start', (req, res) => { startSimulationTeam(); res.json({ success: true }) })
app.post('/api/team/stop', (req, res) => { stopSimulationTeam(); res.json({ success: true }) })

// =====================================================
// RESEARCH ENGINE ENDPOINTS
// =====================================================

app.get('/api/research/status', (req, res) => res.json(getResearchStatus()))
app.get('/api/research/knowledge', (req, res) => res.json(getKnowledgeBase()))
app.get('/api/research/insights', (req, res) => res.json({ insights: getTopInsights(20) }))
app.post('/api/research/start', (req, res) => { startResearchEngine(); res.json({ success: true }) })
app.post('/api/research/stop', (req, res) => { stopResearchEngine(); res.json({ success: true }) })

// =====================================================
// BARTHOMUEL RISK MANAGER ENDPOINTS
// =====================================================

app.get('/api/barthomuel/status', (req, res) => res.json(getBarthomuelStatus()))
app.get('/api/barthomuel/report', (req, res) => {
  const teamStatus = getSimulationTeamStatus()
  const agentStats = {}
  for (const agent of teamStatus.agents) {
    agentStats[agent.name] = agent.allTimeStats
  }
  res.json(generateRiskReport(agentStats))
})
app.post('/api/barthomuel/acknowledge/:id', (req, res) => {
  res.json(acknowledgeAlert(req.params.id))
})

// =====================================================
// TRADE PICKS ENDPOINTS
// =====================================================

// Get current ranked picks (cached, refreshes every 10 min)
app.get('/api/picks', (req, res) => {
  res.json(getPicks())
})

// Force an immediate re-scan
app.post('/api/picks/refresh', async (req, res) => {
  try {
    await forceRefresh(getTickerMemory)
    res.json(getPicks())
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// =====================================================
// MARKET REGIME ENDPOINT
// =====================================================

app.get('/api/regime', (req, res) => {
  res.json(getMarketRegime())
})

// =====================================================
// PICK PERFORMANCE ENDPOINT
// =====================================================

app.get('/api/picks/performance', (req, res) => {
  res.json(getPickPerformance())
})

app.get('/api/picks/paper-trades', (req, res) => {
  res.json({ trades: getTrackedPicks(), performance: getPickPerformance() })
})

// =====================================================
// ALERT ENDPOINTS
// =====================================================

app.get('/api/alerts', (req, res) => {
  res.json(getAlerts())
})

app.post('/api/alerts/acknowledge/:id', (req, res) => {
  acknowledgePickAlert(req.params.id)
  res.json({ success: true })
})

// Circuit breaker + signal feedback
app.get('/api/risk/status', (req, res) => {
  res.json({
    circuitBreaker: getCircuitBreakerStatus(),
    signalFeedback: getSignalFeedback(),
  })
})

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Swing Trade Scanner Backend running on http://localhost:${PORT}`)
  console.log(`📊 Backtest API: POST http://localhost:${PORT}/api/backtest/:ticker`)
  console.log(`📈 Historical data: GET http://localhost:${PORT}/api/historical/:ticker`)
  console.log(`🧠 ML Optimize: POST http://localhost:${PORT}/api/optimize/:ticker`)
  console.log(`⚙️  Parameters: GET http://localhost:${PORT}/api/parameters`)

  // Auto-start all learning systems
  console.log('🤖 Starting continuous learning agent...')
  startAutoLearner()
  console.log('👥 Starting simulation team (5 agents)...')
  startSimulationTeam()
  console.log('🔬 Starting research engine...')
  startResearchEngine()
  console.log('📡 Starting market regime detector...')
  startRegimeDetector()
  console.log('🎯 Starting trade recommendation engine...')
  startPicker(getTickerMemory)

  // Live paper trade price updater — runs every 60s during market hours
  // Fetches real-time quotes for all PENDING picks and updates unrealized P&L
  async function updatePaperTradePrices() {
    const pending = getTrackedPicks().filter(p => p.outcome === 'PENDING')
    if (pending.length === 0) return
    const tickers = [...new Set(pending.map(p => p.ticker))]
    try {
      const quotes = await fetchBulkQuotes(tickers)
      const priceMap = {}
      for (const [ticker, q] of Object.entries(quotes)) {
        if (q?.price) priceMap[ticker] = q.price
      }
      if (Object.keys(priceMap).length > 0) {
        updateOutcomes(priceMap)
        console.log(`[PaperTrades] Live update: ${Object.keys(priceMap).length} prices → ${pending.length} open trades`)
      }
    } catch (err) {
      // non-fatal
    }
  }
  setInterval(updatePaperTradePrices, 60 * 1000)
  updatePaperTradePrices() // run immediately on startup
})
