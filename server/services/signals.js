/**
 * Ensemble Trading Signal Models
 * Combines 4 different technical analysis approaches
 */

/**
 * Calculate Simple Moving Average
 */
function calculateSMA(prices, period) {
  const smas = []
  for (let i = 0; i < prices.length; i++) {
    if (i < period - 1) {
      smas.push(null)
      continue
    }
    const sum = prices.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0)
    smas.push(sum / period)
  }
  return smas
}

/**
 * Calculate RSI (Relative Strength Index)
 */
function calculateRSI(prices, period = 14) {
  const rsis = []
  const changes = []

  for (let i = 1; i < prices.length; i++) {
    changes.push(prices[i] - prices[i - 1])
  }

  let gains = 0,
    losses = 0
  for (let i = 0; i < period; i++) {
    if (changes[i] > 0) gains += changes[i]
    else losses += Math.abs(changes[i])
  }

  let avgGain = gains / period
  let avgLoss = losses / period

  rsis[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)

  for (let i = period + 1; i < prices.length; i++) {
    const change = changes[i - 1]
    avgGain = (avgGain * (period - 1) + (change > 0 ? change : 0)) / period
    avgLoss = (avgLoss * (period - 1) + (change < 0 ? Math.abs(change) : 0)) / period
    rsis[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }

  return rsis
}

/**
 * Calculate MACD (Moving Average Convergence Divergence)
 */
function calculateMACD(prices) {
  const ema12 = calculateEMA(prices, 12)
  const ema26 = calculateEMA(prices, 26)
  const macdLine = []
  const signalLine = []

  for (let i = 0; i < prices.length; i++) {
    if (ema12[i] && ema26[i]) {
      macdLine.push(ema12[i] - ema26[i])
    } else {
      macdLine.push(null)
    }
  }

  const emaSignal = calculateEMA(macdLine.filter(x => x !== null), 9)
  let signalIdx = 0
  for (let i = 0; i < macdLine.length; i++) {
    if (macdLine[i] !== null) {
      signalLine[i] = emaSignal[signalIdx++] || null
    } else {
      signalLine[i] = null
    }
  }

  return { macdLine, signalLine }
}

/**
 * Calculate EMA (Exponential Moving Average)
 */
function calculateEMA(data, period) {
  const validData = data.filter(x => x !== null)
  if (validData.length < period) return []

  const k = 2 / (period + 1)
  const emas = []

  // First EMA is SMA
  let sum = 0
  for (let i = 0; i < period; i++) {
    sum += validData[i]
  }
  emas.push(sum / period)

  // Calculate remaining EMAs
  for (let i = period; i < validData.length; i++) {
    const ema = validData[i] * k + emas[emas.length - 1] * (1 - k)
    emas.push(ema)
  }

  return emas
}

/**
 * Model 1: Multi-Timeframe SMA Trend (22% weight)
 * Three timeframes combined so a recent selloff registers bearish
 * BEFORE the slow 50/200 death cross fires:
 *   - Short  (10/20 SMA) — reacts within days, 35% of this model
 *   - Medium (20/50 SMA) — reacts within weeks, 40% of this model
 *   - Long   (50/200 SMA + price vs 50) — structural trend, 25% of this model
 */
function smaCrossoverSignal(candles) {
  const closes = candles.map(c => c.close)
  const sma10  = calculateSMA(closes, 10)
  const sma20  = calculateSMA(closes, 20)
  const sma50  = calculateSMA(closes, 50)
  const sma200 = calculateSMA(closes, 200)

  const last = closes.length - 1

  // ── Short-term: 10 vs 20 ───────────────────────────────────────────────
  let shortScore = 0.5
  if (sma10[last] && sma20[last]) {
    const gap = (sma10[last] - sma20[last]) / sma20[last]
    let mom = 0
    if (last >= 5 && sma10[last - 5] && sma20[last - 5]) {
      mom = gap - (sma10[last - 5] - sma20[last - 5]) / sma20[last - 5]
    }
    shortScore = 0.5 + 0.45 * Math.tanh(gap * 40 + mom * 80)
  }

  // ── Medium-term: 20 vs 50 ──────────────────────────────────────────────
  let medScore = 0.5
  if (sma20[last] && sma50[last]) {
    const gap = (sma20[last] - sma50[last]) / sma50[last]
    let mom = 0
    if (last >= 5 && sma20[last - 5] && sma50[last - 5]) {
      mom = gap - (sma20[last - 5] - sma50[last - 5]) / sma50[last - 5]
    }
    medScore = 0.5 + 0.43 * Math.tanh(gap * 30 + mom * 60)
  }

  // ── Long-term: 50 vs 200 + price vs 50 ────────────────────────────────
  let longScore = 0.5
  if (sma50[last] && sma200[last]) {
    const gap = (sma50[last] - sma200[last]) / sma200[last]
    let mom = 0
    if (last >= 5 && sma50[last - 5] && sma200[last - 5]) {
      mom = gap - (sma50[last - 5] - sma200[last - 5]) / sma200[last - 5]
    }
    const priceVs50 = (closes[last] - sma50[last]) / sma50[last]
    longScore = 0.5 + 0.40 * Math.tanh(gap * 20 + mom * 40 + priceVs50 * 15)
  }

  // ── Combine: 35% short + 40% medium + 25% long ────────────────────────
  const combined = shortScore * 0.35 + medScore * 0.40 + longScore * 0.25
  return parseFloat(Math.max(0.05, Math.min(0.95, combined)).toFixed(3))
}

/**
 * Model 2: RSI Gradient (25% weight)
 * Full gradient scoring — not just extremes.
 * RSI 20 = very oversold (bullish), RSI 80 = very overbought (bearish),
 * RSI 50 = neutral, gradients everywhere in between.
 * In a downtrend (RSI 35-50) this now correctly reads bearish-to-neutral.
 */
function rsiSignal(candles) {
  const closes = candles.map(c => c.close)
  const rsi = calculateRSI(closes, 14)

  const lastRSI = rsi[rsi.length - 1]
  if (lastRSI === undefined) return 0.5

  // Also check RSI direction (rising or falling over last 3 days)
  let rsiMomentum = 0
  const prevRSI = rsi[rsi.length - 4]
  if (prevRSI !== undefined) {
    rsiMomentum = (lastRSI - prevRSI) / 100 // -1 to +1, scaled down
  }

  // Map RSI (0-100) to signal (0-1): RSI 50 = 0.5, RSI 20 = ~0.85, RSI 80 = ~0.15
  // Invert because high RSI = overbought = bearish
  const rsiScore = 1 - (lastRSI / 100)

  // Blend: 80% RSI level, 20% RSI direction
  return parseFloat(Math.max(0.05, Math.min(0.95, rsiScore * 0.8 + (0.5 - rsiMomentum * 2) * 0.2)).toFixed(3))
}

/**
 * Model 3: MACD Momentum Gradient (25% weight)
 * Uses histogram (MACD - signal) normalized by price for gradient scoring.
 * Positive histogram = bullish, negative = bearish, magnitude = conviction.
 */
function macdSignal(candles) {
  const closes = candles.map(c => c.close)
  const { macdLine, signalLine } = calculateMACD(closes)

  const lastIdx = closes.length - 1
  if (!macdLine[lastIdx] || !signalLine[lastIdx]) return 0.5

  // Histogram = MACD line - signal line
  const histogram = macdLine[lastIdx] - signalLine[lastIdx]

  // Normalize by price to make it comparable across stocks
  const normalizedHistogram = histogram / closes[lastIdx]

  // Also check if histogram is expanding or contracting (momentum of momentum)
  let histogramMomentum = 0
  if (lastIdx >= 3 && macdLine[lastIdx - 3] && signalLine[lastIdx - 3]) {
    const prevHist = macdLine[lastIdx - 3] - signalLine[lastIdx - 3]
    histogramMomentum = (histogram - prevHist) / closes[lastIdx]
  }

  const raw = (normalizedHistogram * 1200) + (histogramMomentum * 600)
  return parseFloat((0.5 + 0.40 * Math.tanh(raw)).toFixed(3))
}

/**
 * Model 4: Price Position, Trend & Volume Confirmation (25% weight)
 *   - Where is close within the 20-day high-low range? (0=at low, 1=at high)
 *   - 10-day price momentum (rate of change)
 *   - 5-day rate of change (short-term momentum)
 *   - Volume surge: today vs 10-day avg — real breakouts have volume; fake ones don't
 */
function volatilityBreakoutSignal(candles) {
  const closes = candles.map(c => c.close)
  const highs = candles.map(c => c.high)
  const lows = candles.map(c => c.low)

  if (closes.length < 20) return 0.5

  const lastIdx = closes.length - 1

  // 1. Position within 20-day range (0 = at 20-day low, 1 = at 20-day high)
  const high20 = Math.max(...highs.slice(lastIdx - 19, lastIdx + 1))
  const low20 = Math.min(...lows.slice(lastIdx - 19, lastIdx + 1))
  const range = high20 - low20
  const rangePosition = range > 0 ? (closes[lastIdx] - low20) / range : 0.5

  // 2. 10-day rate of change (momentum)
  const roc10 = lastIdx >= 10
    ? (closes[lastIdx] - closes[lastIdx - 10]) / closes[lastIdx - 10]
    : 0

  // 3. 5-day rate of change (short-term momentum)
  const roc5 = lastIdx >= 5
    ? (closes[lastIdx] - closes[lastIdx - 5]) / closes[lastIdx - 5]
    : 0

  // 4. Volume surge confirmation — a real breakout has elevated volume
  //    <0.6x avg → suspicious (-0.15), 1x → neutral (0), 2x → confirmed (+0.30), 3x+ → max (+0.40)
  let volComponent = 0
  const todayVol = candles[lastIdx].volume
  if (todayVol && lastIdx >= 10) {
    const avgVol10 = candles.slice(lastIdx - 10, lastIdx)
      .reduce((s, c) => s + (c.volume || 0), 0) / 10
    if (avgVol10 > 0) {
      const volRatio = todayVol / avgVol10
      volComponent = Math.max(-0.15, Math.min(0.40, (volRatio - 1) * 0.40))
    }
  }

  // Combine: 45% range position, 30% 10-day ROC, 22% 5-day ROC, + volume component
  const combined = (rangePosition - 0.5) * 0.45
                 + roc10 * 8 * 0.30
                 + roc5 * 12 * 0.22
                 + volComponent

  return parseFloat((0.5 + 0.45 * Math.tanh(combined)).toFixed(3))
}

/**
 * Model 5: Bollinger Band Squeeze + Breakout Detector (12% weight)
 *
 * Hybrid: two modes depending on whether a squeeze is forming.
 *
 * SQUEEZE MODE (bands ≥25% tighter than historical avg):
 *   Stocks coil before big moves. When bands contract then price
 *   breaks above the midpoint/upper band → strong bullish signal.
 *   Squeeze strength × direction gives the score.
 *
 * STANDARD MODE (normal band width):
 *   Falls back to classic %B position signal so mean-reversion
 *   agents (Reversal Rita) still work correctly.
 */
function bollingerBandSignal(candles) {
  const closes = candles.map(c => c.close)
  const lastIdx = closes.length - 1

  if (closes.length < 20) return 0.5

  // ── Current 20-day Bollinger Bands ────────────────────────────────────────
  const window = closes.slice(lastIdx - 19, lastIdx + 1)
  const mean = window.reduce((a, b) => a + b, 0) / 20
  const variance = window.reduce((s, x) => s + (x - mean) ** 2, 0) / 20
  const stdDev = Math.sqrt(variance)
  if (stdDev === 0) return 0.5

  const upper = mean + 2 * stdDev
  const lower = mean - 2 * stdDev
  const bbWidth = (upper - lower) / mean
  const percentB = (closes[lastIdx] - lower) / (upper - lower)

  // ── Historical band width baseline (last 50 bars) ─────────────────────────
  // Need ≥50 candles to detect squeeze; fall back to standard %B otherwise.
  if (closes.length < 50) {
    const raw = (1 - percentB - 0.5) * (1 + bbWidth * 3)
    return parseFloat((0.5 + 0.38 * Math.tanh(raw * 2)).toFixed(3))
  }

  const historicalWidths = []
  for (let i = Math.max(20, lastIdx - 49); i < lastIdx - 2; i++) {
    const w = closes.slice(i - 19, i + 1)
    const m = w.reduce((a, b) => a + b, 0) / 20
    const v = w.reduce((s, x) => s + (x - m) ** 2, 0) / 20
    const sd = Math.sqrt(v)
    if (sd > 0) historicalWidths.push((m + 2 * sd - (m - 2 * sd)) / m)
  }

  if (historicalWidths.length < 10) {
    const raw = (1 - percentB - 0.5) * (1 + bbWidth * 3)
    return parseFloat((0.5 + 0.38 * Math.tanh(raw * 2)).toFixed(3))
  }

  const avgWidth = historicalWidths.reduce((a, b) => a + b, 0) / historicalWidths.length
  // squeezeRatio < 1 = tighter than avg (squeeze), > 1 = expanded
  const squeezeRatio = avgWidth > 0 ? bbWidth / avgWidth : 1

  // ── Squeeze mode: bands ≥25% tighter than historical average ─────────────
  const isSqueeze = squeezeRatio < 0.75

  let raw
  if (isSqueeze) {
    // How much are we squeezed? 0 at threshold (0.75), scales to ~1 at very tight (0.50)
    const squeezeStrength = Math.min(1, (0.75 - squeezeRatio) / 0.25)
    // Direction: percentB > 0.5 = price above midline = bullish expansion starting
    const directionSignal = percentB - 0.5
    raw = squeezeStrength * 0.45 + directionSignal * 1.3
  } else {
    // Standard %B mode — near lower band = bullish (helps mean-reversion agents)
    raw = (1 - percentB - 0.5) * (1 + bbWidth * 3)
  }

  return parseFloat((0.5 + 0.38 * Math.tanh(raw * 2)).toFixed(3))
}

/**
 * Model 6: OBV Trend (6% weight)
 * On-Balance Volume 5-day slope normalized by avg daily volume.
 * Rising OBV = accumulation (bullish), falling = distribution (bearish).
 * More reliable than single-day volume because it tracks cumulative flow.
 */
function obvTrendSignal(candles) {
  if (candles.length < 10) return 0.5

  // Build OBV over last 30 bars
  const lookback = Math.min(30, candles.length)
  const slice = candles.slice(-lookback)

  const obvs = [0]
  for (let i = 1; i < slice.length; i++) {
    const prev = obvs[obvs.length - 1]
    const vol  = slice[i].volume || 0
    if (slice[i].close > slice[i - 1].close)      obvs.push(prev + vol)
    else if (slice[i].close < slice[i - 1].close) obvs.push(prev - vol)
    else                                            obvs.push(prev)
  }

  const last = obvs.length - 1
  if (last < 5) return 0.5

  const obvChange5 = obvs[last] - obvs[last - 5]
  const avgVol = slice.slice(-21).reduce((s, c) => s + (c.volume || 0), 0) / 21
  if (!avgVol || avgVol === 0) return 0.5

  const normalized = obvChange5 / avgVol   // ±N days of avg volume
  return parseFloat((0.5 + 0.40 * Math.tanh(normalized * 0.5)).toFixed(3))
}

/**
 * ADX (Average Directional Index) — trend strength, NOT direction.
 * Used as a gate: ADX < 20 = choppy market, signals unreliable.
 * ADX ≥ 20 = trend present, signals more trustworthy.
 */
function calculateADX(candles, period = 14) {
  if (candles.length < period * 2 + 2) return null

  const plusDMs = [], minusDMs = [], trs = []

  for (let i = 1; i < candles.length; i++) {
    const { high, low } = candles[i]
    const { high: pH, low: pL, close: pC } = candles[i - 1]
    const upMove = high - pH, downMove = pL - low
    plusDMs.push(upMove  > downMove && upMove  > 0 ? upMove  : 0)
    minusDMs.push(downMove > upMove && downMove > 0 ? downMove : 0)
    trs.push(Math.max(high - low, Math.abs(high - pC), Math.abs(low - pC)))
  }

  // Wilder's smoothing — running sum method
  let sTR  = trs.slice(0, period).reduce((a, b) => a + b, 0)
  let sPDM = plusDMs.slice(0, period).reduce((a, b) => a + b, 0)
  let sMDM = minusDMs.slice(0, period).reduce((a, b) => a + b, 0)

  const dxArr = []
  for (let i = period; i < trs.length; i++) {
    sTR  = sTR  - sTR  / period + trs[i]
    sPDM = sPDM - sPDM / period + plusDMs[i]
    sMDM = sMDM - sMDM / period + minusDMs[i]
    if (sTR === 0) { dxArr.push(0); continue }
    const pDI = 100 * sPDM / sTR
    const mDI = 100 * sMDM / sTR
    const sum = pDI + mDI
    dxArr.push(sum === 0 ? 0 : 100 * Math.abs(pDI - mDI) / sum)
  }

  if (dxArr.length < period) return null

  // ADX = Wilder's EMA of DX (first value = SMA of first `period` DX values)
  let adx = dxArr.slice(0, period).reduce((a, b) => a + b, 0) / period
  for (let i = period; i < dxArr.length; i++) {
    adx = (adx * (period - 1) + dxArr[i]) / period
  }
  return parseFloat(adx.toFixed(1))
}

/**
 * Export ADX for use as a trend-strength gate in tradePicker.
 * Returns { adx, trending } — trending=true means ADX ≥ 20 (signal is reliable).
 */
export function getADX(candles) {
  const adx = calculateADX(candles)
  return {
    adx:      adx,
    trending: adx === null ? true : adx >= 20,   // default allow if insufficient data
  }
}

/**
 * Model 7: Relative Strength vs SPY (12% weight)
 * Measures stock alpha (outperformance/underperformance vs SPY) over 5/10/20 days.
 * Stocks beating SPY in a down market = institutional accumulation = bullish.
 * Stocks lagging SPY in an up market = institutional distribution = bearish.
 * Requires spyCandles; defaults to 0.5 (neutral) when not available.
 */
function relativeStrengthSignal(candles, spyCandles) {
  if (!spyCandles || spyCandles.length < 21 || candles.length < 21) return 0.5

  const stockClose = candles.map(c => c.close)
  const spyClose   = spyCandles.map(c => c.close)

  // Align to same length (both arrays may differ in length)
  const minLen = Math.min(stockClose.length, spyClose.length)
  const stkAl  = stockClose.slice(stockClose.length - minLen)
  const spyAl  = spyClose.slice(spyClose.length - minLen)
  const idx    = stkAl.length - 1

  const periods = [5, 10, 20]
  const weights = [0.40, 0.35, 0.25]
  let weightedAlpha = 0

  for (let w = 0; w < periods.length; w++) {
    const p = periods[w]
    if (idx < p) continue
    const stockRet = (stkAl[idx] - stkAl[idx - p]) / stkAl[idx - p]
    const spyRet   = (spyAl[idx] - spyAl[idx - p]) / spyAl[idx - p]
    weightedAlpha += (stockRet - spyRet) * weights[w]
  }

  // ±5% alpha → near 0/1
  return parseFloat((0.5 + 0.45 * Math.tanh(weightedAlpha * 20)).toFixed(3))
}

/**
 * Model 8: Support / Resistance Proximity (6% weight)
 * Detects swing highs/lows in the last 60 bars.
 * Near support (≤1.5% below) = bullish, near resistance (≤1.5% above) = bearish.
 * Falls back to mild momentum signal when price is between levels.
 */
function supportResistanceSignal(candles) {
  if (candles.length < 30) return 0.5

  const lastIdx = candles.length - 1
  const price   = candles[lastIdx].close
  const lookback = Math.min(60, lastIdx - 4)

  const swingHighs = [], swingLows = []
  for (let offset = 2; offset < lookback - 2; offset++) {
    const i = lastIdx - offset
    if (i < 2 || i >= lastIdx - 1) continue
    const c = candles[i]
    if (c.high > candles[i-1].high && c.high > candles[i-2].high &&
        c.high > candles[i+1].high && c.high > candles[i+2].high) swingHighs.push(c.high)
    if (c.low  < candles[i-1].low  && c.low  < candles[i-2].low  &&
        c.low  < candles[i+1].low  && c.low  < candles[i+2].low)  swingLows.push(c.low)
  }

  const threshold = 0.015   // within 1.5%
  let supportScore = 0, resistanceScore = 0

  for (const lvl of swingLows) {
    const dist = Math.abs(price - lvl) / price
    if (dist < threshold && price >= lvl)
      supportScore = Math.max(supportScore, 1 - dist / threshold)
  }
  for (const lvl of swingHighs) {
    const dist = Math.abs(price - lvl) / price
    if (dist < threshold && price <= lvl)
      resistanceScore = Math.max(resistanceScore, 1 - dist / threshold)
  }

  if (supportScore === 0 && resistanceScore === 0) {
    // No nearby key level — return mild momentum bias
    const roc5 = lastIdx >= 5
      ? (price - candles[lastIdx - 5].close) / candles[lastIdx - 5].close : 0
    return parseFloat((0.5 + 0.12 * Math.tanh(roc5 * 25)).toFixed(3))
  }

  const net = supportScore - resistanceScore   // +1 = near support, -1 = near resistance
  return parseFloat((0.5 + 0.40 * Math.tanh(net * 3)).toFixed(3))
}

// Default ensemble weights — used when no override is provided.
// The ML optimizer tunes these per-stock and stores results in learningEngine.
export const DEFAULT_WEIGHTS = {
  sma:        0.18,
  rsi:        0.15,
  macd:       0.18,
  volatility: 0.15,
  bollinger:  0.10,
  obv:        0.06,
  rs:         0.12,
  sr:         0.06,
}

/**
 * Calculate ensemble signal (weighted average of all 8 models)
 *
 * @param {Array}        candles    — OHLCV array
 * @param {Array|null}   spyCandles — optional SPY OHLCV for RS signal (null → RS defaults to 0.5)
 * @param {Object|null}  weights    — optional weight overrides; missing keys use DEFAULT_WEIGHTS
 *
 * Returns value 0–1 where:
 *   0.0–0.3  = Strong sell / bearish
 *   0.3–0.5  = Bearish / hold
 *   0.5–0.7  = Bullish / hold
 *   0.7–1.0  = Strong buy / bullish
 */
export function calculateEnsembleSignal(candles, spyCandles = null, weights = null) {
  // Merge provided weights over defaults; normalise so they always sum to 1
  const w = { ...DEFAULT_WEIGHTS, ...(weights || {}) }
  const wTotal = Object.values(w).reduce((a, b) => a + b, 0)
  if (Math.abs(wTotal - 1) > 0.01) {
    for (const k of Object.keys(w)) w[k] = parseFloat((w[k] / wTotal).toFixed(4))
  }

  const signals = {
    sma:        smaCrossoverSignal(candles),
    rsi:        rsiSignal(candles),
    macd:       macdSignal(candles),
    volatility: volatilityBreakoutSignal(candles),
    bollinger:  bollingerBandSignal(candles),
    obv:        obvTrendSignal(candles),
    rs:         relativeStrengthSignal(candles, spyCandles),
    sr:         supportResistanceSignal(candles),
  }

  const ensembleScore = (
    signals.sma        * w.sma        +
    signals.rsi        * w.rsi        +
    signals.macd       * w.macd       +
    signals.volatility * w.volatility +
    signals.bollinger  * w.bollinger  +
    signals.obv        * w.obv        +
    signals.rs         * w.rs         +
    signals.sr         * w.sr
  )

  return {
    ensemble: parseFloat(ensembleScore.toFixed(2)),
    models: {
      sma:        parseFloat(signals.sma.toFixed(2)),
      rsi:        parseFloat(signals.rsi.toFixed(2)),
      macd:       parseFloat(signals.macd.toFixed(2)),
      volatility: parseFloat(signals.volatility.toFixed(2)),
      bollinger:  parseFloat(signals.bollinger.toFixed(2)),
      obv:        parseFloat(signals.obv.toFixed(2)),
      rs:         parseFloat(signals.rs.toFixed(2)),
      sr:         parseFloat(signals.sr.toFixed(2)),
    },
  }
}

/**
 * Get buy/sell signal strength for each day in the history.
 * Used for backtesting — no SPY data available so RS defaults to 0.5.
 *
 * @param {Array}       candles    — OHLCV array
 * @param {Object|null} weights    — optional weight overrides from ML optimizer
 */
export function getSignalHistory(candles, weights = null) {
  const signals = []

  for (let i = 50; i < candles.length; i++) {
    const slicedCandles = candles.slice(0, i + 1)
    const signal = calculateEnsembleSignal(slicedCandles, null, weights)
    signals.push({
      date:   candles[i].date,
      signal: signal.ensemble,
      models: signal.models,
    })
  }

  return signals
}
