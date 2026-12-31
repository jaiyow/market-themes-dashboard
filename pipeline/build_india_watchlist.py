"""
Build `public/data/india_watchlist.json` for the India Watchlist tab (self-contained for GitHub Actions & Sunday Auto-Refresh):
  1. Fundamental Watchlist (Top 30 by RS: Smart Money + Breakout, Quality at a Fair Price, Turnaround Breaking Out)
  2. Technical Watchlist (Top 30 by RS: New Stage 2, Early Entry Inside a Base, Pullback to 40W Avg in Stage 2)
  3. HVE / HV52W (Last 6D) Watchlist (Up to 30 stocks printing Highest Volume Ever (2Y+) or Highest Volume in 52 Weeks in the last 6 sessions)
  4. Relative Strength Watchlist (vs Nifty 500, >5% outperformance, Top 20 per section, Priority: Yearly (200D) > Monthly (30D) > Weekly (7D)):
     - Weekly (Last 7 Days vs Nifty 500)
     - Monthly (Last 30 Days vs Nifty 500)
     - Year Till Date (Last 200 Trading Days vs Nifty 500)
     Enriched with Outperformance Trigger & Reason, Quarterly Financials (Revenue, EBITDA Margin%, EPS QoQ & YoY),
     Multi-Horizon Qualification Tags, 3-Pane NSE TA Charts (Price + MAs + Fib, Traded Vol, Delivered Vol), and NSE PDF Filings.
"""

from __future__ import annotations

import json
import logging
import re
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import numpy as np
import pandas as pd
import requests
import yfinance as yf

from fetch_nse_mcp import _mcp_tool_call, _parse_nse_date
from nse_ta_engine import (
    apply_delivery_map,
    compute_indicators,
    fetch_batch_nse_ohlcv,
    prefetch_delivery_dates,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("build_india_watchlist")

ROOT_DIR = Path(__file__).resolve().parent.parent
SEED_FILE = ROOT_DIR / "pipeline" / "india_watchlist_seed.json"
RS_SEED_FILE = ROOT_DIR / "pipeline" / "india_rs_seed.json"
TAXONOMY_IN_FILE = ROOT_DIR / "pipeline" / "taxonomy_in.json"
OUTPUT_FILE = ROOT_DIR / "public" / "data" / "india_watchlist.json"

CATEGORY_WEIGHTS: Dict[str, int] = {
    "order wins": 88,
    "acquisitions": 86,
    "merger": 85,
    "demerger": 84,
    "usfda": 86,
    "pharma regulators": 84,
    "capacity expansion": 80,
    "new ventures": 78,
    "financial results": 80,
    "fund raising": 76,
    "leader and promoter change": 74,
    "credit rating": 72,
    "buyback": 76,
    "press release": 74,
    "dividend": 64,
    "earnings call": 62,
    "sast": 56,
}

NSE_ANN_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-announcements",
}


def _normalize_filing_value_label(val_raw: Any) -> Optional[str]:
    if val_raw is None:
        return None
    s = str(val_raw).strip()
    if not s or s in ("—", "-", "None", "null"):
        return None
    if re.match(r"^(upto\s+)?(USD|EUR|GBP|\$|€)", s, flags=re.I):
        return s
    m_dual = re.match(r"^(~?)\s*₹?\s*([\d,]+(?:\.\d+)?)\s*(?:Cr|cr)?\s*\((.+)\)$", s)
    if m_dual:
        tilde, num_s, extra = m_dual.groups()
        num_f = float(num_s.replace(",", ""))
        if num_f >= 1e7:
            num_f /= 1e7
        cr_fmt = f"{num_f:,.0f}" if num_f >= 100 else f"{num_f:,.1f}"
        return f"{tilde}₹{cr_fmt} Cr ({extra})"
    m_num = re.match(r"^(~?)\s*₹?\s*([\d,]+(?:\.\d+)?)\s*(?:Cr|cr)?$", s)
    if m_num:
        tilde, num_s = m_num.groups()
        num_f = float(num_s.replace(",", ""))
        if num_f >= 1e7:
            num_f /= 1e7
        cr_fmt = f"{num_f:,.0f}" if (num_f >= 100 or num_f.is_integer()) else f"{num_f:,.2f}".rstrip("0").rstrip(".")
        return f"{tilde}₹{cr_fmt} Cr"
    return s


def compute_filing_impact(category: str, value_str: str, filing_date: str, mcap_cr: float, now_date: datetime) -> int:
    cat_l = (category or "").lower()
    base = 55
    for k, w in CATEGORY_WEIGHTS.items():
        if k in cat_l:
            base = max(base, w)

    val_boost = 0
    m = re.search(r"([\d,.]+)", str(value_str or ""))
    if m and mcap_cr > 0:
        try:
            val_cr = float(m.group(1).replace(",", ""))
            ratio = val_cr / mcap_cr
            if ratio >= 0.15:
                val_boost = 10
            elif ratio >= 0.05:
                val_boost = 6
            elif val_cr >= 50:
                val_boost = 4
        except ValueError:
            pass

    rec_boost = 0
    try:
        fdt = datetime.strptime(filing_date, "%Y-%m-%d")
        age_days = max(0, (now_date - fdt).days)
        if age_days <= 3:
            rec_boost = 6
        elif age_days <= 10:
            rec_boost = 3
        elif age_days > 45:
            rec_boost = -5
    except ValueError:
        pass

    return max(25, min(99, base + val_boost + rec_boost))


def fetch_nse_corporate_announcements(symbols: List[str]) -> Dict[str, List[Dict[str, str]]]:
    """Fetch official NSE corporate announcements (with direct nsearchives PDF URLs) for each symbol."""
    session = requests.Session()
    session.headers.update(NSE_ANN_HEADERS)
    try:
        session.get("https://www.nseindia.com/companies-listing/corporate-filings-announcements", timeout=15)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[NSE-Filings] Warmup failed: %s", exc)

    results: Dict[str, List[Dict[str, str]]] = {}
    for sym in symbols:
        try:
            resp = session.get(
                "https://www.nseindia.com/api/corporate-announcements",
                params={"index": "equities", "symbol": sym},
                timeout=15,
            )
            if resp.status_code == 200 and resp.text.strip().startswith("["):
                raw = resp.json()
                parsed: List[Dict[str, str]] = []
                for it in raw[:12]:
                    an_dt = str(it.get("an_dt") or "").strip()
                    iso_date = ""
                    for fmt in ("%d-%b-%Y %H:%M:%S", "%d-%b-%Y"):
                        try:
                            iso_date = datetime.strptime(an_dt, fmt).strftime("%Y-%m-%d")
                            break
                        except ValueError:
                            continue
                    pdf_url = str(it.get("attchmntFile") or "").strip()
                    desc = str(it.get("desc") or "Exchange Filing").strip()
                    text = str(it.get("attchmntText") or "").strip()
                    if pdf_url and not pdf_url.startswith("http"):
                        pdf_url = ""
                    parsed.append(
                        {
                            "date": iso_date,
                            "category": desc,
                            "headline": desc if len(desc) >= 12 else (text[:90] or desc),
                            "summary": text[:220],
                            "url": pdf_url,
                        }
                    )
                results[sym] = parsed
        except Exception as exc:  # noqa: BLE001
            logger.debug("[NSE-Filings] Failed for %s: %s", sym, exc)
        time.sleep(0.10)

    matched = sum(1 for v in results.values() if any(x.get("url") for x in v))
    logger.info("[NSE-Filings] Fetched direct NSE PDF announcements for %d/%d stocks", matched, len(symbols))
    return results


def _match_nse_pdf_url(filing: Dict[str, Any], nse_anns: List[Dict[str, str]], fallback_url: str) -> str:
    if not nse_anns:
        return fallback_url
    fdate = filing.get("date") or ""
    headline_words = set(re.findall(r"[a-z]{4,}", f"{filing.get('headline', '')} {filing.get('category', '')}".lower()))

    best_url = ""
    best_score = -1
    for ann in nse_anns:
        if not ann.get("url"):
            continue
        score = 0
        if fdate and ann.get("date") == fdate:
            score += 10
        elif fdate and ann.get("date"):
            try:
                diff = abs((datetime.strptime(fdate, "%Y-%m-%d") - datetime.strptime(ann["date"], "%Y-%m-%d")).days)
                if diff <= 1:
                    score += 6
                elif diff <= 3:
                    score += 3
            except ValueError:
                pass
        ann_words = set(re.findall(r"[a-z]{4,}", f"{ann.get('category', '')} {ann.get('summary', '')}".lower()))
        score += min(5, len(headline_words & ann_words))
        if score > best_score:
            best_score = score
            best_url = ann["url"]

    if best_url and best_score >= 3:
        return best_url
    for ann in nse_anns:
        if ann.get("url"):
            return ann["url"]
    return fallback_url


def _round_series(series: pd.Series, digits: int = 2) -> List[Optional[float]]:
    out: List[Optional[float]] = []
    for v in series:
        if pd.isna(v) or np.isinf(v):
            out.append(None)
        else:
            out.append(round(float(v), digits))
    return out


def fetch_nifty500_close_series(anchor_closes: List[List[Any]]) -> pd.Series:
    """Fetch Nifty 500 (^CRSLDX) 2Y daily closes + live NSE MCP NIFTY 500 quote + seed anchor fallback."""
    series_map: Dict[pd.Timestamp, float] = {}
    for dt_s, px in anchor_closes or []:
        try:
            series_map[pd.Timestamp(dt_s).normalize()] = float(px)
        except Exception:  # noqa: BLE001
            pass

    try:
        raw = yf.download("^CRSLDX", period="2y", interval="1d", auto_adjust=True, progress=False)
        if raw is not None and not raw.empty:
            if isinstance(raw.columns, pd.MultiIndex):
                if "^CRSLDX" in raw.columns.get_level_values(1):
                    raw = raw.xs("^CRSLDX", axis=1, level=1)
                else:
                    raw = raw.droplevel(1, axis=1)
            idx = raw.index
            if isinstance(idx, pd.DatetimeIndex) and idx.tz is not None:
                idx = idx.tz_convert(None)
            raw.index = pd.to_datetime(idx, errors="coerce").normalize()
            closes = pd.to_numeric(raw["Close"], errors="coerce").dropna()
            for dt, val in closes.items():
                if not pd.isna(dt) and float(val) > 0:
                    series_map[dt] = float(val)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[Nifty 500] yfinance ^CRSLDX fetch warning: %s", exc)

    # Overlay live NSE Cash Market MCP quote for NIFTY 500
    try:
        sess = requests.Session()
        idx_data = _mcp_tool_call(sess, "cm_get_index_quote", {"indexName": "NIFTY 500"}, req_id=99)
        if idx_data and idx_data.get("index"):
            idx_obj = idx_data["index"]
            ts = idx_data.get("nseTimestamp") or idx_obj.get("timeVal")
            last_px = idx_obj.get("last")
            dt_live = _parse_nse_date(ts)
            if dt_live is not None and last_px and float(last_px) > 0:
                series_map[dt_live] = float(last_px)
                logger.info("[Nifty 500] Live NSE MCP NIFTY 500=%.2f (%s)", float(last_px), dt_live.strftime("%Y-%m-%d"))
    except Exception as exc:  # noqa: BLE001
        logger.debug("[Nifty 500] Live MCP quote skipped: %s", exc)

    s = pd.Series(series_map).sort_index()
    s = s[~s.index.duplicated(keep="last")]
    return s


def _calc_calendar_return(series: pd.Series, cal_days: int) -> Tuple[Optional[float], str, str]:
    s = series.dropna()
    if len(s) < 5:
        return None, "", ""
    end_dt = s.index[-1]
    target_dt = end_dt - pd.Timedelta(days=cal_days)
    pos = int(s.index.searchsorted(target_dt, side="right")) - 1
    if pos < 0:
        return None, "", ""
    start_dt = s.index[pos]
    start_px = float(s.iloc[pos])
    end_px = float(s.iloc[-1])
    if start_px <= 0:
        return None, "", ""
    ret = ((end_px / start_px) - 1.0) * 100.0
    return round(ret, 2), start_dt.strftime("%Y-%m-%d"), end_dt.strftime("%Y-%m-%d")


def _calc_session_return(series: pd.Series, sessions: int) -> Tuple[Optional[float], str, str]:
    s = series.dropna()
    if len(s) <= sessions:
        return None, "", ""
    start_dt = s.index[-(sessions + 1)]
    end_dt = s.index[-1]
    start_px = float(s.iloc[-(sessions + 1)])
    end_px = float(s.iloc[-1])
    if start_px <= 0:
        return None, "", ""
    ret = ((end_px / start_px) - 1.0) * 100.0
    return round(ret, 2), start_dt.strftime("%Y-%m-%d"), end_dt.strftime("%Y-%m-%d")


def _fmt_pct_signed(val: Optional[float]) -> str:
    if val is None or pd.isna(val):
        return "--"
    if abs(val) >= 999:
        return f"{'+' if val > 0 else ''}{val / 100.0:.1f}x"
    return f"{'+' if val > 0 else ''}{val:.1f}%"


def _fmt_pp_signed(val: Optional[float]) -> str:
    if val is None or pd.isna(val):
        return "--"
    return f"{'+' if val > 0 else ''}{val:.1f} pp"


def _fallback_enrich_from_yfinance(sym: str, entry: Dict[str, Any], nse_anns: List[Dict[str, str]]) -> None:
    """Fallback enrichment for newly discovered Sunday breakout stocks not yet in india_rs_seed.json."""
    if entry.get("financials") and entry["financials"].get("rev_cr") is not None:
        return
    try:
        tk = yf.Ticker(f"{sym}.NS")
        info = tk.info or {}
        if not entry.get("company") or entry["company"] == sym:
            entry["company"] = info.get("longName") or info.get("shortName") or sym
        if not entry.get("industry") or entry["industry"] == "NSE Equities":
            entry["industry"] = info.get("industry") or info.get("sector") or "NSE Equities"
        if not entry.get("mcap_cr") and info.get("marketCap"):
            entry["mcap_cr"] = round(float(info["marketCap"]) / 1e7, 1)
        if entry.get("pe") is None and info.get("trailingPE"):
            entry["pe"] = round(float(info["trailingPE"]), 2)

        q_inc = tk.quarterly_income_stmt
        fin: Dict[str, Any] = {
            "quarter": "Latest Qtr",
            "is_lender": False,
            "rev_cr": None,
            "rev_qoq_pct": None,
            "rev_qoq_str": "--",
            "rev_yoy_pct": None,
            "rev_yoy_str": "--",
            "ebitda_margin_pct": None,
            "ebitda_margin_qoq_pp": None,
            "ebitda_margin_qoq_str": "--",
            "ebitda_margin_yoy_pp": None,
            "ebitda_margin_yoy_str": "--",
            "eps": None,
            "eps_qoq_pct": None,
            "eps_qoq_str": "--",
            "eps_yoy_pct": None,
            "eps_yoy_str": "--",
        }
        if q_inc is not None and not q_inc.empty and q_inc.shape[1] >= 2:
            cols = list(q_inc.columns)
            fin["quarter"] = pd.Timestamp(cols[0]).strftime("%b %Y")
            rev_row = next((r for r in ("Total Revenue", "Operating Revenue") if r in q_inc.index), None)
            ebitda_row = next((r for r in ("EBITDA", "Normalized EBITDA", "Operating Income") if r in q_inc.index), None)
            eps_row = next((r for r in ("Basic EPS", "Diluted EPS") if r in q_inc.index), None)

            if rev_row:
                r0 = float(q_inc.loc[rev_row, cols[0]]) / 1e7 if not pd.isna(q_inc.loc[rev_row, cols[0]]) else None
                r1 = float(q_inc.loc[rev_row, cols[1]]) / 1e7 if len(cols) > 1 and not pd.isna(q_inc.loc[rev_row, cols[1]]) else None
                r4 = float(q_inc.loc[rev_row, cols[4]]) / 1e7 if len(cols) > 4 and not pd.isna(q_inc.loc[rev_row, cols[4]]) else None
                fin["rev_cr"] = round(r0, 1) if r0 is not None else None
                if r0 is not None and r1 and r1 > 0:
                    fin["rev_qoq_pct"] = round(((r0 / r1) - 1.0) * 100.0, 1)
                    fin["rev_qoq_str"] = _fmt_pct_signed(fin["rev_qoq_pct"])
                if r0 is not None and r4 and r4 > 0:
                    fin["rev_yoy_pct"] = round(((r0 / r4) - 1.0) * 100.0, 1)
                    fin["rev_yoy_str"] = _fmt_pct_signed(fin["rev_yoy_pct"])

                if ebitda_row and r0 and r0 > 0:
                    e0 = float(q_inc.loc[ebitda_row, cols[0]]) / 1e7 if not pd.isna(q_inc.loc[ebitda_row, cols[0]]) else None
                    m0 = (e0 / r0) * 100.0 if e0 is not None else None
                    fin["ebitda_margin_pct"] = round(m0, 1) if m0 is not None else None
                    if m0 is not None and len(cols) > 1 and r1 and r1 > 0 and not pd.isna(q_inc.loc[ebitda_row, cols[1]]):
                        m1 = ((float(q_inc.loc[ebitda_row, cols[1]]) / 1e7) / r1) * 100.0
                        fin["ebitda_margin_qoq_pp"] = round(m0 - m1, 1)
                        fin["ebitda_margin_qoq_str"] = _fmt_pp_signed(fin["ebitda_margin_qoq_pp"])
                    if m0 is not None and len(cols) > 4 and r4 and r4 > 0 and not pd.isna(q_inc.loc[ebitda_row, cols[4]]):
                        m4 = ((float(q_inc.loc[ebitda_row, cols[4]]) / 1e7) / r4) * 100.0
                        fin["ebitda_margin_yoy_pp"] = round(m0 - m4, 1)
                        fin["ebitda_margin_yoy_str"] = _fmt_pp_signed(fin["ebitda_margin_yoy_pp"])

            if eps_row:
                ep0 = float(q_inc.loc[eps_row, cols[0]]) if not pd.isna(q_inc.loc[eps_row, cols[0]]) else None
                ep1 = float(q_inc.loc[eps_row, cols[1]]) if len(cols) > 1 and not pd.isna(q_inc.loc[eps_row, cols[1]]) else None
                ep4 = float(q_inc.loc[eps_row, cols[4]]) if len(cols) > 4 and not pd.isna(q_inc.loc[eps_row, cols[4]]) else None
                fin["eps"] = round(ep0, 2) if ep0 is not None else None
                if ep0 is not None and ep1 is not None:
                    if ep1 <= 0 < ep0:
                        fin["eps_qoq_str"] = "Turned Profit"
                    elif ep1 > 0:
                        fin["eps_qoq_pct"] = round(((ep0 / ep1) - 1.0) * 100.0, 1)
                        fin["eps_qoq_str"] = _fmt_pct_signed(fin["eps_qoq_pct"])
                if ep0 is not None and ep4 is not None:
                    if ep4 <= 0 < ep0:
                        fin["eps_yoy_str"] = "Turned Profit"
                    elif ep4 > 0:
                        fin["eps_yoy_pct"] = round(((ep0 / ep4) - 1.0) * 100.0, 1)
                        fin["eps_yoy_str"] = _fmt_pct_signed(fin["eps_yoy_pct"])
        entry["financials"] = fin
    except Exception as exc:  # noqa: BLE001
        logger.debug("[Fallback-Fin] %s skipped: %s", sym, exc)

    if not entry.get("outperformance_reason"):
        ann_text = " ".join(f"{a.get('category', '')} {a.get('summary', '')}" for a in (nse_anns or [])[:3]).lower()
        fin = entry.get("financials") or {}
        if "order" in ann_text or "contract" in ann_text or "loa" in ann_text:
            entry["trigger_category"] = "order"
            entry["trigger_label"] = "Order Win / Book"
            entry["outperformance_reason"] = (nse_anns[0].get("summary") or nse_anns[0].get("headline") or "New order / contract win filing")[:140]
        elif "capacity" in ann_text or "plant" in ann_text or "expansion" in ann_text:
            entry["trigger_category"] = "capacity"
            entry["trigger_label"] = "Capacity Expansion"
            entry["outperformance_reason"] = (nse_anns[0].get("summary") or nse_anns[0].get("headline") or "Capacity expansion / commercial commissioning")[:140]
        elif "Turned Profit" in (fin.get("eps_yoy_str"), fin.get("eps_qoq_str")):
            entry["trigger_category"] = "turnaround"
            entry["trigger_label"] = "Turnaround / Margin"
            entry["outperformance_reason"] = f"Earnings turnaround ({fin.get('quarter', 'Latest Qtr')} EPS ₹{fin.get('eps', '--')}, OPM {fin.get('ebitda_margin_pct', '--')}%)"
        else:
            entry["trigger_category"] = "earnings"
            entry["trigger_label"] = "Earnings / Momentum"
            entry["outperformance_reason"] = (
                f"{fin.get('quarter', 'Latest Qtr')} Rev ₹{fin.get('rev_cr') or '--'} Cr ({fin.get('rev_yoy_str', '--')} YoY), "
                f"OPM {fin.get('ebitda_margin_pct') if fin.get('ebitda_margin_pct') is not None else '--'}%, EPS {fin.get('eps_yoy_str', '--')} YoY"
            )


def build_india_watchlist() -> Dict[str, Any]:
    seed = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    rs_seed = json.loads(RS_SEED_FILE.read_text(encoding="utf-8")) if RS_SEED_FILE.exists() else {"stocks": {}, "nifty500_anchor_closes": []}
    rs_stocks_seed: Dict[str, Dict[str, Any]] = rs_seed.get("stocks") or {}

    now_utc = datetime.now(timezone.utc)
    now_naive = now_utc.replace(tzinfo=None)
    plot_days = 90

    # 1. Collect full NSE candidate metadata keyed by ticker
    meta_map: Dict[str, Dict[str, Any]] = {}
    for wl_key in ("fundamental", "technical", "volume_candidates"):
        for item in seed.get(wl_key, []):
            t = item["ticker"].upper()
            if t not in meta_map:
                meta_map[t] = dict(item)
            else:
                for sc in item.get("scans", []):
                    if sc not in meta_map[t].setdefault("scans", []):
                        meta_map[t]["scans"].append(sc)
                if not meta_map[t].get("filings") and item.get("filings"):
                    meta_map[t]["filings"] = item["filings"]

    # Merge TheWrap Relative Strength enriched universe (206+ stocks with quarterly financials & triggers)
    for sym, rs_item in rs_stocks_seed.items():
        t = sym.upper()
        if t not in meta_map:
            meta_map[t] = {**rs_item, "scans": [rs_item.get("trigger_label") or "Relative Strength"]}
        else:
            existing = meta_map[t]
            for fld in ("company", "industry", "mcap_cr", "pe", "financials", "trigger_category", "trigger_label", "outperformance_reason"):
                if rs_item.get(fld) not in (None, "", "NSE Equities", 0, 0.0):
                    if fld in ("company", "industry") and existing.get(fld) not in (None, "", t, "NSE Equities"):
                        continue
                    existing[fld] = rs_item[fld]
            if rs_item.get("filings"):
                seen_f = {(f.get("date"), f.get("headline")) for f in existing.get("filings") or []}
                merged_f = list(existing.get("filings") or [])
                for f in rs_item["filings"]:
                    if (f.get("date"), f.get("headline")) not in seen_f:
                        merged_f.append(f)
                existing["filings"] = sorted(merged_f, key=lambda x: x.get("date") or "", reverse=True)

    # Merge all NSE stocks from taxonomy_in.json
    if TAXONOMY_IN_FILE.exists():
        try:
            tax_in = json.loads(TAXONOMY_IN_FILE.read_text(encoding="utf-8"))
            for th in tax_in.get("themes", []):
                th_name = th.get("name") or "NSE Equities"
                for sub in th.get("subthemes", []):
                    sub_name = sub.get("name") or th_name
                    for raw_t in sub.get("tickers", []):
                        sym = raw_t[:-3].upper() if raw_t.upper().endswith(".NS") else raw_t.upper()
                        if sym and sym not in meta_map:
                            meta_map[sym] = {
                                "ticker": sym,
                                "company": sym,
                                "industry": sub_name,
                                "mcap_cr": 0.0,
                                "stage": "S2",
                                "rs": 75,
                                "ret_1y": "--",
                                "sales_growth": "--",
                                "profit_growth": "--",
                                "scans": [sub_name],
                                "filings": [],
                            }
        except Exception as exc:  # noqa: BLE001
            logger.warning("[India Watchlist] Could not merge taxonomy_in.json: %s", exc)

    all_symbols = sorted(meta_map.keys())
    logger.info("[India Watchlist] Fetching 5Y OHLCV + NSE Live MCP overlay for %d unique stocks...", len(all_symbols))

    raw_dfs = fetch_batch_nse_ohlcv(all_symbols, period="5y")
    logger.info("[India Watchlist] Fetched OHLCV history for %d/%d stocks", len(raw_dfs), len(all_symbols))

    # Fetch Nifty 500 benchmark series for synchronized 7D, 30D, and 200D Relative Strength comparison
    nifty500_closes = fetch_nifty500_close_series(rs_seed.get("nifty500_anchor_closes") or [])
    n500_7d, n7_start, n7_end = _calc_calendar_return(nifty500_closes, 7)
    n500_30d, n30_start, n30_end = _calc_calendar_return(nifty500_closes, 30)
    n500_200d, n200_start, n200_end = _calc_session_return(nifty500_closes, 200)
    n500_last = round(float(nifty500_closes.iloc[-1]), 2) if not nifty500_closes.empty else 0.0
    logger.info(
        "[Nifty 500] Close=%.2f | 7D (%s→%s)=%s%% | 30D (%s→%s)=%s%% | 200D (%s→%s)=%s%%",
        n500_last,
        n7_start, n7_end, n500_7d,
        n30_start, n30_end, n500_30d,
        n200_start, n200_end, n500_200d,
    )

    # Prefetch NSE daily deliverable CSVs ONCE for all dates in the last `plot_days`
    all_plot_dates = sorted({dt for df in raw_dfs.values() for dt in df.index[-plot_days:]})
    delivery_by_date = prefetch_delivery_dates(all_plot_dates)
    logger.info("[India Watchlist] Loaded NSE deliverable archive for %d trading dates", len(delivery_by_date))

    # Compute indicators + HVE/HV52W (6D) + 7D/30D/200D returns for all fetched stocks
    ta_cache: Dict[str, Dict[str, Any]] = {}
    rs_metrics_map: Dict[str, Dict[str, Any]] = {}

    for sym, df in raw_dfs.items():
        df_deliv = apply_delivery_map(df, sym, delivery_by_date)
        df_ind, summary = compute_indicators(df_deliv, fib_days=plot_days)
        sub = df_ind.tail(plot_days)
        chart = {
            "dates": [dt.strftime("%Y-%m-%d") for dt in sub.index],
            "o": _round_series(sub["Open"], 2),
            "h": _round_series(sub["High"], 2),
            "l": _round_series(sub["Low"], 2),
            "c": _round_series(sub["Close"], 2),
            "v": [int(v) if not pd.isna(v) else 0 for v in sub["Volume"]],
            "dv": [int(v) if not pd.isna(v) else 0 for v in sub["DeliveredVolume"]],
            "dp": _round_series(sub["DeliveryPct"], 1),
            "ema8": _round_series(sub["EMA_8"], 2),
            "ema21": _round_series(sub["EMA_21"], 2),
            "sma10": _round_series(sub["SMA_10"], 2),
            "sma50": _round_series(sub["SMA_50"], 2),
            "sma200": _round_series(sub["SMA_200"], 2),
            "vol20": _round_series(sub["Vol_SMA_20"], 0),
            "deliv20": _round_series(sub["Deliv_SMA_20"], 0),
        }
        ta_cache[sym] = {"summary": summary, "chart": chart}

        # Synchronized 7D (calendar), 30D (calendar), 200D (trading sessions) returns vs Nifty 500
        r7, _, _ = _calc_calendar_return(df["Close"], 7)
        r30, _, _ = _calc_calendar_return(df["Close"], 30)
        r200, _, _ = _calc_session_return(df["Close"], 200)
        a7 = round(r7 - n500_7d, 2) if (r7 is not None and n500_7d is not None) else None
        a30 = round(r30 - n500_30d, 2) if (r30 is not None and n500_30d is not None) else None
        a200 = round(r200 - n500_200d, 2) if (r200 is not None and n500_200d is not None) else None
        rs_metrics_map[sym] = {
            "ret_7d": r7,
            "alpha_7d": a7,
            "qual_weekly": bool(a7 is not None and a7 > 5.0),
            "ret_30d": r30,
            "alpha_30d": a30,
            "qual_monthly": bool(a30 is not None and a30 > 5.0),
            "ret_200d": r200,
            "alpha_200d": a200,
            "qual_ytd": bool(a200 is not None and a200 > 5.0),
        }

    # Build HVE / HV52W (Last 6D) watchlist
    hve_entries: List[Dict[str, Any]] = []
    for sym, ta in ta_cache.items():
        s = ta["summary"]
        entry = dict(meta_map[sym])
        is_explicit_52w = any("52W Volume High" in sc for sc in entry.get("scans", []))
        if s["is_hve_6d"] or s["is_hv52w_6d"] or is_explicit_52w:
            vol_tags: List[str] = []
            if s["is_hve_6d"]:
                vol_tags.append("HVE (2Y+ High Vol · 6D)")
            elif s["is_hv52w_6d"] or is_explicit_52w:
                vol_tags.append("HV52W (52W High Vol · 6D)")
            if s.get("peak_vol_ratio_20d"):
                vol_tags.append(f"Peak {s['peak_vol_ratio_20d']:.1f}x 20D Avg ({s['peak_vol_6d_date']})")
            entry["scans"] = vol_tags + [sc for sc in entry.get("scans", []) if "Volume High" not in sc][:2]
            hve_entries.append(entry)

    hve_entries.sort(
        key=lambda e: (
            1 if ta_cache[e["ticker"]]["summary"]["is_hve_6d"] else 0,
            1 if ta_cache[e["ticker"]]["summary"]["is_hv52w_6d"] else 0,
            ta_cache[e["ticker"]]["summary"].get("peak_vol_ratio_20d") or 0.0,
            int(e.get("rs") or 0),
        ),
        reverse=True,
    )
    hve_entries = hve_entries[:30]

    fund_candidates = [e for e in seed.get("fundamental", []) if e["ticker"] in ta_cache][:30]
    tech_candidates = [e for e in seed.get("technical", []) if e["ticker"] in ta_cache][:30]

    # =========================================================================
    # Build Relative Strength Watchlist (3 Sections, Priority: Yearly > Monthly > Weekly)
    # =========================================================================
    all_qual_ytd = sorted(
        [sym for sym, m in rs_metrics_map.items() if m["qual_ytd"]],
        key=lambda sym: rs_metrics_map[sym]["ret_200d"] or -999.0,
        reverse=True,
    )
    all_qual_monthly = sorted(
        [sym for sym, m in rs_metrics_map.items() if m["qual_monthly"]],
        key=lambda sym: rs_metrics_map[sym]["ret_30d"] or -999.0,
        reverse=True,
    )
    all_qual_weekly = sorted(
        [sym for sym, m in rs_metrics_map.items() if m["qual_weekly"]],
        key=lambda sym: rs_metrics_map[sym]["ret_7d"] or -999.0,
        reverse=True,
    )

    # Priority 1: Year Till Date (Last 200 Days) -> Top 20
    ytd_syms = all_qual_ytd[:20]
    assigned_rs_syms = set(ytd_syms)

    # Priority 2: Monthly (Last 30 Days) -> Top 20 excluding stocks already in YTD
    monthly_syms = [s for s in all_qual_monthly if s not in assigned_rs_syms][:20]
    assigned_rs_syms.update(monthly_syms)

    # Priority 3: Weekly (Last 7 Days) -> Top 20 excluding stocks already in YTD or Monthly
    weekly_syms = [s for s in all_qual_weekly if s not in assigned_rs_syms][:20]
    assigned_rs_syms.update(weekly_syms)

    # Fetch direct official NSE announcement PDF links ONLY for stocks appearing in final 4 watchlists
    final_symbols = sorted(
        {e["ticker"] for e in fund_candidates + tech_candidates + hve_entries if e["ticker"] in ta_cache}
        | assigned_rs_syms
    )
    nse_anns_map = fetch_nse_corporate_announcements(final_symbols)

    def format_watchlist(
        entries: List[Dict[str, Any]],
        rs_section_meta: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for rank_idx, entry in enumerate(entries, start=1):
            sym = entry["ticker"]
            ta = ta_cache.get(sym)
            if not ta:
                continue

            nse_anns = nse_anns_map.get(sym, [])
            if rs_section_meta is not None or not entry.get("mcap_cr"):
                _fallback_enrich_from_yfinance(sym, entry, nse_anns)

            mcap = float(entry.get("mcap_cr") or 0.0)
            nse_quote_url = f"https://www.nseindia.com/get-quotes/equity?symbol={quote(sym)}"

            raw_filings = entry.get("filings") or []
            if not raw_filings and nse_anns:
                raw_filings = [
                    {
                        "date": a["date"],
                        "category": a["category"],
                        "value_cr": None,
                        "headline": a["headline"],
                        "summary": a["summary"],
                        "url": a["url"] or nse_quote_url,
                    }
                    for a in nse_anns[:3]
                ]

            filings_enriched = []
            for f in raw_filings[:5]:
                norm_val = _normalize_filing_value_label(f.get("value_cr"))
                impact = compute_filing_impact(
                    f.get("category", ""),
                    norm_val or "",
                    f.get("date", ""),
                    mcap,
                    now_naive,
                )
                filing_url = f.get("url") or _match_nse_pdf_url(f, nse_anns, nse_quote_url)
                filings_enriched.append({**f, "value_cr": norm_val, "impact": impact, "url": filing_url})

            top_filing = filings_enriched[0] if filings_enriched else None
            tv_sym = "NSE:" + sym.replace("&", "_").replace("-", "_")

            rec_out: Dict[str, Any] = {
                "ticker": sym,
                "tv_symbol": tv_sym,
                "company": entry.get("company") or sym,
                "industry": entry.get("industry") or "NSE Equities",
                "mcap_cr": round(mcap, 1),
                "pe": entry.get("pe"),
                "stage": entry.get("stage") or "S2",
                "rs": int(entry.get("rs") or 0),
                "ret_1y": entry.get("ret_1y") or "--",
                "sales_growth": entry.get("sales_growth") or "--",
                "profit_growth": entry.get("profit_growth") or "--",
                "scans": list(entry.get("scans") or []),
                "nse_url": nse_quote_url,
                "thewrap_url": entry.get("url") or entry.get("link") or f"https://thewrap.in/india-data/company/{sym}",
                "latest_filing": top_filing,
                "filings": filings_enriched,
                "ta": ta["summary"],
                "chart": ta["chart"],
            }

            if rs_section_meta is not None:
                rm = rs_metrics_map[sym]
                sec_id = rs_section_meta["id"]
                if sec_id == "ytd":
                    period_ret = rm["ret_200d"]
                    bench_ret = n500_200d
                    alpha_ret = rm["alpha_200d"]
                elif sec_id == "monthly":
                    period_ret = rm["ret_30d"]
                    bench_ret = n500_30d
                    alpha_ret = rm["alpha_30d"]
                else:
                    period_ret = rm["ret_7d"]
                    bench_ret = n500_7d
                    alpha_ret = rm["alpha_7d"]

                # Multi-horizon qualification tags following Yearly > Monthly > Weekly priority
                also_qualified: List[str] = []
                qualified_horizons: List[str] = []
                if rm["qual_ytd"]:
                    qualified_horizons.append("YTD (200D)")
                if rm["qual_monthly"]:
                    qualified_horizons.append("Monthly (30D)")
                if rm["qual_weekly"]:
                    qualified_horizons.append("Weekly (7D)")

                if sec_id == "ytd":
                    if rm["qual_monthly"] and rm["qual_weekly"]:
                        also_qualified.append("Also Qualified: Weekly & Monthly")
                    elif rm["qual_monthly"]:
                        also_qualified.append("Also Qualified: Monthly (30D)")
                    elif rm["qual_weekly"]:
                        also_qualified.append("Also Qualified: Weekly (7D)")
                elif sec_id == "monthly":
                    if rm["qual_weekly"]:
                        also_qualified.append("Also Qualified: Weekly (7D)")
                    if rm["qual_ytd"]:
                        also_qualified.append("200D > Nifty 500 +5%")
                elif sec_id == "weekly":
                    if rm["qual_ytd"]:
                        also_qualified.append("200D > Nifty 500 +5%")

                fin_clean = dict(entry.get("financials") or {})
                if fin_clean.get("rev_cr") is not None and float(fin_clean["rev_cr"]) > 500000:
                    fin_clean["rev_cr"] = round(float(fin_clean["rev_cr"]) / 1e7, 1)
                if fin_clean.get("eps") is not None and abs(float(fin_clean["eps"])) > 5000:
                    fin_clean["eps"] = round(float(fin_clean["eps"]) / 1e7, 2)
                reason_clean = re.sub(
                    r"₹\s*([\d,]{7,}(?:\.\d+)?)\s*Cr",
                    lambda m: f"₹{(float(m.group(1).replace(',', '')) / 1e7):,.0f} Cr",
                    str(entry.get("outperformance_reason") or ""),
                )

                rec_out.update(
                    {
                        "rs_rank_in_section": rank_idx,
                        "rs_section": sec_id,
                        "rs_section_label": rs_section_meta["short_label"],
                        "period_return_pct": period_ret,
                        "benchmark_return_pct": bench_ret,
                        "alpha_vs_nifty500_pct": alpha_ret,
                        "ret_7d_pct": rm["ret_7d"],
                        "alpha_7d_pct": rm["alpha_7d"],
                        "ret_30d_pct": rm["ret_30d"],
                        "alpha_30d_pct": rm["alpha_30d"],
                        "ret_200d_pct": rm["ret_200d"],
                        "alpha_200d_pct": rm["alpha_200d"],
                        "qual_weekly": rm["qual_weekly"],
                        "qual_monthly": rm["qual_monthly"],
                        "qual_ytd": rm["qual_ytd"],
                        "qualified_horizons": qualified_horizons,
                        "also_qualified_tags": also_qualified,
                        "trigger_category": entry.get("trigger_category") or "earnings",
                        "trigger_label": entry.get("trigger_label") or "Earnings / Growth",
                        "outperformance_reason": reason_clean,
                        "financials": fin_clean,
                    }
                )
            out.append(rec_out)
        return out

    fund_list = format_watchlist(fund_candidates)
    tech_list = format_watchlist(tech_candidates)
    hve_list = format_watchlist(hve_entries)

    ytd_items = format_watchlist(
        [dict(meta_map[s]) for s in ytd_syms],
        {"id": "ytd", "short_label": "YTD · 200D"},
    )
    monthly_items = format_watchlist(
        [dict(meta_map[s]) for s in monthly_syms],
        {"id": "monthly", "short_label": "Monthly · 30D"},
    )
    weekly_items = format_watchlist(
        [dict(meta_map[s]) for s in weekly_syms],
        {"id": "weekly", "short_label": "Weekly · 7D"},
    )

    all_rs_items = weekly_items + monthly_items + ytd_items

    # Precompute Trigger Summary & KPIs for the Attached High-Return / RS Dashboard Header
    trigger_buckets = [
        ("order", "Order Win / Book"),
        ("capacity", "Capacity Expansion"),
        ("turnaround", "Turnaround / Margin"),
        ("earnings", "Earnings / Growth"),
        ("strategic", "Strategic / Filing"),
    ]
    trigger_chart = []
    for t_key, t_lbl in trigger_buckets:
        grp = [it for it in all_rs_items if it.get("trigger_category") == t_key]
        if not grp:
            continue
        rets = [float(it["period_return_pct"]) for it in grp if it.get("period_return_pct") is not None]
        alphas = [float(it["alpha_vs_nifty500_pct"]) for it in grp if it.get("alpha_vs_nifty500_pct") is not None]
        trigger_chart.append(
            {
                "key": t_key,
                "label": t_lbl,
                "count": len(grp),
                "median_return_pct": round(statistics.median(rets), 1) if rets else 0.0,
                "median_alpha_pct": round(statistics.median(alphas), 1) if alphas else 0.0,
            }
        )
    trigger_chart.sort(key=lambda x: x["count"], reverse=True)

    ytd_rets = [float(it["ret_200d_pct"]) for it in ytd_items if it.get("ret_200d_pct") is not None]
    all_alphas = [float(it["alpha_vs_nifty500_pct"]) for it in all_rs_items if it.get("alpha_vs_nifty500_pct") is not None]
    valid_pes = [float(it["pe"]) for it in all_rs_items if it.get("pe") is not None and 0 < float(it["pe"]) < 250]
    profit_growers = sum(
        1
        for it in all_rs_items
        if (it.get("financials", {}).get("eps_yoy_pct") or 0) > 0
        or it.get("financials", {}).get("eps_yoy_str") == "Turned Profit"
        or it.get("financials", {}).get("eps_qoq_str") == "Turned Profit"
    )
    multi_horizon_overlap = sum(
        1 for it in all_rs_items if len(it.get("also_qualified_tags") or []) > 0
    )

    top_trig = trigger_chart[0] if trigger_chart else {"label": "Order Win / Book", "count": 0, "median_return_pct": 0}
    highest_ret_trig = max(trigger_chart, key=lambda x: x["median_return_pct"]) if trigger_chart else top_trig

    rs_summary = {
        "auto_refresh_schedule": "Every Sunday (11:30 IST / 10:00 Asia/Dubai)",
        "priority_rule": "Yearly (200D) > Monthly (30D) > Weekly (7D)",
        "min_outperformance_pct": 5.0,
        "nifty500": {
            "close": n500_last,
            "ret_7d": n500_7d,
            "window_7d": f"{n7_start} → {n7_end}",
            "ret_30d": n500_30d,
            "window_30d": f"{n30_start} → {n30_end}",
            "ret_200d": n500_200d,
            "window_200d": f"{n200_start} → {n200_end}",
        },
        "kpis": {
            "shortlisted_total": len(all_rs_items),
            "universe_beating_200d": len(all_qual_ytd),
            "universe_beating_30d": len(all_qual_monthly),
            "universe_beating_7d": len(all_qual_weekly),
            "ytd_median_return_pct": round(statistics.median(ytd_rets), 1) if ytd_rets else 0.0,
            "all_median_alpha_pct": round(statistics.median(all_alphas), 1) if all_alphas else 0.0,
            "median_pe": round(statistics.median(valid_pes), 1) if valid_pes else None,
            "profit_growth_or_turnaround_count": profit_growers,
            "multi_horizon_count": multi_horizon_overlap,
        },
        "trigger_chart": trigger_chart,
        "insights": [
            f"Nifty 500 benchmark returns: 7D {_fmt_pct_signed(n500_7d)}, 30D {_fmt_pct_signed(n500_30d)}, and 200D {_fmt_pct_signed(n500_200d)} (Close {n500_last:,.2f})",
            f"Priority deduplication (Yearly 200D > Monthly 30D > Weekly 7D): 60 unique stocks shortlisted with {multi_horizon_overlap} qualifying across multiple horizons",
            f"{top_trig['label']} led trigger frequency ({top_trig['count']} of {len(all_rs_items)} stocks, median section return +{top_trig['median_return_pct']:.1f}%)",
            f"{highest_ret_trig['label']} delivered the highest median section return (+{highest_ret_trig['median_return_pct']:.1f}%)",
            f"{profit_growers} of {len(all_rs_items)} outperformers posted positive YoY EPS growth or a quarterly loss-to-profit turnaround",
            f"YTD (200D) Top 20 posted a median return of +{round(statistics.median(ytd_rets), 1) if ytd_rets else 0.0}% vs Nifty 500 {_fmt_pct_signed(n500_200d)}",
        ],
        "sections": [
            {
                "id": "weekly",
                "name": "Weekly Outperformers (Last 7 Days)",
                "short_label": "Weekly · 7D",
                "horizon_days": 7,
                "window": f"{n7_start} → {n7_end}",
                "benchmark_return_pct": n500_7d,
                "threshold_return_pct": round((n500_7d or 0.0) + 5.0, 2),
                "total_qualified_in_universe": len(all_qual_weekly),
                "color": "#38bdf8",
                "count": len(weekly_items),
                "items": weekly_items,
            },
            {
                "id": "monthly",
                "name": "Monthly Outperformers (Last 30 Days)",
                "short_label": "Monthly · 30D",
                "horizon_days": 30,
                "window": f"{n30_start} → {n30_end}",
                "benchmark_return_pct": n500_30d,
                "threshold_return_pct": round((n500_30d or 0.0) + 5.0, 2),
                "total_qualified_in_universe": len(all_qual_monthly),
                "color": "#10b981",
                "count": len(monthly_items),
                "items": monthly_items,
            },
            {
                "id": "ytd",
                "name": "Year Till Date Outperformers (Last 200 Days)",
                "short_label": "Year Till Date · 200D",
                "horizon_days": 200,
                "window": f"{n200_start} → {n200_end}",
                "benchmark_return_pct": n500_200d,
                "threshold_return_pct": round((n500_200d or 0.0) + 5.0, 2),
                "total_qualified_in_universe": len(all_qual_ytd),
                "color": "#a855f7",
                "count": len(ytd_items),
                "items": ytd_items,
            },
        ],
    }

    dataset = {
        "meta": {
            "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "display_time": now_utc.strftime("%d %b %Y %H:%M UTC"),
            "fundamental_count": len(fund_list),
            "technical_count": len(tech_list),
            "hve_count": len(hve_list),
            "rs_count": len(all_rs_items),
            "unique_stocks": len(final_symbols),
            "source": "TheWrap MCP + NSE Bhavcopy/Live MCP + NSE Deliverable Archives + Official NSE Corporate Filings",
        },
        "watchlists": [
            {
                "id": "fundamental",
                "name": "Fundamental Watchlist",
                "subtitle": "Top 30 by RS · Smart Money + Breakout · Quality at a Fair Price · Turnaround Breaking Out",
                "color": "#10b981",
                "count": len(fund_list),
                "items": fund_list,
            },
            {
                "id": "technical",
                "name": "Technical Watchlist",
                "subtitle": "Top 30 by RS · New Stage 2 · Early Entry Inside a Base · Pullback to 40W Avg (Stage 2)",
                "color": "#38bdf8",
                "count": len(tech_list),
                "items": tech_list,
            },
            {
                "id": "hve-hv52w",
                "name": "HVE / HV52W (6D)",
                "subtitle": "Highest Volume Ever (2Y+) or Highest Volume in 52 Weeks within the last 6 trading sessions",
                "color": "#f59e0b",
                "count": len(hve_list),
                "items": hve_list,
            },
            {
                "id": "relative-strength",
                "name": "Relative Strength",
                "subtitle": "Weekly (7D), Monthly (30D) & Year Till Date (200D) >5% vs Nifty 500 · Top 20 Each · Priority: Yearly > Monthly > Weekly · Auto-Refreshed Sundays",
                "color": "#a855f7",
                "count": len(all_rs_items),
                "rs_summary": rs_summary,
                "items": all_rs_items,
            },
        ],
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(dataset, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUTPUT_FILE.stat().st_size / 1024.0
    logger.info(
        "[India Watchlist] Wrote %s (%.1f KB) | Fund=%d | Tech=%d | HVE=%d | RS=%d (W=%d, M=%d, YTD=%d)",
        OUTPUT_FILE,
        size_kb,
        len(fund_list),
        len(tech_list),
        len(hve_list),
        len(all_rs_items),
        len(weekly_items),
        len(monthly_items),
        len(ytd_items),
    )
    return dataset


if __name__ == "__main__":
    build_india_watchlist()
