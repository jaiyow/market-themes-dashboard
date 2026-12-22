"""Quantitative analytics engine: Returns, Realized Volatility, IBD-style RS Rating (1-99), and 20-Day ADR%."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from config import (
    ADR_WINDOW,
    HORIZONS,
    RS_WINDOWS,
    VOL_ANNUALIZATION_FACTOR,
    MarketConfig,
)


def _round_or_none(val: Optional[float], digits: int = 2) -> Optional[float]:
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return None
    return round(float(val), digits)


def _period_return(close: pd.Series, lookback_days: int) -> Optional[float]:
    """Compute percentage return over `lookback_days` trading sessions."""
    if len(close) <= lookback_days:
        return None
    start_px = float(close.iloc[-(lookback_days + 1)])
    end_px = float(close.iloc[-1])
    if start_px <= 0:
        return None
    return ((end_px / start_px) - 1.0) * 100.0


def _ytd_return(close: pd.Series) -> Optional[float]:
    """Compute Year-To-Date return using the last trading day of the prior calendar year as base."""
    if close.empty:
        return None
    latest_year = close.index[-1].year
    prev_year_bars = close[close.index.year < latest_year]
    if not prev_year_bars.empty:
        base_px = float(prev_year_bars.iloc[-1])
    else:
        curr_year_bars = close[close.index.year == latest_year]
        if len(curr_year_bars) < 2:
            return None
        base_px = float(curr_year_bars.iloc[0])
    end_px = float(close.iloc[-1])
    if base_px <= 0:
        return None
    return ((end_px / base_px) - 1.0) * 100.0


def _annualized_vol_from_returns(daily_returns: pd.Series, lookback_days: int) -> Optional[float]:
    """Compute annualized realized volatility (%) from a daily simple-return series."""
    sample = daily_returns.dropna().tail(lookback_days)
    if len(sample) < 10:
        return None
    vol = float(sample.std(ddof=1) * math.sqrt(VOL_ANNUALIZATION_FACTOR) * 100.0)
    return vol if not math.isnan(vol) else None


def _compute_all_horizons(close: pd.Series) -> Dict[str, Optional[float]]:
    out: Dict[str, Optional[float]] = {}
    for key, days in HORIZONS.items():
        out[key] = _round_or_none(_period_return(close, days), 2)
    out["ytd"] = _round_or_none(_ytd_return(close), 2)
    return out


def _compute_all_vol_horizons(daily_returns: pd.Series, index_dates: pd.DatetimeIndex) -> Dict[str, Optional[float]]:
    """Compute annualized volatility for each horizon (min 21d window for 1W stability)."""
    out: Dict[str, Optional[float]] = {}
    for key, days in HORIZONS.items():
        window = max(21, days)
        out[key] = _round_or_none(_annualized_vol_from_returns(daily_returns, window), 2)

    if len(index_dates) > 0:
        latest_year = index_dates[-1].year
        ytd_rets = daily_returns[daily_returns.index.year == latest_year]
        if len(ytd_rets.dropna()) >= 15:
            out["ytd"] = _round_or_none(_annualized_vol_from_returns(ytd_rets, len(ytd_rets)), 2)
        else:
            out["ytd"] = out.get("3m") or out.get("1m")
    else:
        out["ytd"] = None
    return out


def compute_adr20(df: pd.DataFrame, window: int = ADR_WINDOW) -> Optional[float]:
    """
    20-Day Average Daily Range % (Qullamägi / Minervini standard):
        ADR_20 = 100 * (mean(High_t / Low_t) - 1) over the last 20 sessions.
    """
    recent = df.tail(window)
    if len(recent) < max(5, window // 2):
        return None
    ratios = recent["High"] / recent["Low"]
    ratios = ratios.replace([np.inf, -np.inf], np.nan).dropna()
    if ratios.empty:
        return None
    return float((ratios.mean() - 1.0) * 100.0)


def compute_rs_raw(close: pd.Series) -> Optional[float]:
    """
    IBD-style weighted 12-month Relative Strength raw score:
        RS_Raw = 0.40 * R_3m + 0.20 * R_6m + 0.20 * R_9m + 0.20 * R_12m
    Gracefully re-normalizes weights if a stock has >= 63d but < 252d of history.
    """
    weighted_sum = 0.0
    total_weight = 0.0
    for days, weight in RS_WINDOWS:
        ret = _period_return(close, days)
        if ret is not None:
            weighted_sum += ret * weight
            total_weight += weight
    if total_weight <= 0:
        return None
    return weighted_sum / total_weight


def format_tradingview_symbol(ticker: str, market: MarketConfig) -> str:
    """Convert a yfinance ticker into a clean TradingView symbol."""
    clean = ticker
    if market.ticker_suffix and clean.endswith(market.ticker_suffix):
        clean = clean[: -len(market.ticker_suffix)]
    if market.code == "india":
        # TradingView NSE uses underscore in place of '&' and '-' (e.g., M&M -> NSE:M_M, BAJAJ-AUTO -> NSE:BAJAJ_AUTO)
        clean = clean.replace("&", "_").replace("-", "_")
        return f"{market.tradingview_prefix}{clean}"
    return clean


def display_ticker(ticker: str, market: MarketConfig) -> str:
    """Short human-readable ticker without exchange suffix."""
    if market.ticker_suffix and ticker.endswith(market.ticker_suffix):
        return ticker[: -len(market.ticker_suffix)]
    return ticker


def compute_benchmark_metrics(benchmark_df: pd.DataFrame, market: MarketConfig) -> Dict[str, Any]:
    close = benchmark_df["Close"]
    daily_ret = close.pct_change().dropna()
    return {
        "ticker": market.benchmark_ticker,
        "label": market.benchmark_label,
        "price": _round_or_none(float(close.iloc[-1]), 2),
        "as_of": close.index[-1].strftime("%Y-%m-%d"),
        "returns": _compute_all_horizons(close),
        "volatility": _compute_all_vol_horizons(daily_ret, close.index),
        "adr20": _round_or_none(compute_adr20(benchmark_df), 2),
    }


def compute_stock_metrics(
    valid_stocks: Dict[str, pd.DataFrame],
    market: MarketConfig,
) -> Dict[str, Dict[str, Any]]:
    """Compute stock-level returns, volatility, ADR%, trend flags, and universe-ranked RS Rating (1-99)."""
    raw_records: Dict[str, Dict[str, Any]] = {}
    rs_raw_map: Dict[str, float] = {}

    for ticker, df in valid_stocks.items():
        close = df["Close"]
        daily_ret = close.pct_change().dropna()
        latest_px = float(close.iloc[-1])

        returns = _compute_all_horizons(close)
        vol = _compute_all_vol_horizons(daily_ret, close.index)
        adr20 = compute_adr20(df)
        rs_raw = compute_rs_raw(close)

        sma50 = float(close.tail(50).mean()) if len(close) >= 50 else None
        sma200 = float(close.tail(200).mean()) if len(close) >= 200 else None
        high_52w = float(df["High"].tail(252).max())
        pct_from_high = ((latest_px / high_52w) - 1.0) * 100.0 if high_52w > 0 else None

        recent_20 = df.tail(20)
        adv_m = float((recent_20["Close"] * recent_20["Volume"]).mean()) / 1_000_000.0

        if rs_raw is not None:
            rs_raw_map[ticker] = rs_raw

        raw_records[ticker] = {
            "ticker": display_ticker(ticker, market),
            "yf_ticker": ticker,
            "tv_symbol": format_tradingview_symbol(ticker, market),
            "price": _round_or_none(latest_px, 2),
            "returns": returns,
            "volatility": vol,
            "adr20": _round_or_none(adr20, 2),
            "rs_raw": _round_or_none(rs_raw, 2),
            "rs_rating": 50,  # Populated below via percentile rank
            "pct_from_52w_high": _round_or_none(pct_from_high, 2),
            "above_50sma": bool(sma50 is not None and latest_px > sma50),
            "above_200sma": bool(sma200 is not None and latest_px > sma200),
            "adv_m": _round_or_none(adv_m, 1),
        }

    # Assign IBD-style 1-99 percentile RS Rating across the entire market universe
    if rs_raw_map:
        rs_series = pd.Series(rs_raw_map)
        pct_ranks = rs_series.rank(method="average", pct=True)
        n = len(rs_series)
        for ticker, pct in pct_ranks.items():
            if n == 1:
                rating = 50
            else:
                # Map [1/n, 1.0] cleanly onto integer [1, 99]
                scaled = (pct - (1.0 / n)) / (1.0 - (1.0 / n))
                rating = int(round(1 + scaled * 98))
                rating = max(1, min(99, rating))
            raw_records[ticker]["rs_rating"] = rating

    return raw_records


def aggregate_basket(
    tickers: List[str],
    valid_stocks: Dict[str, pd.DataFrame],
    stock_metrics: Dict[str, Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """
    Aggregate an equal-weighted basket of tickers into scatter metrics:
      - Equal-weighted mean return across constituents for each horizon
      - Realized annualized volatility of the equal-weighted basket daily return series
      - Avg RS Rating, Median RS, % RS>=80, Avg ADR%, and 50/200 SMA breadth
    """
    present = [t for t in tickers if t in stock_metrics and t in valid_stocks]
    if not present:
        return None

    # Build aligned daily return matrix for true basket realized volatility
    ret_cols = {t: valid_stocks[t]["Close"].pct_change() for t in present}
    ret_df = pd.DataFrame(ret_cols).sort_index()
    basket_daily_ret = ret_df.mean(axis=1, skipna=True).dropna()

    # Equal-weighted mean returns across constituents per horizon
    horizon_keys = list(HORIZONS.keys()) + ["ytd"]
    basket_returns: Dict[str, Optional[float]] = {}
    for key in horizon_keys:
        vals = [stock_metrics[t]["returns"].get(key) for t in present]
        valid_vals = [v for v in vals if v is not None]
        basket_returns[key] = _round_or_none(float(np.mean(valid_vals)), 2) if valid_vals else None

    basket_vol = _compute_all_vol_horizons(basket_daily_ret, basket_daily_ret.index)

    rs_vals = [stock_metrics[t]["rs_rating"] for t in present]
    adr_vals = [stock_metrics[t]["adr20"] for t in present if stock_metrics[t]["adr20"] is not None]
    above_50 = sum(1 for t in present if stock_metrics[t]["above_50sma"])
    above_200 = sum(1 for t in present if stock_metrics[t]["above_200sma"])
    rs80 = sum(1 for r in rs_vals if r >= 80)

    return {
        "stock_count": len(present),
        "returns": basket_returns,
        "volatility": basket_vol,
        "avg_rs": _round_or_none(float(np.mean(rs_vals)), 1),
        "median_rs": int(round(float(np.median(rs_vals)))),
        "rs80_pct": _round_or_none((rs80 / len(present)) * 100.0, 1),
        "avg_adr20": _round_or_none(float(np.mean(adr_vals)), 2) if adr_vals else None,
        "breadth_50sma": _round_or_none((above_50 / len(present)) * 100.0, 1),
        "breadth_200sma": _round_or_none((above_200 / len(present)) * 100.0, 1),
    }
