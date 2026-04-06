const ANTHROPIC_API_KEY = import.meta.env.VITE_ANTHROPIC_API_KEY;

export async function analyzeStock(stock) {
  // If no API key, return mock analysis
  if (!ANTHROPIC_API_KEY) {
    return getMockAnalysis(stock);
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: `Analyze this stock for swing trading potential focusing on 3%+ move probability:

Stock: ${stock.ticker} (${stock.name})
Current Price: $${stock.price}
ADR (Volatility): ${stock.adr}%
RSI: ${stock.rsi}
MACD: ${stock.macd}
MA50: ${stock.ma50}
MA200: ${stock.ma200}
52W High: ${stock.high52w}
52W Low: ${stock.low52w}

Provide a brief analysis (2-3 sentences) with:
1. Buy/Sell recommendation (STRONG BUY, BUY, HOLD, SELL, STRONG SELL)
2. Probability this stock moves 3%+ in next 5 days (percentage)
3. Key catalyst or technical reason

Format: RECOMMENDATION|PROBABILITY|REASON`,
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error('Claude API error:', response.statusText);
      return getMockAnalysis(stock);
    }

    const data = await response.json();
    const content = data.content[0].text;
    return parseAnalysisResponse(content, stock);
  } catch (error) {
    console.error('API call failed:', error);
    return getMockAnalysis(stock);
  }
}

function parseAnalysisResponse(text, stock) {
  try {
    const parts = text.split('|');
    const recommendation = parts[0]?.trim() || 'HOLD';
    const probability = parseInt(parts[1]?.trim()) || 50;
    const reason = parts[2]?.trim() || 'Technical analysis suggests neutral momentum';

    return {
      ticker: stock.ticker,
      recommendation,
      probability,
      reason,
      timestamp: new Date().toISOString(),
    };
  } catch {
    return getMockAnalysis(stock);
  }
}

function getMockAnalysis(stock) {
  // Generate mock analysis based on technical indicators
  let recommendation = 'HOLD';
  let probability = 50;
  let reason = 'Balanced technical signals';

  if (stock.adr >= 3.5) {
    recommendation = 'STRONG BUY';
    probability = 75 + Math.floor(Math.random() * 15);
    reason = 'High volatility with positive momentum';
  } else if (stock.adr >= 3) {
    recommendation = 'BUY';
    probability = 65 + Math.floor(Math.random() * 20);
    reason = 'Strong ADR suggests 3%+ move potential';
  } else if (stock.rsi > 70) {
    recommendation = 'SELL';
    probability = 60 + Math.floor(Math.random() * 15);
    reason = 'Overbought condition may trigger pullback';
  } else if (stock.rsi < 30) {
    recommendation = 'STRONG BUY';
    probability = 70 + Math.floor(Math.random() * 20);
    reason = 'Oversold bounce setup';
  } else if (stock.macd > 5) {
    recommendation = 'BUY';
    probability = 60 + Math.floor(Math.random() * 15);
    reason = 'Positive MACD crossover detected';
  } else if (stock.change > 2) {
    recommendation = 'HOLD';
    probability = 55 + Math.floor(Math.random() * 15);
    reason = 'Strong move already occurred - wait for consolidation';
  }

  return {
    ticker: stock.ticker,
    recommendation,
    probability,
    reason,
    timestamp: new Date().toISOString(),
    isMock: true,
  };
}

export async function analyzeSector(sectorStocks) {
  const analyses = await Promise.all(sectorStocks.map(stock => analyzeStock(stock)));
  return analyses.sort((a, b) => b.probability - a.probability);
}
