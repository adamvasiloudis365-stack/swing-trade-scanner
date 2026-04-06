/**
 * ML Analysis Agent - Claude-powered strategy optimizer and pick narrator.
 * Analyzes optimization results, explains findings, and generates
 * actionable recommendations for improving the trading strategy.
 * Also generates detailed AI conviction narratives for individual trade picks.
 */

// Read API key at call time so server-side .env loading works
const getApiKey = () => process.env.ANTHROPIC_API_KEY || null

/**
 * Analyze optimization results using Claude AI.
 * Falls back to rule-based analysis if no API key.
 */
export async function analyzeOptimizationResults(optimizationResult, currentMetrics) {
  const best = optimizationResult.bestResult
  if (!best) return getRuleBasedAnalysis(optimizationResult, currentMetrics)

  const ANTHROPIC_API_KEY = getApiKey()
  if (!ANTHROPIC_API_KEY) {
    console.log('No Anthropic API key — using rule-based ML analysis')
    return getRuleBasedAnalysis(optimizationResult, currentMetrics)
  }

  try {
    const prompt = buildAnalysisPrompt(optimizationResult, currentMetrics)

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1500,
        messages: [{ role: 'user', content: prompt }],
      }),
    })

    if (!response.ok) {
      console.error('Claude API error:', response.statusText)
      return getRuleBasedAnalysis(optimizationResult, currentMetrics)
    }

    const data = await response.json()
    return parseClaudeResponse(data.content[0].text, optimizationResult)
  } catch (error) {
    console.error('ML Agent analysis failed:', error)
    return getRuleBasedAnalysis(optimizationResult, currentMetrics)
  }
}

/**
 * Build the analysis prompt for Claude.
 */
function buildAnalysisPrompt(optimizationResult, currentMetrics) {
  const best = optimizationResult.bestResult
  const top5 = optimizationResult.topResults.slice(0, 5)
  const defaults = optimizationResult.currentDefaults

  return `You are an expert quantitative trading analyst. Analyze these swing trading strategy optimization results and provide actionable recommendations.

CONTEXT: This is an options swing trading strategy with positions held 1-15 days. Profit target is 15%+, stop loss at 35%. Cash account only.

CURRENT PARAMETERS (baseline):
- Model weights: SMA=${defaults.weights.sma}, RSI=${defaults.weights.rsi}, MACD=${defaults.weights.macd}, Volatility=${defaults.weights.volatility}
- Entry threshold: ${defaults.entryThreshold}
- Exit threshold: ${defaults.exitThreshold}
- Stop loss: ${defaults.stopLossPercent}%
- Profit target: ${defaults.profitTargetPercent}%
- Max hold: ${defaults.maxHoldDays} days

${currentMetrics ? `CURRENT PERFORMANCE:
- Win rate: ${currentMetrics.winRate}%
- Total return: ${currentMetrics.totalReturnPercent}%
- Sharpe ratio: ${currentMetrics.sharpeRatio}
- Total trades: ${currentMetrics.totalTrades}` : ''}

TOP 5 OPTIMIZED PARAMETER SETS:
${top5.map((r, i) => `
#${i + 1} (Score: ${r.score}):
  Weights: SMA=${r.params.weights.sma}, RSI=${r.params.weights.rsi}, MACD=${r.params.weights.macd}, Vol=${r.params.weights.volatility}
  Entry: ${r.params.entryThreshold}, Exit: ${r.params.exitThreshold}
  Stop: ${r.params.stopLossPercent}%, Target: ${r.params.profitTargetPercent}%, Hold: ${r.params.maxHoldDays}d
  Win Rate: ${r.metrics.winRate}%, Return: ${r.metrics.totalReturnPercent}%, Sharpe: ${r.metrics.sharpeRatio}
  Trades: ${r.metrics.totalTrades}, Drawdown: ${r.metrics.maxDrawdown}%
`).join('')}

TOTAL COMBINATIONS TESTED: ${optimizationResult.totalCombinationsTested}

Respond in this EXACT JSON format:
{
  "primaryRecommendation": {
    "summary": "One sentence summary of the main change",
    "changes": [
      { "parameter": "param name", "from": "old value", "to": "new value", "reason": "why" }
    ],
    "confidenceScore": 0.0-1.0,
    "expectedWinRateChange": "+X%",
    "expectedReturnChange": "+X%",
    "riskLevel": "low|medium|high"
  },
  "analysis": {
    "whyThisWorks": "2-3 sentence explanation of why these parameters are better",
    "keyInsight": "The single most important finding from the optimization",
    "overfitRisk": "low|medium|high",
    "overfitExplanation": "Brief explanation of overfitting risk"
  },
  "alternativeOptions": [
    {
      "summary": "Alternative approach",
      "expectedWinRate": "X%",
      "tradeoff": "What you give up"
    }
  ]
}`
}

/**
 * Parse Claude's JSON response.
 */
function parseClaudeResponse(text, optimizationResult) {
  try {
    // Extract JSON from response (handle markdown code blocks)
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error('No JSON found in response')

    const parsed = JSON.parse(jsonMatch[0])
    return {
      source: 'claude',
      timestamp: new Date().toISOString(),
      recommendation: parsed.primaryRecommendation,
      analysis: parsed.analysis,
      alternatives: parsed.alternativeOptions || [],
      optimizationStats: {
        combinationsTested: optimizationResult.totalCombinationsTested,
        elapsedSeconds: optimizationResult.elapsedSeconds,
      },
      bestParams: optimizationResult.bestResult?.params,
      bestMetrics: optimizationResult.bestResult?.metrics,
    }
  } catch (error) {
    console.error('Failed to parse Claude response:', error)
    return getRuleBasedAnalysis(optimizationResult, null)
  }
}

/**
 * Rule-based analysis fallback when Claude API is unavailable.
 * Analyzes the optimization results algorithmically.
 */
function getRuleBasedAnalysis(optimizationResult, currentMetrics) {
  const best = optimizationResult.bestResult
  if (!best) {
    return {
      source: 'rule-based',
      timestamp: new Date().toISOString(),
      recommendation: {
        summary: 'Insufficient data for optimization. Run more backtests.',
        changes: [],
        confidenceScore: 0,
        expectedWinRateChange: '0%',
        expectedReturnChange: '0%',
        riskLevel: 'high',
      },
      analysis: {
        whyThisWorks: 'Not enough trade data to identify patterns.',
        keyInsight: 'Need at least 5 trades in backtest period.',
        overfitRisk: 'high',
        overfitExplanation: 'Too few trades to draw conclusions.',
      },
      alternatives: [],
    }
  }

  const defaults = optimizationResult.currentDefaults
  const changes = []

  // Identify significant weight changes
  const weightDiffs = {
    sma: best.params.weights.sma - defaults.weights.sma,
    rsi: best.params.weights.rsi - defaults.weights.rsi,
    macd: best.params.weights.macd - defaults.weights.macd,
    volatility: best.params.weights.volatility - defaults.weights.volatility,
  }

  // Find the most significant model weight changes
  const sortedWeightChanges = Object.entries(weightDiffs)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))

  for (const [model, diff] of sortedWeightChanges) {
    if (Math.abs(diff) >= 0.05) {
      const direction = diff > 0 ? 'Increase' : 'Decrease'
      const modelName = model.toUpperCase()
      changes.push({
        parameter: `${modelName} weight`,
        from: `${(defaults.weights[model] * 100).toFixed(0)}%`,
        to: `${(best.params.weights[model] * 100).toFixed(0)}%`,
        reason: `${modelName} model ${diff > 0 ? 'captures more profitable signals' : 'generates too many false signals'} in this market`,
      })
    }
  }

  // Check threshold changes
  if (Math.abs(best.params.entryThreshold - defaults.entryThreshold) >= 0.05) {
    changes.push({
      parameter: 'Entry threshold',
      from: defaults.entryThreshold.toString(),
      to: best.params.entryThreshold.toString(),
      reason: best.params.entryThreshold > defaults.entryThreshold
        ? 'Higher entry bar filters out weak signals, improving win rate'
        : 'Lower entry bar catches more opportunities without sacrificing quality',
    })
  }

  // Check risk parameter changes
  if (Math.abs(best.params.stopLossPercent - defaults.stopLossPercent) >= 5) {
    changes.push({
      parameter: 'Stop loss',
      from: `${defaults.stopLossPercent}%`,
      to: `${best.params.stopLossPercent}%`,
      reason: best.params.stopLossPercent < defaults.stopLossPercent
        ? 'Tighter stops cut losses faster, preserving capital'
        : 'Wider stops allow trades more room to recover',
    })
  }

  if (Math.abs(best.params.profitTargetPercent - defaults.profitTargetPercent) >= 3) {
    changes.push({
      parameter: 'Profit target',
      from: `${defaults.profitTargetPercent}%`,
      to: `${best.params.profitTargetPercent}%`,
      reason: best.params.profitTargetPercent > defaults.profitTargetPercent
        ? 'Letting winners run longer captures more of the move'
        : 'Taking profits earlier locks in gains more consistently',
    })
  }

  // Determine dominant model
  const dominantModel = sortedWeightChanges[0][0]
  const dominantWeight = best.params.weights[dominantModel]

  // Calculate confidence based on how much better the optimized params are
  const winRateImprovement = currentMetrics
    ? best.metrics.winRate - currentMetrics.winRate
    : best.metrics.winRate - 50

  const confidence = Math.min(0.95, Math.max(0.3,
    0.5 + (winRateImprovement / 100) + (best.metrics.sharpeRatio / 10)
  ))

  // Determine overfit risk
  const trades = best.metrics.totalTrades
  let overfitRisk = 'low'
  let overfitExplanation = 'Good number of trades provides reliable statistical basis.'
  if (trades < 5) {
    overfitRisk = 'high'
    overfitExplanation = `Only ${trades} trades in the backtest period. Results may not be statistically significant.`
  } else if (trades < 12) {
    overfitRisk = 'medium'
    overfitExplanation = `${trades} trades provide moderate confidence. Consider testing on additional time periods.`
  }

  return {
    source: 'rule-based',
    timestamp: new Date().toISOString(),
    recommendation: {
      summary: changes.length > 0
        ? `Optimize by ${changes[0].parameter.toLowerCase()} adjustment and ${changes.length - 1} other parameter changes`
        : 'Current parameters are near-optimal for this data period',
      changes,
      confidenceScore: parseFloat(confidence.toFixed(2)),
      expectedWinRateChange: `+${Math.max(0, winRateImprovement).toFixed(1)}%`,
      expectedReturnChange: `+${Math.max(0, best.metrics.totalReturnPercent).toFixed(1)}%`,
      riskLevel: overfitRisk,
    },
    analysis: {
      whyThisWorks: `The ${dominantModel.toUpperCase()} model with ${(dominantWeight * 100).toFixed(0)}% weight captures the dominant market pattern. Combined with a ${best.params.entryThreshold} entry threshold, this filters for higher-quality setups.`,
      keyInsight: `${dominantModel.toUpperCase()} signals are the strongest predictor of profitable swing trades in this data period.`,
      overfitRisk,
      overfitExplanation,
    },
    alternatives: optimizationResult.topResults.slice(1, 4).map(r => ({
      summary: `Alternative: ${Object.entries(r.params.weights).sort((a, b) => b[1] - a[1])[0][0].toUpperCase()}-heavy strategy`,
      expectedWinRate: `${r.metrics.winRate}%`,
      tradeoff: `${r.metrics.totalTrades} trades, ${r.metrics.maxDrawdown}% max drawdown`,
    })),
    optimizationStats: {
      combinationsTested: optimizationResult.totalCombinationsTested,
      elapsedSeconds: optimizationResult.elapsedSeconds,
    },
    bestParams: best.params,
    bestMetrics: best.metrics,
  }
}

// ─── Per-pick AI Conviction Narrator ─────────────────────────────────────────

/**
 * Generate a detailed analyst-quality conviction narrative for a single trade pick.
 * Uses Claude haiku (fastest/cheapest) — ~300 tokens output per pick.
 * Falls back to an enhanced rule-based narrative when no API key is set.
 */
export async function generatePickNarrative(pick, conviction) {
  const ANTHROPIC_API_KEY = getApiKey()
  if (!ANTHROPIC_API_KEY) {
    return buildEnhancedNarrative(pick, conviction)
  }

  try {
    const prompt = buildPickNarrativePrompt(pick, conviction)
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 320,
        messages: [{ role: 'user', content: prompt }],
      }),
    })

    if (!response.ok) {
      console.error(`Pick narrative API error for ${pick.ticker}: ${response.statusText}`)
      return buildEnhancedNarrative(pick, conviction)
    }

    const data = await response.json()
    return data.content[0].text.trim()
  } catch (error) {
    console.error(`Pick narrative failed for ${pick.ticker}:`, error.message)
    return buildEnhancedNarrative(pick, conviction)
  }
}

function buildPickNarrativePrompt(pick, conviction) {
  const dir   = pick.direction
  const isBull = dir === 'CALL'
  const models = pick.models || {}

  // Top 4 aligned model signals
  const topModels = Object.entries(models)
    .map(([k, v]) => ({ name: k.toUpperCase(), score: v, aligned: isBull ? v > 0.5 : v < 0.5 }))
    .filter(m => m.aligned)
    .sort((a, b) => isBull ? b.score - a.score : a.score - b.score)
    .slice(0, 4)
    .map(m => `${m.name}(${(m.score * 100).toFixed(0)}%)`)
    .join(', ')

  const supportLines = conviction.supporting?.map(s => `• ${s.category}: ${s.detail}`).join('\n') || 'None'
  const concernLines = conviction.concerns?.length > 0
    ? conviction.concerns.map(c => `• ${c.category}: ${c.detail}`).join('\n')
    : 'None'

  const rsiEvidence  = conviction.evidence?.find(e => e.category === 'RSI Regime')
  const volEvidence  = conviction.evidence?.find(e => e.category === 'Volume Profile')
  const trendEvidence = conviction.evidence?.find(e => e.category === 'Trend Age (SMA50/200)')
  const momentumEvidence = conviction.evidence?.find(e => e.category === 'Price Momentum')

  return `You are a professional options swing trader writing a short conviction note. Write exactly 4 sentences. Each sentence must be specific and reference exact numbers. No vague language like "may", "could", "might". No markdown formatting.

SETUP: ${pick.ticker} ${dir} | Confidence: ${pick.confidence}% | Conviction: ${conviction.convictionLabel} (${conviction.convictionScore}%)
LEVELS: Entry $${pick.entryPrice?.toFixed(2)} | Stop $${pick.stopLoss?.toFixed(2)} | T1 $${pick.target1?.toFixed(2)} | T2 $${pick.target2?.toFixed(2)}
METRICS: R/R ${pick.riskReward?.toFixed(2)}x | ADR ${pick.adr}% | Volume ${pick.volRatio}x avg | ADX ${pick.adx?.toFixed(0)} | IV Rank ${pick.ivRank?.toFixed(0)}% | Model agreement ${pick.modelAgreement}%
TOP SIGNALS: ${topModels || 'N/A'}
RSI: ${rsiEvidence?.detail || 'N/A'}
VOLUME: ${volEvidence?.detail || 'N/A'}
TREND: ${trendEvidence?.detail || 'N/A'}
MOMENTUM: ${momentumEvidence?.detail || 'N/A'}

SUPPORTING:
${supportLines}

CONCERNS:
${concernLines}

Write 4 sentences: (1) What technical factor is driving this ${dir} signal and why it has edge. (2) Volume and momentum context with specific numbers. (3) Risk/reward quality and what the stop level represents structurally. (4) What confirms the trade is working vs what invalidates it.`
}

/**
 * Enhanced rule-based narrative — used when no Anthropic API key is configured.
 * More detailed than the simple narrative in convictionAssessor.js.
 */
function buildEnhancedNarrative(pick, conviction) {
  const dir    = pick.direction
  const isBull = dir === 'CALL'
  const parts  = []

  // Sentence 1: Primary driver
  const top = conviction.supporting?.[0]
  const sec = conviction.supporting?.[1]
  const primary = top
    ? `${isBull ? 'Bullish' : 'Bearish'} signal driven by ${top.category.toLowerCase()}: ${top.detail}${sec ? `, supported by ${sec.detail.split('|')[0].trim().toLowerCase()}` : ''}.`
    : `${isBull ? 'Bullish' : 'Bearish'} signal with ${conviction.convictionLabel.toLowerCase()} conviction on ${pick.ticker}.`
  parts.push(primary)

  // Sentence 2: Volume and RSI context
  const rsiEvidence = conviction.evidence?.find(e => e.category === 'RSI Regime')
  const volEvidence = conviction.evidence?.find(e => e.category === 'Volume Profile')
  if (rsiEvidence && volEvidence) {
    parts.push(`${rsiEvidence.detail}; volume at ${pick.volRatio?.toFixed(1)}x average — ${volEvidence.interpretation?.split(' — ')[0] || 'volume profile noted'}.`)
  } else if (rsiEvidence) {
    parts.push(`${rsiEvidence.detail} with model agreement at ${pick.modelAgreement}%.`)
  }

  // Sentence 3: R/R and stop context
  const rrStr  = pick.riskReward ? `${pick.riskReward.toFixed(2)}:1 reward-to-risk` : 'favorable risk/reward'
  const stopStr = isBull
    ? `stop at $${pick.stopLoss?.toFixed(2)} (${((pick.entryPrice - pick.stopLoss) / pick.entryPrice * 100).toFixed(1)}% below entry)`
    : `stop at $${pick.stopLoss?.toFixed(2)} (${((pick.stopLoss - pick.entryPrice) / pick.entryPrice * 100).toFixed(1)}% above entry)`
  parts.push(`${rrStr}: target $${pick.target1?.toFixed(2)}–$${pick.target2?.toFixed(2)}, ${stopStr}.`)

  // Sentence 4: Confirmation/invalidation
  const momEvidence = conviction.evidence?.find(e => e.category === 'Price Momentum')
  const concern     = conviction.concerns?.[0]
  if (concern) {
    parts.push(`Monitor: ${concern.detail.split('|')[0].trim()} — trade invalidated if price closes ${isBull ? 'below' : 'above'} $${pick.stopLoss?.toFixed(2)}.`)
  } else if (momEvidence) {
    parts.push(`${momEvidence.detail.split('|')[0].trim()} — close ${isBull ? 'above' : 'below'} $${pick.target1?.toFixed(2)} confirms trend continuation.`)
  }

  return parts.filter(Boolean).join(' ')
}
