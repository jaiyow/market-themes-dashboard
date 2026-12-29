"""
Fast, self-contained NSE TA Levels, Delivered Volume & True HVE (5Y+) / HV52W (6D) Engine.
Uses batched 5Y OHLCV + Official NSE Live Cash Market MCP (cmmkt/mcp) + NSE Deliverable Archives.
Runs in ~30s on GitHub Actions Linux runners with zero GUI dependencies.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import requests
import yfinance as yf

from fetch_nse_mcp import apply_nse_quote_to_df, fetch_nse_live_snapshot

logger = logging.getLogger(__name__)

NSE_BHAVDATA_CSV_URL = "https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{ddmmyyyy}.csv"
CACHE_DIR = Path(__file__).resolve().parent / ".cache" / "delivery_by_date"

CSV_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "*/*",
}

FIB_RATIOS: List[Tuple[float, str, str]] = [
    (0.000, "0.0% (High)", "#ef4444"),
    (0.236, "23.6%", "#f59e0b"),
    (0.382, "38.2%", "#eab308"),
    (0.500, "50.0%", "#38bdf8"),
    (0.618, "61.8% (Golden)", "#10b981"),
    (0.786, "78.6%", "#a855f7"),
    (1.000, "100.0% (Low)", "#64748b"),
]


def fetch_batch_nse_ohlcv(symbols: List[str], period: str = "5y") -> Dict[str, pd.DataFrame]:
    """
    Fetch 5Y adjusted daily OHLCV for all NSE symbols in fast chunks,
    then overlay today's live intraday bar from official NSE Live Cash Market MCP (`cmmkt/mcp`).
    """
    yf_tickers = [f"{s}.NS" for s in symbols]
    raw_dfs: Dict[str, pd.DataFrame] = {}

    chunk_size = 45
    for idx in range(0, len(yf_tickers), chunk_size):
        batch = yf_tickers[idx : idx + chunk_size]
        try:
            raw = yf.download(
                tickers=batch if len(batch) > 1 else batch[0],
                period=period,
                interval="1d",
                auto_adjust=True,
                actions=False,
                group_by="ticker",
                threads=True,
                progress=False,
            )
            if raw is None or raw.empty:
                continue
            for t in batch:
                sym = t[:-3]
                if isinstance(raw.columns, pd.MultiIndex):
                    if t in raw.columns.get_level_values(0):
                        df = raw[t].copy()
                    elif t in raw.columns.get_level_values(1):
                        df = raw.xs(t, axis=1, level=1).copy()
                    else:
                        continue
                else:
                    df = raw.copy()

                cols = [c for c in ("Open", "High", "Low", "Close", "Volume") if c in df.columns]
                if len(cols) < 5:
                    continue
                df = df[cols].copy()
                if isinstance(df.index, pd.DatetimeIndex) and df.index.tz is not None:
                    df.index = df.index.tz_convert(None)
                df.index = pd.to_datetime(df.index, errors="coerce").normalize()
                df = df[~df.index.isna()]
                df = df[~df.index.duplicated(keep="last")].sort_index()
                for c in cols:
                    df[c] = pd.to_numeric(df[c], errors="coerce")
                df = df.dropna(subset=["Open", "High", "Low", "Close"])
                df = df[(df["Close"] > 0) & (df["High"] >= df["Low"])].copy()
                df["Volume"] = df["Volume"].fillna(0.0).clip(lower=0.0)
                if len(df) >= 20:
                    df["DeliveredVolume"] = 0.0
                    df["DeliveryPct"] = np.nan
                    raw_dfs[sym] = df
        except Exception as exc:  # noqa: BLE001
            logger.warning("Batch OHLCV fetch error: %s", exc)

    # Overlay live intraday bar from official NSE Live Cash Market MCP (`cmmkt/mcp`)
    try:
        _, stock_qs, nse_ts = fetch_nse_live_snapshot([f"{s}.NS" for s in raw_dfs.keys()])
        applied = 0
        for yf_t, q in stock_qs.items():
            sym = yf_t[:-3]
            if sym in raw_dfs:
                raw_dfs[sym] = apply_nse_quote_to_df(raw_dfs[sym], q)
                applied += 1
        logger.info("[NSE-MCP] Overlaid live NSE cmmkt quotes on %d/%d stocks (ts=%s)", applied, len(raw_dfs), nse_ts)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[NSE-MCP] Live overlay skipped: %s", exc)

    return raw_dfs


def _load_or_fetch_delivery_for_date(dt: pd.Timestamp) -> Tuple[pd.Timestamp, Dict[str, Tuple[float, float]]]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{dt.strftime('%Y-%m-%d')}.json"
    if cache_file.exists():
        try:
            raw = json.loads(cache_file.read_text(encoding="utf-8"))
            return dt, {k: (float(v[0]), float(v[1])) for k, v in raw.items()}
        except Exception:  # noqa: BLE001
            pass

    url = NSE_BHAVDATA_CSV_URL.format(ddmmyyyy=dt.strftime("%d%m%Y"))
    day_map: Dict[str, Tuple[float, float]] = {}
    try:
        resp = requests.get(url, headers=CSV_HEADERS, timeout=15)
        if resp.status_code == 200 and "DELIV_QTY" in resp.text[:300]:
            reader = csv.DictReader(io.StringIO(resp.text))
            for row in reader:
                series = (row.get(" SERIES") or row.get("SERIES") or "").strip()
                if series not in ("EQ", "BE", "BZ", "SM", "ST"):
                    continue
                sym = (row.get("SYMBOL") or "").strip().upper()
                dq_s = (row.get(" DELIV_QTY") or row.get("DELIV_QTY") or "").strip()
                dp_s = (row.get(" DELIV_PER") or row.get("DELIV_PER") or "").strip()
                if sym and dq_s not in ("", "-") and dp_s not in ("", "-"):
                    try:
                        day_map[sym] = (float(dq_s), float(dp_s))
                    except ValueError:
                        pass
            if day_map:
                cache_file.write_text(
                    json.dumps({k: [v[0], v[1]] for k, v in day_map.items()}, separators=(",", ":")),
                    encoding="utf-8",
                )
    except Exception:  # noqa: BLE001
        pass

    return dt, day_map


def prefetch_delivery_dates(dates: List[pd.Timestamp]) -> Dict[pd.Timestamp, Dict[str, Tuple[float, float]]]:
    unique_dates = sorted(set(dates))
    delivery_by_date: Dict[pd.Timestamp, Dict[str, Tuple[float, float]]] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(_load_or_fetch_delivery_for_date, dt) for dt in unique_dates]
        for fut in as_completed(futures):
            dt, day_map = fut.result()
            delivery_by_date[dt] = day_map
    return delivery_by_date


def apply_delivery_map(df: pd.DataFrame, symbol: str, delivery_by_date: Dict[pd.Timestamp, Dict[str, Tuple[float, float]]]) -> pd.DataFrame:
    out = df.copy()
    sym = symbol.upper()
    for dt in out.index:
        day_map = delivery_by_date.get(dt)
        if day_map and sym in day_map:
            dq, dp = day_map[sym]
            out.loc[dt, "DeliveredVolume"] = dq
            out.loc[dt, "DeliveryPct"] = dp
    return out


def compute_indicators(df: pd.DataFrame, fib_days: int = 90) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Compute MAs, ADR%, ATR%, Fibonacci levels, and True HVE (5Y+) / HV52W (last 6 trading days) flags."""
    d = df.copy()
    d["EMA_8"] = d["Close"].ewm(span=8, adjust=False).mean()
    d["EMA_21"] = d["Close"].ewm(span=21, adjust=False).mean()
    d["SMA_10"] = d["Close"].rolling(10).mean()
    d["SMA_50"] = d["Close"].rolling(50).mean()
    d["SMA_200"] = d["Close"].rolling(200).mean()

    d["ADR_20"] = ((d["High"] / d["Low"]).rolling(20).mean() - 1.0) * 100.0

    prev_close = d["Close"].shift(1)
    tr = pd.concat(
        [
            (d["High"] - d["Low"]),
            (d["High"] - prev_close).abs(),
            (d["Low"] - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    d["ATR_14"] = tr.ewm(alpha=1 / 14, adjust=False).mean()
    d["ATR_14_PCT"] = (d["ATR_14"] / d["Close"]) * 100.0

    d["Vol_SMA_20"] = d["Volume"].rolling(20).mean()
    deliv_nonzero = d["DeliveredVolume"].replace(0, np.nan)
    d["Deliv_SMA_20"] = deliv_nonzero.rolling(20, min_periods=5).mean()

    # True HVE (5Y+ / Full Listed History) & HV52W (252 sessions) in the last 6 trading days
    recent_6 = d.tail(6)
    peak_6d_vol = float(recent_6["Volume"].max()) if not recent_6.empty else 0.0
    peak_6d_date = recent_6["Volume"].idxmax().strftime("%Y-%m-%d") if not recent_6.empty else ""
    max_all_vol = float(d["Volume"].max()) if not d.empty else 0.0
    max_52w_vol = float(d["Volume"].tail(252).max()) if not d.empty else 0.0
    avg_vol_20 = float(d["Vol_SMA_20"].iloc[-1]) if not pd.isna(d["Vol_SMA_20"].iloc[-1]) else 0.0

    is_hve_6d = bool(peak_6d_vol > 0 and len(d) >= 120 and peak_6d_vol >= max_all_vol * 0.999)
    is_hv52w_6d = bool(peak_6d_vol > 0 and len(d) >= 60 and peak_6d_vol >= max_52w_vol * 0.999)
    peak_vol_ratio_20d = round(peak_6d_vol / avg_vol_20, 2) if avg_vol_20 > 0 else None

    fib_win = d.tail(fib_days)
    swing_high = float(fib_win["High"].max())
    swing_high_dt = fib_win["High"].idxmax().strftime("%Y-%m-%d")
    swing_low = float(fib_win["Low"].min())
    swing_low_dt = fib_win["Low"].idxmin().strftime("%Y-%m-%d")
    rng = swing_high - swing_low

    fib_levels = [
        {"ratio": ratio, "label": label, "price": round(swing_high - rng * ratio, 2), "color": color}
        for ratio, label, color in FIB_RATIOS
    ]

    latest = d.iloc[-1]
    prev = d.iloc[-2] if len(d) >= 2 else latest
    ltp = float(latest["Close"])
    chg_1d = ((ltp / float(prev["Close"])) - 1.0) * 100.0 if float(prev["Close"]) > 0 else 0.0

    valid_deliv = d.dropna(subset=["DeliveryPct"])
    latest_deliv_row = valid_deliv.iloc[-1] if not valid_deliv.empty else None
    avg_deliv_pct_20 = float(valid_deliv["DeliveryPct"].tail(20).mean()) if not valid_deliv.empty else None

    summary = {
        "as_of": d.index[-1].strftime("%Y-%m-%d"),
        "ltp": round(ltp, 2),
        "chg_1d_pct": round(chg_1d, 2),
        "high_52w": round(float(d["High"].tail(252).max()), 2),
        "low_52w": round(float(d["Low"].tail(252).min()), 2),
        "adr_20_pct": round(float(latest["ADR_20"]), 2) if not pd.isna(latest["ADR_20"]) else None,
        "atr_14": round(float(latest["ATR_14"]), 2) if not pd.isna(latest["ATR_14"]) else None,
        "atr_14_pct": round(float(latest["ATR_14_PCT"]), 2) if not pd.isna(latest["ATR_14_PCT"]) else None,
        "ema_8": round(float(latest["EMA_8"]), 2),
        "ema_21": round(float(latest["EMA_21"]), 2),
        "sma_10": round(float(latest["SMA_10"]), 2) if not pd.isna(latest["SMA_10"]) else None,
        "sma_50": round(float(latest["SMA_50"]), 2) if not pd.isna(latest["SMA_50"]) else None,
        "sma_200": round(float(latest["SMA_200"]), 2) if not pd.isna(latest["SMA_200"]) else None,
        "latest_volume": int(latest["Volume"]),
        "avg_volume_20": int(avg_vol_20) if avg_vol_20 > 0 else None,
        "latest_deliv_date": latest_deliv_row.name.strftime("%Y-%m-%d") if latest_deliv_row is not None else None,
        "latest_deliv_qty": int(latest_deliv_row["DeliveredVolume"]) if latest_deliv_row is not None else None,
        "latest_deliv_pct": round(float(latest_deliv_row["DeliveryPct"]), 2) if latest_deliv_row is not None else None,
        "avg_deliv_pct_20": round(avg_deliv_pct_20, 2) if avg_deliv_pct_20 is not None else None,
        "swing_high": round(swing_high, 2),
        "swing_high_date": swing_high_dt,
        "swing_low": round(swing_low, 2),
        "swing_low_date": swing_low_dt,
        "fib_levels": fib_levels,
        "is_hve_6d": is_hve_6d,
        "is_hv52w_6d": is_hv52w_6d,
        "peak_vol_6d": int(peak_6d_vol),
        "peak_vol_6d_date": peak_6d_date,
        "peak_vol_ratio_20d": peak_vol_ratio_20d,
    }
    return d, summary
