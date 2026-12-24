"""Finviz Elite Watchlist ETL: fetches configured Finviz screeners, Pre-Market % change, and last-48h news."""

from __future__ import annotations

import csv
import html
import io
import json
import logging
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import requests
import yfinance as yf

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("finviz_watchlist")

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
SCREENERS_FILE = PIPELINE_DIR / "finviz_screeners.json"
TAXONOMY_US_FILE = PIPELINE_DIR / "taxonomy_us.json"
OUTPUT_FILE = ROOT_DIR / "public" / "data" / "us_watchlist.json"

FINVIZ_EXPORT_URL = "https://elite.finviz.com/export.ashx"
FINVIZ_NEWS_URL = "https://elite.finviz.com/news_export.ashx"
# Custom Finviz Elite column IDs:
# 1=Ticker, 2=Company, 3=Sector, 4=Industry, 6=Market Cap, 50=Vol(Week), 51=Vol(Month),
# 61=Gap, 64=Rel Volume, 65=Price, 66=Change, 67=Volume, 85=After-Hours Close, 86=After-Hours Change, 88=Prev Close
FINVIZ_CUSTOM_COLS = "1,2,3,4,6,50,51,61,64,65,66,67,85,86,88"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

CATALYST_RULES: List[Tuple[str, str, int]] = [
    ("FDA", r"\b(fda|phase\s*[123]|clinical\s*trial|nda|bla|pdufa|drug\s*approval|breakthrough\s*therapy|comp360)\b", 24),
    ("M&A", r"\b(acquir\w*|acquisition|merger|buyout|takeover|strategic\s*alternatives|acquire)\b", 24),
    ("CONTRACT", r"\b(contract|awarded|deal\s*worth|multi-year|lease|order\s*win|backlog|dod|pentagon|agreement)\b", 20),
    ("PARTNERSHIP", r"\b(partner\w*|collaborat\w*|alliance|joint\s*venture|teaming|integrat\w*)\b", 18),
    ("EARNINGS", r"\b(earnings|eps|revenue|q[1-4]\s*20\d\d|beats?\s*estimates|quarterly\s*results|results)\b", 22),
    ("GUIDANCE", r"\b(guidance|raises?\s*outlook|raises?\s*forecast|full-year|outlook)\b", 20),
    ("UPGRADE", r"\b(upgrad\w*|price\s*target|overweight|outperform|buy\s*rating|initiates?\s*coverage)\b", 14),
    ("OFFERING", r"\b(offering|secondary|dilut\w*|convertible\s*notes|shelf\s*registration|atm\s*offering)\b", 16),
    ("AI / CLOUD", r"\b(ai\b|artificial\s*intelligence|data\s*center|gpu|hyperscaler|quantum|nuclear)\b", 12),
]


def load_finviz_token() -> str:
    """Load FINVIZ_API_TOKEN from environment or .env in repo/parent directory."""
    token = os.environ.get("FINVIZ_API_TOKEN", "").strip()
    if token:
        return token

    candidates = [
        ROOT_DIR / ".env",
        ROOT_DIR.parent / ".env",
    ]
    for env_path in candidates:
        if env_path.exists():
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                if k.strip() == "FINVIZ_API_TOKEN":
                    cleaned = v.strip().strip('"').strip("'")
                    if cleaned:
                        return cleaned
    raise RuntimeError("FINVIZ_API_TOKEN not found in environment or .env file.")


def _parse_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    s = str(val).strip().replace("%", "").replace(",", "").replace("$", "")
    if not s or s == "-":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_csv(text: str) -> List[Dict[str, str]]:
    cleaned = text.lstrip("\ufeff").strip()
    if not cleaned or cleaned.lower().startswith("<!doctype") or cleaned.lower().startswith("<html"):
        return []
    rows = list(csv.reader(io.StringIO(cleaned)))
    if len(rows) < 2:
        return []
    headers = rows[0]
    out: List[Dict[str, str]] = []
    for r in rows[1:]:
        if not any(c.strip() for c in r):
            continue
        padded = r + [""] * max(0, len(headers) - len(r))
        out.append(dict(zip(headers, padded[: len(headers)])))
    return out


def _extract_screener_params(cfg: Dict[str, Any]) -> Dict[str, str]:
    """Extract Finviz screener query parameters (f, s, o, t) from a Finviz URL or direct keys."""
    params: Dict[str, str] = {}
    url = cfg.get("url", "").strip()
    if url:
        parsed = urlparse(url)
        qs = parse_qs(parsed.query)
        for key in ("f", "s", "o", "t", "ft"):
            if key in qs and qs[key]:
                params[key] = qs[key][0]
    for key in ("f", "s", "o", "t", "ft"):
        if cfg.get(key):
            params[key] = str(cfg[key])
    return params


def load_us_theme_map() -> Dict[str, str]:
    """Map US tickers to their Sub-Theme name from taxonomy_us.json."""
    mapping: Dict[str, str] = {}
    if not TAXONOMY_US_FILE.exists():
        return mapping
    data = json.loads(TAXONOMY_US_FILE.read_text(encoding="utf-8"))
    for theme in data.get("themes", []):
        for sub in theme.get("subthemes", []):
            for t in sub.get("tickers", []):
                mapping[t.upper()] = sub["name"]
    return mapping


def fetch_screener_rows(
    session: requests.Session,
    screener_cfg: Dict[str, Any],
    token: str,
    max_rows: int = 25,
) -> List[Dict[str, str]]:
    """Fetch rows from Finviz Elite export.ashx for one screener (supports single 'url' or multi-'urls' merged)."""
    urls = screener_cfg.get("urls")
    if isinstance(urls, list) and urls:
        merged: List[Dict[str, str]] = []
        seen: set[str] = set()
        for u in urls:
            sub_cfg = {**screener_cfg, "url": u, "urls": None}
            sub_rows = fetch_screener_rows(session, sub_cfg, token, max_rows=max_rows)
            for row in sub_rows:
                sym = (row.get("Ticker") or "").strip().upper()
                if sym and sym not in seen:
                    seen.add(sym)
                    merged.append(row)
                    if len(merged) >= max_rows:
                        return merged
            time.sleep(0.15)
        return merged

    params = _extract_screener_params(screener_cfg)
    params.update({"v": "152", "c": FINVIZ_CUSTOM_COLS, "auth": token})
    try:
        resp = session.get(FINVIZ_EXPORT_URL, params=params, timeout=25)
        resp.raise_for_status()
        rows = _parse_csv(resp.text)
        return rows[:max_rows]
    except Exception as exc:  # noqa: BLE001
        logger.warning("Finviz screener '%s' failed: %s", screener_cfg.get("name"), exc)
        return []


def classify_catalyst(headline: str, move_pct: Optional[float]) -> Tuple[List[str], Optional[int]]:
    """Detect catalyst tags and compute an institutional Impact score (0-99) for a headline."""
    tags: List[str] = []
    weight_sum = 0
    for tag, pattern, weight in CATALYST_RULES:
        if re.search(pattern, headline, flags=re.IGNORECASE):
            tags.append(tag)
            weight_sum += weight
            if len(tags) >= 2:
                break

    if not tags and not move_pct:
        return [], None

    abs_move = abs(move_pct or 0.0)
    score = int(min(99, max(25, 32 + weight_sum + min(30, abs_move * 2.2))))
    return tags, score if (tags or abs_move >= 4.0) else None


def _format_age(pub_dt: datetime, now_utc: datetime) -> Tuple[str, str, float]:
    """Return (short_day_time, compact_age, hours_ago) for a UTC datetime."""
    delta_s = max(0.0, (now_utc - pub_dt).total_seconds())
    hours_ago = delta_s / 3600.0
    if hours_ago < 1.0:
        mins = max(1, int(round(delta_s / 60.0)))
        age_str = f"{mins}m"
    else:
        age_str = f"{int(round(hours_ago))}h"
    day_time = pub_dt.strftime("%a %H:%M")
    return day_time, age_str, round(hours_ago, 2)


def _fetch_finviz_news_48h(
    ticker: str,
    lookback_hours: int,
    now_utc: datetime,
) -> List[Dict[str, Any]]:
    """Fetch last-48h news directly from Finviz's quote news-table (matches Finviz UI exactly)."""
    news_items: List[Dict[str, Any]] = []
    try:
        resp = requests.get(
            "https://finviz.com/quote.ashx",
            params={"t": ticker},
            headers={"User-Agent": USER_AGENT},
            timeout=15,
        )
        if resp.status_code != 200:
            return []

        m = re.search(r'<table[^>]*id="news-table"[^>]*>(.*?)</table>', resp.text, re.S)
        if not m:
            return []

        try:
            ny_tz = ZoneInfo("America/New_York")
        except Exception:  # noqa: BLE001
            ny_tz = timezone(timedelta(hours=-5))

        now_ny = now_utc.astimezone(ny_tz)
        cutoff = now_utc - timedelta(hours=lookback_hours)
        current_date: Optional[date] = None

        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", m.group(1), re.S)
        for row in rows:
            td_time = re.search(r"<td[^>]*>(.*?)</td>", row, re.S)
            a_tag = re.search(r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', row, re.S)
            if not td_time or not a_tag:
                continue

            time_str = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", td_time.group(1))).strip()
            href = html.unescape(a_tag.group(1).strip())
            if href.startswith("/"):
                href = f"https://finviz.com{href}"
            title = html.unescape(re.sub(r"<[^>]+>", "", a_tag.group(2))).strip()
            if not title:
                continue

            # Parse Finviz date/time: "Today 08:30AM", "Dec-23-26 05:15PM", or "04:10PM"
            parts = time_str.split(" ")
            pub_dt_ny: Optional[datetime] = None
            try:
                if len(parts) == 2:
                    d_part, t_part = parts
                    if d_part.lower() == "today":
                        current_date = now_ny.date()
                    else:
                        current_date = datetime.strptime(d_part, "%b-%d-%y").date()
                    t_obj = datetime.strptime(t_part, "%I:%M%p").time()
                    pub_dt_ny = datetime.combine(current_date, t_obj, tzinfo=ny_tz)
                elif len(parts) == 1 and current_date is not None:
                    t_obj = datetime.strptime(parts[0], "%I:%M%p").time()
                    pub_dt_ny = datetime.combine(current_date, t_obj, tzinfo=ny_tz)
            except ValueError:
                pub_dt_ny = None

            if pub_dt_ny is None:
                continue

            pub_dt_utc = pub_dt_ny.astimezone(timezone.utc)
            if pub_dt_utc < cutoff:
                # News table is reverse-chronological; stop once older than lookback window
                break

            src_match = re.search(r"<span[^>]*>\s*\(([^)]+)\)\s*</span>", row, re.S)
            source = html.unescape(src_match.group(1).strip()) if src_match else "Finviz"

            day_time, age_str, hours_ago = _format_age(pub_dt_utc, now_utc)
            news_items.append(
                {
                    "title": title,
                    "source": source,
                    "url": href,
                    "published_utc": pub_dt_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "day_time": pub_dt_ny.strftime("%a %H:%M"),
                    "age": age_str,
                    "hours_ago": hours_ago,
                }
            )
            if len(news_items) >= 3:
                break
    except Exception as exc:  # noqa: BLE001
        logger.debug("Finviz news fetch failed for %s: %s", ticker, exc)
    return news_items


def _fetch_ticker_enrichment(
    ticker: str,
    lookback_hours: int,
    now_utc: datetime,
) -> Tuple[str, Dict[str, Any]]:
    """
    Fetch pre-market change % (yfinance) and last-48h news (Finviz news-table) for a US ticker.
    """
    premarket_pct: Optional[float] = None
    premarket_price: Optional[float] = None
    postmarket_pct: Optional[float] = None

    # 1. Pre-market & post-market quotes from yfinance (isolated try/except)
    try:
        tk = yf.Ticker(ticker)
        info = tk.info or {}
        pm_chg = info.get("preMarketChangePercent")
        pm_px = info.get("preMarketPrice")
        ah_chg = info.get("postMarketChangePercent")

        if pm_chg is not None:
            pm_f = float(pm_chg)
            if pm_px and info.get("regularMarketPreviousClose"):
                prev = float(info["regularMarketPreviousClose"])
                if prev > 0:
                    premarket_pct = round(((float(pm_px) / prev) - 1.0) * 100.0, 2)
                    premarket_price = round(float(pm_px), 2)
            if premarket_pct is None:
                premarket_pct = round(pm_f * 100.0 if abs(pm_f) < 1.0 else pm_f, 2)

        if ah_chg is not None:
            ah_f = float(ah_chg)
            postmarket_pct = round(ah_f * 100.0 if abs(ah_f) < 1.0 else ah_f, 2)
    except Exception as exc:  # noqa: BLE001
        logger.debug("Pre-market quote enrichment failed for %s: %s", ticker, exc)

    # 2. Last 48h news directly from Finviz quote news-table
    news_items = _fetch_finviz_news_48h(ticker, lookback_hours, now_utc)

    return ticker, {
        "premarket_pct": premarket_pct,
        "premarket_price": premarket_price,
        "postmarket_pct": postmarket_pct,
        "news": news_items,
    }


def build_us_watchlist() -> Dict[str, Any]:
    """Fetch all configured Finviz Elite screeners, enrich with Pre-Market % & 48h news, and save JSON."""
    token = load_finviz_token()
    cfg = json.loads(SCREENERS_FILE.read_text(encoding="utf-8"))
    max_per = int(cfg.get("max_tickers_per_screener", 25))
    lookback_hours = int(cfg.get("news_lookback_hours", 48))
    theme_map = load_us_theme_map()

    session = requests.Session()
    session.headers["User-Agent"] = USER_AGENT

    screener_raw: List[Tuple[Dict[str, Any], List[Dict[str, str]]]] = []
    unique_tickers: List[str] = []

    for sc in cfg.get("screeners", []):
        rows = fetch_screener_rows(session, sc, token, max_rows=max_per)
        logger.info("[Finviz] Screener '%s': %d tickers", sc["name"], len(rows))
        screener_raw.append((sc, rows))
        for r in rows:
            sym = (r.get("Ticker") or "").strip().upper()
            if sym and sym not in unique_tickers:
                unique_tickers.append(sym)
        time.sleep(0.25)

    # Parallel enrichment for Pre-Market % & Last 48h News
    now_utc = datetime.now(timezone.utc)
    enrichment: Dict[str, Dict[str, Any]] = {}
    logger.info("[Finviz] Enriching %d unique tickers with pre-market quotes & %dh news...", len(unique_tickers), lookback_hours)

    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = {
            pool.submit(_fetch_ticker_enrichment, sym, lookback_hours, now_utc): sym
            for sym in unique_tickers
        }
        for fut in as_completed(futures):
            sym, data = fut.result()
            enrichment[sym] = data

    screeners_out: List[Dict[str, Any]] = []
    for sc, rows in screener_raw:
        items: List[Dict[str, Any]] = []
        for r in rows:
            sym = (r.get("Ticker") or "").strip().upper()
            if not sym:
                continue
            enr = enrichment.get(sym, {})
            price = _parse_float(r.get("Price"))
            reg_chg = _parse_float(r.get("Change"))
            gap_pct = _parse_float(r.get("Gap"))
            ah_chg = _parse_float(r.get("After-Hours Change"))
            # Use Volatility (Month) from Finviz as ADR% proxy, fallback to Volatility (Week)
            adr_pct = _parse_float(r.get("Volatility (Month)")) or _parse_float(r.get("Volatility (Week)"))
            rel_vol = _parse_float(r.get("Relative Volume"))

            # Best available Pre-Market %: yfinance live preMarketChangePercent -> Finviz Gap % -> Finviz Change %
            pm_pct = enr.get("premarket_pct")
            pm_source = "premarket" if pm_pct is not None else ("gap" if gap_pct is not None else "session")
            display_pm_pct = pm_pct if pm_pct is not None else (gap_pct if gap_pct is not None else (reg_chg or 0.0))

            # Attach catalyst tags & impact score to each news item
            raw_news = enr.get("news") or []
            tagged_news: List[Dict[str, Any]] = []
            for n in raw_news:
                tags, impact = classify_catalyst(n["title"], display_pm_pct)
                tagged_news.append({**n, "tags": tags, "impact": impact})

            theme_label = theme_map.get(sym) or (r.get("Industry") or r.get("Sector") or "US Equities")

            items.append(
                {
                    "ticker": sym,
                    "company": (r.get("Company") or "").strip(),
                    "price": round(price, 2) if price is not None else None,
                    "change_pct": round(reg_chg, 2) if reg_chg is not None else 0.0,
                    "premarket_pct": round(display_pm_pct, 2) if display_pm_pct is not None else 0.0,
                    "premarket_source": pm_source,
                    "afterhours_pct": round(ah_chg, 2) if ah_chg is not None else enr.get("postmarket_pct"),
                    "gap_pct": round(gap_pct, 2) if gap_pct is not None else None,
                    "adr_pct": round(adr_pct, 2) if adr_pct is not None else None,
                    "rel_vol": round(rel_vol, 2) if rel_vol is not None else None,
                    "theme": theme_label,
                    "sector": (r.get("Sector") or "").strip(),
                    "tv_symbol": sym,
                    "news": tagged_news,
                }
            )

        screeners_out.append(
            {
                "id": sc["id"],
                "name": sc["name"],
                "icon": sc.get("icon", "●"),
                "color": sc.get("color", "#f59e0b"),
                "count": len(items),
                "items": items,
            }
        )

    dataset = {
        "meta": {
            "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "display_time": now_utc.strftime("%d %b %Y %H:%M UTC"),
            "news_lookback_hours": lookback_hours,
            "screener_count": len(screeners_out),
            "unique_ticker_count": len(unique_tickers),
        },
        "screeners": screeners_out,
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(dataset, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUTPUT_FILE.stat().st_size / 1024.0
    logger.info(
        "[Finviz] Wrote %s (%.1f KB) | %d screeners | %d unique tickers",
        OUTPUT_FILE,
        size_kb,
        len(screeners_out),
        len(unique_tickers),
    )
    return dataset


if __name__ == "__main__":
    build_us_watchlist()
