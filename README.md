# Global Market Themes & Sub-Themes Performance Dashboard (US & India)

A production-ready, zero-cost, automated quantitative market rotation dashboard tracking **US** (`SPX`) and **India** (`NIFTY 50`) equity themes and sub-themes.

## Architecture

```text
market-themes-dashboard/
├── .github/workflows/
│   ├── weekly_update.yml          # Automated post-Friday-close US & India refresh & deploy
│   └── india_daily_update.yml     # Twice-daily India NSE MCP refresh (09:45 IST & 15:00 IST, Mon-Fri)
├── pipeline/
│   ├── config.py                  # Market settings, benchmarks, horizons, liquidity thresholds
│   ├── taxonomy_us.json           # Theme -> Sub-Theme -> US Tickers mapping
│   ├── taxonomy_in.json           # Theme -> Sub-Theme -> India (.NS) Tickers mapping
│   ├── fetch_data.py              # Batch OHLCV fetcher with retries & corporate-action hygiene
│   ├── fetch_nse_mcp.py           # Official NSE India Live MCP client (mcp.nseindia.in/cmmkt/mcp)
│   ├── metrics.py                 # Exact math for Return, Volatility, RS Rating (1-99), ADR%
│   ├── build_datasets.py          # Orchestrator generating public/data/us.json & india.json
│   └── requirements.txt
├── public/
│   ├── index.html                 # Zero-dependency single-page app
│   ├── styles.css                 # Dark institutional terminal styling
│   ├── app.js                     # High-DPI Canvas scatter plot, country toggle, drawer UI
│   └── data/
│       ├── us.json                # Generated weekly US dataset
│       └── india.json             # Generated weekly India dataset
└── README.md
```

---

## Quantitative Methodology

| Metric | Definition |
| :--- | :--- |
| **Adjusted OHLCV** | Daily split- and dividend-adjusted bars via `yfinance` (`auto_adjust=True`), timezone-normalized, deduplicated, and screened for price floor & 20-day average daily traded value (ADV). |
| **Period Returns** | Equal-weighted constituent returns across **1W (5d), 1M (21d), 3M (63d), 6M (126d), YTD, and 1Y (252d)**. |
| **Realized Volatility** | Annualized standard deviation of the equal-weighted basket daily return series (`std(r_basket) * sqrt(252) * 100`), accurately capturing intra-theme correlation. |
| **RS Rating (1–99)** | IBD-style weighted 12-month performance (`0.40 * R_3m + 0.20 * R_6m + 0.20 * R_9m + 0.20 * R_12m`, re-weighted for recent IPOs with ≥63d history), percentile-ranked across the full market universe onto integer `1–99`. |
| **20-Day ADR%** | Average Daily Range % over the last 20 sessions: `100 * (mean(High / Low) - 1)`. |
| **Breadth** | Percentage of constituent stocks trading above their 50-day and 200-day simple moving averages (`SMA50` / `SMA200`). |

---

## Local Setup & Quickstart

### 1. Install Python Dependencies
```bash
cd market-themes-dashboard
pip install -r pipeline/requirements.txt
```

### 2. Generate Live US & India Datasets
```bash
python pipeline/build_datasets.py
# Or refresh a single market:
python pipeline/build_datasets.py --markets us
python pipeline/build_datasets.py --markets india
```

### 3. Preview Dashboard Locally
```bash
python -m http.server 8080 --directory public
```
Open `http://localhost:8080` in your browser.

---

## Customizing Taxonomies & Thresholds

- **Add/Edit Themes & Tickers**: Edit `pipeline/taxonomy_us.json` (plain US tickers like `NVDA`, `ANET`) or `pipeline/taxonomy_in.json` (NSE `.NS` tickers like `HAL.NS`, `DIXON.NS`).
- **Adjust Liquidity Floors or Benchmarks**: Edit `pipeline/config.py` (`min_price`, `min_avg_daily_value`, `benchmark_ticker`).
- **TradingView Links**: Automatically generated per stock (`NVDA` for US; `NSE:HAL` / `NSE:M_M` for India).

---

## Automated Weekly Scheduling (Zero-Cost)

### Option A: GitHub Actions + GitHub Pages (Recommended — $0/month)
1. Push this repository to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Two workflows run automatically:
   - **India Twice-Daily (`.github/workflows/india_daily_update.yml`)**: Runs Mon–Fri at **09:45 IST (`04:15 UTC`)** (30 min after NSE open) and **15:00 IST (`09:30 UTC`)** (30 min before NSE close), overlaying live quotes from NSE's official MCP (`https://mcp.nseindia.in/cmmkt/mcp`) onto `public/data/india.json` and redeploying GitHub Pages.
   - **Global Weekly (`.github/workflows/weekly_update.yml`)**: Runs every **Saturday at 03:00 UTC** to refresh both **US** and **India** datasets after Friday market close.
4. Trigger a manual refresh anytime from the **Actions** tab via `workflow_dispatch`.

### Option B: Local Cron (Linux/macOS) or Windows Task Scheduler
**Linux/macOS (`crontab -e`)**:
```cron
0 3 * * 6 cd /path/to/market-themes-dashboard && /usr/bin/python3 pipeline/build_datasets.py >> pipeline.log 2>&1
```

**Windows Task Scheduler (PowerShell)**:
```powershell
$action = New-ScheduledTaskAction -Execute "python.exe" -Argument "C:\path\to\market-themes-dashboard\pipeline\build_datasets.py"
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Saturday -At 07:00AM
Register-ScheduledTask -TaskName "MarketThemesWeeklyETL" -Action $action -Trigger $trigger
```

### Option C: AWS EventBridge + CodeBuild / Lambda (Serverless)
1. Create an **EventBridge Schedule** with cron expression `cron(0 3 ? * SAT *)`.
2. Target an **AWS CodeBuild** project (or containerized Lambda) that runs:
   ```bash
   pip install -r pipeline/requirements.txt
   python pipeline/build_datasets.py
   aws s3 sync public/ s3://your-dashboard-bucket/ --delete
   ```
3. Serve `s3://your-dashboard-bucket/` behind **CloudFront** (or **Cloudflare Pages**) for global low-latency delivery.
