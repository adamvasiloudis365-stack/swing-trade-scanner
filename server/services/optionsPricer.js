/**
 * Options Pricer
 * Estimates options premium and expected P&L using ATR-based implied volatility.
 * Uses a simplified ATM approximation — not a full Black-Scholes model.
 */

// ---------------------------------------------------------------------------
// IV estimation
// ---------------------------------------------------------------------------

/**
 * Estimate annualized implied volatility from the Average Daily Range (ADR).
 * ADR is expressed as a percentage (e.g. 2.5 for 2.5%).
 * @param {number} adr     — average daily range as a percentage
 * @param {number} [dte=17] — days to expiry (unused in formula but kept for API consistency)
 * @returns {number} annualIV as a decimal (e.g. 0.35 for 35%)
 */
export function estimateIV(adr, dte = 17) {
  if (!adr || adr <= 0) return 0.3 // fallback to 30% IV
  const dailyMove = adr / 100
  const annualIV = dailyMove * Math.sqrt(252)
  return Math.max(0.05, Math.min(annualIV, 3.0)) // clamp 5%–300%
}

// ---------------------------------------------------------------------------
// Premium estimation
// ---------------------------------------------------------------------------

/**
 * Estimate the market premium for a single option contract (per share).
 * Uses a simplified ATM pricing model: intrinsic value + discounted time value.
 *
 * @param {number} entryPrice   — current stock price
 * @param {number} strike       — option strike price
 * @param {'CALL'|'PUT'} direction
 * @param {number} dte          — days to expiry
 * @param {number} annualIV     — annualized IV as a decimal
 * @returns {number} estimated premium per share, rounded to 2 decimals
 */
export function estimateOptionsPremium(entryPrice, strike, direction, dte, annualIV) {
  if (!entryPrice || entryPrice <= 0) return 0
  if (!annualIV || annualIV <= 0) return 0
  if (!dte || dte <= 0) return 0

  const timeValue = entryPrice * annualIV * Math.sqrt(dte / 365)

  let intrinsic = 0
  if (direction === 'CALL') {
    intrinsic = Math.max(0, entryPrice - strike)
  } else {
    intrinsic = Math.max(0, strike - entryPrice)
  }

  const premium = intrinsic + timeValue * 0.5
  return Math.max(0.01, parseFloat(premium.toFixed(2)))
}

// ---------------------------------------------------------------------------
// Full pricing details
// ---------------------------------------------------------------------------

/**
 * Compute comprehensive options pricing details for a pick.
 *
 * @param {{
 *   entryPrice: number,
 *   stopLoss: number,
 *   target1: number,
 *   adr: number,
 *   atr: number,
 *   suggestedStrike: number,
 *   direction: 'CALL'|'PUT'
 * }} pick
 * @returns {{
 *   estimatedIV: string,
 *   estimatedPremium: number,
 *   contractCost: number,
 *   maxLoss: number,
 *   breakeven: number,
 *   expectedPnlAtTarget1: string,
 *   suggestedContracts: number,
 *   dte: number,
 * }}
 */
export function getPricingDetails(pick) {
  const {
    entryPrice,
    stopLoss,
    target1,
    adr,
    suggestedStrike,
    direction,
  } = pick

  const dte = 17

  // Validate inputs
  if (!entryPrice || entryPrice <= 0) {
    return _emptyPricingDetails(dte)
  }

  const strike = suggestedStrike || entryPrice // default to ATM if no strike given
  const annualIV = estimateIV(adr || 1, dte)
  const estimatedPremium = estimateOptionsPremium(entryPrice, strike, direction || 'CALL', dte, annualIV)

  const contractCost = Math.round(estimatedPremium * 100)
  const maxLoss = contractCost

  // Breakeven: the stock price at which the option breaks even at expiry
  let breakeven
  if (direction === 'PUT') {
    breakeven = parseFloat((strike - estimatedPremium).toFixed(2))
  } else {
    breakeven = parseFloat((strike + estimatedPremium).toFixed(2))
  }

  // Expected P&L at target1 (simplified)
  // Stock move as a fraction of entry, then compare to premium cost basis
  let expectedPnlAtTarget1 = 'N/A'
  if (target1 && target1 > 0 && estimatedPremium > 0) {
    const stockMovePct = Math.abs(target1 - entryPrice) / entryPrice
    const premiumPct = estimatedPremium / entryPrice
    if (premiumPct > 0) {
      const leverage = stockMovePct / premiumPct
      const pnlPct = (leverage - 1) * 100
      expectedPnlAtTarget1 = (pnlPct >= 0 ? '+' : '') + pnlPct.toFixed(0) + '%'
    }
  }

  // Suggested contracts: $500 budget, min 1, max 3
  const BUDGET = 500
  const suggestedContracts = contractCost > 0
    ? Math.min(3, Math.max(1, Math.floor(BUDGET / contractCost)))
    : 1

  const ivPct = Math.round(annualIV * 100)

  return {
    estimatedIV: `${ivPct}%`,
    estimatedPremium,
    contractCost,
    maxLoss,
    breakeven,
    expectedPnlAtTarget1,
    suggestedContracts,
    dte,
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function _emptyPricingDetails(dte) {
  return {
    estimatedIV: 'N/A',
    estimatedPremium: 0,
    contractCost: 0,
    maxLoss: 0,
    breakeven: 0,
    expectedPnlAtTarget1: 'N/A',
    suggestedContracts: 1,
    dte,
  }
}
