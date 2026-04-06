/**
 * Earnings Calendar
 * Looks up upcoming earnings dates for tickers via yahoo-finance2.
 * Caches results for 24 hours to avoid excessive API calls.
 */

import yahooFinanceModule from 'yahoo-finance2'

const YahooFinanceClass = yahooFinanceModule.default || yahooFinanceModule
const yahooFinance = new YahooFinanceClass()

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

/** @type {Map<string, {daysToEarnings: number|null, earningsDate: string|null, cachedAt: number}>} */
const earningsCache = new Map()

const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Return the number of whole calendar days between today and a future date.
 * Returns null if date is invalid or in the past.
 * @param {Date|string} date
 * @returns {number|null}
 */
function daysBetweenNowAndDate(date) {
  if (!date) return null
  const target = new Date(date)
  if (isNaN(target.getTime())) return null

  const now = new Date()
  // Zero out time components so we compare whole calendar days
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const targetUtc = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate())

  const diffMs = targetUtc - todayUtc
  if (diffMs < 0) return null // earnings already passed

  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

/**
 * Format a Date as YYYY-MM-DD string.
 * @param {Date} date
 * @returns {string}
 */
function formatDate(date) {
  if (!date) return null
  const d = new Date(date)
  if (isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// Core fetch
// ---------------------------------------------------------------------------

/**
 * Fetch (or return cached) earnings date for a ticker.
 * Returns { daysToEarnings, earningsDate } or { daysToEarnings: null, earningsDate: null }.
 * @param {string} ticker
 */
async function getEarningsDate(ticker) {
  const upperTicker = ticker.toUpperCase()
  const cached = earningsCache.get(upperTicker)

  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return { daysToEarnings: cached.daysToEarnings, earningsDate: cached.earningsDate }
  }

  try {
    const summary = await yahooFinance.quoteSummary(upperTicker, {
      modules: ['calendarEvents'],
    })

    const events = summary?.calendarEvents
    const earningsDates = events?.earnings?.earningsDate

    let nextDate = null

    if (Array.isArray(earningsDates) && earningsDates.length > 0) {
      // earningsDate is an array of Date objects; pick the soonest future one
      const now = new Date()
      const futureDates = earningsDates
        .map((d) => new Date(d))
        .filter((d) => !isNaN(d.getTime()) && d >= now)
        .sort((a, b) => a - b)

      if (futureDates.length > 0) {
        nextDate = futureDates[0]
      }
    }

    const earningsDate = formatDate(nextDate)
    const daysToEarnings = daysBetweenNowAndDate(nextDate)

    const result = { daysToEarnings, earningsDate }

    earningsCache.set(upperTicker, { ...result, cachedAt: Date.now() })
    return result
  } catch (err) {
    console.warn(`[earningsCalendar] Failed to fetch earnings for ${upperTicker}:`, err.message)

    // Cache the failure briefly (1 hour) so we don't hammer the API on every request
    const result = { daysToEarnings: null, earningsDate: null }
    earningsCache.set(upperTicker, { ...result, cachedAt: Date.now() - CACHE_TTL_MS + 60 * 60 * 1000 })
    return result
  }
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Returns the number of calendar days until the next earnings date.
 * Returns null if earnings date is unknown or in the past.
 * @param {string} ticker
 * @returns {Promise<number|null>}
 */
export async function getDaysToEarnings(ticker) {
  const { daysToEarnings } = await getEarningsDate(ticker)
  return daysToEarnings
}

/**
 * Returns whether a ticker has an earnings event within the given window.
 * @param {string} ticker
 * @param {number} [dteWindow=21]  — days-to-expiry window to consider "at risk"
 * @returns {Promise<{risk: boolean, daysToEarnings: number|null, earningsDate: string|null, warning: string}>}
 */
export async function hasEarningsRisk(ticker, dteWindow = 21) {
  try {
    const { daysToEarnings, earningsDate } = await getEarningsDate(ticker)

    const risk = daysToEarnings !== null && daysToEarnings <= dteWindow

    let warning = ''
    if (risk) {
      warning = `Earnings in ${daysToEarnings} day${daysToEarnings !== 1 ? 's' : ''} (${earningsDate}) — within ${dteWindow}-day window`
    }

    return { risk, daysToEarnings, earningsDate, warning }
  } catch (err) {
    console.warn(`[earningsCalendar] hasEarningsRisk error for ${ticker}:`, err.message)
    return { risk: false, daysToEarnings: null, earningsDate: null, warning: '' }
  }
}
