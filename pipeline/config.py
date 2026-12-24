"""Market settings, benchmarks, horizons, and liquidity thresholds for the ETL pipeline."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
PUBLIC_DATA_DIR = ROOT_DIR / "public" / "data"


@dataclass(frozen=True)
class MarketConfig:
    code: str
    name: str
    currency: str
    currency_symbol: str
    benchmark_ticker: str
    benchmark_label: str
    taxonomy_file: Path
    output_file: Path
    tradingview_prefix: str
    ticker_suffix: str
    min_price: float
    min_avg_daily_value: float  # 20D average daily traded value in local currency
    min_history_days: int = 63  # At least 1 quarter of trading days


MARKETS: Dict[str, MarketConfig] = {
    "us": MarketConfig(
        code="us",
        name="United States",
        currency="USD",
        currency_symbol="$",
        benchmark_ticker="^GSPC",
        benchmark_label="SPX",
        taxonomy_file=PIPELINE_DIR / "taxonomy_us.json",
        output_file=PUBLIC_DATA_DIR / "us.json",
        tradingview_prefix="",
        ticker_suffix="",
        min_price=2.0,
        min_avg_daily_value=5_000_000.0,  # $5M ADV
        min_history_days=63,
    ),
    "india": MarketConfig(
        code="india",
        name="India",
        currency="INR",
        currency_symbol="₹",
        benchmark_ticker="^NSEI",
        benchmark_label="NIFTY 50",
        taxonomy_file=PIPELINE_DIR / "taxonomy_in.json",
        output_file=PUBLIC_DATA_DIR / "india.json",
        tradingview_prefix="NSE:",
        ticker_suffix=".NS",
        min_price=10.0,
        min_avg_daily_value=10_000_000.0,  # ₹1 Cr ADV
        min_history_days=63,
    ),
}

# Lookback horizons in trading days (YTD is computed dynamically from calendar year start)
HORIZONS: Dict[str, int] = {
    "1d": 1,
    "1w": 5,
    "1m": 21,
    "3m": 63,
    "6m": 126,
    "1y": 252,
}

# IBD-style weighted Relative Strength windows (trading days, weight)
RS_WINDOWS: Tuple[Tuple[int, float], ...] = (
    (63, 0.40),
    (126, 0.20),
    (189, 0.20),
    (252, 0.20),
)

# Fetcher & hygiene parameters
HISTORY_PERIOD = "18mo"  # Extra buffer beyond 252 trading days for holidays & YTD
BATCH_SIZE = 40
MAX_RETRIES = 3
RETRY_BACKOFF_SECONDS = 2.0
ADR_WINDOW = 20
VOL_ANNUALIZATION_FACTOR = 252
MAX_SINGLE_DAY_RETURN = 1.50  # Flag/sanitize extreme unadjusted corporate-action glitches (>150% 1-day jump)
MIN_SINGLE_DAY_RETURN = -0.75
