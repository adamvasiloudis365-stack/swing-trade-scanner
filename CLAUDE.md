# Swing Trade Scanner — Claude Code Project Context

## What This Is
A full-stack AI-powered swing trading analysis platform. It scans ~150 stocks, generates ranked trade picks with entry/stop/target levels, paper-trades every pick automatically, and runs 8 AI simulation agents that continuously backtest strategies.

## Tech Stack
- **Frontend**: React + Vite (port 5173) — `npm run dev` in root
- **Backend**: Node.js Express (port 3001) — `npm start` in `server/`
- **Data**: Yahoo Finance via Python yfinance script (cached in `server/cache/`)
- **Live prices**: Finnhub API (set `FINNHUB_API_KEY` in `server/.env`)

## How to Run
```bash
# Terminal 1 — backend
cd server && npm start

# Terminal 2 — frontend
npm run dev
```

## Architecture

### Frontend tabs (src/components/)
- **TradePicks.jsx** — ranked picks with conviction scoring, fact-checker, options pricing
- **PaperTrading.jsx** — live paper trade journal; refreshes every 10s; shows live option P&L
- **TeamDashboard.jsx** — hub for all other tabs (Simulation Team, Live Trades, Research Lab, Insights, Risk Manager)

### Backend services (server/services/)
| Service | Purpose |
|---|---|
| `tradePicker.js` | Scans universe every 10min, produces ranked picks. Market regime bias applied. |
| `pickTracker.js` | Paper-trades every pick. Expiry = 10 days. Live P&L updated every 60s. |
| `simulationTeam.js` | 8 AI agents backtest strategies continuously. Auto-tune thresholds. |
| `learningEngine.js` | ML parameter optimizer (entry/exit thresholds, hold days). |
| `researchEngine.js` | Research agents analyze signal combinations across 41K+ trades. |
| `marketRegime.js` | Detects STRONG_BULL / BULL / NEUTRAL / BEAR / STRONG_BEAR via SPY/QQQ signals. |
| `signals.js` | Ensemble of 8 models: SMA, RSI, MACD, Bollinger, Volatility, OBV, RS, SR. |
| `alertEngine.js` | Fires alerts on regime changes, sector concentration, pick quality drops. |
| `riskManager.js` | Circuit breaker — halts picks if recent loss rate too high. |
| `barthomuel.js` | Risk manager agent that audits agent performance. |
| `dataFetcher.js` | Fetches OHLCV from yfinance, caches to disk, live quotes via Finnhub. |

## Key Design Decisions

### Paper Trade Option P&L Model
- 0.65 delta, ~60 DTE, IV = 35% annualized
- Leverage = min(12, 0.65 × stockPrice / premium)
- Theta decay = (daysHeld / 60) × 50%
- Capped at +250% / -92%
- Live prices fetched every 60s via `fetchBulkQuotes`, stamped on all PENDING picks

### Market Regime Direction Bias (tradePicker.js)
In bear markets (BEAR / STRONG_BEAR): CALL picks need 60% more signal edge to qualify; PUT picks need 20% less. Reversed in bull markets. This biases the scanner toward puts in downtrends automatically.

### Simulation Agent Auto-Tune
- Agents raise entry thresholds when WR drops below 42%
- Agents lower thresholds when WR >= 48% or when < 5 trades are firing
- Cap: base threshold + 0.04 max drift (prevents lock-up)
- Base thresholds per agent stored in `server/cache/simulationTeam.json`

### Research KB Signal Rankings (from 41K+ trades)
Best signal combos by win rate:
- `vol + obv`: 44.5% WR
- `vol + obv + sr`: 41.9% WR

Agent weights tuned accordingly: volatility (0.30–0.32) and OBV (0.22–0.32) are highest-weighted models.

### Sector Win Rate Bias (simulationTeam.js smartTicker)
From research KB: Materials > CommServices > Energy > Technology
- 45% of tickers from "proven" high-WR list
- 25% from HIGH_WR_TICKERS (LIN, SPOT, XOM, RCL, etc.)
- 20% random from full universe
- 10% fresh tickers

## Important Files
- `server/cache/simulationTeam.json` — persists agent state (thresholds, stats). Reset thresholds here if agents get stuck (raise > 0.65 is a sign of lock-up).
- `server/cache/pick-tracker.json` — persists all paper trades
- `server/cache/` — OHLCV data cache per ticker
- `server/.env` — needs `FINNHUB_API_KEY=your_key`

## Known State (as of April 2026)
- 65 paper trades open, all PENDING (trades started Apr 6 2026, expire in 10 days)
- Market regime: BEAR (this correctly biases scanner toward PUTs)
- 8 simulation agents running, thresholds reset and healthy
- Research engine: 20 insights, 2.5M+ backtests run
- No wins/losses yet — first batch of paper trades will resolve ~Apr 16

## Recent Changes
- Paper trade expiry: 21 days → 10 days (faster feedback loop)
- Market regime direction bias added to trade picker
- Live option P&L updates every 60s on all PENDING picks
- Simulation agent threshold auto-tune bidirectional (was one-way raise-only)
- Agent signal weights tuned from research KB data
- PARA (delisted) replaced with SPOT throughout
- Paper Trades UI: compact table with sort (Date/P&L/A-Z), Net W/L stat card
- Live Trades tab: compact table rows instead of large cards
