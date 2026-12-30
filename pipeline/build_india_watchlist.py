"""
Build `public/data/india_watchlist.json` for the India Watchlist tab (self-contained for GitHub Actions):
  1. Fundamental Watchlist (Top 30 by RS: Smart Money + Breakout, Quality at a Fair Price, Turnaround Breaking Out)
  2. Technical Watchlist (Top 30 by RS: New Stage 2, Early Entry Inside a Base, Pullback to 40W Avg in Stage 2)
  3. HVE / HV52W (Last 6D) Watchlist (Up to 30 stocks printing Highest Volume Ever (2Y+) or Highest Volume in 52 Weeks in the last 6 sessions)

Enriches every stock with:
  - Official NSE Bhavcopy MCP (24M history for true HVE/HV52W + 200 SMA) & NSE Live Cash Market MCP
  - Official NSE Daily Deliverable Archives (Delivered Volume & Delivery %)
  - Official NSE Corporate Announcement direct PDF links (nsearchives.nseindia.in) + Impact Score (1-99)
"""

from __future__ import annotations

import json
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import numpy as np
import pandas as pd
import requests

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


def compute_filing_impact(category: str, value_str: str, filing_date: str, mcap_cr: float, now_date: datetime) -> int:
    cat_l = (category or "").lower()
    base = 55
    for k, w in CATEGORY_WEIGHTS.items():
        if k in cat_l:
            base = max(base, w)

    val_boost = 0
    m = re.search(r"([\d,.]+)", value_str or "")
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


def parse_filings_markdown(md_path: Path) -> Tuple[Dict[str, List[Dict[str, Any]]], Dict[str, Dict[str, str]]]:
    """Parse TheWrap filings_search markdown table into {TICKER: [filings]} and {TICKER: {company, industry}}."""
    filings_by_ticker: Dict[str, List[Dict[str, Any]]] = {}
    meta_by_ticker: Dict[str, Dict[str, str]] = {}

    if not md_path.exists():
        return filings_by_ticker, meta_by_ticker

    for line in md_path.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|") or line.startswith("| ---") or line.startswith("| Date"):
            continue
        parts = [p.strip() for p in line.strip().strip("|").split("|")]
        if len(parts) < 7:
            continue
        fdate, company_raw, industry, category, val_cr, headline, summary = parts[:7]
        m = re.search(r"\(([A-Z0-9&_-]+)\)\s*$", company_raw)
        if not m:
            continue
        ticker = m.group(1).upper()
        company_name = re.sub(r"\s*\([A-Z0-9&_-]+\)\s*$", "", company_raw).strip()

        if ticker not in meta_by_ticker:
            meta_by_ticker[ticker] = {"company": company_name, "industry": industry}

        filings_by_ticker.setdefault(ticker, []).append(
            {
                "date": fdate,
                "category": category,
                "value_cr": None if val_cr in ("", "—", "-") else val_cr,
                "headline": headline,
                "summary": "" if summary in ("—", "-") else summary,
            }
        )
    return filings_by_ticker, meta_by_ticker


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
        time.sleep(0.12)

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


def _fetch_history_safe(symbol: str) -> Tuple[str, Optional[pd.DataFrame]]:
    try:
        return symbol, fetch_nse_history_mcp(symbol, months=24)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[NSE-TA] History failed for %s: %s", symbol, exc)
        return symbol, None


def build_india_watchlist() -> Dict[str, Any]:
    seed = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    now_utc = datetime.now(timezone.utc)
    now_naive = now_utc.replace(tzinfo=None)
    plot_days = 90

    # Collect all candidate metadata keyed by ticker
    meta_map: Dict[str, Dict[str, Any]] = {}
    for wl_key in ("fundamental", "technical", "volume_candidates"):
        for item in seed.get(wl_key, []):
            t = item["ticker"]
            if t not in meta_map:
                meta_map[t] = dict(item)
            else:
                for sc in item.get("scans", []):
                    if sc not in meta_map[t].setdefault("scans", []):
                        meta_map[t]["scans"].append(sc)
                if not meta_map[t].get("filings") and item.get("filings"):
                    meta_map[t]["filings"] = item["filings"]

    # Also include all NSE stocks from taxonomy_in.json so HVE / HV52W (6D) discovers volume breakouts across the full India universe on every refresh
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

    # Prefetch NSE daily deliverable CSVs ONCE for all dates in the last `plot_days`
    all_plot_dates = sorted({dt for df in raw_dfs.values() for dt in df.index[-plot_days:]})
    delivery_by_date = prefetch_delivery_dates(all_plot_dates)
    logger.info("[India Watchlist] Loaded NSE deliverable archive for %d trading dates", len(delivery_by_date))

    # Compute indicators + HVE/HV52W (6D) for all fetched stocks
    ta_cache: Dict[str, Dict[str, Any]] = {}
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

    # Build HVE / HV52W (Last 6D) watchlist automatically from ALL scanned stocks!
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

    # Sort HVE first, then HV52W, then Peak Vol / 20D Avg ratio, then RS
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

    # Fetch direct official NSE announcement PDF links ONLY for stocks appearing in final 3 watchlists
    final_symbols = sorted(
        {e["ticker"] for e in fund_candidates + tech_candidates + hve_entries if e["ticker"] in ta_cache}
    )
    nse_anns_map = fetch_nse_corporate_announcements(final_symbols)

    def format_watchlist(entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for entry in entries:
            sym = entry["ticker"]
            ta = ta_cache.get(sym)
            if not ta:
                continue

            mcap = float(entry.get("mcap_cr") or 0.0)
            nse_quote_url = f"https://www.nseindia.com/get-quotes/equity?symbol={quote(sym)}"
            nse_anns = nse_anns_map.get(sym, [])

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
                impact = compute_filing_impact(
                    f.get("category", ""),
                    f.get("value_cr") or "",
                    f.get("date", ""),
                    mcap,
                    now_naive,
                )
                filing_url = f.get("url") or _match_nse_pdf_url(f, nse_anns, nse_quote_url)
                filings_enriched.append({**f, "impact": impact, "url": filing_url})

            top_filing = filings_enriched[0] if filings_enriched else None
            tv_sym = "NSE:" + sym.replace("&", "_").replace("-", "_")

            out.append(
                {
                    "ticker": sym,
                    "tv_symbol": tv_sym,
                    "company": entry.get("company") or sym,
                    "industry": entry.get("industry") or "NSE Equities",
                    "mcap_cr": round(mcap, 1),
                    "stage": entry.get("stage") or "S2",
                    "rs": int(entry.get("rs") or 0),
                    "ret_1y": entry.get("ret_1y") or "--",
                    "sales_growth": entry.get("sales_growth") or "--",
                    "profit_growth": entry.get("profit_growth") or "--",
                    "scans": entry.get("scans") or [],
                    "nse_url": nse_quote_url,
                    "latest_filing": top_filing,
                    "filings": filings_enriched,
                    "ta": ta["summary"],
                    "chart": ta["chart"],
                }
            )
        return out

    fund_list = format_watchlist(fund_candidates)
    tech_list = format_watchlist(tech_candidates)
    hve_list = format_watchlist(hve_entries)

    dataset = {
        "meta": {
            "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "display_time": now_utc.strftime("%d %b %Y %H:%M UTC"),
            "fundamental_count": len(fund_list),
            "technical_count": len(tech_list),
            "hve_count": len(hve_list),
            "unique_stocks": len(final_symbols),
            "source": "NSE Bhavcopy/Live MCP + NSE Deliverable Archives + Official NSE Corporate Filings",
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
        ],
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(dataset, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUTPUT_FILE.stat().st_size / 1024.0
    logger.info(
        "[India Watchlist] Wrote %s (%.1f KB) | Fundamental=%d | Technical=%d | HVE/HV52W(6D)=%d",
        OUTPUT_FILE,
        size_kb,
        len(fund_list),
        len(tech_list),
        len(hve_list),
    )
    return dataset


if __name__ == "__main__":
    build_india_watchlist()
