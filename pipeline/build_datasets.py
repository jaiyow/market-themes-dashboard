"""Orchestrator that runs the US & India ETL pipelines and writes static JSON datasets."""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List

from config import MARKETS, MarketConfig
from fetch_data import fetch_market_ohlcv
from fetch_nse_mcp import apply_nse_quote_to_df, fetch_nse_live_snapshot
from metrics import aggregate_basket, compute_benchmark_metrics, compute_stock_metrics

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("build_datasets")


def load_taxonomy(market: MarketConfig) -> Dict[str, Any]:
    with market.taxonomy_file.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def collect_universe_tickers(taxonomy: Dict[str, Any]) -> List[str]:
    tickers: List[str] = []
    for theme in taxonomy.get("themes", []):
        for sub in theme.get("subthemes", []):
            tickers.extend(sub.get("tickers", []))
    return sorted(set(tickers))


def build_market_dataset(market: MarketConfig, use_nse_mcp: bool = True, session_tag: str = "") -> Dict[str, Any]:
    taxonomy = load_taxonomy(market)
    universe_tickers = collect_universe_tickers(taxonomy)

    benchmark_df, valid_stocks, dropped = fetch_market_ohlcv(universe_tickers, market)

    nse_mcp_timestamp = None
    nse_mcp_applied = 0
    if market.code == "india" and use_nse_mcp:
        bench_q, stock_qs, nse_mcp_timestamp = fetch_nse_live_snapshot(list(valid_stocks.keys()))
        if bench_q is not None:
            benchmark_df = apply_nse_quote_to_df(benchmark_df, bench_q)
        for ticker, q in stock_qs.items():
            if ticker in valid_stocks:
                valid_stocks[ticker] = apply_nse_quote_to_df(valid_stocks[ticker], q)
                nse_mcp_applied += 1

    benchmark_metrics = compute_benchmark_metrics(benchmark_df, market)
    stock_metrics = compute_stock_metrics(valid_stocks, market)

    themes_out: List[Dict[str, Any]] = []
    subthemes_out: List[Dict[str, Any]] = []

    for theme in taxonomy.get("themes", []):
        theme_tickers: List[str] = []
        theme_sub_ids: List[str] = []

        for sub in theme.get("subthemes", []):
            sub_tickers = sub.get("tickers", [])
            basket = aggregate_basket(sub_tickers, valid_stocks, stock_metrics)
            if basket is None:
                logger.warning("[%s] Skipping empty sub-theme: %s", market.code.upper(), sub["name"])
                continue

            present_stocks = [
                stock_metrics[t]
                for t in sub_tickers
                if t in stock_metrics
            ]
            # Sort component stocks descending by RS Rating, then 3M return
            present_stocks.sort(
                key=lambda s: (s["rs_rating"], s["returns"].get("3m") or -999.0),
                reverse=True,
            )

            sub_record = {
                "id": sub["id"],
                "name": sub["name"],
                "theme_id": theme["id"],
                "theme_name": theme["name"],
                "color": theme["color"],
                **basket,
                "stocks": present_stocks,
            }
            subthemes_out.append(sub_record)
            theme_sub_ids.append(sub["id"])
            theme_tickers.extend(sub_tickers)

        unique_theme_tickers = list(dict.fromkeys(theme_tickers))
        theme_basket = aggregate_basket(unique_theme_tickers, valid_stocks, stock_metrics)
        if theme_basket is None:
            continue

        theme_stocks = [stock_metrics[t] for t in unique_theme_tickers if t in stock_metrics]
        theme_stocks.sort(
            key=lambda s: (s["rs_rating"], s["returns"].get("3m") or -999.0),
            reverse=True,
        )

        themes_out.append(
            {
                "id": theme["id"],
                "name": theme["name"],
                "color": theme["color"],
                "subtheme_count": len(theme_sub_ids),
                "subtheme_ids": theme_sub_ids,
                **theme_basket,
                "stocks": theme_stocks,
            }
        )

    # Universe-level summary statistics
    all_stocks = list(stock_metrics.values())
    breadth_50 = round(
        (sum(1 for s in all_stocks if s["above_50sma"]) / len(all_stocks)) * 100.0, 1
    ) if all_stocks else 0.0
    breadth_200 = round(
        (sum(1 for s in all_stocks if s["above_200sma"]) / len(all_stocks)) * 100.0, 1
    ) if all_stocks else 0.0

    dataset: Dict[str, Any] = {
        "meta": {
            "market_code": market.code,
            "market_name": market.name,
            "currency": market.currency,
            "currency_symbol": market.currency_symbol,
            "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "data_as_of": benchmark_metrics["as_of"],
            "nse_mcp_timestamp": nse_mcp_timestamp,
            "nse_mcp_stocks": nse_mcp_applied,
            "session_tag": session_tag or None,
            "theme_count": len(themes_out),
            "subtheme_count": len(subthemes_out),
            "stock_count": len(all_stocks),
            "dropped_count": len(dropped),
            "universe_breadth_50sma": breadth_50,
            "universe_breadth_200sma": breadth_200,
        },
        "benchmark": benchmark_metrics,
        "themes": themes_out,
        "subthemes": subthemes_out,
    }

    market.output_file.parent.mkdir(parents=True, exist_ok=True)
    with market.output_file.open("w", encoding="utf-8") as fh:
        json.dump(dataset, fh, separators=(",", ":"), ensure_ascii=False)

    size_kb = market.output_file.stat().st_size / 1024.0
    logger.info(
        "[%s] Wrote %s (%.1f KB) | %d themes | %d sub-themes | %d stocks | As of %s",
        market.code.upper(),
        market.output_file,
        size_kb,
        len(themes_out),
        len(subthemes_out),
        len(all_stocks),
        benchmark_metrics["as_of"],
    )
    if dropped:
        logger.info("[%s] Dropped tickers: %s", market.code.upper(), json.dumps(dropped))

    return dataset


def main() -> None:
    parser = argparse.ArgumentParser(description="Build US and India Market Themes JSON datasets.")
    parser.add_argument(
        "--markets",
        nargs="+",
        choices=list(MARKETS.keys()),
        default=list(MARKETS.keys()),
        help="Markets to build (default: us india)",
    )
    parser.add_argument(
        "--no-nse-mcp",
        action="store_true",
        help="Disable live NSE MCP quote overlay for India",
    )
    parser.add_argument(
        "--session-tag",
        default="",
        help="Optional session label (e.g., 'Morning 09:45 IST' or 'Pre-Close 15:00 IST')",
    )
    args = parser.parse_args()

    for code in args.markets:
        build_market_dataset(
            MARKETS[code],
            use_nse_mcp=not args.no_nse_mcp,
            session_tag=args.session_tag,
        )


if __name__ == "__main__":
    main()
