/**
 * Sector Rotation Analyzer
 * Groups picks by sector, detects rotation themes, and evaluates portfolio balance.
 */

// ---------------------------------------------------------------------------
// Sector map
// ---------------------------------------------------------------------------

const SECTOR_MAP = {
  // Technology
  NVDA: 'Technology', AAPL: 'Technology', MSFT: 'Technology', GOOGL: 'Technology',
  META: 'Technology', TSLA: 'Technology', AVGO: 'Technology', AMD: 'Technology',
  NFLX: 'Technology', CRM: 'Technology',
  // Healthcare
  JNJ: 'Healthcare', UNH: 'Healthcare', LLY: 'Healthcare', ABBV: 'Healthcare',
  PFE: 'Healthcare', MRK: 'Healthcare', AMGN: 'Healthcare', GILD: 'Healthcare',
  BIIB: 'Healthcare', VRTX: 'Healthcare',
  // Financials
  JPM: 'Financials', BAC: 'Financials', WFC: 'Financials', GS: 'Financials',
  MS: 'Financials', AXP: 'Financials', BLK: 'Financials', SCHW: 'Financials',
  ICE: 'Financials', CME: 'Financials', SPGI: 'Financials', MCO: 'Financials',
  MSCI: 'Financials', BX: 'Financials', KKR: 'Financials', APO: 'Financials',
  // Consumer Discretionary
  AMZN: 'Consumer Discretionary', TM: 'Consumer Discretionary', F: 'Consumer Discretionary',
  GM: 'Consumer Discretionary', RCL: 'Consumer Discretionary', LVS: 'Consumer Discretionary',
  WYNN: 'Consumer Discretionary', MCD: 'Consumer Discretionary',
  // Communication
  CMCSA: 'Communication', DIS: 'Communication', CHTR: 'Communication',
  TMUS: 'Communication', VOD: 'Communication',
  // Industrials
  BA: 'Industrials', CAT: 'Industrials', GE: 'Industrials', MMM: 'Industrials',
  RTX: 'Industrials', LUV: 'Industrials', UAL: 'Industrials', DAL: 'Industrials',
  NSC: 'Industrials', CSX: 'Industrials',
  // Consumer Staples
  PG: 'Consumer Staples', COST: 'Consumer Staples', KO: 'Consumer Staples',
  PEP: 'Consumer Staples', MO: 'Consumer Staples', PM: 'Consumer Staples',
  EL: 'Consumer Staples', WMT: 'Consumer Staples',
  // Energy
  XOM: 'Energy', CVX: 'Energy', COP: 'Energy', SLB: 'Energy', EOG: 'Energy',
  MPC: 'Energy', PSX: 'Energy', VLO: 'Energy', HAL: 'Energy', OKE: 'Energy',
  // Utilities
  NEE: 'Utilities', DUK: 'Utilities', SO: 'Utilities', EXC: 'Utilities', AEP: 'Utilities',
  // Real Estate
  PLD: 'Real Estate', AMT: 'Real Estate', EQIX: 'Real Estate', PSA: 'Real Estate',
  VICI: 'Real Estate', WELL: 'Real Estate', O: 'Real Estate',
  // Materials
  LIN: 'Materials', APD: 'Materials', SHW: 'Materials', PPG: 'Materials',
  NEM: 'Materials', FCX: 'Materials', AA: 'Materials', NUE: 'Materials',
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Return the sector for a given ticker, or 'Other' if unknown.
 * @param {string} ticker
 * @returns {string}
 */
export function getSector(ticker) {
  return SECTOR_MAP[ticker?.toUpperCase()] || 'Other'
}

/**
 * Group picks by sector and identify directional rotation themes.
 *
 * @param {Array<{ticker: string, direction: string, confidence: number, ensembleScore?: number}>} picks
 * @returns {{
 *   sectorGroups: Array<{
 *     sector: string, count: number, direction: string,
 *     avgConfidence: number, avgSignal: number, picks: string[],
 *     isRotationTheme: boolean
 *   }>,
 *   rotationThemes: Array<{sector: string, direction: string, count: number}>
 * }}
 */
export function analyzeSectorRotation(picks) {
  if (!picks?.length) {
    return { sectorGroups: [], rotationThemes: [] }
  }

  // Group picks by sector
  const byeSector = new Map()

  for (const pick of picks) {
    const sector = getSector(pick.ticker)
    if (!byeSector.has(sector)) {
      byeSector.set(sector, [])
    }
    byeSector.get(sector).push(pick)
  }

  // Build sector group summaries — only sectors with 2+ picks
  const sectorGroups = []

  for (const [sector, sectorPicks] of byeSector.entries()) {
    if (sectorPicks.length < 2) continue

    const callCount = sectorPicks.filter((p) => p.direction === 'CALL').length
    const putCount = sectorPicks.filter((p) => p.direction === 'PUT').length
    const sectorDirection = callCount >= putCount ? 'CALL' : 'PUT'

    const avgConfidence =
      sectorPicks.reduce((sum, p) => sum + (p.confidence || 0), 0) / sectorPicks.length

    const avgSignal =
      sectorPicks.reduce((sum, p) => sum + (p.ensembleScore || p.ensemble || 0.5), 0) /
      sectorPicks.length

    sectorGroups.push({
      sector,
      count: sectorPicks.length,
      direction: sectorDirection,
      avgConfidence: parseFloat(avgConfidence.toFixed(2)),
      avgSignal: parseFloat(avgSignal.toFixed(3)),
      picks: sectorPicks.map((p) => p.ticker),
      isRotationTheme: false, // set below
    })
  }

  // Sort by count descending
  sectorGroups.sort((a, b) => b.count - a.count)

  // Identify rotation themes: sectors with 3+ picks all going same direction
  const rotationThemes = []

  for (const group of sectorGroups) {
    if (group.count >= 3) {
      const sectorPicks = byeSector.get(group.sector)
      const allSameDirection = sectorPicks.every((p) => p.direction === group.direction)
      if (allSameDirection) {
        group.isRotationTheme = true
        rotationThemes.push({
          sector: group.sector,
          direction: group.direction,
          count: group.count,
        })
      }
    }
  }

  return { sectorGroups, rotationThemes }
}

/**
 * Analyze the directional and sector balance of a pick portfolio.
 *
 * @param {Array<{ticker: string, direction: string, confidence: number}>} picks
 * @returns {{
 *   callCount: number, putCount: number, callPct: number, putPct: number,
 *   isBalanced: boolean, bias: string,
 *   topSector: {name: string, count: number, direction: string}|null,
 *   sectorConcentration: Array<{sectorName: string, count: number, pct: number}>,
 *   warnings: string[]
 * }}
 */
export function analyzePortfolioBalance(picks) {
  if (!picks?.length) {
    return {
      callCount: 0, putCount: 0, callPct: 0, putPct: 0,
      isBalanced: true, bias: 'BALANCED',
      topSector: null, sectorConcentration: [], warnings: [],
    }
  }

  const total = picks.length
  const callCount = picks.filter((p) => p.direction === 'CALL').length
  const putCount = picks.filter((p) => p.direction === 'PUT').length
  const callPct = Math.round((callCount / total) * 100)
  const putPct = Math.round((putCount / total) * 100)

  // "Balanced" means neither side exceeds 70%
  const isBalanced = callPct <= 70 && putPct <= 70

  let bias = 'BALANCED'
  if (callPct > 70) bias = 'CALL_HEAVY'
  else if (putPct > 70) bias = 'PUT_HEAVY'

  // Sector concentration
  const sectorCounts = new Map()
  for (const pick of picks) {
    const sector = getSector(pick.ticker)
    sectorCounts.set(sector, (sectorCounts.get(sector) || 0) + 1)
  }

  const sectorConcentration = []
  for (const [sectorName, count] of sectorCounts.entries()) {
    if (count >= 3) {
      sectorConcentration.push({
        sectorName,
        count,
        pct: Math.round((count / total) * 100),
      })
    }
  }
  sectorConcentration.sort((a, b) => b.count - a.count)

  // Top sector (most picks regardless of threshold)
  let topSector = null
  let topCount = 0
  for (const [sectorName, count] of sectorCounts.entries()) {
    if (count > topCount) {
      topCount = count
      topSector = sectorName
    }
  }

  let topSectorObj = null
  if (topSector) {
    const sectorPicks = picks.filter((p) => getSector(p.ticker) === topSector)
    const callsInTop = sectorPicks.filter((p) => p.direction === 'CALL').length
    topSectorObj = {
      name: topSector,
      count: topCount,
      direction: callsInTop >= topCount - callsInTop ? 'CALL' : 'PUT',
    }
  }

  // Build warnings
  const warnings = []

  if (bias === 'CALL_HEAVY') {
    warnings.push(`Portfolio ${callPct}% CALL — correlated downside risk`)
  }
  if (bias === 'PUT_HEAVY') {
    warnings.push(`Portfolio ${putPct}% PUT — correlated upside risk`)
  }

  for (const conc of sectorConcentration) {
    warnings.push(
      `High ${conc.sectorName} concentration: ${conc.count} picks (${conc.pct}% of portfolio)`
    )
  }

  return {
    callCount, putCount, callPct, putPct,
    isBalanced, bias,
    topSector: topSectorObj,
    sectorConcentration,
    warnings,
  }
}
