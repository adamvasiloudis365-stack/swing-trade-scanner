import * as fs from 'fs'
import * as path from 'path'
import yahooFinanceModule from 'yahoo-finance2'
const YahooFinanceClass = yahooFinanceModule.default || yahooFinanceModule
const yahooFinance = new YahooFinanceClass()

const FINNHUB_KEY = process.env.FINNHUB_API_KEY
const FINNHUB_BASE = 'https://finnhub.io/api/v1'

const dataCache = new Map()
const priceCache = new Map()

const cacheDir = './server/cache'
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true })
}

/**
 * Determine if the US market is currently open, pre-market, or after-hours (ET)
 */
function getMarketSession() {
  const now = new Date()
  // Convert to ET
  const etString = now.toLocaleString('en-US', { timeZone: 'America/New_York' })
  const et = new Date(etString)
  const day = et.getDay() // 0=Sun, 6=Sat
  const hours = et.getHours()
  const minutes = et.getMinutes()
  const totalMinutes = hours * 60 + minutes

  if (day === 0 || day === 6) return 'closed' // weekend

  const preStart = 4 * 60        // 4:00 AM ET
  const marketOpen = 9 * 60 + 30 // 9:30 AM ET
  const marketClose = 16 * 60    // 4:00 PM ET
  const postEnd = 20 * 60        // 8:00 PM ET

  if (totalMinutes >= marketOpen && totalMinutes < marketClose) return 'regular'
  if (totalMinutes >= preStart && totalMinutes < marketOpen) return 'pre'
  if (totalMinutes >= marketClose && totalMinutes < postEnd) return 'post'
  return 'closed'
}

/**
 * Fetch real-time quote from Finnhub
 */
export async function fetchQuote(ticker) {
  try {
    if (!FINNHUB_KEY) throw new Error('No Finnhub API key')

    const url = `${FINNHUB_BASE}/quote?symbol=${ticker}&token=${FINNHUB_KEY}`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`)
    const q = await res.json()

    // q.c = current price, q.d = change, q.dp = change%, q.h = high, q.l = low, q.pc = prev close
    if (!q.c || q.c === 0) throw new Error(`No price data for ${ticker}`)

    const session = getMarketSession()
    const priceLabel = session === 'pre' ? 'premarket' : session === 'post' ? 'afterhours' : 'regular'

    const data = {
      ticker,
      price: parseFloat(q.c.toFixed(2)),
      change: parseFloat((q.dp || 0).toFixed(2)),
      regularPrice: parseFloat((q.pc || q.c).toFixed(2)),
      preMarketPrice: null,
      postMarketPrice: null,
      marketState: session.toUpperCase(),
      priceLabel,
      volume: null,
      high52w: null,
      low52w: null,
      name: ticker,
      fetchedAt: new Date().toISOString(),
    }

    priceCache.set(ticker, data)
    return data
  } catch (error) {
    console.error(`Finnhub failed for ${ticker}: ${error.message}, falling back to Yahoo`)
    return fetchQuoteYahoo(ticker)
  }
}

/**
 * Yahoo Finance fallback for quotes
 */
async function fetchQuoteYahoo(ticker) {
  try {
    const quote = await yahooFinance.quote(ticker)

    const marketState = quote.marketState
    let livePrice = quote.regularMarketPrice
    let liveChange = quote.regularMarketChangePercent
    let priceLabel = 'regular'

    if (marketState === 'PRE' && quote.preMarketPrice) {
      livePrice = quote.preMarketPrice
      liveChange = quote.preMarketChangePercent || 0
      priceLabel = 'premarket'
    } else if ((marketState === 'POST' || marketState === 'POSTPOST') && quote.postMarketPrice) {
      livePrice = quote.postMarketPrice
      liveChange = quote.postMarketChangePercent || 0
      priceLabel = 'afterhours'
    }

    const data = {
      ticker,
      price: parseFloat(livePrice.toFixed(2)),
      change: parseFloat(liveChange.toFixed(2)),
      regularPrice: parseFloat(quote.regularMarketPrice.toFixed(2)),
      preMarketPrice: quote.preMarketPrice ? parseFloat(quote.preMarketPrice.toFixed(2)) : null,
      postMarketPrice: quote.postMarketPrice ? parseFloat(quote.postMarketPrice.toFixed(2)) : null,
      marketState,
      priceLabel,
      volume: quote.regularMarketVolume,
      high52w: parseFloat((quote.fiftyTwoWeekHigh || 0).toFixed(2)),
      low52w: parseFloat((quote.fiftyTwoWeekLow || 0).toFixed(2)),
      name: quote.shortName || quote.longName || ticker,
      fetchedAt: new Date().toISOString(),
    }
    priceCache.set(ticker, data)
    return data
  } catch (error) {
    console.error(`Yahoo fallback also failed for ${ticker}:`, error.message)
    return priceCache.get(ticker) || null
  }
}

/**
 * Fetch real historical OHLCV data from Yahoo Finance
 */
export async function fetchHistoricalData(ticker, days = 250) {
  try {
    console.log(`Fetching ${days} days of real historical data for ${ticker}...`)

    const endDate = new Date()
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - Math.ceil(days * 1.4))

    const result = await yahooFinance.historical(ticker, {
      period1: startDate.toISOString().split('T')[0],
      period2: endDate.toISOString().split('T')[0],
      interval: '1d',
    })

    const historicalData = result
      .filter(r => r.open && r.high && r.low && r.close && r.volume)
      .slice(-days)
      .map(r => ({
        date: r.date.toISOString().split('T')[0],
        open: parseFloat(r.open.toFixed(2)),
        high: parseFloat(r.high.toFixed(2)),
        low: parseFloat(r.low.toFixed(2)),
        close: parseFloat(r.close.toFixed(2)),
        volume: r.volume,
      }))

    if (historicalData.length === 0) {
      throw new Error(`No historical data returned for ${ticker}`)
    }

    dataCache.set(ticker, historicalData)
    const cacheFile = path.join(cacheDir, `${ticker}.json`)
    fs.writeFileSync(cacheFile, JSON.stringify({
      ticker,
      fetchedAt: new Date().toISOString(),
      dataPoints: historicalData.length,
      data: historicalData,
    }, null, 2))

    console.log(`Fetched ${historicalData.length} real trading days for ${ticker}`)
    return historicalData
  } catch (error) {
    console.error(`Error fetching historical data for ${ticker}:`, error.message)
    const cacheFile = path.join(cacheDir, `${ticker}.json`)
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'))
      console.log(`Using cached file for ${ticker} (${cached.dataPoints} days)`)
      return cached.data
    }
    throw error
  }
}

/**
 * Get cached data or fetch fresh
 */
export async function getCachedData(ticker, days = 250) {
  if (dataCache.has(ticker)) {
    const cached = dataCache.get(ticker)
    if (cached.length >= Math.min(days, 100)) {
      return cached.slice(-days)
    }
  }

  const cacheFile = path.join(cacheDir, `${ticker}.json`)
  if (fs.existsSync(cacheFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'))
      const ageHours = (Date.now() - new Date(cached.fetchedAt).getTime()) / 3600000
      if (ageHours < 24 && cached.data.length >= Math.min(days, 100)) {
        dataCache.set(ticker, cached.data)
        console.log(`Using file cache for ${ticker} (${cached.data.length} days, ${ageHours.toFixed(1)}h old)`)
        return cached.data.slice(-days)
      }
    } catch {}
  }

  return fetchHistoricalData(ticker, days)
}

/**
 * Fetch real-time quotes for multiple tickers at once
 */
export async function fetchBulkQuotes(tickers) {
  const results = {}
  const batchSize = 10

  for (let i = 0; i < tickers.length; i += batchSize) {
    const batch = tickers.slice(i, i + batchSize)
    await Promise.all(batch.map(async ticker => {
      try {
        results[ticker] = await fetchQuote(ticker)
      } catch {
        results[ticker] = null
      }
    }))
    // Small delay between batches to avoid Finnhub rate limits (60 calls/min on free)
    if (i + batchSize < tickers.length) {
      await new Promise(r => setTimeout(r, 1100))
    }
  }

  return results
}
