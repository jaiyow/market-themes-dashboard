"""Client for the official NSE India Capital Market Live Data MCP server (mcp.nseindia.in/cmmkt/mcp)."""

from __future__ import annotations

import json
import logging
import time
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
import requests

logger = logging.getLogger(__name__)

NSE_CMMKT_MCP_URL = "https://mcp.nseindia.in/cmmkt/mcp"
MCP_HEADERS = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "User-Agent": "market-themes-dashboard/1.0",
}
POLITE_DELAY_SECONDS = 0.15
REQUEST_TIMEOUT_SECONDS = 20


def _mcp_tool_call(
    session: requests.Session,
    tool_name: str,
    arguments: Dict[str, Any],
    req_id: int = 1,
    retries: int = 2,
) -> Optional[Dict[str, Any]]:
    """Invoke a tool on NSE's Streamable HTTP MCP endpoint and parse its JSON text payload."""
    payload = {
        "jsonrpc": "2.0",
        "id": req_id,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments},
    }
    for attempt in range(1, retries + 1):
        try:
            resp = session.post(
                NSE_CMMKT_MCP_URL,
                headers=MCP_HEADERS,
                json=payload,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            resp.raise_for_status()
            body = resp.json()
            result = body.get("result") or {}
            if result.get("isError"):
                return None
            content = result.get("content") or []
            if not content:
                return None
            text = content[0].get("text", "")
            return json.loads(text) if text else None
        except Exception as exc:  # noqa: BLE001
            if attempt < retries:
                time.sleep(1.0 * attempt)
            else:
                logger.warning("NSE MCP %s(%s) failed: %s", tool_name, arguments, exc)
    return None


def _parse_nse_date(ts_str: Optional[str]) -> Optional[pd.Timestamp]:
    """Parse NSE timestamps like '24-Dec-2026 15:40:00' into a normalized midnight Timestamp."""
    if not ts_str:
        return None
    dt = pd.to_datetime(ts_str, errors="coerce")
    if pd.isna(dt):
        return None
    if dt.tzinfo is not None:
        dt = dt.tz_convert(None)
    return dt.normalize()


def fetch_nse_live_snapshot(
    yf_tickers: List[str],
) -> Tuple[Optional[Dict[str, Any]], Dict[str, Dict[str, Any]], Optional[str]]:
    """
    Fetch near-real-time NSE quotes for NIFTY 50 and all India `.NS` taxonomy tickers.

    Uses letter-prefix batch calls (`cm_get_equity_stocks`) to minimize HTTP requests (~24 calls),
    falling back to `cm_get_stock_quote` for any ticker not returned in the prefix batch.

    Returns:
        benchmark_quote: Dict with price/OHLC/ret_1d/date for NIFTY 50 (or None if unavailable).
        stock_quotes: Mapping of yfinance ticker (e.g. 'HAL.NS') -> quote dict.
        nse_timestamp: Human-readable NSE timestamp string (e.g. '24-Dec-2026 15:40:00').
    """
    session = requests.Session()
    req_id = 1

    # 1. Fetch NIFTY 50 live index quote
    benchmark_quote: Optional[Dict[str, Any]] = None
    nse_timestamp: Optional[str] = None

    idx_data = _mcp_tool_call(session, "cm_get_index_quote", {"indexName": "NIFTY 50"}, req_id=req_id)
    req_id += 1
    if idx_data and idx_data.get("index"):
        idx = idx_data["index"]
        nse_timestamp = idx_data.get("nseTimestamp") or idx.get("timeVal")
        last_px = idx.get("last")
        if last_px and float(last_px) > 0:
            benchmark_quote = {
                "price": float(last_px),
                "open": float(idx.get("open") or last_px),
                "high": float(idx.get("high") or last_px),
                "low": float(idx.get("low") or last_px),
                "prev_close": float(idx.get("previousClose") or last_px),
                "ret_1d": float(idx.get("percChange")) if idx.get("percChange") is not None else None,
                "date": _parse_nse_date(nse_timestamp),
            }

    # Map clean NSE symbol -> original yfinance ticker (e.g. 'HAL' -> 'HAL.NS')
    sym_to_yf: Dict[str, str] = {}
    for t in yf_tickers:
        clean = t[:-3] if t.endswith(".NS") else t
        sym_to_yf[clean.upper()] = t

    needed_prefixes = sorted({sym[0] for sym in sym_to_yf if sym})
    raw_by_symbol: Dict[str, Dict[str, Any]] = {}

    # 2. Fetch equity stocks by first-letter prefix (polite, low-request batching with circuit breaker)
    consecutive_failures = 0
    for prefix in needed_prefixes:
        data = _mcp_tool_call(
            session,
            "cm_get_equity_stocks",
            {"limit": 500, "symbolFilter": prefix},
            req_id=req_id,
        )
        req_id += 1
        if data:
            consecutive_failures = 0
            stocks_list = data.get("stocks") or data.get("data") or []
            for item in stocks_list:
                sym = str(item.get("symbol") or "").upper()
                if sym in sym_to_yf:
                    raw_by_symbol[sym] = item
        else:
            consecutive_failures += 1
            if consecutive_failures >= 3:
                logger.warning("[NSE-MCP] Circuit breaker tripped after 3 failed prefix batches; skipping live overlay.")
                return benchmark_quote, {}, nse_timestamp
        time.sleep(POLITE_DELAY_SECONDS)

    # 3. Fallback single-symbol lookup only if prefix batching succeeded and <= 15 symbols missed
    missing_syms = [sym for sym in sym_to_yf if sym not in raw_by_symbol]
    if missing_syms and len(missing_syms) <= 15:
        logger.info("[NSE-MCP] Fetching %d remaining symbols individually...", len(missing_syms))
        for sym in missing_syms:
            data = _mcp_tool_call(session, "cm_get_stock_quote", {"symbol": sym}, req_id=req_id)
            req_id += 1
            if data and data.get("stock"):
                raw_by_symbol[sym] = data["stock"]
            time.sleep(POLITE_DELAY_SECONDS)

    # 4. Normalize stock quotes
    stock_quotes: Dict[str, Dict[str, Any]] = {}
    for sym, yf_t in sym_to_yf.items():
        item = raw_by_symbol.get(sym)
        if not item:
            continue
        ltp = item.get("lastTradedPrice") or item.get("ltp") or item.get("lastPrice")
        if not ltp or float(ltp) <= 0:
            continue
        ltp_f = float(ltp)
        open_f = float(item.get("openPrice") or item.get("open") or ltp_f)
        high_f = float(item.get("highPrice") or item.get("dayHigh") or item.get("high") or ltp_f)
        low_f = float(item.get("lowPrice") or item.get("dayLow") or item.get("low") or ltp_f)
        # Guarantee High >= Low for valid ADR% calculation
        high_f = max(high_f, ltp_f, open_f)
        low_f = min(low_f, ltp_f, open_f) if low_f > 0 else min(ltp_f, open_f)

        per_chg = item.get("perChange")
        if per_chg is None:
            per_chg = item.get("pChange")

        ts = item.get("latestTimestamp") or nse_timestamp
        if not nse_timestamp and ts:
            nse_timestamp = str(ts)

        stock_quotes[yf_t] = {
            "price": ltp_f,
            "open": open_f,
            "high": high_f,
            "low": low_f,
            "volume": float(item.get("volume") or item.get("totalTradedVolume") or 0.0),
            "ret_1d": float(per_chg) if per_chg is not None else None,
            "date": _parse_nse_date(str(ts)) if ts else (benchmark_quote["date"] if benchmark_quote else None),
        }

    logger.info(
        "[NSE-MCP] Live snapshot fetched: NIFTY 50=%s | %d/%d stocks | Timestamp=%s",
        f"{benchmark_quote['price']:.2f}" if benchmark_quote else "N/A",
        len(stock_quotes),
        len(yf_tickers),
        nse_timestamp or "N/A",
    )
    return benchmark_quote, stock_quotes, nse_timestamp


def apply_nse_quote_to_df(df: pd.DataFrame, quote: Dict[str, Any]) -> pd.DataFrame:
    """Append or update today's live NSE intraday bar on an existing OHLCV DataFrame."""
    q_date = quote.get("date")
    if q_date is None or df.empty:
        return df

    out = df.copy()
    new_row = {
        "Open": quote["open"],
        "High": quote["high"],
        "Low": quote["low"],
        "Close": quote["price"],
        "Volume": quote.get("volume", 0.0),
    }

    # Only update if quote date is >= last historical bar date
    if q_date >= out.index[-1]:
        out.loc[q_date] = new_row
        out = out.sort_index()
    return out
