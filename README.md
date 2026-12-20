# InvestorRadar

Stock screener and dashboard: **Next.js** frontend and **Flask** API. The screener table reads from a **local SQLite snapshot** so filters do not hit Yahoo on every request. Detail routes (quote, charts, markets) may still fetch **SEC EDGAR** and **yfinance** on demand.

No paid API keys are required.

## Requirements

- Python 3.11+ (virtualenv recommended)
- Node.js 20+ (for the frontend)

## Backend

```bash
cd backend
pip install -r requirements.txt
python app.py
```

API base URL defaults to `http://localhost:5000`.

### Environment

| Variable | Purpose |
|----------|---------|
| `INVESTOR_RADAR_DB_PATH` | Optional path to SQLite file (default: `backend/data/investorradar.db`) |
| `UNIVERSE_STALE_HOURS` | Re-sync Nasdaq/SEC listing data if older than this many hours (default: `72`) |
| `SCREENER_UNIVERSE_MAX` | Max tickers when API `universe=all` (default: `4000`) |
| `REFRESH_ALL_CAP` | Max tickers for `refresh_* --universe all` (default: `2500`) |
| `QUOTE_REFRESH_SKIP_VALUATION` | Set `1` to skip cap/P/E enrichment during `refresh_quotes` (default: enrich on) |
| `QUOTE_VALUATION_SLEEP` | Seconds between per-ticker valuation calls (default: `0.08`) |
| `PORT` | Flask listen port (default: `5000`) |
| `FLASK_USE_RELOADER` | On Windows, set `1` to enable the debug reloader (can be unstable). |

### Local database and refresh jobs

1. **Universe** (`stock_universe`): Nasdaq Trader symbol directories + SEC `company_tickers.json` (CIK, titles). Populated on first search if empty, or manually:

   ```bash
   cd backend
   python refresh_universe.py --force
   ```

2. **Screener snapshots** (`stock_snapshot`): Run after the universe exists:

   ```bash
   cd backend
   python refresh_quotes.py --universe sp500
   python refresh_fundamentals.py --universe sp500
   ```

   `refresh_quotes` also fills **market cap** (Yahoo `fast_info`) and **P/E** (price ÷ SEC diluted EPS when available) so the grid shows cap/P/E closer to the detail view. Use `--no-valuation` or `QUOTE_REFRESH_SKIP_VALUATION=1` to skip that (faster).

   Broader US listings (thousands of tickers; longer runs):

   ```bash
   python refresh_quotes.py --universe all
   python refresh_fundamentals.py --universe all --max 800
   ```

   Or one shot (intended for **cron** / **Task Scheduler**, e.g. ~3× per US trading day):

   ```bash
   cd backend
   python scheduled_refresh.py
   ```

   Windows helper: `backend/scripts/scheduled_refresh.ps1`  
   Unix helper: `backend/scripts/scheduled_refresh.sh`

   Optional env for `scheduled_refresh.py`: `REFRESH_UNIVERSE_MODE` (`sp500` \| `mega` \| `popular`), `SKIP_UNIVERSE_SYNC`, `FORCE_UNIVERSE_SYNC`.

3. **Admin HTTP** (while the API is running): `POST /api/admin/universe/sync?force=true` refreshes listings only (not quotes/fundamentals).

The SQLite file is gitignored (`backend/data/*.db`).

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_BASE_URL` if the API is not on `http://localhost:5000`.

## Data sources

- **Universe:** [Nasdaq Trader symbol directory](https://www.nasdaqtrader.com/trader.aspx?id=SymbolDirDefs), [SEC company_tickers.json](https://www.sec.gov/files/company_tickers.json)
- **Screener snapshot quotes:** batched yfinance (refresh scripts)
- **Screener fundamentals:** SEC company facts where possible; Yahoo metadata as fallback for sector/industry and gaps

Use a descriptive `User-Agent` when calling `sec.gov` (already set in the backend).

## IV Walls (paper research)

Open **IV Walls** in the sidebar (or `/iv-walls`). The feature uses the existing Flask backend and yfinance, with no new dependencies or paid data feed. Select SPY, SPX, QQQ, NDX, ES or NQ. The API route `/api/iv-walls/<symbol>` supplies completed daily prices and matching VIX/VXN closes. Timestamped provider prices may be delayed, unavailable or stale; use the manual reference, broker IV and HV inputs when needed. For futures, the provider's daily close can differ from the 16:00 ET reference; provide the actual futures quote at the cash close manually. The volatility-index proxy is a 30-day measure, not intraday contract-specific IV.

- 20-day daily sample standard deviation of simple returns; 21 completed prices required, annualized with √252.
- IV move = reference × annual IV / √252; HV move = reference × daily return sample stdev. Reaction zones span the smaller and larger moves from the reference.
- Calibrated walls = reference ± multiplier × mean(IV move, HV move). Default multiplier 1.645 is a hypothesis, not guaranteed coverage.
- Historical test uses each preceding session's price, proxy IV and trailing 20 returns; no future information enters the wall. Reports close coverage, intraday breaches and zone touches separately. Missing same-date IV observations are excluded, not backfilled.
- Supply/demand confluence, distance from spot, manual chart confirmations and underlying-point planned/realized R support paper testing. Journal is stored in the browser and can be exported as CSV. No order execution or automated trade signals.

Run the pure math tests with `node --experimental-strip-types --test frontend/src/features/iv-walls/model.test.mjs` (Node 22.7+). Run backend fixture tests from `backend` with `python -m unittest test_iv_walls`.

