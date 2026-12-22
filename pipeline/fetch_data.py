"""Batch OHLCV fetcher with retry logic, corporate-action hygiene, and liquidity screening."""

from __future__ import annotations

import logging
import time
from typing import Dict, Iterable, List, Tuple

import numpy as np
import pandas as pd
import yfinance as yf

from config import (
    BATCH_SIZE,
    HISTORY_PERIOD,
    MAX_RETRIES,
    MAX_SINGLE_DAY_RETURN,
    MIN_SINGLE_DAY_RETURN,
    RETRY_BACKOFF_SECONDS,
    MarketConfig,
)

logger = logging.getLogger(__name__)


def _chunked(items: List[str], size: int) -> Iterable[List[str]]:
    for idx in range(0, len(items), size):
        yield items[idx : idx + size]


def _extract_ticker_df(raw: pd.DataFrame, ticker: str, single_mode: bool) -> pd.DataFrame:
    """Normalize yfinance output into a clean single-ticker OHLCV DataFrame."""
    if raw is None or raw.empty:
        return pd.DataFrame()

    if isinstance(raw.columns, pd.MultiIndex):
        level0 = raw.columns.get_level_values(0)
        level1 = raw.columns.get_level_values(1)
        if ticker in level0:
            df = raw[ticker].copy()
        elif ticker in level1:
            df = raw.xs(ticker, axis=1, level=1).copy()
        elif single_mode:
            df = raw.droplevel(1, axis=1).copy() if len(set(level1)) == 1 else raw.droplevel(0, axis=1).copy()
        else:
            return pd.DataFrame()
    else:
        df = raw.copy()

    expected = ["Open", "High", "Low", "Close", "Volume"]
    missing = [col for col in expected if col not in df.columns]
    if missing:
        return pd.DataFrame()

    return df[expected].copy()


def _sanitize_ohlcv(df: pd.DataFrame, ticker: str) -> pd.DataFrame:
    """Apply corporate-action hygiene: timezone strip, deduplication, and invalid-bar filtering."""
    if df.empty:
        return df

    clean = df.copy()
    if isinstance(clean.index, pd.DatetimeIndex):
        if clean.index.tz is not None:
            clean.index = clean.index.tz_convert(None)
        clean.index = clean.index.normalize()
    else:
        clean.index = pd.to_datetime(clean.index, errors="coerce").normalize()

    clean = clean[~clean.index.isna()]
    clean = clean[~clean.index.duplicated(keep="last")].sort_index()

    for col in ("Open", "High", "Low", "Close", "Volume"):
        clean[col] = pd.to_numeric(clean[col], errors="coerce")

    # Drop invalid or corrupted bars
    valid_mask = (
        clean["Close"].notna()
        & clean["High"].notna()
        & clean["Low"].notna()
        & (clean["Close"] > 0)
        & (clean["High"] > 0)
        & (clean["Low"] > 0)
        & (clean["High"] >= clean["Low"])
    )
    clean = clean.loc[valid_mask].copy()
    clean["Volume"] = clean["Volume"].fillna(0.0).clip(lower=0.0)

    if len(clean) < 2:
        return clean

    # Detect extreme single-day corporate-action glitches (e.g. unadjusted splits)
    pct_chg = clean["Close"].pct_change()
    extreme = pct_chg[(pct_chg > MAX_SINGLE_DAY_RETURN) | (pct_chg < MIN_SINGLE_DAY_RETURN)]
    if not extreme.empty:
        logger.warning(
            "Ticker %s has %d extreme 1-day jump(s) (max=%.1f%%, min=%.1f%%); keeping post-split hygiene check active.",
            ticker,
            len(extreme),
            extreme.max() * 100.0,
            extreme.min() * 100.0,
        )

    return clean


def _download_batch(tickers: List[str], period: str = HISTORY_PERIOD) -> pd.DataFrame:
    """Download a batch of tickers with exponential backoff retries."""
    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            df = yf.download(
                tickers=tickers if len(tickers) > 1 else tickers[0],
                period=period,
                interval="1d",
                auto_adjust=True,
                actions=False,
                group_by="ticker",
                threads=True,
                progress=False,
            )
            if df is not None and not df.empty:
                return df
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            logger.warning("Batch download attempt %d/%d failed: %s", attempt, MAX_RETRIES, exc)

        if attempt < MAX_RETRIES:
            sleep_s = RETRY_BACKOFF_SECONDS * (2 ** (attempt - 1))
            time.sleep(sleep_s)

    if last_err is not None:
        logger.error("Batch download exhausted retries for %d tickers: %s", len(tickers), last_err)
    return pd.DataFrame()


def fetch_market_ohlcv(
    tickers: List[str],
    market: MarketConfig,
) -> Tuple[pd.DataFrame, Dict[str, pd.DataFrame], Dict[str, str]]:
    """
    Fetch adjusted daily OHLCV for the benchmark and all universe tickers.

    Returns:
        benchmark_df: Sanitized OHLCV DataFrame for the market benchmark.
        valid_stocks: Mapping of ticker -> sanitized OHLCV DataFrame passing hygiene & liquidity checks.
        dropped: Mapping of ticker -> drop reason for audit logging.
    """
    unique_tickers = sorted(set(tickers))
    logger.info("[%s] Fetching benchmark %s + %d unique stocks...", market.code.upper(), market.benchmark_ticker, len(unique_tickers))

    # 1. Fetch benchmark separately to guarantee clean retrieval
    raw_bench = _download_batch([market.benchmark_ticker])
    benchmark_df = _sanitize_ohlcv(_extract_ticker_df(raw_bench, market.benchmark_ticker, single_mode=True), market.benchmark_ticker)
    if benchmark_df.empty or len(benchmark_df) < market.min_history_days:
        raise RuntimeError(f"Failed to fetch valid benchmark data for {market.benchmark_ticker}")

    # 2. Fetch universe stocks in chunks
    raw_frames: Dict[str, pd.DataFrame] = {}
    for batch in _chunked(unique_tickers, BATCH_SIZE):
        batch_raw = _download_batch(batch)
        single_mode = len(batch) == 1
        for ticker in batch:
            extracted = _extract_ticker_df(batch_raw, ticker, single_mode=single_mode)
            if not extracted.empty:
                raw_frames[ticker] = extracted

    # 3. Retry any missing tickers individually once
    missing_tickers = [t for t in unique_tickers if t not in raw_frames]
    if missing_tickers:
        logger.info("[%s] Retrying %d missing tickers individually...", market.code.upper(), len(missing_tickers))
        for ticker in missing_tickers:
            single_raw = _download_batch([ticker])
            extracted = _extract_ticker_df(single_raw, ticker, single_mode=True)
            if not extracted.empty:
                raw_frames[ticker] = extracted

    # 4. Sanitize and apply history & liquidity thresholds
    valid_stocks: Dict[str, pd.DataFrame] = {}
    dropped: Dict[str, str] = {}

    for ticker in unique_tickers:
        if ticker not in raw_frames:
            dropped[ticker] = "no_data"
            continue

        clean = _sanitize_ohlcv(raw_frames[ticker], ticker)
        if len(clean) < market.min_history_days:
            dropped[ticker] = f"insufficient_history ({len(clean)}d < {market.min_history_days}d)"
            continue

        latest_price = float(clean["Close"].iloc[-1])
        if latest_price < market.min_price:
            dropped[ticker] = f"price_below_floor ({latest_price:.2f} < {market.min_price})"
            continue

        recent_20 = clean.tail(20)
        avg_daily_value = float((recent_20["Close"] * recent_20["Volume"]).mean())
        if np.isnan(avg_daily_value) or avg_daily_value < market.min_avg_daily_value:
            dropped[ticker] = f"illiquid (ADV={avg_daily_value:,.0f} < {market.min_avg_daily_value:,.0f})"
            continue

        valid_stocks[ticker] = clean

    logger.info(
        "[%s] Valid stocks: %d/%d | Dropped: %d",
        market.code.upper(),
        len(valid_stocks),
        len(unique_tickers),
        len(dropped),
    )
    return benchmark_df, valid_stocks, dropped
