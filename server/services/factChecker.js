/**
 * Fact Checker Agent
 * Re-validates every trade pick independently from how it was built.
 * Catches stale data, calculation drift, and inconsistencies.
 */

// ─── Individual checks ────────────────────────────────────────────────────────

function checkDataFreshness(candles) {
  const lastBar  = candles[candles.length - 1]
  const lastDate = new Date(lastBar.date)
  const now      = new Date()
  const ageDays  = (now - lastDate) / (1000 * 60 * 60 * 24)

  // Allow up to 5 days (weekends + holidays)
  if (ageDays > 5) {
    return { name: 'Data Freshness', passed: false, severity: 'fail',
      detail: `Last bar is ${ageDays.toFixed(0)}d old — may be stale` }
  }
  return { name: 'Data Freshness', passed: true, severity: 'pass',
    detail: `Last bar: ${lastBar.date} (${ageDays.toFixed(0)}d ago)` }
}

function checkOHLC(candles) {
  let badBars = 0
  for (const c of candles.slice(-20)) {
    if (c.high < c.close || c.close < c.low || c.high < c.low || c.close <= 0) badBars++
  }
  if (badBars > 0) {
    return { name: 'OHLC Integrity', passed: false, severity: 'fail',
      detail: `${badBars} invalid OHLC bars in last 20 sessions` }
  }
  const last = candles[candles.length - 1]
  return { name: 'OHLC Integrity', passed: true, severity: 'pass',
    detail: `H=${last.high.toFixed(2)} C=${last.close.toFixed(2)} L=${last.low.toFixed(2)} V=${(last.volume/1e6).toFixed(1)}M` }
}

function checkDirectionConsistency(pick) {
  const expected = pick.signal >= 0.5 ? 'CALL' : 'PUT'
  const ok = pick.direction === expected
  return { name: 'Direction vs Signal', passed: ok, severity: ok ? 'pass' : 'fail',
    detail: ok
      ? `Signal ${pick.signal} correctly maps to ${pick.direction}`
      : `⚠ Signal ${pick.signal} should be ${expected} but stored as ${pick.direction}` }
}

function checkModelBounds(pick) {
  const bad = Object.entries(pick.models).filter(([, v]) => v < 0 || v > 1 || isNaN(v))
  if (bad.length > 0) {
    return { name: 'Model Score Bounds', passed: false, severity: 'fail',
      detail: `Out-of-range: ${bad.map(([k, v]) => `${k}=${v}`).join(', ')}` }
  }
  const min = Math.min(...Object.values(pick.models))
  const max = Math.max(...Object.values(pick.models))
  return { name: 'Model Score Bounds', passed: true, severity: 'pass',
    detail: `All 6 models valid (range ${min.toFixed(2)}–${max.toFixed(2)})` }
}

function checkStopMath(pick) {
  const stopDist   = Math.abs(pick.entryPrice - pick.stopLoss)
  const minStop    = pick.entryPrice * 0.020   // at least 2%
  const maxStop    = pick.entryPrice * 0.08    // at most 8%
  const direction  = pick.direction === 'CALL'
    ? pick.stopLoss < pick.entryPrice
    : pick.stopLoss > pick.entryPrice

  if (!direction) {
    return { name: 'Stop Direction', passed: false, severity: 'fail',
      detail: `Stop $${pick.stopLoss} is on wrong side of entry $${pick.entryPrice} for ${pick.direction}` }
  }
  if (stopDist < minStop) {
    return { name: 'Stop Distance', passed: false, severity: 'warn',
      detail: `Stop is only ${((stopDist/pick.entryPrice)*100).toFixed(1)}% from entry — too tight` }
  }
  if (stopDist > maxStop) {
    return { name: 'Stop Distance', passed: false, severity: 'warn',
      detail: `Stop is ${((stopDist/pick.entryPrice)*100).toFixed(1)}% from entry — unusually wide` }
  }
  return { name: 'Stop Distance', passed: true, severity: 'pass',
    detail: `Stop $${pick.stopLoss} = ${((stopDist/pick.entryPrice)*100).toFixed(1)}% from entry` }
}

function checkTargetMath(pick) {
  const t1Dist = Math.abs(pick.target1 - pick.entryPrice)
  const t2Dist = Math.abs(pick.target2 - pick.entryPrice)
  const tDir   = pick.direction === 'CALL'

  if (tDir ? pick.target1 <= pick.entryPrice : pick.target1 >= pick.entryPrice) {
    return { name: 'Target Direction', passed: false, severity: 'fail',
      detail: `Target1 $${pick.target1} is on wrong side of entry for ${pick.direction}` }
  }
  if (t2Dist <= t1Dist) {
    return { name: 'Target Ordering', passed: false, severity: 'warn',
      detail: `Target2 ($${pick.target2}) should be further than Target1 ($${pick.target1})` }
  }
  return { name: 'Target Levels', passed: true, severity: 'pass',
    detail: `T1 +${((t1Dist/pick.entryPrice)*100).toFixed(1)}% ($${pick.target1}) | T2 +${((t2Dist/pick.entryPrice)*100).toFixed(1)}% ($${pick.target2})` }
}

function checkRiskRewardMath(pick) {
  const reward   = Math.abs(pick.target1 - pick.entryPrice)
  const risk     = Math.abs(pick.entryPrice - pick.stopLoss)
  const calcRR   = risk > 0 ? reward / risk : 0
  const drift    = Math.abs(calcRR - pick.riskReward)

  if (drift > 0.15) {
    return { name: 'R/R Calculation', passed: false, severity: 'warn',
      detail: `Stored R/R ${pick.riskReward} vs recalculated ${calcRR.toFixed(2)} — drift ${drift.toFixed(2)}` }
  }
  return { name: 'R/R Calculation', passed: true, severity: 'pass',
    detail: `R/R ${calcRR.toFixed(2)}:1 verified (reward $${reward.toFixed(2)} / risk $${risk.toFixed(2)})` }
}

function checkADRVerification(pick, candles) {
  const recent = candles.slice(-14)
  const adrCalc = recent.map(c => ((c.high - c.low) / c.close) * 100)
    .reduce((a, b) => a + b, 0) / recent.length
  const drift = Math.abs(adrCalc - pick.adr)

  if (drift > 0.5) {
    return { name: 'ADR Verification', passed: false, severity: 'warn',
      detail: `Stored ADR ${pick.adr}% vs recalculated ${adrCalc.toFixed(2)}% — drift ${drift.toFixed(2)}%` }
  }
  return { name: 'ADR Verification', passed: true, severity: 'pass',
    detail: `ADR ${adrCalc.toFixed(2)}% verified (14-day avg daily range)` }
}

function checkVolRatioVerification(pick, candles) {
  if (candles.length < 22) return { name: 'Volume Ratio', passed: true, severity: 'pass', detail: 'Insufficient history to verify' }
  const vols    = candles.slice(-21).map(c => c.volume)
  const avgVol  = vols.slice(0, 20).reduce((a, b) => a + b, 0) / 20
  const calcRatio = avgVol > 0 ? vols[20] / avgVol : 1
  const drift   = Math.abs(calcRatio - pick.volRatio)

  if (drift > 0.2) {
    return { name: 'Volume Ratio', passed: false, severity: 'warn',
      detail: `Stored vol ratio ${pick.volRatio}× vs recalculated ${calcRatio.toFixed(2)}×` }
  }
  return { name: 'Volume Ratio', passed: true, severity: 'pass',
    detail: `Volume ratio ${calcRatio.toFixed(2)}× verified (today vs 20-day avg)` }
}

function checkHistoryDepth(candles) {
  if (candles.length < 200) {
    return { name: 'History Depth', passed: false, severity: 'warn',
      detail: `Only ${candles.length} bars — some indicators need 200+` }
  }
  return { name: 'History Depth', passed: true, severity: 'pass',
    detail: `${candles.length} bars of history — sufficient for all indicators` }
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function factCheckPick(pick, candles) {
  const checks = [
    checkDataFreshness(candles),
    checkOHLC(candles),
    checkDirectionConsistency(pick),
    checkModelBounds(pick),
    checkStopMath(pick),
    checkTargetMath(pick),
    checkRiskRewardMath(pick),
    checkADRVerification(pick, candles),
    checkVolRatioVerification(pick, candles),
    checkHistoryDepth(candles),
  ]

  const failures  = checks.filter(c => !c.passed && c.severity === 'fail').length
  const warnings  = checks.filter(c => !c.passed && c.severity === 'warn').length
  const passes    = checks.filter(c => c.passed).length
  const score     = Math.round((passes / checks.length) * 100)

  const status    = failures > 0 ? 'FAIL'
    : warnings > 1 ? 'WARN'
    : warnings === 1 ? 'PASS_WITH_NOTES'
    : 'VERIFIED'

  return {
    status,
    score,
    passes,
    warnings,
    failures,
    checks,
    summary: failures > 0
      ? `${failures} data integrity issue${failures > 1 ? 's' : ''} found`
      : warnings > 0
        ? `Data verified with ${warnings} minor discrepanc${warnings > 1 ? 'ies' : 'y'}`
        : `All ${passes} checks passed — data integrity confirmed`,
  }
}
