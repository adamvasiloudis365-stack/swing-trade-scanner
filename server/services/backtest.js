import { getSignalHistory } from './signals.js'

/**
 * Estimate option premium for a 0.65-delta, 60-DTE contract.
 * User spec: high delta (strong directional exposure) + long dated (low daily theta).
 *
 * Premium = intrinsic value + time value
 *   • Intrinsic: for delta=0.65, d1≈0.385 → strike is ~3-8% ITM depending on IV
 *   • Time value: ~85% of ATM time value (ITM options retain most time value)
 */
function estimateOptionPremium(stockPrice, historicalData, dataIdx) {
  // 20-day historical volatility
  const slice = historicalData.slice(Math.max(0, dataIdx - 20), dataIdx + 1)
  let annualVol = 0.35
  if (slice.length > 5) {
    const returns = []
    for (let i = 1; i < slice.length; i++) {
      returns.push(Math.log(slice[i].close / slice[i - 1].close))
    }
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length
    const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
    annualVol = Math.sqrt(variance * 252)
    annualVol = Math.max(0.15, Math.min(2.0, annualVol))
  }

  const dte   = 60  // 60-DTE: longer dated = lower daily theta (user spec)
  const sqrtT = Math.sqrt(dte / 252)

  // d1 ≈ 0.385 for delta=0.65 (N(0.385) ≈ 0.65)
  // Strike ratio K/S = exp(-0.385 × σ × √T)  →  slightly ITM call/put
  const moneyness  = Math.exp(-0.385 * annualVol * sqrtT)  // < 1 means ITM
  const intrinsic  = Math.max(0, stockPrice * (1 - moneyness))

  // ATM time value (Brenner-Subrahmanyam approx): S × σ × √T × 0.4
  // For slightly ITM option, ~85% of ATM time value remains
  const timeValue  = stockPrice * annualVol * sqrtT * 0.4 * 0.85

  const premium = intrinsic + timeValue
  return { premium: parseFloat(premium.toFixed(2)), annualVol: parseFloat(annualVol.toFixed(3)) }
}

/**
 * Round stock price to realistic option strike increment
 */
function nearestStrike(price) {
  if (price > 1000) return Math.round(price / 20) * 20
  if (price > 500)  return Math.round(price / 10) * 10
  if (price > 100)  return Math.round(price / 5) * 5
  if (price > 20)   return Math.round(price)
  return parseFloat((Math.round(price * 2) / 2).toFixed(2))
}

/**
 * Estimate option P&L given stock price change.
 *
 * Formula:  option% = (stockPnl% × leverage) − thetaDecay%
 *
 * Delta = 0.65 (high-delta target — strong directional exposure per user spec).
 * DTE   = 60  (matches estimateOptionPremium — lower daily theta).
 * Theta model: ~50% of premium is time value, decaying linearly over DTE days.
 *   Daily cost ≈ 50 / 60 = 0.833% of premium per day.
 *
 * Leverage is capped at 12× to prevent extreme sensitivity on low-premium tickers.
 * The -15% threshold therefore requires a meaningful directional move + theta
 * before cutting, not just a single tick against us.
 */
function estimateOptionPnl(stockPnlPercent, stockPrice, premium, exitReason, daysHeld = 0) {
  const delta = 0.65  // high-delta option (user spec)
  const dte   = 60    // 60-DTE — matches premium model
  // Leverage capped at 12× — prevents noise-triggered stops on tiny-premium options
  const rawLeverage = premium > 0 ? (delta * stockPrice) / premium : 10
  const leverage    = Math.min(12, rawLeverage)

  // Delta contribution
  let optionPnlPercent = stockPnlPercent * leverage

  // Theta decay: ~50% of premium is time value, decays linearly over DTE.
  // 60 DTE × 15-day max hold → max theta cost = (15/60)×50 = 12.5% — never hits
  // the -15% trigger from theta alone, so only meaningful directional loss cuts.
  if (daysHeld > 0) {
    const thetaDecayPct = (daysHeld / dte) * 50  // % of premium lost to theta
    optionPnlPercent -= thetaDecayPct
  }

  // Practical bounds
  return parseFloat(Math.min(250, Math.max(-92, optionPnlPercent)).toFixed(1))
}

/**
 * Build human-readable entry reason from signal model scores
 */
function buildEntryReason(models, signal, direction) {
  const reasons = []
  if (direction === 'CALL') {
    if (models.sma >= 0.7)        reasons.push('SMA: 50-day crossed above 200-day (golden cross)')
    else if (models.sma >= 0.5)   reasons.push('SMA: price holding above 50-day MA (uptrend)')
    if (models.rsi >= 0.7)        reasons.push('RSI: oversold bounce — mean reversion to upside')
    else if (models.rsi >= 0.5)   reasons.push('RSI: building bullish momentum')
    if (models.macd >= 0.7)       reasons.push('MACD: bullish crossover — momentum turning up')
    else if (models.macd >= 0.5)  reasons.push('MACD: approaching bullish crossover')
    if (models.volatility >= 0.7) reasons.push('Volatility: breakout above 20-day high — bullish breakout')
    else if (models.volatility >= 0.5) reasons.push('Volatility: consolidating, watching for breakout')
    if (reasons.length === 0)     reasons.push('Multiple bearish signals reversing — bullish entry')
  } else {
    if (models.sma <= 0.3)        reasons.push('SMA: 50-day crossed below 200-day (death cross)')
    else if (models.sma <= 0.5)   reasons.push('SMA: price breaking below 50-day MA (downtrend)')
    if (models.rsi <= 0.3)        reasons.push('RSI: overbought selloff — mean reversion to downside')
    else if (models.rsi <= 0.5)   reasons.push('RSI: building bearish momentum')
    if (models.macd <= 0.3)       reasons.push('MACD: bearish crossover — momentum turning down')
    else if (models.macd <= 0.5)  reasons.push('MACD: approaching bearish crossover')
    if (models.volatility <= 0.3) reasons.push('Volatility: breakdown below 20-day low — bearish breakdown')
    else if (models.volatility <= 0.5) reasons.push('Volatility: consolidating, watching for breakdown')
    if (reasons.length === 0)     reasons.push('Multiple bullish signals reversing — bearish entry')
  }
  return { reasons, score: parseFloat(signal.toFixed(2)), direction }
}

/**
 * Run backtest simulation on historical data
 * Optimized for swing trading (holding positions 2-14 days)
 */
export function runBacktest(historicalData, config = {}) {
  const {
    entryThreshold = 0.65, // Signal must be >= this to enter
    exitThreshold = 0.35, // Signal drops below this to exit
    stopLossPercent = 35, // Stop loss at 35% below entry (options)
    weights = null, // optional ML-optimized model weights
    profitTargetPercent = 15, // Take profit at 15%+ above entry (options)
    maxHoldDays = 15, // Max holding period for swing trades (options expiration 1-2 months)
    initialCapital = 10000,
  } = config

  // Validate data
  if (!historicalData || historicalData.length < 100) {
    throw new Error('Need at least 100 days of historical data')
  }

  // Calculate signals for each day (pass ML-optimized weights if provided)
  const signals = getSignalHistory(historicalData, weights)

  let capital = initialCapital
  const trades = []
  let position = null
  let entryIdx = -1

  // Simulate trading
  for (let i = 0; i < signals.length; i++) {
    const currentDay = historicalData[i + 50] // Offset because signals start at day 50
    const signal = signals[i]

    // Check if in position
    if (position) {
      const daysSinceEntry = i - entryIdx
      const entryPrice = position.entryPrice
      const currentPrice = currentDay.close
      const isCall = position.direction === 'CALL'

      // For CALL: profit when price rises. For PUT: profit when price falls.
      // Normalize so "priceChange" always means "how much the position gained"
      const rawChange = ((currentPrice - entryPrice) / entryPrice) * 100
      const directionalChange = isCall ? rawChange : -rawChange

      let exitPrice = null
      let exitReason = null

      // 1. Stop loss — position moving against us
      if (directionalChange <= -stopLossPercent) {
        exitPrice = isCall
          ? entryPrice * (1 - stopLossPercent / 100)
          : entryPrice * (1 + stopLossPercent / 100)
        exitReason = 'stop_loss'
      }
      // 2. Profit target — position moving in our favor
      else if (directionalChange >= profitTargetPercent) {
        exitPrice = isCall
          ? entryPrice * (1 + profitTargetPercent / 100)
          : entryPrice * (1 - profitTargetPercent / 100)
        exitReason = 'profit_target'
      }
      // 3. Options P&L stop — cut the trade if the option has lost 15% of premium.
      //    This prevents time-decay from slowly destroying the position when the
      //    stock goes sideways. Only applies after day 2 to avoid noise.
      else if (daysSinceEntry >= 2) {
        // Check TOTAL contract value loss (delta + theta) — implements user rule:
        // "if the contract price drops 15% from purchase, exit."
        // 60-DTE + 12× leverage cap means theta alone can't hit -15% within 15-day hold
        // (max theta = 12.5%), so -15% only triggers when there's genuine directional loss.
        const currentOptionPnl = estimateOptionPnl(directionalChange, entryPrice, position.premium, 'live', daysSinceEntry)
        if (currentOptionPnl <= -15) {
          // Exit at the EXACT stock price that makes option loss = -15%.
          // This mirrors stop_loss behaviour (exits at the stop price, not the gap price)
          // and ensures reported P&L is never worse than the -15% rule.
          //   (delta + theta) = -15
          //   stockPct × leverage = -15 + theta  →  stockPct = (-15 + theta) / leverage
          const thetaAtExit = (daysSinceEntry / 60) * 50
          const lev = position.premium > 0
            ? Math.min(12, (0.65 * entryPrice) / position.premium) : 10
          const stopStockPct = (-15 + thetaAtExit) / lev   // negative (adverse move)
          exitPrice = isCall
            ? parseFloat((entryPrice * (1 + stopStockPct / 100)).toFixed(2))  // stock dropped
            : parseFloat((entryPrice * (1 - stopStockPct / 100)).toFixed(2))  // stock rose
          exitReason = 'option_stop'
        }
      }

      // 4. Signal reversal — signal flips against our direction
      if (!exitPrice && isCall && signal.signal <= exitThreshold) {
        exitPrice = currentPrice
        exitReason = 'signal_exit'
      } else if (!exitPrice && !isCall && signal.signal >= (1 - exitThreshold)) {
        exitPrice = currentPrice
        exitReason = 'signal_exit'
      }
      // 5. Max hold
      if (!exitPrice && daysSinceEntry >= maxHoldDays) {
        exitPrice = currentPrice
        exitReason = 'max_hold_days'
      }

      // Execute exit
      if (exitPrice && exitReason) {
        // P&L: for CALL, profit = price up. For PUT, profit = price down.
        const pnlPercent = isCall
          ? ((exitPrice - entryPrice) / entryPrice) * 100
          : ((entryPrice - exitPrice) / entryPrice) * 100
        const pnl = (Math.abs(exitPrice - entryPrice) / entryPrice) * capital * 0.02 * (pnlPercent > 0 ? 1 : -1)
        capital += pnl

        const optionPnlPct = estimateOptionPnl(pnlPercent, entryPrice, position.premium, exitReason, daysSinceEntry)
        const optionCost = position.contracts * position.premium * 100
        const optionPnl = parseFloat((optionCost * optionPnlPct / 100).toFixed(2))

        // What went wrong on losers (for learning)
        let mistakeAnalysis = null
        if (pnl < 0) {
          if (exitReason === 'stop_loss') {
            mistakeAnalysis = isCall
              ? 'Stock moved down after CALL entry — bearish pressure was stronger than signal suggested'
              : 'Stock moved up after PUT entry — bullish pressure was stronger than signal suggested'
          } else if (exitReason === 'option_stop') {
            mistakeAnalysis = 'Option lost 15% of premium — cut early to preserve capital before further decay'
          } else if (exitReason === 'signal_exit') {
            mistakeAnalysis = 'Signal reversed before profit target was reached — entry was premature'
          } else if (exitReason === 'max_hold_days') {
            mistakeAnalysis = 'Position expired at max hold without reaching target — move was too slow'
          }
        }

        trades.push({
          entryDate: historicalData[entryIdx + 50].date,
          entryPrice: parseFloat(entryPrice.toFixed(2)),
          exitDate: currentDay.date,
          exitPrice: parseFloat(exitPrice.toFixed(2)),
          shares: position.shares,
          pnl: parseFloat(pnl.toFixed(2)),
          pnlPercent: parseFloat(pnlPercent.toFixed(2)),
          duration: daysSinceEntry,
          exitReason,
          profitable: pnl > 0,
          direction: position.direction,
          contractType: position.contractType,
          strikePrice: position.strikePrice,
          expiryDate: position.expiryDate,
          contractPremium: position.premium,
          contracts: position.contracts,
          optionCost: parseFloat(optionCost.toFixed(2)),
          optionPnl,
          optionPnlPercent: optionPnlPct,
          impliedVol: parseFloat((position.annualVol * 100).toFixed(1)),
          entryReason: position.entryReason,
          mistakeAnalysis,
        })

        position = null
        entryIdx = -1
      }
    }

    // Check for entry signals — BOTH directions, zero bias
    // IMPORTANT: require signal >= 0.5 for CALL and < 0.5 for PUT so they are
    // mutually exclusive — prevents agents with low thresholds from having an
    // overlap zone (e.g. entryThreshold=0.45 would make both true for 0.45-0.55)
    if (!position) {
      const bearishThreshold = 1 - entryThreshold
      const isBullish = signal.signal >= entryThreshold && signal.signal >= 0.5
      const isBearish = signal.signal <= bearishThreshold && signal.signal < 0.5

      if (isBullish || isBearish) {
        const direction = isBullish ? 'CALL' : 'PUT'
        const entryPrice = currentDay.close
        const riskAmount = (capital * 2) / 100
        const shares = Math.floor(riskAmount / (entryPrice * stopLossPercent / 100) * 100) / 100
        const dataIdx = i + 50

        if (shares > 0) {
          const { premium, annualVol } = estimateOptionPremium(entryPrice, historicalData, dataIdx)
          const strikePrice = nearestStrike(entryPrice)
          const baseContracts = Math.max(1, Math.floor((capital * 0.02) / (premium * 100)))
          const signalStrength = Math.abs(signal.signal - 0.5) * 2 // 0.0 to 1.0
          const confidenceMultiplier = 1 + signalStrength // 1x to 2x
          const contracts = Math.min(5, Math.max(1, Math.floor(baseContracts * confidenceMultiplier)))
          const expiryDate = new Date(currentDay.date)
          expiryDate.setDate(expiryDate.getDate() + 45)

          position = {
            entryPrice,
            shares,
            direction, // 'CALL' or 'PUT'
            entrySignal: signal.signal,
            contractType: direction,
            strikePrice,
            premium,
            contracts,
            annualVol,
            expiryDate: expiryDate.toISOString().split('T')[0],
            entryReason: buildEntryReason(signal.models, signal.signal, direction),
          }
          entryIdx = i
        }
      }
    }
  }

  // Close any open position at end of backtest
  if (position) {
    const lastPrice = historicalData[historicalData.length - 1].close
    const isCall = position.direction === 'CALL'
    const rawPnlPct = ((lastPrice - position.entryPrice) / position.entryPrice) * 100
    const pnlPercent = isCall ? rawPnlPct : -rawPnlPct
    const pnl = (Math.abs(lastPrice - position.entryPrice) / position.entryPrice) * capital * 0.02 * (pnlPercent > 0 ? 1 : -1)

    const daysHeldFinal = signals.length - entryIdx
    const optionPnlPct = estimateOptionPnl(pnlPercent, position.entryPrice, position.premium, 'end_of_data', daysHeldFinal)
    const optionCost = position.contracts * position.premium * 100
    const optionPnl = parseFloat((optionCost * optionPnlPct / 100).toFixed(2))

    trades.push({
      entryDate: historicalData[entryIdx + 50].date,
      entryPrice: parseFloat(position.entryPrice.toFixed(2)),
      exitDate: historicalData[historicalData.length - 1].date,
      exitPrice: parseFloat(lastPrice.toFixed(2)),
      shares: position.shares,
      pnl: parseFloat(pnl.toFixed(2)),
      pnlPercent: parseFloat(pnlPercent.toFixed(2)),
      duration: signals.length - entryIdx,
      exitReason: 'end_of_data',
      profitable: pnl > 0,
      direction: position.direction,
      contractType: position.contractType,
      strikePrice: position.strikePrice,
      expiryDate: position.expiryDate,
      contractPremium: position.premium,
      contracts: position.contracts,
      optionCost: parseFloat(optionCost.toFixed(2)),
      optionPnl,
      optionPnlPercent: optionPnlPct,
      impliedVol: parseFloat((position.annualVol * 100).toFixed(1)),
      entryReason: position.entryReason,
    })

    capital += pnl
  }

  // Calculate metrics
  const metrics = calculateMetrics(trades, initialCapital, capital)

  return {
    ticker: 'UNKNOWN',
    backtest: {
      startDate: historicalData[0].date,
      endDate: historicalData[historicalData.length - 1].date,
      initialCapital,
      finalCapital: parseFloat(capital.toFixed(2)),
    },
    metrics,
    trades,
    config: {
      entryThreshold,
      exitThreshold,
      stopLossPercent,
      profitTargetPercent,
      maxHoldDays,
    },
  }
}

/**
 * Calculate performance metrics from trades
 */
function calculateMetrics(trades, initialCapital, finalCapital) {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalReturn: 0,
      totalReturnPercent: 0,
      averageWin: 0,
      averageLoss: 0,
      profitFactor: 0,
      grossProfit: 0,
      grossLoss: 0,
      sharpeRatio: 0,
      maxDrawdown: 0,
      avgDuration: 0,
    }
  }

  const winning = trades.filter(t => t.profitable)
  const losing = trades.filter(t => !t.profitable)

  const totalReturn = finalCapital - initialCapital
  const totalReturnPercent = (totalReturn / initialCapital) * 100

  const grossProfit = winning.reduce((sum, t) => sum + t.pnl, 0)
  const grossLoss = Math.abs(losing.reduce((sum, t) => sum + t.pnl, 0))

  const averageWin = winning.length > 0 ? grossProfit / winning.length : 0
  const averageLoss = losing.length > 0 ? grossLoss / losing.length : 0

  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0

  // Sharpe Ratio (simplified)
  const returns = trades.map(t => t.pnlPercent)
  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length
  const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length
  const stdDev = Math.sqrt(variance)
  const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0 // Annualized

  // Max Drawdown
  let maxDD = 0
  let peak = initialCapital
  let equity = initialCapital
  for (const trade of trades) {
    equity += trade.pnl
    if (equity > peak) peak = equity
    const dd = ((equity - peak) / peak) * 100
    if (dd < maxDD) maxDD = dd
  }

  const avgDuration =
    trades.length > 0 ? trades.reduce((sum, t) => sum + t.duration, 0) / trades.length : 0

  return {
    totalTrades: trades.length,
    winningTrades: winning.length,
    losingTrades: losing.length,
    winRate: parseFloat(((winning.length / trades.length) * 100).toFixed(1)),
    totalReturn: parseFloat(totalReturn.toFixed(2)),
    totalReturnPercent: parseFloat(totalReturnPercent.toFixed(2)),
    averageWin: parseFloat(averageWin.toFixed(2)),
    averageLoss: parseFloat(averageLoss.toFixed(2)),
    profitFactor: parseFloat(profitFactor.toFixed(2)),
    grossProfit: parseFloat(grossProfit.toFixed(2)),
    grossLoss: parseFloat(grossLoss.toFixed(2)),
    sharpeRatio: parseFloat(sharpeRatio.toFixed(2)),
    maxDrawdown: parseFloat(maxDD.toFixed(2)),
    avgDuration: parseFloat(avgDuration.toFixed(1)),
  }
}
