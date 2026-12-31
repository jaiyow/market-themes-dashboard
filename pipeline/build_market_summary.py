"""
Build `public/data/market_summary.json` for the 5-Minute Pre-Open Market Summary tabs (India & US separately):
  1. 4-Quadrant Market Breadth & Risk-On / Risk-Off Indicator (from stock-analysis skill `market_environment.py`,
     modeled on Nitin's Market Quadrant: Bias, Trend, Swing, Momentum + EM/XP Breakout Score + VIX & Leading Sectors)
  2. Top 3 Highest Sub-Themes (across 1W, 1M, and 3M) along with their Top 2 Component Stocks
  3. Top 2 Stocks from each Watchlist (India: Fundamental, Technical, HVE/HV52W, and Relative Strength 7D/30D/200D;
     US: all Finviz Screeners — Pre-Market, Earnings 24h, High RVOL EP, Momentum Leaders, High ADR Movers, After-Hours)

Scheduled refreshes:
  - India Market Summary: 07:30 AM Asia/Dubai (03:30 UTC / 09:00 AM IST, Mon-Fri pre-open) + Sunday & intraday runs
  - US Market Summary:    06:00 PM Asia/Dubai (14:00 UTC / 09:00 AM EST, Mon-Fri pre-open)
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import yfinance as yf

from fetch_nse_mcp import fetch_nse_live_snapshot

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("build_market_summary")

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
DATA_DIR = ROOT_DIR / "public" / "data"
OUTPUT_FILE = DATA_DIR / "market_summary.json"

INDIA_CORE_BASKET = [
    "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "ICICIBANK.NS", "INFY.NS",
    "BHARTIARTL.NS", "SBIN.NS", "LT.NS", "ITC.NS", "AXISBANK.NS",
    "BAJFINANCE.NS", "SUNPHARMA.NS", "MARUTI.NS", "NTPC.NS", "M&M.NS",
    "TMPV.NS", "TATASTEEL.NS", "POWERGRID.NS", "TITAN.NS", "ADANIENT.NS",
    "HAL.NS", "BEL.NS", "TRENT.NS", "PERSISTENT.NS", "DIXON.NS",
    "POLYCAB.NS", "PFC.NS", "RECLTD.NS", "CHOLAFIN.NS", "INDHOTEL.NS",
    "CUMMINSIND.NS", "MAXHEALTH.NS", "FEDERALBNK.NS", "COFORGE.NS", "VOLTAS.NS",
    "ASTRAL.NS", "KPITTECH.NS", "SUZLON.NS", "BSE.NS", "CDSL.NS",
    "MCX.NS", "ANGELONE.NS", "KAYNES.NS", "JYOTHYLAB.NS", "CROMPTON.NS",
    "LAURUSLABS.NS", "DEEPAKNTR.NS", "SONACOMS.NS", "KEI.NS", "BLUESTARCO.NS",
]

INDIA_INDICES = {
    "Nifty 50": "^NSEI",
    "Nifty 500": "^CRSLDX",
    "Bank Nifty": "^NSEBANK",
    "Nifty Midcap 50": "^NSEMDCP50",
}

INDIA_SECTORS = {
    "Bank Nifty": "^NSEBANK",
    "PSU Bank": "^CNXPSUBANK",
    "IT": "^CNXIT",
    "Pharma": "^CNXPHARMA",
    "Auto": "^CNXAUTO",
    "Metal": "^CNXMETAL",
    "FMCG": "^CNXFMCG",
    "Realty": "^CNXREALTY",
    "Energy": "^CNXENERGY",
}

US_CORE_BASKET = [
    "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "BRK-B", "AVGO", "JPM",
    "LLY", "V", "UNH", "XOM", "MA", "COST", "HD", "PG", "NFLX", "ORCL",
    "CRM", "AMD", "BAC", "GS", "CAT", "GE", "UBER", "PLTR", "PANW", "CRWD",
    "NOW", "AXON", "DECK", "WSM", "URI", "EME", "FIX", "APP", "CELH", "DUOL",
    "SOFI", "AFRM", "IONQ", "RKLB", "ONTO", "RMBS", "FN", "ANF", "CRS", "CAVA",
]

US_INDICES = {
    "S&P 500 (SPY)": "SPY",
    "Nasdaq 100 (QQQ)": "QQQ",
    "Equal-Weight (RSP)": "RSP",
    "Russell 2000 (IWM)": "IWM",
}

US_SECTORS = {
    "Technology (XLK)": "XLK",
    "Semis (SMH)": "SMH",
    "Software (IGV)": "IGV",
    "Financials (XLF)": "XLF",
    "Industrials (XLI)": "XLI",
    "Healthcare (XLV)": "XLV",
    "Biotech (XBI)": "XBI",
    "Discretionary (XLY)": "XLY",
    "Staples (XLP)": "XLP",
    "Energy (XLE)": "XLE",
    "Utilities (XLU)": "XLU",
    "Materials (XLB)": "XLB",
    "Comm. Services (XLC)": "XLC",
}


def _extract_close_matrix(raw: pd.DataFrame, symbols: List[str]) -> pd.DataFrame:
    if raw is None or raw.empty:
        return pd.DataFrame()
    if isinstance(raw.columns, pd.MultiIndex):
        if "Close" in raw.columns.get_level_values(0):
            close_df = raw["Close"].copy()
        elif "Close" in raw.columns.get_level_values(-1):
            close_df = raw.xs("Close", axis=1, level=-1).copy()
        else:
            return pd.DataFrame()
    else:
        if "Close" in raw.columns:
            sym = symbols[0] if symbols else "ASSET"
            close_df = raw[["Close"]].rename(columns={"Close": sym})
        else:
            close_df = raw.copy()
    if isinstance(close_df.index, pd.DatetimeIndex) and close_df.index.tz is not None:
        close_df.index = close_df.index.tz_convert(None)
    close_df.index = pd.to_datetime(close_df.index, errors="coerce").normalize()
    close_df = close_df[~close_df.index.isna()]
    close_df = close_df[~close_df.index.duplicated(keep="last")].sort_index()
    return close_df.dropna(how="all")


def _compute_momentum_series(close_s: pd.Series) -> pd.Series:
    delta = close_s.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False).mean()
    rsi14 = 100.0 - (100.0 / (1.0 + (gain / loss.replace(0, np.nan))))

    low20 = close_s.rolling(20, min_periods=10).min()
    high20 = close_s.rolling(20, min_periods=10).max()
    stoch20 = ((close_s - low20) / (high20 - low20).replace(0, np.nan)) * 100.0
    return (0.55 * rsi14 + 0.45 * stoch20).clip(0.0, 100.0)


def _classify_momentum_state(score: float, ma10: float) -> str:
    if score > 50.0 and score > ma10:
        return "Positive & improving"
    if score > 50.0 and score <= ma10:
        return "Positive & weakening"
    if score <= 50.0 and score > ma10:
        return "Negative & improving"
    return "Negative & worsening"


def _compute_4quadrant_breadth(market_code: str, taxonomy_file: Path) -> Dict[str, Any]:
    """Run the stock-analysis 4-Quadrant Market Breadth & EM/XP Risk Engine across the full taxonomy universe."""
    is_india = market_code == "india"
    core = INDIA_CORE_BASKET if is_india else US_CORE_BASKET
    idx_map = INDIA_INDICES if is_india else US_INDICES
    sec_map = INDIA_SECTORS if is_india else US_SECTORS
    vix_sym = "^INDIAVIX" if is_india else "^VIX"

    tax_tickers: List[str] = []
    if taxonomy_file.exists():
        tax = json.loads(taxonomy_file.read_text(encoding="utf-8"))
        for th in tax.get("themes", []):
            for sub in th.get("subthemes", []):
                for t in sub.get("tickers", []):
                    clean = t.strip().upper()
                    if is_india and not clean.endswith(".NS"):
                        clean += ".NS"
                    elif not is_india:
                        clean = clean.replace(".", "-")
                    tax_tickers.append(clean)

    basket = sorted(set(core + tax_tickers))
    all_syms = sorted(set(basket + list(idx_map.values()) + list(sec_map.values()) + [vix_sym]))

    end_dt = datetime.now()
    start_dt = end_dt - timedelta(days=420)

    frames: List[pd.DataFrame] = []
    chunk_size = 75
    for idx in range(0, len(all_syms), chunk_size):
        batch = all_syms[idx : idx + chunk_size]
        try:
            raw = yf.download(
                batch,
                start=start_dt.strftime("%Y-%m-%d"),
                end=(end_dt + timedelta(days=2)).strftime("%Y-%m-%d"),
                auto_adjust=True,
                progress=False,
                threads=True,
            )
            c_mat = _extract_close_matrix(raw, batch)
            if not c_mat.empty:
                frames.append(c_mat)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[%s Breadth] Batch download warning: %s", market_code.upper(), exc)

    close_all = pd.concat(frames, axis=1, sort=True) if frames else pd.DataFrame()
    close_all = close_all.loc[:, ~close_all.columns.duplicated()].sort_index()

    # Overlay live NSE Cash Market MCP quotes for India if available
    if is_india and not close_all.empty:
        try:
            present_eq = [s for s in basket if s in close_all.columns]
            bench_q, stock_qs, _ = fetch_nse_live_snapshot(present_eq)
            if bench_q and bench_q.get("date") is not None and "^NSEI" in close_all.columns:
                if bench_q["date"] >= close_all.index[-1]:
                    close_all.loc[bench_q["date"], "^NSEI"] = bench_q["price"]
            for sym, q in stock_qs.items():
                if sym in close_all.columns and q.get("date") is not None and q["date"] >= close_all.index[-1]:
                    close_all.loc[q["date"], sym] = q["price"]
            close_all = close_all.sort_index()
        except Exception as exc:  # noqa: BLE001
            logger.debug("[INDIA Breadth] Live NSE MCP overlay skipped: %s", exc)

    basket_cols = [c for c in basket if c in close_all.columns and close_all[c].dropna().shape[0] >= 120]
    if len(basket_cols) < 15:
        basket_cols = [c for c in basket if c in close_all.columns and close_all[c].dropna().shape[0] >= 60]

    sub = close_all[basket_cols].ffill()
    sma10 = sub.rolling(10, min_periods=8).mean()
    sma20 = sub.rolling(20, min_periods=15).mean()
    sma50 = sub.rolling(50, min_periods=35).mean()
    sma200 = sub.rolling(200, min_periods=120).mean()

    above10_s = (sub > sma10).mean(axis=1) * 100.0
    above20_s = (sub > sma20).mean(axis=1) * 100.0
    above50_s = (sub > sma50).mean(axis=1) * 100.0
    above200_s = (sub > sma200).mean(axis=1) * 100.0

    pct_200 = float(above200_s.iloc[-1])
    pct_200_5d_chg = float(above200_s.iloc[-1] - above200_s.iloc[-6]) if len(above200_s) >= 6 else 0.0

    streak_above_50 = 0
    for val in reversed((above200_s > 50.0).tolist()):
        if val:
            streak_above_50 += 1
        else:
            break

    roll_max_252 = sub.rolling(252, min_periods=120).max()
    roll_min_252 = sub.rolling(252, min_periods=120).min()
    is_nh = sub >= (roll_max_252 * 0.995)
    is_nl = sub <= (roll_min_252 * 1.005)
    nnh_series = (is_nh.mean(axis=1) - is_nl.mean(axis=1)) * 100.0
    nnh_last = float(nnh_series.iloc[-1])
    nnh_last3_pos = bool((nnh_series.iloc[-3:] > 0.0).all()) if len(nnh_series) >= 3 else (nnh_last > 0.0)

    daily_ret = sub.pct_change() * 100.0
    burst_up = (daily_ret >= 4.0).sum(axis=1)
    burst_dn = (daily_ret <= -4.0).sum(axis=1)
    mbi_net_5d = float(burst_up.iloc[-5:].mean() - burst_dn.iloc[-5:].mean())

    prev_high20 = sub.shift(1).rolling(20, min_periods=15).max()
    bo_mask = (sub > prev_high20) & (daily_ret >= 1.5)
    fwd_5d_ret = (sub.shift(-5) / sub - 1.0) * 100.0
    bo_returns = fwd_5d_ret.iloc[-30:-5].where(bo_mask.iloc[-30:-5]).stack().dropna()
    if len(bo_returns) >= 3:
        hold_rate = float((bo_returns > 0.0).mean())
        median_payoff = float(bo_returns.median())
        em_xp = float(np.clip(hold_rate * 16.0 + np.clip(median_payoff, -3.0, 5.0) * 0.8, 1.0, 20.0))
    else:
        em_xp = float(np.clip((float(above10_s.iloc[-1]) / 100.0) * 14.0 + (2.0 if nnh_last > 0 else -1.0), 1.0, 20.0))

    norm_idx = (sub / sub.bfill().iloc[0]).mean(axis=1) * 100.0
    mswing_s = _compute_momentum_series(norm_idx)
    mswing_last = round(float(mswing_s.iloc[-1]), 1)
    mswing_ma10 = round(float(mswing_s.rolling(10, min_periods=5).mean().iloc[-1]), 1)

    pct_50 = round(float(above50_s.iloc[-1]), 1)
    pct_20 = round(float(above20_s.iloc[-1]), 1)
    pct_10 = round(float(above10_s.iloc[-1]), 1)
    em_xp_r = round(em_xp, 1)
    nnh_r = round(nnh_last, 2)
    pct_200_r = round(pct_200, 1)

    # Evaluate the 4 Quadrants (Bias, Trend, Swing, Momentum)
    if pct_200_r > 50.0 and streak_above_50 >= 20:
        bias, bias_green = "Bull", True
    elif pct_200_r > 50.0 and streak_above_50 >= 3:
        bias, bias_green = "Transitional", True
    else:
        bias, bias_green = "Bear", False

    if pct_50 > 50.0 and nnh_last3_pos:
        trend, trend_green = "Uptrend", True
    else:
        trend, trend_green = "Downtrend", False

    if pct_10 >= 50.0 and pct_10 >= pct_20 and em_xp_r >= 9.0:
        swing, swing_green = "Upswing", True
    else:
        swing, swing_green = "Downswing", False

    momentum = _classify_momentum_state(mswing_last, mswing_ma10)
    mom_green = momentum == "Positive & improving"

    green_count = int(sum([bias_green, trend_green, swing_green, mom_green]))

    if green_count >= 3 and em_xp_r >= 9.0:
        risk_stance = "RISK-ON"
        risk_tone = "on"
        env_label = "Easy-Money Broad Bull"
        risk_factor = "1.00x Risk/Trade"
        max_exposure = "80%–100% Exposure"
    elif green_count == 2 or (em_xp_r >= 9.0 and green_count >= 1):
        risk_stance = "SELECTIVE RISK-ON"
        risk_tone = "selective"
        env_label = "Selective / Narrow Leadership"
        risk_factor = "0.50x–0.75x Risk/Trade"
        max_exposure = "40%–60% Exposure"
    elif green_count == 1 or mswing_last > 50.0:
        risk_stance = "CAUTION · HARD-MONEY"
        risk_tone = "caution"
        env_label = "Hard-Money (Selective RS Only)"
        risk_factor = "0.25x–0.35x Pilot Risk"
        max_exposure = "0%–30% Exposure"
    else:
        risk_stance = "RISK-OFF"
        risk_tone = "off"
        env_label = "Defensive Bear / Capital Preservation"
        risk_factor = "0.00x–0.15x (Cash)"
        max_exposure = "0%–15% Exposure"

    # Benchmark & Sector Snapshots
    benchmarks = []
    for lbl, sym in idx_map.items():
        if sym not in close_all.columns:
            continue
        s = close_all[sym].dropna()
        if len(s) < 25:
            continue
        last_v = float(s.iloc[-1])
        r5 = float((s.iloc[-1] / s.iloc[-6] - 1.0) * 100.0) if len(s) >= 6 else 0.0
        r21 = float((s.iloc[-1] / s.iloc[-22] - 1.0) * 100.0) if len(s) >= 22 else 0.0
        s50 = float(s.rolling(50, min_periods=25).mean().iloc[-1])
        s200 = float(s.rolling(200, min_periods=100).mean().iloc[-1])
        benchmarks.append(
            {
                "name": lbl,
                "symbol": sym,
                "close": round(last_v, 2),
                "ret_5d_pct": round(r5, 2),
                "ret_21d_pct": round(r21, 2),
                "above_50dma": bool(last_v > s50),
                "above_200dma": bool(last_v > s200),
            }
        )

    sector_leaders = []
    for lbl, sym in sec_map.items():
        if sym not in close_all.columns:
            continue
        s = close_all[sym].dropna()
        if len(s) < 35:
            continue
        ms = _compute_momentum_series(s)
        sc = round(float(ms.iloc[-1]), 1)
        r21 = round(float((s.iloc[-1] / s.iloc[-22] - 1.0) * 100.0), 1) if len(s) >= 22 else 0.0
        sector_leaders.append({"sector": lbl, "mswing": sc, "ret_21d_pct": r21})
    sector_leaders.sort(key=lambda x: (x["mswing"], x["ret_21d_pct"]), reverse=True)

    vix_val = None
    if vix_sym in close_all.columns and not close_all[vix_sym].dropna().empty:
        vix_val = round(float(close_all[vix_sym].dropna().iloc[-1]), 2)

    return {
        "as_of_date": sub.index[-1].strftime("%Y-%m-%d"),
        "universe_size": len(basket_cols),
        "risk_stance": risk_stance,
        "risk_tone": risk_tone,
        "green_quadrants": green_count,
        "environment_label": env_label,
        "risk_factor": risk_factor,
        "max_exposure": max_exposure,
        "vix_label": "India VIX" if is_india else "CBOE VIX",
        "vix": vix_val,
        "em_xp_score": em_xp_r,
        "quadrants": [
            {
                "key": "bias",
                "name": "Bias",
                "state": bias,
                "is_green": bias_green,
                "metric": f"200+ {pct_200_r:.1f}%",
                "detail": f"{pct_200_5d_chg:+.1f}% 5d",
            },
            {
                "key": "trend",
                "name": "Trend",
                "state": trend,
                "is_green": trend_green,
                "metric": f"50+ {pct_50:.1f}%",
                "detail": f"NNH {nnh_r:+.1f}%",
            },
            {
                "key": "swing",
                "name": "Swing",
                "state": swing,
                "is_green": swing_green,
                "metric": f"10+/20+ {pct_10:.0f}%/{pct_20:.0f}%",
                "detail": f"MBI {mbi_net_5d:+.1f}",
            },
            {
                "key": "momentum",
                "name": "Momentum",
                "state": momentum,
                "is_green": mom_green,
                "metric": f"MSWING {mswing_last:.1f}",
                "detail": f"MA10 {mswing_ma10:.1f}",
            },
        ],
        "benchmarks": benchmarks,
        "leading_sectors": sector_leaders[:3],
        "lagging_sectors": sector_leaders[-2:] if len(sector_leaders) >= 4 else [],
    }


def _extract_top_subthemes(themes_data: Dict[str, Any], company_lookup: Dict[str, str]) -> Dict[str, List[Dict[str, Any]]]:
    """Precompute Top 3 Sub-Themes + Top 2 Stocks per Sub-Theme across 1W, 1M, and 3M."""
    subthemes = themes_data.get("subthemes") or []
    bench = themes_data.get("benchmark") or {}
    ccy = themes_data.get("meta", {}).get("currency_symbol") or "$"
    out_by_horizon: Dict[str, List[Dict[str, Any]]] = {}

    for h_key in ("1w", "1m", "3m"):
        bench_ret = (bench.get("returns") or {}).get(h_key) or 0.0
        valid = [s for s in subthemes if (s.get("returns") or {}).get(h_key) is not None]
        valid.sort(key=lambda s: float(s["returns"][h_key]), reverse=True)
        top3 = []
        for rank_i, st in enumerate(valid[:3], start=1):
            st_ret = round(float(st["returns"][h_key]), 2)
            st_alpha = round(st_ret - float(bench_ret), 2)
            stocks_raw = list(st.get("stocks") or [])
            stocks_raw.sort(
                key=lambda x: (
                    float((x.get("returns") or {}).get(h_key) if (x.get("returns") or {}).get(h_key) is not None else -999.0),
                    int(x.get("rs_rating") or 0),
                ),
                reverse=True,
            )
            top2_stocks = []
            for stk in stocks_raw[:2]:
                raw_tk = stk.get("ticker") or ""
                clean_tk = raw_tk[:-3] if raw_tk.endswith(".NS") else raw_tk
                top2_stocks.append(
                    {
                        "ticker": clean_tk,
                        "tv_symbol": stk.get("tv_symbol") or clean_tk,
                        "company": company_lookup.get(clean_tk.upper()) or clean_tk,
                        "currency_symbol": ccy,
                        "price": stk.get("price"),
                        "ret_1d": (stk.get("returns") or {}).get("1d"),
                        "ret_horizon": (stk.get("returns") or {}).get(h_key),
                        "rs_rating": stk.get("rs_rating"),
                        "adr20": stk.get("adr20"),
                        "above_50sma": stk.get("above_50sma"),
                        "above_200sma": stk.get("above_200sma"),
                    }
                )
            top3.append(
                {
                    "rank": rank_i,
                    "id": st.get("id"),
                    "name": st.get("name"),
                    "theme_name": st.get("theme_name"),
                    "color": st.get("color") or "#38bdf8",
                    "return_pct": st_ret,
                    "alpha_pct": st_alpha,
                    "avg_rs": round(float(st.get("avg_rs") or 0), 0),
                    "avg_adr20": st.get("avg_adr20"),
                    "breadth_50sma": st.get("breadth_50sma"),
                    "stock_count": st.get("stock_count"),
                    "top_stocks": top2_stocks,
                }
            )
        out_by_horizon[h_key] = top3
    return out_by_horizon


def _extract_india_watchlist_top2(iwl_data: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], Dict[str, str]]:
    """Extract Top 2 stocks from each India Watchlist (Fundamental, Technical, HVE/HV52W, and RS Weekly/Monthly/YTD)."""
    groups: List[Dict[str, Any]] = []
    company_lookup: Dict[str, str] = {}

    for wl in iwl_data.get("watchlists") or []:
        for it in wl.get("items") or []:
            if it.get("ticker") and it.get("company"):
                company_lookup[it["ticker"].upper()] = it["company"]

        wl_id = wl.get("id")
        if wl_id == "relative-strength" and wl.get("rs_summary"):
            for sec in wl["rs_summary"].get("sections") or []:
                top2 = []
                for it in (sec.get("items") or [])[:2]:
                    fin = it.get("financials") or {}
                    top2.append(
                        {
                            "ticker": it["ticker"],
                            "tv_symbol": it.get("tv_symbol") or f"NSE:{it['ticker']}",
                            "company": it.get("company") or it["ticker"],
                            "industry": it.get("industry") or "NSE Equities",
                            "price": it.get("ta", {}).get("ltp"),
                            "chg_1d_pct": it.get("ta", {}).get("chg_1d_pct"),
                            "rs": it.get("rs"),
                            "mcap_cr": it.get("mcap_cr"),
                            "pe": it.get("pe"),
                            "adr_pct": it.get("ta", {}).get("adr_20_pct"),
                            "deliv_pct": it.get("ta", {}).get("latest_deliv_pct"),
                            "headline_metric": f"{it['period_return_pct']:+.1f}% (Alpha {it['alpha_vs_nifty500_pct']:+.1f}%)",
                            "badge": it.get("trigger_label") or "Outperformer",
                            "also_tags": it.get("also_qualified_tags") or [],
                            "financial_line": (
                                f"Rev ₹{fin['rev_cr']:,.1f}Cr ({fin.get('rev_yoy_str', '--')} YoY) · "
                                f"OPM {fin.get('ebitda_margin_pct', '--')}% · EPS ₹{fin.get('eps', '--')} ({fin.get('eps_yoy_str', '--')} YoY)"
                                if fin.get("rev_cr") is not None
                                else None
                            ),
                            "catalyst": it.get("outperformance_reason") or (it.get("latest_filing") or {}).get("headline") or "",
                            "catalyst_url": (it.get("latest_filing") or {}).get("url") or it.get("nse_url"),
                        }
                    )
                groups.append(
                    {
                        "id": f"rs-{sec['id']}",
                        "watchlist_tab_id": "relative-strength",
                        "rs_section_id": sec["id"],
                        "name": f"RS · {sec['short_label']}",
                        "subtitle": f"vs Nifty 500 ({sec['benchmark_return_pct']:+.2f}%) · Top {sec['count']}",
                        "color": sec.get("color") or "#a855f7",
                        "stocks": top2,
                    }
                )
        else:
            items = list(wl.get("items") or [])
            top2 = []
            for it in items[:2]:
                ta = it.get("ta") or {}
                lf = it.get("latest_filing") or {}
                if wl_id == "hve-hv52w":
                    h_metric = (
                        f"Peak {ta['peak_vol_ratio_20d']:.1f}x 20D Vol"
                        if ta.get("peak_vol_ratio_20d")
                        else f"Deliv {ta.get('latest_deliv_pct') or '--'}%"
                    )
                else:
                    h_metric = f"RS {it.get('rs', '--')} · 1Y {it.get('ret_1y', '--')}"

                top2.append(
                    {
                        "ticker": it["ticker"],
                        "tv_symbol": it.get("tv_symbol") or f"NSE:{it['ticker']}",
                        "company": it.get("company") or it["ticker"],
                        "industry": it.get("industry") or "NSE Equities",
                        "price": ta.get("ltp"),
                        "chg_1d_pct": ta.get("chg_1d_pct"),
                        "rs": it.get("rs"),
                        "mcap_cr": it.get("mcap_cr"),
                        "pe": it.get("pe"),
                        "adr_pct": ta.get("adr_20_pct"),
                        "deliv_pct": ta.get("latest_deliv_pct"),
                        "headline_metric": h_metric,
                        "badge": (it.get("scans") or [wl.get("name")])[0],
                        "also_tags": (it.get("scans") or [])[1:2],
                        "financial_line": f"Sales Gr (4Q): {it.get('sales_growth', '--')} · Profit Gr (4Q): {it.get('profit_growth', '--')}",
                        "catalyst": lf.get("headline") or "",
                        "catalyst_url": lf.get("url") or it.get("nse_url"),
                    }
                )
            groups.append(
                {
                    "id": wl_id,
                    "watchlist_tab_id": wl_id,
                    "name": wl.get("name"),
                    "subtitle": f"{wl.get('count', 0)} stocks",
                    "color": wl.get("color") or "#10b981",
                    "stocks": top2,
                }
            )
    return groups, company_lookup


def _extract_us_watchlist_top2(us_wl_data: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], Dict[str, str]]:
    """Extract Top 2 stocks from each Finviz US Watchlist screener."""
    groups: List[Dict[str, Any]] = []
    company_lookup: Dict[str, str] = {}

    for sc in us_wl_data.get("screeners") or []:
        items = list(sc.get("items") or [])
        for it in items:
            if it.get("ticker") and it.get("company"):
                company_lookup[it["ticker"].upper()] = it["company"]

        # Sort by highest positive move / catalyst impact so top 2 represent actionable pre-open leaders
        items_sorted = sorted(
            items,
            key=lambda x: (
                float(x.get("premarket_pct") if x.get("premarket_pct") is not None else -999.0),
                int(((x.get("news") or [{}])[0]).get("impact") or 0) if x.get("news") else 0,
            ),
            reverse=True,
        )
        top2 = []
        for it in items_sorted[:2]:
            top_news = (it.get("news") or [None])[0]
            pm = float(it.get("premarket_pct") or 0.0)
            pm_src = it.get("premarket_source") or "change"
            pm_lbl = "Pre-Mkt" if pm_src == "premarket" else ("Gap" if pm_src == "gap" else "Chg")
            top2.append(
                {
                    "ticker": it["ticker"],
                    "tv_symbol": it.get("tv_symbol") or it["ticker"],
                    "company": it.get("company") or it["ticker"],
                    "industry": it.get("theme") or it.get("industry") or "US Equities",
                    "price": it.get("price"),
                    "chg_1d_pct": pm,
                    "adr_pct": it.get("adr_pct"),
                    "rel_volume": it.get("rel_volume"),
                    "mcap_str": it.get("market_cap"),
                    "headline_metric": f"{pm_lbl} {pm:+.1f}%",
                    "badge": ((top_news.get("tags") or [None])[0] if top_news else None) or sc.get("name"),
                    "also_tags": [f"Impact {top_news['impact']}"] if (top_news and top_news.get("impact")) else [],
                    "financial_line": f"ADR: {it['adr_pct']:.1f}% · RVOL: {it.get('rel_volume') or '--'}x · MCap: {it.get('market_cap') or '--'}" if it.get("adr_pct") else None,
                    "catalyst": top_news.get("title") if top_news else "No news in last 48h",
                    "catalyst_url": top_news.get("url") if top_news else f"https://www.tradingview.com/chart/?symbol={it['ticker']}",
                }
            )
        groups.append(
            {
                "id": sc.get("id"),
                "watchlist_tab_id": sc.get("id"),
                "name": sc.get("name"),
                "subtitle": f"{sc.get('count', 0)} tickers",
                "color": sc.get("color") or "#f59e0b",
                "stocks": top2,
            }
        )
    return groups, company_lookup


def build_single_market_summary(market_code: str) -> Dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    if market_code == "india":
        themes_data = json.loads((DATA_DIR / "india.json").read_text(encoding="utf-8"))
        wl_data = json.loads((DATA_DIR / "india_watchlist.json").read_text(encoding="utf-8"))
        wl_groups, comp_map = _extract_india_watchlist_top2(wl_data)
        breadth = _compute_4quadrant_breadth("india", PIPELINE_DIR / "taxonomy_in.json")
        schedule_label = "Daily Pre-Open 07:30 AM Dubai (09:00 AM IST)"
        title = "India 5-Minute Pre-Open Market Summary"
        currency_symbol = "₹"
    else:
        themes_data = json.loads((DATA_DIR / "us.json").read_text(encoding="utf-8"))
        wl_data = json.loads((DATA_DIR / "us_watchlist.json").read_text(encoding="utf-8"))
        wl_groups, comp_map = _extract_us_watchlist_top2(wl_data)
        breadth = _compute_4quadrant_breadth("us", PIPELINE_DIR / "taxonomy_us.json")
        schedule_label = "Daily Pre-Open 06:00 PM Dubai (09:00 AM EST)"
        title = "US 5-Minute Pre-Open Market Summary"
        currency_symbol = "$"

    top_subthemes = _extract_top_subthemes(themes_data, comp_map)

    return {
        "market_code": market_code,
        "title": title,
        "currency_symbol": currency_symbol,
        "schedule_label": schedule_label,
        "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "display_time": now_utc.strftime("%d %b %Y %H:%M UTC"),
        "benchmark_label": (themes_data.get("benchmark") or {}).get("label") or ("NIFTY 50" if market_code == "india" else "SPX"),
        "breadth": breadth,
        "top_subthemes_by_horizon": top_subthemes,
        "watchlist_highlights": wl_groups,
    }


def build_market_summaries(markets: Optional[List[str]] = None) -> Dict[str, Any]:
    target_markets = markets or ["india", "us"]
    existing: Dict[str, Any] = {}
    if OUTPUT_FILE.exists():
        try:
            existing = json.loads(OUTPUT_FILE.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            existing = {}

    for mkt in target_markets:
        logger.info("[%s Summary] Building 4-Quadrant Breadth, Top 3 Sub-Themes & Watchlist Top-2 Brief...", mkt.upper())
        existing[mkt] = build_single_market_summary(mkt)

    existing["meta"] = {
        "updated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "india_schedule": "07:30 AM Asia/Dubai (03:30 UTC, Mon-Fri)",
        "us_schedule": "06:00 PM Asia/Dubai (14:00 UTC, Mon-Fri)",
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(existing, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUTPUT_FILE.stat().st_size / 1024.0
    logger.info("[Market Summary] Wrote %s (%.1f KB) for markets=%s", OUTPUT_FILE, size_kb, target_markets)
    return existing


def main() -> None:
    parser = argparse.ArgumentParser(description="Build India & US 5-Min Pre-Open Market Summary JSON.")
    parser.add_argument(
        "--markets",
        nargs="+",
        choices=["india", "us"],
        default=["india", "us"],
        help="Markets to refresh in market_summary.json",
    )
    args = parser.parse_args()
    build_market_summaries(args.markets)


if __name__ == "__main__":
    main()
