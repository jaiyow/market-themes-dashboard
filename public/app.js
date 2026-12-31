/**
 * Global Market Themes & Sub-Themes Performance Dashboard
 * High-DPI HTML5 Canvas scatter plot, US/India toggle, and Component Stocks Drill-Down Drawer.
 */

(function () {
  "use strict";

  const HORIZON_LABELS = {
    "1d": "1D",
    "1w": "1W",
    "1m": "1M",
    "3m": "3M",
    "6m": "6M",
    "ytd": "YTD",
    "1y": "1Y",
  };

  const state = {
    market: localStorage.getItem("gmt_market") || "us",
    theme: localStorage.getItem("gmt_theme") || "dark", // "dark" | "light"
    level: "subthemes", // "themes" | "subthemes"
    horizon: "3m", // "1w" | "1m" | "3m" | "6m" | "ytd" | "1y"
    xaxis: "vol", // "vol" | "adr"
    showLabels: true,
    selectedThemeId: null,
    searchQuery: "",
    hoveredItem: null,
    activeDrawerItem: null,
    leaderSort: { key: "return", dir: "desc" },
    drawerSort: { key: "rs_rating", dir: "desc" },
    cache: {}, // { us: {...}, india: {...} }
    watchlistData: null,
    activeScreenerId: null,
    wlNewsOnly: false,
    wlTagFilter: "",
    wlLookup: "",
    indiaWatchlistData: null,
    activeIndiaWlId: "fundamental",
    iwlSort: "rs",
    iwlSearch: "",
    rsSectionFilter: "all", // "all" | "weekly" | "monthly" | "ytd"
    rsTriggerFilter: "all", // "all" | "order" | "capacity" | "turnaround" | "earnings" | "strategic"
    rsTableOpen: true,
    // Sidebar & Knowledge Base
    region: localStorage.getItem("gmt_region") || "india", // "india" | "us"
    lastThemesMarket: localStorage.getItem("gmt_last_themes_market") || "india",
    marketSummaryData: null,
    summaryHorizon: "1m", // "1w" | "1m" | "3m"
    summaryShowBenchTable: false,
    kbData: null,
    activeKbTabId: localStorage.getItem("gmt_kb_tab") || "industry-primers",
    kbSearch: "",
    expandedKbCards: {},
    renderedPoints: [], // Hit-test geometry from last canvas draw
  };

  // DOM References
  const el = {
    canvas: document.getElementById("scatter-canvas"),
    canvasContainer: document.getElementById("canvas-container"),
    canvasLoading: document.getElementById("canvas-loading"),
    tooltip: document.getElementById("scatter-tooltip"),
    asofText: document.getElementById("asof-text"),
    stageUpdatedText: document.getElementById("stage-updated-text"),
    chartTitle: document.getElementById("chart-title"),
    themeLegend: document.getElementById("theme-legend"),
    searchInput: document.getElementById("search-input"),
    btnToggleLabels: document.getElementById("btn-toggle-labels"),
    btnClearFilter: document.getElementById("btn-clear-filter"),
    kpiBenchLabel: document.getElementById("kpi-bench-label"),
    kpiBenchRet: document.getElementById("kpi-bench-ret"),
    kpiBenchVol: document.getElementById("kpi-bench-vol"),
    kpiLeaderName: document.getElementById("kpi-leader-name"),
    kpiLeaderRet: document.getElementById("kpi-leader-ret"),
    kpiOutperf: document.getElementById("kpi-outperf"),
    kpiOutperfPct: document.getElementById("kpi-outperf-pct"),
    kpiBreadth50: document.getElementById("kpi-breadth-50"),
    kpiBreadth200: document.getElementById("kpi-breadth-200"),
    kpiBreadthFill: document.getElementById("kpi-breadth-fill"),
    leaderboardTitle: document.getElementById("leaderboard-title"),
    leaderboardCount: document.getElementById("leaderboard-count"),
    leaderboardBody: document.getElementById("leaderboard-body"),
    footerCoverage: document.getElementById("footer-coverage"),
    // Drawer
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    drawer: document.getElementById("stock-drawer"),
    drawerClose: document.getElementById("drawer-close"),
    drawerBadgeDot: document.getElementById("drawer-badge-dot"),
    drawerParentTheme: document.getElementById("drawer-parent-theme"),
    drawerTitle: document.getElementById("drawer-title"),
    drawerRetLabel: document.getElementById("drawer-ret-label"),
    drawerRetVal: document.getElementById("drawer-ret-val"),
    drawerAlphaVal: document.getElementById("drawer-alpha-val"),
    drawerRsVal: document.getElementById("drawer-rs-val"),
    drawerAdrVal: document.getElementById("drawer-adr-val"),
    drawerBreadthVal: document.getElementById("drawer-breadth-val"),
    drawerStockCount: document.getElementById("drawer-stock-count"),
    drawerColRet: document.getElementById("drawer-col-ret"),
    drawerStocksBody: document.getElementById("drawer-stocks-body"),
    // Views & US Watchlist
    marketSummaryView: document.getElementById("market-summary-view"),
    themesDashboardView: document.getElementById("themes-dashboard-view"),
    watchlistView: document.getElementById("watchlist-view"),
    wlActiveTitle: document.getElementById("wl-active-title"),
    wlActiveCount: document.getElementById("wl-active-count"),
    wlTimestamp: document.getElementById("wl-timestamp"),
    wlRefreshBtn: document.getElementById("wl-refresh-btn"),
    wlRefreshLabel: document.getElementById("wl-refresh-label"),
    wlGhConfigBtn: document.getElementById("wl-gh-config-btn"),
    wlGearDot: document.getElementById("wl-gear-dot"),
    ghModalBackdrop: document.getElementById("gh-modal-backdrop"),
    ghTokenModal: document.getElementById("gh-token-modal"),
    ghModalClose: document.getElementById("gh-modal-close"),
    ghTokenInput: document.getElementById("gh-token-input"),
    ghTokenSave: document.getElementById("gh-token-save"),
    ghTokenClear: document.getElementById("gh-token-clear"),
    wlScreenerTabs: document.getElementById("wl-screener-tabs"),
    wlNewsOnlyBtn: document.getElementById("wl-news-only-btn"),
    wlTagFilter: document.getElementById("wl-tag-filter"),
    wlStatusMsg: document.getElementById("wl-status-msg"),
    wlNamesCount: document.getElementById("wl-names-count"),
    wlLookupInput: document.getElementById("wl-lookup-input"),
    wlRows: document.getElementById("wl-rows"),
    // India Watchlist & India Global Refresh Controls
    indiaWatchlistView: document.getElementById("india-watchlist-view"),
    iwlTabs: document.getElementById("iwl-tabs"),
    iwlSort: document.getElementById("iwl-sort"),
    iwlSearch: document.getElementById("iwl-search"),
    iwlSubtitle: document.getElementById("iwl-subtitle"),
    iwlCount: document.getElementById("iwl-count"),
    iwlRsOverview: document.getElementById("iwl-rs-overview"),
    iwlCards: document.getElementById("iwl-cards"),
    iwlRefreshBtn: document.getElementById("iwl-refresh-btn"),
    iwlGhConfigBtn: document.getElementById("iwl-gh-config-btn"),
    iwlStatusMsg: document.getElementById("iwl-status-msg"),
    indiaTopActions: document.getElementById("india-top-actions"),
    indiaTopRefreshBtn: document.getElementById("india-top-refresh-btn"),
    indiaTopGhBtn: document.getElementById("india-top-gh-btn"),
    indiaTopStatus: document.getElementById("india-top-status"),
    // Theme & Mobile Scatter Toggle
    btnThemeToggle: document.getElementById("btn-theme-toggle"),
    themeToggleIcon: document.getElementById("theme-toggle-icon"),
    themeToggleLabel: document.getElementById("theme-toggle-label"),
    btnMobileScatter: document.getElementById("btn-mobile-scatter"),
    // Sidebar & Stage Header
    sidebar: document.getElementById("app-sidebar"),
    sidebarBackdrop: document.getElementById("sidebar-backdrop"),
    btnMobileMenu: document.getElementById("btn-mobile-menu"),
    sbHomeBtn: document.getElementById("sb-home-btn"),
    sbIndiaTools: document.getElementById("sb-india-tools"),
    sbUsTools: document.getElementById("sb-us-tools"),
    sbKbSublist: document.getElementById("sb-kb-sublist"),
    sbKbCount: document.getElementById("sb-kb-count"),
    stageTitle: document.getElementById("stage-title"),
    stageSubtitle: document.getElementById("stage-subtitle"),
    // Knowledge Base
    knowledgeBaseView: document.getElementById("knowledge-base-view"),
    kbActiveTabTitle: document.getElementById("kb-active-tab-title"),
    kbActiveTabDesc: document.getElementById("kb-active-tab-desc"),
    kbPrimaryTabs: document.getElementById("kb-primary-tabs"),
    kbSearchInput: document.getElementById("kb-search-input"),
    kbResultCount: document.getElementById("kb-result-count"),
    kbDisclaimerText: document.getElementById("kb-disclaimer-text"),
    kbContent: document.getElementById("kb-content"),
  };

  function isLightMode() {
    return state.theme === "light";
  }

  function isMobileViewport() {
    return window.matchMedia("(max-width: 768px)").matches;
  }

  function applyTheme(mode) {
    state.theme = mode === "light" ? "light" : "dark";
    localStorage.setItem("gmt_theme", state.theme);
    document.documentElement.setAttribute("data-theme", state.theme);
    if (el.themeToggleIcon && el.themeToggleLabel) {
      el.themeToggleIcon.textContent = state.theme === "light" ? "🌙" : "☀";
      el.themeToggleLabel.textContent = state.theme === "light" ? "Night Mode" : "Day Mode";
    }
    const data = currentData();
    if (data && (state.market === "us" || state.market === "india")) {
      drawScatterPlot(data);
    }
    if (state.market === "india-watchlist" && state.indiaWatchlistData) {
      renderIndiaWatchlist();
    }
    if ((state.market === "india-summary" || state.market === "us-summary") && state.marketSummaryData) {
      renderMarketSummary(state.market === "india-summary" ? "india" : "us");
    }
  }

  const ctx = el.canvas.getContext("2d");

  function formatRefreshStamp(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    const mon = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
    const day = String(d.getUTCDate()).padStart(2, "0");
    const yr = d.getUTCFullYear();
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    return `${day} ${mon} ${yr} ${hh}:${mm} UTC`;
  }

  function setTabTimestamp(shortLabel, fullLabel) {
    if (el.asofText) el.asofText.textContent = shortLabel;
    if (el.stageUpdatedText) el.stageUpdatedText.textContent = fullLabel || shortLabel;
  }

  // Formatting Helpers
  function fmtPct(val, showSign = true) {
    if (val === null || val === undefined || Number.isNaN(val)) return "--";
    const sign = showSign && val > 0 ? "+" : "";
    return `${sign}${val.toFixed(1)}%`;
  }

  function fmtNum(val, digits = 2) {
    if (val === null || val === undefined || Number.isNaN(val)) return "--";
    return Number(val).toFixed(digits);
  }

  function fmtPrice(val, symbol) {
    if (val === null || val === undefined) return "--";
    return `${symbol}${Number(val).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  function rsClass(rs) {
    if (rs >= 85) return "rs-elite";
    if (rs >= 70) return "rs-strong";
    if (rs >= 45) return "rs-mid";
    return "rs-weak";
  }

  function signClass(val) {
    if (val === null || val === undefined) return "muted";
    return val >= 0 ? "pos" : "neg";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function closeMobileSidebar() {
    if (el.sidebar) el.sidebar.classList.remove("open");
    if (el.sidebarBackdrop) el.sidebarBackdrop.classList.add("hidden");
    if (el.btnMobileMenu) el.btnMobileMenu.setAttribute("aria-expanded", "false");
  }

  function updateStageHeader(marketCode) {
    if (!el.stageTitle || !el.stageSubtitle) return;
    if (marketCode === "india-summary") {
      el.stageTitle.textContent = "India Market Summary";
      el.stageSubtitle.textContent = "5-Min Pre-Open Brief · 4-Quadrant Breadth, Top 3 Sub-Themes & Watchlist Leaders · Auto-Refreshed 7:30 AM Dubai";
    } else if (marketCode === "us-summary") {
      el.stageTitle.textContent = "US Market Summary";
      el.stageSubtitle.textContent = "5-Min Pre-Open Brief · 4-Quadrant Breadth, Top 3 Sub-Themes & Finviz Leaders · Auto-Refreshed 6:00 PM Dubai";
    } else if (marketCode === "knowledge-base") {
      el.stageTitle.textContent = "Knowledge Base";
      el.stageSubtitle.textContent = "Industry Primers, Corporate Filing Digests & Research Decks · TheWrap MCP";
    } else if (marketCode === "india-watchlist") {
      el.stageTitle.textContent = "India Watchlist";
      el.stageSubtitle.textContent = "TheWrap Fundamental, Technical, HVE & Relative Strength Scanners · NSE MCP 3-Pane TA";
    } else if (marketCode === "watchlist") {
      el.stageTitle.textContent = "US Watchlist";
      el.stageSubtitle.textContent = "Finviz Screeners · Pre-Market Movers & Last 48h News";
    } else if (marketCode === "india") {
      el.stageTitle.textContent = "India Market Themes";
      el.stageSubtitle.textContent = "NIFTY 50 Quantitative Theme & Sub-Theme Rotation Terminal";
    } else {
      el.stageTitle.textContent = "US Market Themes";
      el.stageSubtitle.textContent = "S&P 500 Quantitative Theme & Sub-Theme Rotation Terminal";
    }
  }

  // Data Loading
  async function loadMarket(marketCode) {
    state.market = marketCode;
    localStorage.setItem("gmt_market", marketCode);
    if (marketCode === "india" || marketCode === "india-watchlist" || marketCode === "india-summary") {
      state.region = "india";
      localStorage.setItem("gmt_region", "india");
    } else if (marketCode === "us" || marketCode === "watchlist" || marketCode === "us-summary") {
      state.region = "us";
      localStorage.setItem("gmt_region", "us");
    }
    if (marketCode === "us" || marketCode === "india") {
      state.lastThemesMarket = marketCode;
      localStorage.setItem("gmt_last_themes_market", marketCode);
    }
    closeMobileSidebar();
    updateStageHeader(marketCode);
    syncToggleButtons();

    if (marketCode === "india-summary" || marketCode === "us-summary") {
      el.themesDashboardView.classList.add("hidden");
      el.watchlistView.classList.add("hidden");
      el.indiaWatchlistView.classList.add("hidden");
      el.knowledgeBaseView.classList.add("hidden");
      if (el.marketSummaryView) el.marketSummaryView.classList.remove("hidden");
      await loadMarketSummary(marketCode === "india-summary" ? "india" : "us", false);
      return;
    }

    if (el.marketSummaryView) el.marketSummaryView.classList.add("hidden");

    if (marketCode === "knowledge-base") {
      el.themesDashboardView.classList.add("hidden");
      el.watchlistView.classList.add("hidden");
      el.indiaWatchlistView.classList.add("hidden");
      el.knowledgeBaseView.classList.remove("hidden");
      await loadKnowledgeBase();
      return;
    }

    if (marketCode === "watchlist") {
      el.themesDashboardView.classList.add("hidden");
      el.indiaWatchlistView.classList.add("hidden");
      el.knowledgeBaseView.classList.add("hidden");
      el.watchlistView.classList.remove("hidden");
      await loadWatchlist(false);
      return;
    }

    if (marketCode === "india-watchlist") {
      el.themesDashboardView.classList.add("hidden");
      el.watchlistView.classList.add("hidden");
      el.knowledgeBaseView.classList.add("hidden");
      el.indiaWatchlistView.classList.remove("hidden");
      await loadIndiaWatchlist(false);
      return;
    }

    el.watchlistView.classList.add("hidden");
    el.indiaWatchlistView.classList.add("hidden");
    el.knowledgeBaseView.classList.add("hidden");
    el.themesDashboardView.classList.remove("hidden");

    if (state.cache[marketCode]) {
      renderAll();
      return;
    }

    el.canvasLoading.classList.remove("hidden");
    el.canvasLoading.textContent = `Loading ${marketCode.toUpperCase()} dataset...`;

    try {
      const res = await fetch(`./data/${marketCode}.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.cache[marketCode] = data;
      el.canvasLoading.classList.add("hidden");
      renderAll();
      // Bypass GitHub Pages CDN cache lag if raw.githubusercontent.com holds a newer commit
      if (window.location.hostname.endsWith("github.io")) {
        fetchFreshJson(`data/${marketCode}.json`, true)
          .then((rawData) => {
            const locTs = data?.meta?.generated_at_utc || "";
            const rawTs = rawData?.meta?.generated_at_utc || "";
            if (rawTs && rawTs > locTs) {
              state.cache[marketCode] = rawData;
              if (state.market === marketCode) renderAll();
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      el.canvasLoading.textContent = `Failed to load data/${marketCode}.json (${err.message}). Run pipeline/build_datasets.py.`;
      console.error(err);
    }
  }

  function currentData() {
    return state.cache[state.market] || null;
  }

  function getItemReturn(item) {
    return item.returns ? item.returns[state.horizon] : null;
  }

  function getItemX(item) {
    if (state.xaxis === "adr") return item.avg_adr20;
    return item.volatility ? item.volatility[state.horizon] : null;
  }

  function getBenchmarkReturn(data) {
    return data.benchmark.returns ? data.benchmark.returns[state.horizon] : 0;
  }

  function getBenchmarkX(data) {
    if (state.xaxis === "adr") return data.benchmark.adr20;
    return data.benchmark.volatility ? data.benchmark.volatility[state.horizon] : 15;
  }

  function getFilteredItems(data) {
    const raw = state.level === "themes" ? data.themes : data.subthemes;
    const q = state.searchQuery.trim().toLowerCase();

    return raw.filter((item) => {
      if (state.selectedThemeId) {
        const parentId = state.level === "themes" ? item.id : item.theme_id;
        if (parentId !== state.selectedThemeId) return false;
      }
      if (q) {
        const nameMatch = item.name.toLowerCase().includes(q);
        const themeMatch = (item.theme_name || "").toLowerCase().includes(q);
        const stockMatch = (item.stocks || []).some(
          (s) => s.ticker.toLowerCase().includes(q)
        );
        if (!nameMatch && !themeMatch && !stockMatch) return false;
      }
      return getItemReturn(item) !== null && getItemX(item) !== null;
    });
  }

  // UI Synchronization
  function syncToggleButtons() {
    // 1. Region Switcher (₹ India vs $ US) -> strictly scopes sidebar tools to active country
    document.querySelectorAll("[data-region-toggle]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.regionToggle === state.region);
    });
    if (el.sbIndiaTools && el.sbUsTools) {
      el.sbIndiaTools.classList.toggle("hidden", state.region !== "india");
      el.sbUsTools.classList.toggle("hidden", state.region !== "us");
    }
    const onIndiaTab = state.market === "india" || state.market === "india-watchlist" || state.market === "india-summary";
    if (el.indiaTopActions) {
      el.indiaTopActions.classList.toggle("hidden", !(state.market === "india" || state.market === "india-summary"));
    }
    if (el.indiaTopStatus && !onIndiaTab) {
      el.indiaTopStatus.classList.add("hidden");
    }

    // 2. Active nav item highlights
    document.querySelectorAll("[data-market]").forEach((btn) => {
      if (btn.dataset.kbTab) {
        btn.classList.toggle(
          "active",
          state.market === "knowledge-base" && btn.dataset.kbTab === state.activeKbTabId
        );
        return;
      }
      btn.classList.toggle("active", btn.dataset.market === state.market);
    });

    document.querySelectorAll(".sb-group").forEach((grp) => {
      const hasAct = Boolean(grp.querySelector(".sb-subitem.active"));
      grp.classList.toggle("has-active", hasAct);
    });

    document.querySelectorAll("[data-level]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.level === state.level);
    });
    document.querySelectorAll("[data-horizon]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.horizon === state.horizon);
    });
    document.querySelectorAll("[data-xaxis]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.xaxis === state.xaxis);
    });
    el.btnToggleLabels.classList.toggle("active", state.showLabels);
    el.btnClearFilter.classList.toggle(
      "hidden",
      !state.selectedThemeId && !state.searchQuery.trim()
    );
  }

  function renderAll() {
    const data = currentData();
    if (!data) return;

    syncToggleButtons();
    renderHeaderAndKpis(data);
    renderLegend(data);
    drawScatterPlot(data);
    renderLeaderboard(data);

    // If drawer is open for current market, refresh its horizon metrics
    if (state.activeDrawerItem && el.drawer.classList.contains("open")) {
      const pool = state.level === "themes" ? data.themes : data.subthemes;
      const updated =
        pool.find((i) => i.id === state.activeDrawerItem.id) ||
        data.subthemes.find((i) => i.id === state.activeDrawerItem.id) ||
        data.themes.find((i) => i.id === state.activeDrawerItem.id);
      if (updated) {
        state.activeDrawerItem = updated;
        renderDrawer(updated, data);
      } else {
        closeDrawer();
      }
    }
  }

  function renderHeaderAndKpis(data) {
    const hLabel = HORIZON_LABELS[state.horizon];
    const benchRet = getBenchmarkReturn(data);
    const benchVol = data.benchmark.volatility[state.horizon];
    const items = getFilteredItems(data);

    const refreshedStr = formatRefreshStamp(data.meta.generated_at_utc);
    if (data.meta.nse_mcp_timestamp) {
      const tag = data.meta.session_tag ? ` · ${data.meta.session_tag}` : "";
      setTabTimestamp(
        `INDIA · NSE ${data.meta.nse_mcp_timestamp} IST`,
        `Refreshed: ${refreshedStr} (NSE ${data.meta.nse_mcp_timestamp} IST${tag})`
      );
    } else {
      setTabTimestamp(
        `${data.meta.market_code.toUpperCase()} · As of ${data.meta.data_as_of}`,
        `Refreshed: ${refreshedStr || data.meta.data_as_of} (Close ${data.meta.data_as_of})`
      );
    }
    el.footerCoverage.textContent = `${data.meta.theme_count} themes · ${data.meta.subtheme_count} sub-themes · ${data.meta.stock_count} stocks`;

    const levelLabel = state.level === "themes" ? "Themes" : "Sub-Themes";
    const xLabel = state.xaxis === "adr" ? "20-Day ADR%" : "Realized Volatility";
    el.chartTitle.textContent = `${levelLabel} Return vs. ${xLabel} (${hLabel})`;
    el.leaderboardTitle.textContent = `${levelLabel} Ranking (${hLabel})`;

    // Benchmark KPI
    el.kpiBenchLabel.textContent = `Benchmark (${data.benchmark.label} · ${hLabel})`;
    el.kpiBenchRet.textContent = fmtPct(benchRet);
    el.kpiBenchRet.className = `kpi-value mono ${signClass(benchRet)}`;
    el.kpiBenchVol.textContent = `Vol ${fmtNum(benchVol, 1)}%`;

    // Leader KPI
    if (items.length > 0) {
      const sorted = [...items].sort((a, b) => (getItemReturn(b) ?? -999) - (getItemReturn(a) ?? -999));
      const top = sorted[0];
      const topRet = getItemReturn(top);
      el.kpiLeaderName.textContent = top.name;
      el.kpiLeaderName.title = top.name;
      el.kpiLeaderRet.textContent = `${fmtPct(topRet)} · RS ${Math.round(top.avg_rs)}`;
      el.kpiLeaderRet.className = `kpi-sub mono ${signClass(topRet)}`;

      const beating = items.filter((i) => getItemReturn(i) > benchRet).length;
      const beatPct = (beating / items.length) * 100;
      el.kpiOutperf.textContent = `${beating} / ${items.length}`;
      el.kpiOutperfPct.textContent = `${beatPct.toFixed(0)}% beating ${data.benchmark.label}`;
    } else {
      el.kpiLeaderName.textContent = "--";
      el.kpiLeaderRet.textContent = "--";
      el.kpiOutperf.textContent = "0 / 0";
      el.kpiOutperfPct.textContent = "--";
    }

    // Breadth KPI
    const b50 = data.meta.universe_breadth_50sma;
    const b200 = data.meta.universe_breadth_200sma;
    el.kpiBreadth50.textContent = `${b50.toFixed(1)}%`;
    el.kpiBreadth200.textContent = `200d: ${b200.toFixed(1)}%`;
    el.kpiBreadthFill.style.width = `${Math.max(0, Math.min(100, b50))}%`;
  }

  function renderLegend(data) {
    const sortedThemes = [...data.themes].sort(
      (a, b) => (getItemReturn(b) ?? -999) - (getItemReturn(a) ?? -999)
    );

    el.themeLegend.innerHTML = sortedThemes
      .map((t) => {
        const ret = getItemReturn(t);
        const isActive = state.selectedThemeId === t.id;
        const isDimmed = state.selectedThemeId && !isActive;
        return `
          <button type="button" class="legend-item ${isActive ? "active" : ""} ${isDimmed ? "dimmed" : ""}" data-theme-id="${escapeHtml(t.id)}">
            <span class="legend-left">
              <span class="legend-swatch" style="background:${escapeHtml(t.color)}"></span>
              <span class="legend-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</span>
            </span>
            <span class="legend-ret ${signClass(ret)}">${fmtPct(ret)}</span>
          </button>
        `;
      })
      .join("");

    el.themeLegend.querySelectorAll(".legend-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.dataset.themeId;
        state.selectedThemeId = state.selectedThemeId === tid ? null : tid;
        renderAll();
      });
    });
  }

  // High-DPI Canvas Scatter Plot
  function niceTicks(minVal, maxVal, targetCount = 6) {
    const span = maxVal - minVal;
    if (span <= 0) return [minVal];
    const roughStep = span / targetCount;
    const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const norm = roughStep / mag;
    let step;
    if (norm < 1.5) step = 1 * mag;
    else if (norm < 3) step = 2 * mag;
    else if (norm < 7) step = 5 * mag;
    else step = 10 * mag;

    const start = Math.ceil(minVal / step) * step;
    const ticks = [];
    for (let v = start; v <= maxVal + step * 0.001; v += step) {
      ticks.push(Number(v.toFixed(6)));
    }
    return ticks;
  }

  function drawScatterPlot(data) {
    const rect = el.canvasContainer.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(300, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    el.canvas.width = Math.floor(width * dpr);
    el.canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const items = getFilteredItems(data);
    const benchX = getBenchmarkX(data);
    const benchY = getBenchmarkReturn(data);

    const pad = { top: 34, right: 32, bottom: 52, left: 64 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    if (items.length === 0) {
      ctx.fillStyle = "#8a9bb5";
      ctx.font = "500 13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No matching themes or sub-themes for current filter.", width / 2, height / 2);
      state.renderedPoints = [];
      return;
    }

    // Compute domain including benchmark
    const xs = items.map(getItemX);
    const ys = items.map(getItemReturn);
    if (benchX !== null && benchX !== undefined) xs.push(benchX);
    if (benchY !== null && benchY !== undefined) ys.push(benchY);

    let xMin = Math.min(...xs);
    let xMax = Math.max(...xs);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);

    const xSpan = Math.max(4, xMax - xMin);
    const ySpan = Math.max(4, yMax - yMin);
    xMin = Math.max(0, xMin - xSpan * 0.12);
    xMax = xMax + xSpan * 0.14;
    yMin = yMin - ySpan * 0.14;
    yMax = yMax + ySpan * 0.14;

    const toPxX = (v) => pad.left + ((v - xMin) / (xMax - xMin)) * plotW;
    const toPxY = (v) => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    // Subtle Quadrant Shading around Benchmark
    const bxPx = toPxX(benchX);
    const byPx = toPxY(benchY);

    // Top-Left (Alpha Leaders) subtle emerald tint
    ctx.fillStyle = "rgba(16, 185, 129, 0.045)";
    ctx.fillRect(pad.left, pad.top, Math.max(0, bxPx - pad.left), Math.max(0, byPx - pad.top));

    // Top-Right (High-Beta Momentum) subtle sky tint
    ctx.fillStyle = "rgba(56, 189, 248, 0.035)";
    ctx.fillRect(bxPx, pad.top, Math.max(0, pad.left + plotW - bxPx), Math.max(0, byPx - pad.top));

    // Bottom-Right (High-Vol Laggards) subtle rose tint
    ctx.fillStyle = "rgba(244, 63, 94, 0.035)";
    ctx.fillRect(bxPx, byPx, Math.max(0, pad.left + plotW - bxPx), Math.max(0, pad.top + plotH - byPx));

    // Gridlines & Axis Ticks
    const light = isLightMode();
    const xTicks = niceTicks(xMin, xMax, 6);
    const yTicks = niceTicks(yMin, yMax, 6);

    ctx.lineWidth = 1;
    ctx.font = "500 11px 'JetBrains Mono', monospace";

    xTicks.forEach((t) => {
      const px = toPxX(t);
      ctx.strokeStyle = light ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.08)";
      ctx.beginPath();
      ctx.moveTo(px, pad.top);
      ctx.lineTo(px, pad.top + plotH);
      ctx.stroke();

      ctx.fillStyle = light ? "#475569" : "#64748b";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(`${t.toFixed(state.xaxis === "adr" ? 1 : 0)}%`, px, pad.top + plotH + 8);
    });

    yTicks.forEach((t) => {
      const py = toPxY(t);
      ctx.strokeStyle = t === 0
        ? (light ? "rgba(15, 23, 42, 0.28)" : "rgba(148, 163, 184, 0.22)")
        : (light ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.08)");
      ctx.beginPath();
      ctx.moveTo(pad.left, py);
      ctx.lineTo(pad.left + plotW, py);
      ctx.stroke();

      ctx.fillStyle = light ? "#475569" : "#64748b";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const sign = t > 0 ? "+" : "";
      ctx.fillText(`${sign}${t.toFixed(0)}%`, pad.left - 10, py);
    });

    // Plot Border
    ctx.strokeStyle = light ? "rgba(15, 23, 42, 0.18)" : "rgba(148, 163, 184, 0.16)";
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    // Quadrant Watermarks
    ctx.font = "600 10px Inter, sans-serif";
    ctx.fillStyle = light ? "rgba(15, 23, 42, 0.42)" : "rgba(148, 163, 184, 0.35)";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("ALPHA LEADERS · LOWER VOL", pad.left + 10, pad.top + 8);
    ctx.textAlign = "right";
    ctx.fillText("HIGH-BETA MOMENTUM", pad.left + plotW - 10, pad.top + 8);
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText("DEFENSIVE LAGGARDS", pad.left + 10, pad.top + plotH - 8);
    ctx.textAlign = "right";
    ctx.fillText("HIGH-VOL LAGGARDS", pad.left + plotW - 10, pad.top + plotH - 8);

    // Benchmark Crosshairs (SPX / NIFTY 50)
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = light ? "rgba(15, 23, 42, 0.55)" : "rgba(248, 250, 252, 0.45)";
    ctx.lineWidth = 1.25;

    // Vertical benchmark line
    ctx.beginPath();
    ctx.moveTo(bxPx, pad.top);
    ctx.lineTo(bxPx, pad.top + plotH);
    ctx.stroke();

    // Horizontal benchmark line
    ctx.beginPath();
    ctx.moveTo(pad.left, byPx);
    ctx.lineTo(pad.left + plotW, byPx);
    ctx.stroke();
    ctx.restore();

    // Benchmark Intersection Marker (Diamond)
    ctx.save();
    ctx.translate(bxPx, byPx);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = light ? "#0f172a" : "#f8fafc";
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.strokeStyle = light ? "#ffffff" : "#070b12";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-4.5, -4.5, 9, 9);
    ctx.restore();

    // Benchmark Pill Labels
    const benchLabel = `${data.benchmark.label} ${fmtPct(benchY)}`;
    ctx.font = "600 10.5px 'JetBrains Mono', monospace";
    const bTextW = ctx.measureText(benchLabel).width + 12;
    const pillX = Math.min(pad.left + plotW - bTextW - 4, Math.max(pad.left + 4, pad.left + plotW - bTextW - 6));
    const pillY = Math.max(pad.top + 22, Math.min(pad.top + plotH - 22, byPx - 10));
    ctx.fillStyle = light ? "rgba(15, 23, 42, 0.9)" : "rgba(15, 23, 42, 0.92)";
    ctx.strokeStyle = light ? "rgba(15, 23, 42, 0.4)" : "rgba(248, 250, 252, 0.35)";
    ctx.lineWidth = 1;
    roundRect(ctx, pillX, pillY, bTextW, 19, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(benchLabel, pillX + 6, pillY + 9.5);

    // Axis Titles
    ctx.fillStyle = light ? "#334155" : "#94a3b8";
    ctx.font = "600 11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    const xAxisTitle =
      state.xaxis === "adr"
        ? "Average 20-Day ADR (%)  →  Higher Daily Range"
        : `Annualized Realized Volatility (${HORIZON_LABELS[state.horizon]}, %)  →  Higher Risk`;
    ctx.fillText(xAxisTitle, pad.left + plotW / 2, height - 10);

    ctx.save();
    ctx.translate(16, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${HORIZON_LABELS[state.horizon]} Equal-Weight Return (%)`, 0, 0);
    ctx.restore();

    // Prepare Bubble Geometry
    const counts = items.map((i) => i.stock_count || 5);
    const minC = Math.min(...counts);
    const maxC = Math.max(...counts);

    const points = items.map((item) => {
      const px = toPxX(getItemX(item));
      const py = toPxY(getItemReturn(item));
      const normC = maxC === minC ? 0.5 : (item.stock_count - minC) / (maxC - minC);
      const r = state.level === "themes" ? 11 + normC * 9 : 7.5 + normC * 6.5;
      return { item, px, py, r };
    });

    state.renderedPoints = points;

    // Draw Bubbles (hovered last so it sits on top)
    const drawOrder = [...points].sort((a, b) => {
      const aH = state.hoveredItem && state.hoveredItem.id === a.item.id ? 1 : 0;
      const bH = state.hoveredItem && state.hoveredItem.id === b.item.id ? 1 : 0;
      return aH - bH;
    });

    drawOrder.forEach(({ item, px, py, r }) => {
      const isHovered = state.hoveredItem && state.hoveredItem.id === item.id;
      const isSelected = state.activeDrawerItem && state.activeDrawerItem.id === item.id;
      const color = item.color || "#38bdf8";

      // Subtle leader halo for Avg RS >= 75
      if (item.avg_rs >= 75) {
        ctx.beginPath();
        ctx.arc(px, py, r + 4, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgba(color, 0.16);
        ctx.fill();
      }

      // Main bubble fill
      ctx.beginPath();
      ctx.arc(px, py, isHovered ? r + 2 : r, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(color, isHovered || isSelected ? 0.95 : 0.78);
      ctx.fill();

      // Stroke
      ctx.lineWidth = isHovered || isSelected ? 2.2 : 1.2;
      ctx.strokeStyle = isHovered || isSelected ? "#ffffff" : "rgba(7, 11, 18, 0.8)";
      ctx.stroke();
    });

    // Smart Label Placement with Collision Repulsion
    if (state.showLabels) {
      ctx.font = "500 10.5px Inter, sans-serif";
      const labels = points.map((p) => {
        const text = p.item.name;
        const w = ctx.measureText(text).width + 6;
        const h = 14;
        return {
          p,
          text,
          w,
          h,
          x: p.px + p.r + 5,
          y: p.py - h / 2,
        };
      });

      // Flip labels that overflow right edge to the left of bubble
      labels.forEach((lbl) => {
        if (lbl.x + lbl.w > pad.left + plotW - 4) {
          lbl.x = lbl.p.px - lbl.p.r - 5 - lbl.w;
        }
      });

      // Simple iterative vertical separation for overlapping labels
      for (let iter = 0; iter < 10; iter++) {
        for (let i = 0; i < labels.length; i++) {
          for (let j = i + 1; j < labels.length; j++) {
            const a = labels[i];
            const b = labels[j];
            const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
            const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
            if (overlapX && overlapY) {
              const push = 3.2;
              if (a.y <= b.y) {
                a.y -= push;
                b.y += push;
              } else {
                a.y += push;
                b.y -= push;
              }
            }
          }
        }
      }

      labels.forEach((lbl) => {
        const clampedY = Math.max(pad.top + 18, Math.min(pad.top + plotH - lbl.h - 14, lbl.y));
        const isHovered = state.hoveredItem && state.hoveredItem.id === lbl.p.item.id;
        ctx.fillStyle = isHovered
          ? (light ? "#0f172a" : "#ffffff")
          : (light ? "rgba(15, 23, 42, 0.85)" : "rgba(226, 232, 240, 0.86)");
        ctx.font = isHovered ? "600 11px Inter, sans-serif" : "500 10.5px Inter, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(lbl.text, lbl.x, clampedY + lbl.h / 2);
      });
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // Canvas Interaction (Hover Tooltip & Click Drill-Down)
  function findHitPoint(clientX, clientY) {
    const rect = el.canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    let closest = null;
    let minDist = Infinity;
    for (const pt of state.renderedPoints) {
      const dx = mx - pt.px;
      const dy = my - pt.py;
      const dist = Math.hypot(dx, dy);
      if (dist <= pt.r + 6 && dist < minDist) {
        minDist = dist;
        closest = pt;
      }
    }
    return { closest, mx, my, rect };
  }

  function showTooltip(pt, mx, my, rect) {
    const data = currentData();
    if (!data) return;
    const item = pt.item;
    const ret = getItemReturn(item);
    const benchRet = getBenchmarkReturn(data);
    const alpha = ret !== null && benchRet !== null ? ret - benchRet : null;
    const vol = item.volatility[state.horizon];
    const hLabel = HORIZON_LABELS[state.horizon];

    el.tooltip.innerHTML = `
      <div class="tt-header">
        <span class="tt-dot" style="background:${escapeHtml(item.color)}"></span>
        <span class="tt-title">${escapeHtml(item.name)}</span>
      </div>
      ${item.theme_name ? `<div class="tt-theme">${escapeHtml(item.theme_name)}</div>` : `<div class="tt-theme">${item.subtheme_count} sub-themes</div>`}
      <div class="tt-grid">
        <span class="tt-key">${hLabel} Return</span>
        <span class="tt-val ${signClass(ret)}">${fmtPct(ret)}</span>
        <span class="tt-key">vs ${escapeHtml(data.benchmark.label)}</span>
        <span class="tt-val ${signClass(alpha)}">${fmtPct(alpha)}</span>
        <span class="tt-key">Ann. Vol (${hLabel})</span>
        <span class="tt-val">${fmtNum(vol, 1)}%</span>
        <span class="tt-key">Avg RS Rating</span>
        <span class="tt-val">${fmtNum(item.avg_rs, 1)}</span>
        <span class="tt-key">Avg 20D ADR%</span>
        <span class="tt-val">${fmtNum(item.avg_adr20, 2)}%</span>
        <span class="tt-key">Above 50 SMA</span>
        <span class="tt-val">${fmtNum(item.breadth_50sma, 0)}% (${item.stock_count} stocks)</span>
      </div>
      <div class="tt-footer">Click to inspect component stocks →</div>
    `;

    el.tooltip.classList.remove("hidden");
    const ttW = el.tooltip.offsetWidth;
    const ttH = el.tooltip.offsetHeight;
    let left = mx + 16;
    let top = my - 16;
    if (left + ttW > rect.width - 10) left = mx - ttW - 16;
    if (top + ttH > rect.height - 10) top = rect.height - ttH - 10;
    if (top < 10) top = 10;

    el.tooltip.style.left = `${left}px`;
    el.tooltip.style.top = `${top}px`;
  }

  el.canvas.addEventListener("mousemove", (e) => {
    const { closest, mx, my, rect } = findHitPoint(e.clientX, e.clientY);
    const prevId = state.hoveredItem ? state.hoveredItem.id : null;
    const nextId = closest ? closest.item.id : null;

    state.hoveredItem = closest ? closest.item : null;
    el.canvas.style.cursor = closest ? "pointer" : "crosshair";

    if (closest) {
      showTooltip(closest, mx, my, rect);
    } else {
      el.tooltip.classList.add("hidden");
    }

    if (prevId !== nextId) {
      const data = currentData();
      if (data) drawScatterPlot(data);
    }
  });

  el.canvas.addEventListener("mouseleave", () => {
    state.hoveredItem = null;
    el.tooltip.classList.add("hidden");
    const data = currentData();
    if (data) drawScatterPlot(data);
  });

  el.canvas.addEventListener("click", (e) => {
    const { closest } = findHitPoint(e.clientX, e.clientY);
    if (closest) {
      openDrawer(closest.item);
    }
  });

  // Leaderboard Table
  function renderLeaderboard(data) {
    const items = getFilteredItems(data);
    const benchRet = getBenchmarkReturn(data);
    el.leaderboardCount.textContent = `${items.length} ${state.level === "themes" ? "themes" : "sub-themes"}`;

    const enriched = items.map((item) => {
      const ret = getItemReturn(item);
      return {
        item,
        name: item.name,
        return: ret ?? -999,
        alpha: ret !== null && benchRet !== null ? ret - benchRet : -999,
        vol: item.volatility[state.horizon] ?? 0,
        avg_rs: item.avg_rs ?? 0,
        avg_adr20: item.avg_adr20 ?? 0,
        breadth_50sma: item.breadth_50sma ?? 0,
        stock_count: item.stock_count ?? 0,
      };
    });

    const { key, dir } = state.leaderSort;
    const mult = dir === "asc" ? 1 : -1;
    enriched.sort((a, b) => {
      if (key === "name") return a.name.localeCompare(b.name) * mult;
      return (a[key] - b[key]) * mult;
    });

    el.leaderboardBody.innerHTML = enriched
      .map(({ item, alpha }) => {
        const ret = getItemReturn(item);
        const vol = item.volatility[state.horizon];
        return `
          <tr data-item-id="${escapeHtml(item.id)}">
            <td>
              <div class="group-cell">
                <span class="legend-swatch" style="background:${escapeHtml(item.color)}"></span>
                <span><strong>${escapeHtml(item.name)}</strong>${item.theme_name ? `<span class="group-parent">${escapeHtml(item.theme_name)}</span>` : ""}</span>
              </div>
            </td>
            <td class="num mono ${signClass(ret)}">${fmtPct(ret)}</td>
            <td class="num mono ${signClass(alpha)}">${fmtPct(alpha)}</td>
            <td class="num mono">${fmtNum(vol, 1)}%</td>
            <td class="num"><span class="rs-pill ${rsClass(item.avg_rs)}">${fmtNum(item.avg_rs, 0)}</span></td>
            <td class="num mono">${fmtNum(item.avg_adr20, 2)}%</td>
            <td class="num mono">${fmtNum(item.breadth_50sma, 0)}%</td>
            <td class="num mono muted">${item.stock_count}</td>
          </tr>
        `;
      })
      .join("");

    el.leaderboardBody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const id = tr.dataset.itemId;
        const found = items.find((i) => i.id === id);
        if (found) openDrawer(found);
      });
    });
  }

  // Component Stocks Drill-Down Drawer
  function openDrawer(item) {
    const data = currentData();
    if (!data) return;
    state.activeDrawerItem = item;
    renderDrawer(item, data);
    el.drawerBackdrop.classList.remove("hidden");
    el.drawer.classList.add("open");
    el.drawer.setAttribute("aria-hidden", "false");
    drawScatterPlot(data);
  }

  function closeDrawer() {
    el.drawer.classList.remove("open");
    el.drawer.setAttribute("aria-hidden", "true");
    el.drawerBackdrop.classList.add("hidden");
    state.activeDrawerItem = null;
    const data = currentData();
    if (data) drawScatterPlot(data);
  }

  function renderDrawer(item, data) {
    const hLabel = HORIZON_LABELS[state.horizon];
    const ret = getItemReturn(item);
    const benchRet = getBenchmarkReturn(data);
    const alpha = ret !== null && benchRet !== null ? ret - benchRet : null;

    el.drawerBadgeDot.style.background = item.color;
    el.drawerParentTheme.textContent = item.theme_name || "Macro Theme";
    el.drawerTitle.textContent = item.name;
    el.drawerRetLabel.textContent = `${hLabel} Return`;
    el.drawerColRet.textContent = `${hLabel} %`;

    el.drawerRetVal.textContent = fmtPct(ret);
    el.drawerRetVal.className = `d-stat-val mono ${signClass(ret)}`;
    el.drawerAlphaVal.textContent = fmtPct(alpha);
    el.drawerAlphaVal.className = `d-stat-val mono ${signClass(alpha)}`;
    el.drawerRsVal.textContent = fmtNum(item.avg_rs, 1);
    el.drawerAdrVal.textContent = `${fmtNum(item.avg_adr20, 2)}%`;
    el.drawerBreadthVal.textContent = `${fmtNum(item.breadth_50sma, 0)}%`;

    const stocks = [...(item.stocks || [])];
    el.drawerStockCount.textContent = `${stocks.length} component stocks`;

    const { key, dir } = state.drawerSort;
    const mult = dir === "asc" ? 1 : -1;
    stocks.sort((a, b) => {
      if (key === "ticker") return a.ticker.localeCompare(b.ticker) * mult;
      const valA = key === "ret" ? (a.returns[state.horizon] ?? -999) : (a[key] ?? -999);
      const valB = key === "ret" ? (b.returns[state.horizon] ?? -999) : (b[key] ?? -999);
      return (valA - valB) * mult;
    });

    const sym = data.meta.currency_symbol;
    el.drawerStocksBody.innerHTML = stocks
      .map((s) => {
        const sRet = s.returns[state.horizon];
        const tvUrl = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(s.tv_symbol)}`;
        return `
          <tr>
            <td>
              <a class="tv-link" href="${tvUrl}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(s.tv_symbol)} on TradingView">
                <span>${escapeHtml(s.ticker)}</span>
                <span class="tv-ext">↗</span>
              </a>
            </td>
            <td class="num mono">${fmtPrice(s.price, sym)}</td>
            <td class="num mono ${signClass(sRet)}">${fmtPct(sRet)}</td>
            <td class="num"><span class="rs-pill ${rsClass(s.rs_rating)}">${s.rs_rating}</span></td>
            <td class="num mono">${fmtNum(s.adr20, 2)}%</td>
            <td class="num mono muted">${fmtPct(s.pct_from_52w_high, false)}</td>
            <td class="center">
              <span class="sma-dots" title="50 SMA: ${s.above_50sma ? "Above" : "Below"} | 200 SMA: ${s.above_200sma ? "Above" : "Below"}">
                <span class="sma-dot ${s.above_50sma ? "on" : ""}"></span>
                <span class="sma-dot ${s.above_200sma ? "on" : ""}"></span>
              </span>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // Event Wiring (Delegated for sidebar region switcher, nav links & collapsible groups)
  document.addEventListener("click", (e) => {
    const regBtn = e.target.closest("[data-region-toggle]");
    if (regBtn) {
      const targetRegion = regBtn.dataset.regionToggle;
      if (targetRegion !== state.region) {
        state.region = targetRegion;
        localStorage.setItem("gmt_region", targetRegion);
        state.selectedThemeId = null;
        closeDrawer();
        // Switch active view cleanly to the matching country tool if currently on Summary, Themes, or Watchlist
        if (state.market === "us-summary" && targetRegion === "india") {
          loadMarket("india-summary");
        } else if (state.market === "india-summary" && targetRegion === "us") {
          loadMarket("us-summary");
        } else if (state.market === "us" && targetRegion === "india") {
          loadMarket("india");
        } else if (state.market === "india" && targetRegion === "us") {
          loadMarket("us");
        } else if (state.market === "watchlist" && targetRegion === "india") {
          loadMarket("india-watchlist");
        } else if (state.market === "india-watchlist" && targetRegion === "us") {
          loadMarket("watchlist");
        } else {
          syncToggleButtons();
        }
      }
      return;
    }

    const mBtn = e.target.closest("[data-market]");
    if (mBtn) {
      const m = mBtn.dataset.market;
      const kbTab = mBtn.dataset.kbTab;
      if (kbTab) {
        state.activeKbTabId = kbTab;
        localStorage.setItem("gmt_kb_tab", kbTab);
        state.kbSearch = "";
        if (el.kbSearchInput) el.kbSearchInput.value = "";
        closeDrawer();
        loadMarket("knowledge-base");
        return;
      }
      if (m !== state.market) {
        state.selectedThemeId = null;
        closeDrawer();
        loadMarket(m);
      } else {
        closeMobileSidebar();
      }
      return;
    }

    const toggleBtn = e.target.closest(".sb-group-toggle");
    if (toggleBtn) {
      const grp = toggleBtn.closest(".sb-group");
      if (grp) {
        const isOpen = grp.classList.toggle("open");
        toggleBtn.setAttribute("aria-expanded", String(isOpen));
      }
    }
  });

  if (el.sbHomeBtn) {
    el.sbHomeBtn.addEventListener("click", () => {
      state.selectedThemeId = null;
      closeDrawer();
      loadMarket(state.region === "india" ? "india" : "us");
    });
  }

  if (el.btnMobileMenu) {
    el.btnMobileMenu.addEventListener("click", () => {
      const willOpen = !el.sidebar.classList.contains("open");
      el.sidebar.classList.toggle("open", willOpen);
      el.sidebarBackdrop.classList.toggle("hidden", !willOpen);
      el.btnMobileMenu.setAttribute("aria-expanded", String(willOpen));
    });
  }

  if (el.sidebarBackdrop) {
    el.sidebarBackdrop.addEventListener("click", closeMobileSidebar);
  }

  document.querySelectorAll("[data-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.level = btn.dataset.level;
      renderAll();
    });
  });

  document.querySelectorAll("[data-horizon]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.horizon = btn.dataset.horizon;
      renderAll();
    });
  });

  document.querySelectorAll("[data-xaxis]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.xaxis = btn.dataset.xaxis;
      renderAll();
    });
  });

  el.btnToggleLabels.addEventListener("click", () => {
    state.showLabels = !state.showLabels;
    renderAll();
  });

  el.btnClearFilter.addEventListener("click", () => {
    state.selectedThemeId = null;
    state.searchQuery = "";
    el.searchInput.value = "";
    renderAll();
  });

  el.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderAll();
  });

  // Leaderboard column sort
  document.querySelectorAll("#leaderboard-table th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.leaderSort.key === key) {
        state.leaderSort.dir = state.leaderSort.dir === "desc" ? "asc" : "desc";
      } else {
        state.leaderSort = { key, dir: key === "name" ? "asc" : "desc" };
      }
      document.querySelectorAll("#leaderboard-table th[data-sort]").forEach((h) => {
        h.classList.remove("active-sort", "asc", "desc");
      });
      th.classList.add("active-sort", state.leaderSort.dir);
      const data = currentData();
      if (data) renderLeaderboard(data);
    });
  });

  // Drawer column sort
  document.querySelectorAll(".drawer-table th[data-dsort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.dsort;
      if (state.drawerSort.key === key) {
        state.drawerSort.dir = state.drawerSort.dir === "desc" ? "asc" : "desc";
      } else {
        state.drawerSort = { key, dir: key === "ticker" ? "asc" : "desc" };
      }
      document.querySelectorAll(".drawer-table th[data-dsort]").forEach((h) => {
        h.classList.remove("active-sort", "asc", "desc");
      });
      th.classList.add("active-sort", state.drawerSort.dir);
      const data = currentData();
      if (data && state.activeDrawerItem) renderDrawer(state.activeDrawerItem, data);
    });
  });

  el.drawerClose.addEventListener("click", closeDrawer);
  el.drawerBackdrop.addEventListener("click", closeDrawer);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDrawer();
  });

  // =========================================================================
  // US Watchlist Tab (Finviz Screeners · Pre-Market % · Last 48h News)
  // =========================================================================

  async function loadWatchlist(forceFetch = false) {
    if (state.watchlistData && !forceFetch) {
      renderWatchlist();
      return;
    }
    el.wlRows.innerHTML = `<div class="wl-empty">Loading Finviz screeners...</div>`;
    try {
      let res = null;
      if (forceFetch) {
        // Bypass GitHub Pages 10-min CDN cache by reading latest committed JSON from raw.githubusercontent.com
        try {
          const rawTry = await fetch(
            `https://raw.githubusercontent.com/${GH_REPO}/main/public/data/us_watchlist.json?t=${Date.now()}`,
            { cache: "no-store" }
          );
          if (rawTry.ok) res = rawTry;
        } catch (_e) {
          // fallback to local/Pages JSON
        }
      }
      if (!res) {
        res = await fetch(`./data/us_watchlist.json?t=${Date.now()}`, { cache: "no-store" });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.watchlistData = await res.json();
      if (!state.activeScreenerId && state.watchlistData.screeners?.length) {
        state.activeScreenerId = state.watchlistData.screeners[0].id;
      }
      renderWatchlist();
    } catch (err) {
      el.wlRows.innerHTML = `<div class="wl-empty">Could not load data/us_watchlist.json (${escapeHtml(err.message)}). Run pipeline/fetch_finviz_watchlist.py or trigger the GitHub Action.</div>`;
    }
  }

  const GH_REPO = "jaiyow/market-themes-dashboard";
  const GH_WORKFLOW = "us_watchlist_refresh.yml";
  const GH_INDIA_WORKFLOW = "india_daily_update.yml";
  const GH_PAT_KEY = "gmt_gh_pat";

  function getGhPat() {
    return (localStorage.getItem(GH_PAT_KEY) || "").trim();
  }

  function syncGhDot() {
    const connected = Boolean(getGhPat());
    if (el.wlGearDot) {
      el.wlGearDot.classList.toggle("connected", connected);
    }
    document.querySelectorAll("[data-gh-dot]").forEach((dot) => {
      dot.classList.toggle("connected", connected);
    });
  }

  function openGhModal() {
    el.ghTokenInput.value = getGhPat();
    el.ghModalBackdrop.classList.remove("hidden");
    el.ghTokenModal.classList.remove("hidden");
    el.ghTokenInput.focus();
  }

  function closeGhModal() {
    el.ghModalBackdrop.classList.add("hidden");
    el.ghTokenModal.classList.add("hidden");
  }

  async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function refreshWatchlistLive() {
    const pat = getGhPat();
    if (!pat) {
      await loadWatchlist(true);
      el.wlStatusMsg.textContent = "Connect a GitHub token (⚙ GitHub) to trigger live Finviz runs from this button.";
      openGhModal();
      return;
    }

    el.wlRefreshBtn.disabled = true;
    el.wlRefreshBtn.classList.add("spinning");
    el.wlRefreshLabel.textContent = "Running...";
    el.wlStatusMsg.textContent = "Triggering Finviz workflow on GitHub Actions...";

    const ghHeaders = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${pat}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };

    try {
      const dispatchTime = Date.now();
      const dispRes = await fetch(
        `https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`,
        {
          method: "POST",
          headers: { ...ghHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ref: "main" }),
        }
      );

      if (dispRes.status === 401 || dispRes.status === 403) {
        let ghMsg = "";
        try {
          const errJson = await dispRes.json();
          ghMsg = errJson.message ? ` (${errJson.message})` : "";
        } catch (_e) {}
        // Still reload latest committed snapshot from GitHub so user sees the freshest scheduled run
        await loadWatchlist(true);
        el.wlStatusMsg.innerHTML = `GitHub token rejected${escapeHtml(ghMsg)} — needs <strong>Actions: Read &amp; Write</strong> on <code>${GH_REPO}</code>. Reloaded latest snapshot · <a href="#" id="wl-fix-tok-link" style="color:#f59e0b;text-decoration:underline;">Update Token</a> · <a href="https://github.com/${GH_REPO}/actions/workflows/${GH_WORKFLOW}" target="_blank" rel="noopener noreferrer" style="color:#10d876;text-decoration:underline;">Run on GitHub ↗</a>`;
        const fixLink = document.getElementById("wl-fix-tok-link");
        if (fixLink) fixLink.addEventListener("click", (ev) => { ev.preventDefault(); openGhModal(); });
        return;
      }
      if (!dispRes.ok) {
        throw new Error(`GitHub dispatch failed (HTTP ${dispRes.status})`);
      }

      el.wlStatusMsg.textContent = "Workflow queued on GitHub (~45-75s)...";

      // Poll workflow run status until completed (max ~3 minutes)
      let runId = null;
      let runUrl = `https://github.com/${GH_REPO}/actions/workflows/${GH_WORKFLOW}`;
      let completed = false;

      for (let attempt = 0; attempt < 36; attempt++) {
        await sleep(5000);
        const runsRes = await fetch(
          `https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/runs?event=workflow_dispatch&per_page=3`,
          { headers: ghHeaders, cache: "no-store" }
        );
        if (!runsRes.ok) continue;
        const runsJson = await runsRes.json();
        const runs = runsJson.workflow_runs || [];
        const match =
          (runId && runs.find((r) => r.id === runId)) ||
          runs.find((r) => new Date(r.created_at).getTime() >= dispatchTime - 15000);

        if (match) {
          runId = match.id;
          runUrl = match.html_url;
          if (match.status === "completed") {
            if (match.conclusion !== "success") {
              throw new Error(`GitHub Action ended with '${match.conclusion}'. Check Actions log.`);
            }
            completed = true;
            break;
          }
          el.wlStatusMsg.innerHTML = `GitHub Action: <strong>${escapeHtml(match.status)}</strong> · <a href="${escapeHtml(runUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:underline;">View Run ↗</a>`;
        }
      }

      if (!completed) {
        el.wlStatusMsg.innerHTML = `Still running on GitHub · <a href="${escapeHtml(runUrl)}" target="_blank" rel="noopener noreferrer" style="color:#10d876;text-decoration:underline;">Open Run ↗</a>`;
        return;
      }

      // Fetch directly from raw.githubusercontent.com first to bypass GitHub Pages CDN cache lag
      el.wlStatusMsg.textContent = "Workflow complete! Loading fresh Finviz snapshot...";
      const [rawRes, rawUsThemes, rawMktSum] = await Promise.all([
        fetch(`https://raw.githubusercontent.com/${GH_REPO}/main/public/data/us_watchlist.json?t=${Date.now()}`, { cache: "no-store" }).catch(() => null),
        fetchFreshJson("data/us.json", true).catch(() => null),
        fetchFreshJson("data/market_summary.json", true).catch(() => null),
      ]);
      if (rawUsThemes) state.cache.us = rawUsThemes;
      if (rawMktSum) state.marketSummaryData = rawMktSum;
      if (rawRes && rawRes.ok) {
        state.watchlistData = await rawRes.json();
        if (!state.activeScreenerId && state.watchlistData.screeners?.length) {
          state.activeScreenerId = state.watchlistData.screeners[0].id;
        }
        renderWatchlist();
      } else {
        await loadWatchlist(true);
      }
      if (state.market === "us-summary" && state.marketSummaryData) {
        renderMarketSummary("us");
      }
      el.wlStatusMsg.textContent = "Refreshed live from GitHub Actions ✓";
    } catch (err) {
      el.wlStatusMsg.textContent = `Refresh error: ${err.message}`;
    } finally {
      el.wlRefreshBtn.disabled = false;
      el.wlRefreshBtn.classList.remove("spinning");
      el.wlRefreshLabel.textContent = "Refresh";
    }
  }

  function renderWatchlist() {
    const data = state.watchlistData;
    if (!data || !data.screeners?.length) {
      el.wlRows.innerHTML = `<div class="wl-empty">No Finviz screeners available.</div>`;
      return;
    }

    const wlTime = formatRefreshStamp(data.meta.generated_at_utc) || data.meta.display_time;
    el.wlTimestamp.textContent = `Refreshed: ${wlTime}`;
    setTabTimestamp(`US WATCHLIST · ${wlTime}`, `Refreshed: ${wlTime}`);
    el.footerCoverage.textContent = `${data.meta.screener_count} Finviz screeners · ${data.meta.unique_ticker_count} unique US tickers · ${data.meta.news_lookback_hours}h news`;

    // Render screener pill tabs
    el.wlScreenerTabs.innerHTML = data.screeners
      .map((sc) => {
        const isActive = sc.id === state.activeScreenerId;
        const c = sc.color || "#f59e0b";
        return `
          <button
            type="button"
            class="wl-tab-pill ${isActive ? "active" : ""}"
            data-screener-id="${escapeHtml(sc.id)}"
            style="--tab-color:${escapeHtml(c)};--tab-border:${hexToRgba(c, 0.55)};--tab-bg-active:${hexToRgba(c, 0.24)};"
          >
            <span class="wl-tab-icon">${escapeHtml(sc.icon || "●")}</span>
            <span>${escapeHtml(sc.name)}</span>
            <span class="wl-tab-count">${sc.count}</span>
          </button>
        `;
      })
      .join("");

    el.wlScreenerTabs.querySelectorAll(".wl-tab-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeScreenerId = btn.dataset.screenerId;
        renderWatchlist();
      });
    });

    const active = data.screeners.find((s) => s.id === state.activeScreenerId) || data.screeners[0];
    el.wlActiveTitle.textContent = active.name;
    el.wlActiveCount.textContent = `${active.count} Tickers`;
    el.wlNewsOnlyBtn.classList.toggle("active", state.wlNewsOnly);

    const q = state.wlLookup.trim().toLowerCase();
    const filtered = (active.items || []).filter((item) => {
      const hasNews = item.news && item.news.length > 0;
      if (state.wlNewsOnly && !hasNews) return false;
      if (state.wlTagFilter) {
        const hasTag = (item.news || []).some((n) => (n.tags || []).includes(state.wlTagFilter));
        if (!hasTag) return false;
      }
      if (q) {
        const matchTicker = item.ticker.toLowerCase().includes(q);
        const matchTheme = (item.theme || "").toLowerCase().includes(q);
        const matchNews = (item.news || []).some((n) => (n.title || "").toLowerCase().includes(q));
        if (!matchTicker && !matchTheme && !matchNews) return false;
      }
      return true;
    });

    el.wlNamesCount.textContent = `${filtered.length} Names`;

    if (filtered.length === 0) {
      el.wlRows.innerHTML = `<div class="wl-empty">No tickers match current filters.</div>`;
      return;
    }

    const flagColor = active.color || "#f59e0b";
    el.wlRows.innerHTML = filtered
      .map((item) => {
        const pm = item.premarket_pct ?? 0;
        const pmClass = pm > 0 ? "pos" : pm < 0 ? "neg" : "";
        const pmSign = pm > 0 ? "+" : "";
        const pmSourceTitle =
          item.premarket_source === "premarket"
            ? "Live Pre-Market %"
            : item.premarket_source === "gap"
            ? "Finviz Gap %"
            : "Session Change %";
        const tvUrl = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(item.tv_symbol || item.ticker)}`;
        const topNews = item.news && item.news.length > 0 ? item.news[0] : null;

        let newsHtml = `<div class="wl-news-line"><span class="wl-no-news">No news in last 48h</span></div>`;
        if (topNews) {
          const impactHtml = topNews.impact
            ? `<span class="wl-impact-pill">Impact ${topNews.impact}</span>`
            : "";
          const tagsHtml = (topNews.tags || [])
            .map((tg) => `<span class="wl-cat-pill ${tg === "OFFERING" ? "tag-warn" : ""}">${escapeHtml(tg)}</span>`)
            .join("");
          const copyPayload = `${item.ticker} (${pmSign}${pm.toFixed(1)}%) — ${topNews.title}`;
          newsHtml = `
            <div class="wl-news-line">
              <div class="wl-news-content">
                <span class="wl-news-time">${escapeHtml(topNews.day_time)} &nbsp;${escapeHtml(topNews.age)}</span>
                ${impactHtml}
                ${tagsHtml}
                <a class="wl-headline" href="${escapeHtml(topNews.url || tvUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(topNews.title)}">${escapeHtml(topNews.title)}</a>
              </div>
              <button type="button" class="wl-copy-btn" data-copy="${escapeHtml(copyPayload)}">Copy</button>
            </div>
          `;
        }

        return `
          <div class="wl-stock-block">
            <div class="wl-stock-main">
              <div class="wl-ticker-cell">
                <span class="wl-flag" style="--flag-color:${escapeHtml(flagColor)}">⚑</span>
                <a class="wl-ticker-link" href="${tvUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.ticker)}</a>
              </div>
              <div class="wl-num ${pmClass}" title="${pmSourceTitle}">${pmSign}${pm.toFixed(1)}%</div>
              <div class="wl-num">${item.price !== null ? item.price.toFixed(2) : "--"}</div>
              <div class="wl-num">${item.adr_pct !== null ? item.adr_pct.toFixed(1) + "%" : "--"}</div>
              <div class="wl-theme-cell" title="${escapeHtml(item.theme)}">${escapeHtml(item.theme)}</div>
            </div>
            ${newsHtml}
          </div>
        `;
      })
      .join("");

    el.wlRows.querySelectorAll(".wl-copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy || "");
          btn.textContent = "Copied";
          btn.classList.add("copied");
          setTimeout(() => {
            btn.textContent = "Copy";
            btn.classList.remove("copied");
          }, 1200);
        } catch (_e) {
          // ignore clipboard errors on non-https
        }
      });
    });
  }

  el.wlRefreshBtn.addEventListener("click", refreshWatchlistLive);
  el.wlGhConfigBtn.addEventListener("click", openGhModal);
  el.ghModalClose.addEventListener("click", closeGhModal);
  el.ghModalBackdrop.addEventListener("click", closeGhModal);
  el.ghTokenSave.addEventListener("click", () => {
    const val = el.ghTokenInput.value.trim();
    if (val) {
      localStorage.setItem(GH_PAT_KEY, val);
    }
    syncGhDot();
    closeGhModal();
    el.wlStatusMsg.textContent = "GitHub token saved. Click Refresh to trigger live updates.";
    setIndiaRefreshStatus("GitHub token saved. Click Refresh All to run live NSE updates.");
  });
  el.ghTokenClear.addEventListener("click", () => {
    localStorage.removeItem(GH_PAT_KEY);
    el.ghTokenInput.value = "";
    syncGhDot();
    closeGhModal();
    el.wlStatusMsg.textContent = "GitHub token cleared.";
    setIndiaRefreshStatus("GitHub token cleared.");
  });
  syncGhDot();
  el.wlNewsOnlyBtn.addEventListener("click", () => {
    state.wlNewsOnly = !state.wlNewsOnly;
    renderWatchlist();
  });
  el.wlTagFilter.addEventListener("change", (e) => {
    state.wlTagFilter = e.target.value;
    renderWatchlist();
  });
  el.wlLookupInput.addEventListener("input", (e) => {
    state.wlLookup = e.target.value;
    renderWatchlist();
  });

  // =========================================================================
  // India Watchlist Tab & Unified "Refresh All India Data" Engine
  // =========================================================================

  function setIndiaRefreshStatus(htmlOrText, isHtml = false) {
    [el.iwlStatusMsg, el.indiaTopStatus].forEach((node) => {
      if (!node) return;
      if (!htmlOrText) {
        node.textContent = "";
        if (node === el.indiaTopStatus) node.classList.add("hidden");
        return;
      }
      if (node === el.indiaTopStatus && (state.market === "india" || state.market === "india-watchlist")) {
        node.classList.remove("hidden");
      }
      if (isHtml) node.innerHTML = htmlOrText;
      else node.textContent = htmlOrText;
    });
  }

  function setIndiaRefreshSpinning(isRunning) {
    [el.iwlRefreshBtn, el.indiaTopRefreshBtn].forEach((btn) => {
      if (!btn) return;
      btn.disabled = isRunning;
      btn.classList.toggle("spinning", isRunning);
    });
    document.querySelectorAll(".india-refresh-label").forEach((lbl) => {
      lbl.textContent = isRunning ? "Refreshing..." : "Refresh All";
    });
  }

  async function fetchFreshJson(relPath, preferRaw = false) {
    const bust = `t=${Date.now()}`;
    if (preferRaw) {
      try {
        const rawRes = await fetch(
          `https://raw.githubusercontent.com/${GH_REPO}/main/public/${relPath}?${bust}`,
          { cache: "no-store" }
        );
        if (rawRes.ok) return await rawRes.json();
      } catch (_e) {
        // fallback to relative URL
      }
    }
    const localRes = await fetch(`./${relPath}?${bust}`, { cache: "no-store" });
    if (!localRes.ok) throw new Error(`HTTP ${localRes.status}`);
    return await localRes.json();
  }

  async function reloadAllIndiaDatasets(preferRaw = true) {
    const [indiaThemes, indiaWl, kbJson, usThemes, usWl, mktSum] = await Promise.all([
      fetchFreshJson("data/india.json", preferRaw).catch(() => null),
      fetchFreshJson("data/india_watchlist.json", preferRaw).catch(() => null),
      fetchFreshJson("data/knowledge_base.json", preferRaw).catch(() => null),
      fetchFreshJson("data/us.json", preferRaw).catch(() => null),
      fetchFreshJson("data/us_watchlist.json", preferRaw).catch(() => null),
      fetchFreshJson("data/market_summary.json", preferRaw).catch(() => null),
    ]);
    if (indiaThemes) state.cache.india = indiaThemes;
    if (indiaWl) state.indiaWatchlistData = indiaWl;
    if (usThemes) state.cache.us = usThemes;
    if (usWl) state.watchlistData = usWl;
    if (mktSum) state.marketSummaryData = mktSum;
    if (kbJson) {
      state.kbData = kbJson;
      syncSidebarKbTabs();
    }
    if ((state.market === "india" || state.market === "us") && state.cache[state.market]) {
      renderAll();
    } else if ((state.market === "india-summary" || state.market === "us-summary") && state.marketSummaryData) {
      renderMarketSummary(state.market === "india-summary" ? "india" : "us");
    } else if (state.market === "india-watchlist" && state.indiaWatchlistData) {
      renderIndiaWatchlist();
    } else if (state.market === "watchlist" && state.watchlistData) {
      renderWatchlist();
    } else if (state.market === "knowledge-base" && state.kbData) {
      renderKnowledgeBase();
    }
  }

  async function refreshAllIndiaDataLive() {
    setIndiaRefreshSpinning(true);
    setIndiaRefreshStatus("Checking for live refresh runner...");

    try {
      // 1. Local server.py fast-path (if running locally on localhost/127.0.0.1)
      const isLocal =
        window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
      if (isLocal) {
        setIndiaRefreshStatus("Running live NSE MCP Themes + 3 Watchlists ETL locally...");
        try {
          const localApi = await fetch("/api/refresh-india", { method: "POST" });
          if (localApi.ok) {
            const payload = await localApi.json();
            if (payload.india) state.cache.india = payload.india;
            if (payload.india_watchlist) state.indiaWatchlistData = payload.india_watchlist;
            await reloadAllIndiaDatasets(false);
            setIndiaRefreshStatus("Refreshed all India Themes & Watchlists live ✓");
            return;
          }
        } catch (_e) {
          // Static dev server without /api/refresh-india -> fall through to GitHub Actions
        }
      }

      // 2. GitHub Pages live workflow_dispatch path
      const pat = getGhPat();
      if (!pat) {
        await reloadAllIndiaDatasets(true);
        setIndiaRefreshStatus(
          "Reloaded latest GitHub snapshot · Connect token (⚙ GitHub) to trigger live NSE runs."
        );
        openGhModal();
        return;
      }

      setIndiaRefreshStatus("Triggering India Themes + Watchlists workflow on GitHub Actions...");
      const ghHeaders = {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${pat}`,
        "X-GitHub-Api-Version": "2022-11-28",
      };

      const dispatchTime = Date.now();
      const dispRes = await fetch(
        `https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_INDIA_WORKFLOW}/dispatches`,
        {
          method: "POST",
          headers: { ...ghHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ref: "main" }),
        }
      );

      if (dispRes.status === 401 || dispRes.status === 403) {
        let ghMsg = "";
        try {
          const errJson = await dispRes.json();
          ghMsg = errJson.message ? ` (${errJson.message})` : "";
        } catch (_e) {}
        await reloadAllIndiaDatasets(true);
        setIndiaRefreshStatus(
          `Token rejected${escapeHtml(ghMsg)} — needs <strong>Actions: Read &amp; Write</strong>. Reloaded latest snapshot · <a href="https://github.com/${GH_REPO}/actions/workflows/${GH_INDIA_WORKFLOW}" target="_blank" rel="noopener noreferrer" style="color:#10d876;text-decoration:underline;">Run on GitHub ↗</a>`,
          true
        );
        return;
      }
      if (!dispRes.ok) {
        throw new Error(`GitHub dispatch failed (HTTP ${dispRes.status})`);
      }

      setIndiaRefreshStatus("NSE MCP + Watchlists workflow queued (~60-110s)...");

      let runId = null;
      let runUrl = `https://github.com/${GH_REPO}/actions/workflows/${GH_INDIA_WORKFLOW}`;
      let completed = false;

      for (let attempt = 0; attempt < 48; attempt++) {
        await sleep(5000);
        const runsRes = await fetch(
          `https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_INDIA_WORKFLOW}/runs?event=workflow_dispatch&per_page=3`,
          { headers: ghHeaders, cache: "no-store" }
        );
        if (!runsRes.ok) continue;
        const runsJson = await runsRes.json();
        const runs = runsJson.workflow_runs || [];
        const match =
          (runId && runs.find((r) => r.id === runId)) ||
          runs.find((r) => new Date(r.created_at).getTime() >= dispatchTime - 15000);

        if (match) {
          runId = match.id;
          runUrl = match.html_url;
          if (match.status === "completed") {
            if (match.conclusion !== "success") {
              throw new Error(`GitHub Action ended with '${match.conclusion}'. Check Actions log.`);
            }
            completed = true;
            break;
          }
          setIndiaRefreshStatus(
            `NSE Refresh: <strong>${escapeHtml(match.status)}</strong> · <a href="${escapeHtml(runUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:underline;">View Run ↗</a>`,
            true
          );
        }
      }

      if (!completed) {
        setIndiaRefreshStatus(
          `Still running on GitHub · <a href="${escapeHtml(runUrl)}" target="_blank" rel="noopener noreferrer" style="color:#10d876;text-decoration:underline;">Open Run ↗</a>`,
          true
        );
        return;
      }

      setIndiaRefreshStatus("Workflow complete! Loading fresh India Themes & 3 Watchlists...");
      await reloadAllIndiaDatasets(true);
      setIndiaRefreshStatus("Refreshed all India Themes & Watchlists live ✓");
    } catch (err) {
      setIndiaRefreshStatus(`Refresh error: ${err.message}`);
    } finally {
      setIndiaRefreshSpinning(false);
    }
  }

  if (el.iwlRefreshBtn) el.iwlRefreshBtn.addEventListener("click", refreshAllIndiaDataLive);
  if (el.indiaTopRefreshBtn) el.indiaTopRefreshBtn.addEventListener("click", refreshAllIndiaDataLive);
  if (el.iwlGhConfigBtn) el.iwlGhConfigBtn.addEventListener("click", openGhModal);
  if (el.indiaTopGhBtn) el.indiaTopGhBtn.addEventListener("click", openGhModal);

  async function loadIndiaWatchlist(forceFetch = false) {
    if (state.indiaWatchlistData && !forceFetch) {
      renderIndiaWatchlist();
      return;
    }
    el.iwlCards.innerHTML = `<div class="wl-empty">Loading India Watchlist (TheWrap + NSE MCP)...</div>`;
    try {
      const localData = await fetchFreshJson("data/india_watchlist.json", forceFetch);
      // If GitHub Pages CDN served an older cached copy than raw.githubusercontent.com, transparently upgrade to fresher raw snapshot
      state.indiaWatchlistData = localData;
      renderIndiaWatchlist();
      if (!forceFetch && window.location.hostname.endsWith("github.io")) {
        fetchFreshJson("data/india_watchlist.json", true)
          .then((rawData) => {
            const locTs = localData?.meta?.generated_at_utc || "";
            const rawTs = rawData?.meta?.generated_at_utc || "";
            if (rawTs && rawTs > locTs) {
              state.indiaWatchlistData = rawData;
              if (state.market === "india-watchlist") renderIndiaWatchlist();
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      el.iwlCards.innerHTML = `<div class="wl-empty">Could not load data/india_watchlist.json (${escapeHtml(err.message)}).</div>`;
    }
  }

  function drawIndiaStockCardCanvas(canvas, item) {
    const ch = item.chart;
    if (!ch || !ch.dates || ch.dates.length < 2) return;

    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(320, Math.floor(rect.width));
    const H = Math.max(300, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);

    const n = ch.dates.length;
    const padL = 8;
    const padR = 54;
    const plotW = W - padL - padR;

    // 3 Pane vertical bands: Price (0..62%), Traded Vol (65..81%), Delivered Vol (84..96%)
    const p1Top = 10, p1Bot = Math.floor(H * 0.60);
    const p2Top = p1Bot + 14, p2Bot = Math.floor(H * 0.78);
    const p3Top = p2Bot + 14, p3Bot = H - 20;

    // Pane 1 Y domain (include OHLC + Fib levels)
    let pMin = Infinity, pMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (ch.l[i] !== null && ch.l[i] < pMin) pMin = ch.l[i];
      if (ch.h[i] !== null && ch.h[i] > pMax) pMax = ch.h[i];
    }
    const pSpan = Math.max(1, pMax - pMin);
    pMin -= pSpan * 0.05;
    pMax += pSpan * 0.05;

    const xAt = (i) => padL + ((i + 0.5) / n) * plotW;
    const y1At = (v) => p1Top + (p1Bot - p1Top) * (1 - (v - pMin) / (pMax - pMin));

    // Subtle Grid
    const light = isLightMode();
    c.strokeStyle = light ? "rgba(15,23,42,0.08)" : "rgba(148,163,184,0.08)";
    c.lineWidth = 1;
    const yTicks = niceTicks(pMin, pMax, 5);
    c.font = "500 10px 'JetBrains Mono', monospace";
    yTicks.forEach((t) => {
      const y = y1At(t);
      if (y < p1Top || y > p1Bot) return;
      c.beginPath();
      c.moveTo(padL, y);
      c.lineTo(padL + plotW, y);
      c.stroke();
      c.fillStyle = light ? "#475569" : "#8a9bb5";
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillText(t.toFixed(0), padL + plotW + 5, y);
    });

    // Fibonacci Retracement Dashed Lines
    (item.ta.fib_levels || []).forEach((fib) => {
      if (fib.ratio === 0 || fib.ratio === 1) return; // keep middle retracements crisp
      const y = y1At(fib.price);
      if (y < p1Top || y > p1Bot) return;
      c.save();
      c.setLineDash([4, 4]);
      c.strokeStyle = hexToRgba(fib.color, 0.55);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(padL, y);
      c.lineTo(padL + plotW, y);
      c.stroke();
      c.restore();

      c.fillStyle = hexToRgba(fib.color, 0.85);
      c.font = "600 9px 'JetBrains Mono', monospace";
      c.textAlign = "right";
      c.textBaseline = "bottom";
      c.fillText(`${(fib.ratio * 100).toFixed(1)}%`, padL + plotW - 3, y - 1);
    });

    // Moving Averages (EMA 8, EMA 21, SMA 50, SMA 200)
    const maSeries = [
      { arr: ch.ema8, color: light ? "#0284c7" : "#38bdf8", lw: 1.1 },
      { arr: ch.ema21, color: "#f59e0b", lw: 1.3 },
      { arr: ch.sma50, color: "#ec4899", lw: 1.5 },
      { arr: ch.sma200, color: light ? "#334155" : "#e2e8f0", lw: 1.6 },
    ];
    maSeries.forEach(({ arr, color, lw }) => {
      if (!arr) return;
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        const val = arr[i];
        if (val === null || val === undefined || val < pMin * 0.9 || val > pMax * 1.1) continue;
        const x = xAt(i), y = y1At(val);
        if (!started) { c.moveTo(x, y); started = true; } else { c.lineTo(x, y); }
      }
      c.stroke();
    });

    // Candlesticks
    const cw = Math.max(1.8, (plotW / n) * 0.64);
    for (let i = 0; i < n; i++) {
      const o = ch.o[i], h = ch.h[i], l = ch.l[i], cl = ch.c[i];
      if (o === null || cl === null) continue;
      const x = xAt(i);
      const up = cl >= o;
      const col = up ? "#10b981" : "#f43f5e";
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, y1At(h));
      c.lineTo(x, y1At(l));
      c.stroke();
      const yTop = y1At(Math.max(o, cl));
      const yBot = y1At(Math.min(o, cl));
      c.fillRect(x - cw / 2, yTop, cw, Math.max(1.2, yBot - yTop));
    }

    // LTP Right-Axis Highlight Pill
    const ltpY = y1At(item.ta.ltp);
    c.fillStyle = item.ta.chg_1d_pct >= 0 ? "#10b981" : "#f43f5e";
    roundRect(c, padL + plotW + 2, ltpY - 8, 48, 16, 3);
    c.fill();
    c.fillStyle = "#04120a";
    c.font = "700 9.5px 'JetBrains Mono', monospace";
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(item.ta.ltp.toFixed(0), padL + plotW + 5, ltpY);

    // Pane 2: Traded Volume
    const maxV = Math.max(1, ...ch.v);
    c.strokeStyle = "rgba(148,163,184,0.14)";
    c.beginPath();
    c.moveTo(padL, p2Top - 2);
    c.lineTo(padL + plotW, p2Top - 2);
    c.stroke();

    c.fillStyle = "#64748b";
    c.font = "600 9px Inter, sans-serif";
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillText("TRADED VOL", padL + 2, p2Top);

    for (let i = 0; i < n; i++) {
      const v = ch.v[i] || 0;
      const bh = ((v / maxV) * (p2Bot - p2Top - 8));
      const up = ch.c[i] >= ch.o[i];
      c.fillStyle = up ? "rgba(16,185,129,0.65)" : "rgba(244,63,94,0.65)";
      c.fillRect(xAt(i) - cw / 2, p2Bot - bh, cw, bh);
    }

    // Pane 3: Delivered Volume (Separate Pane)
    const maxDV = Math.max(1, ...ch.dv);
    c.strokeStyle = "rgba(148,163,184,0.14)";
    c.beginPath();
    c.moveTo(padL, p3Top - 2);
    c.lineTo(padL + plotW, p3Top - 2);
    c.stroke();

    c.fillStyle = "#38bdf8";
    c.font = "600 9px Inter, sans-serif";
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillText("DELIVERED VOL", padL + 2, p3Top);

    for (let i = 0; i < n; i++) {
      const dv = ch.dv[i] || 0;
      const dp = ch.dp[i] || 0;
      const bh = ((dv / maxDV) * (p3Bot - p3Top - 8));
      c.fillStyle = dp >= 50 ? "rgba(56,189,248,0.85)" : dp >= 35 ? "rgba(129,140,248,0.75)" : "rgba(148,163,184,0.55)";
      c.fillRect(xAt(i) - cw / 2, p3Bot - bh, cw, bh);
    }

    // Bottom Date Labels
    c.fillStyle = "#64748b";
    c.font = "500 9.5px 'JetBrains Mono', monospace";
    c.textAlign = "center";
    c.textBaseline = "top";
    const step = Math.max(1, Math.floor(n / 6));
    for (let i = 0; i < n; i += step) {
      c.fillText(ch.dates[i].slice(5), xAt(i), p3Bot + 4);
    }
  }

  function formatFilingValueSuffix(valRaw, headline) {
    if (!valRaw) return "";
    const s = String(valRaw).trim();
    if (!s || s === "-" || s === "—") return "";
    const hlLower = String(headline || "").toLowerCase();
    // Avoid duplicating value if headline already contains the exact value text
    const digitsOnly = s.replace(/[^\d]/g, "");
    if (digitsOnly.length >= 2 && hlLower.replace(/,/g, "").includes(digitsOnly)) {
      return "";
    }
    if (s.includes("₹") || /\b(cr|usd|eur|mn|million|billion)\b/i.test(s)) {
      return ` (${escapeHtml(s)})`;
    }
    const num = Number(s.replace(/,/g, ""));
    if (!Number.isNaN(num) && num > 0) {
      const scaled = num >= 1e7 ? num / 1e7 : num;
      return ` (₹${scaled.toLocaleString("en-IN", { maximumFractionDigits: scaled >= 100 ? 0 : 1 })} Cr)`;
    }
    return ` (${escapeHtml(s)})`;
  }

  function formatCleanCr(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "--";
    let num = Number(val);
    if (num > 500000) num = num / 1e7;
    return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: num >= 100 ? 0 : 1 })} Cr`;
  }

  function formatCleanEps(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "--";
    let num = Number(val);
    if (Math.abs(num) > 5000) num = num / 1e7;
    return `₹${num.toFixed(2)}`;
  }

  function fmtSignedNumPct(val, digits = 1) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "--";
    const num = Number(val);
    return `${num > 0 ? "+" : ""}${num.toFixed(digits)}%`;
  }

  function rsTriggerTagClass(cat) {
    if (cat === "order") return "rs-tag-order";
    if (cat === "capacity") return "rs-tag-capacity";
    if (cat === "turnaround") return "rs-tag-turnaround";
    if (cat === "strategic") return "rs-tag-policy";
    return "rs-tag-upgrade";
  }

  function deltaColorClass(strVal) {
    if (!strVal || strVal === "--") return "muted";
    const s = String(strVal);
    if (s.startsWith("+") || s.includes("Turned Profit") || s.includes("Narrowed")) return "pos";
    if (s.startsWith("-") || s.includes("Turned Loss") || s.includes("Widened")) return "neg";
    return "";
  }

  function buildRsTriggerChartSvg(triggerChart) {
    if (!triggerChart || !triggerChart.length) return "";
    const light = isLightMode();
    const gridStroke = light ? "#cbd5e1" : "#334155";
    const axisStroke = light ? "#94a3b8" : "#475569";
    const axisText = light ? "#475569" : "#94a3b8";
    const labelText = light ? "#1e293b" : "#cbd5e1";
    const countValFill = light ? "#1d4ed8" : "#93c5fd";
    const retValFill = light ? "#047857" : "#6ee7b7";

    const groups = triggerChart.slice(0, 5);
    const maxCountRaw = Math.max(10, ...groups.map((g) => g.count || 0));
    const maxCount = Math.ceil(maxCountRaw / 5) * 5;
    const maxRetRaw = Math.max(40, ...groups.map((g) => Math.max(0, g.median_return_pct || 0)));
    const maxRet = Math.ceil(maxRetRaw / 40) * 40;

    const yTop = 22;
    const yBot = 182;
    const chartH = yBot - yTop;
    const xLeft = 56;
    const xRight = 514;
    const slotW = (xRight - xLeft) / groups.length;

    let gridSvg = "";
    for (let step = 0; step <= 4; step++) {
      const frac = step / 4;
      const y = yBot - frac * chartH;
      const cTick = Math.round(frac * maxCount);
      const rTick = Math.round(frac * maxRet);
      const sw = step === 0 ? 1.5 : 1;
      const st = step === 0 ? axisStroke : gridStroke;
      gridSvg += `
        <line x1="${xLeft}" y1="${y}" x2="${xRight}" y2="${y}" stroke="${st}" stroke-width="${sw}"/>
        <text x="${xLeft - 8}" y="${y + 4}" fill="${axisText}" font-size="11" text-anchor="end">${cTick}</text>
        <text x="${xRight + 8}" y="${y + 4}" fill="${axisText}" font-size="11" text-anchor="start">${rTick}%</text>
      `;
    }

    let barsSvg = "";
    groups.forEach((g, i) => {
      const cx = xLeft + slotW * (i + 0.5);
      const bw = Math.min(28, Math.floor(slotW * 0.28));
      const cH = Math.max(3, ((g.count || 0) / maxCount) * chartH);
      const rVal = Math.max(0, g.median_return_pct || 0);
      const rH = Math.max(3, (rVal / maxRet) * chartH);
      const cY = yBot - cH;
      const rY = yBot - rH;
      const parts = String(g.label || "").split(" / ");
      const line1 = parts[0] || g.label;
      const line2 = parts[1] ? `/ ${parts[1]}` : "";

      barsSvg += `
        <rect x="${cx - bw - 2}" y="${cY}" width="${bw}" height="${cH}" rx="4" fill="#3b82f6"/>
        <text x="${cx - bw / 2 - 2}" y="${cY - 5}" fill="${countValFill}" font-size="10" font-weight="700" text-anchor="middle">${g.count}</text>
        <rect x="${cx + 2}" y="${rY}" width="${bw}" height="${rH}" rx="4" fill="#10b981"/>
        <text x="${cx + bw / 2 + 2}" y="${rY - 5}" fill="${retValFill}" font-size="10" font-weight="700" text-anchor="middle">${rVal.toFixed(0)}%</text>
        <text x="${cx}" y="200" fill="${labelText}" font-size="10.5" text-anchor="middle">${escapeHtml(line1)}</text>
        ${line2 ? `<text x="${cx}" y="213" fill="${labelText}" font-size="10.5" text-anchor="middle">${escapeHtml(line2)}</text>` : ""}
      `;
    });

    return `
      <svg viewBox="0 0 575 232" width="100%" height="225" role="img" aria-label="Bar chart comparing stock counts and median returns across outperformance triggers">
        ${gridSvg}
        <text x="15" y="102" fill="${axisText}" font-size="11" text-anchor="middle" transform="rotate(-90 15 102)">Number of Stocks</text>
        <text x="562" y="102" fill="${axisText}" font-size="11" text-anchor="middle" transform="rotate(90 562 102)">Median Return (%)</text>
        ${barsSvg}
      </svg>
    `;
  }

  function buildIndiaStockCardHtml(it, canvasIdx, isRsTab = false) {
    const ta = it.ta;
    const chgSign = ta.chg_1d_pct >= 0 ? "+" : "";
    const chgCls = ta.chg_1d_pct >= 0 ? "pos" : "neg";
    const tvUrl = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(it.tv_symbol)}`;
    const fib618 = (ta.fib_levels || []).find((f) => Math.abs(f.ratio - 0.618) < 0.01);
    const fib382 = (ta.fib_levels || []).find((f) => Math.abs(f.ratio - 0.382) < 0.01);

    const scansHtml = (it.scans || [])
      .map((s) => `<span class="fv-scan-pill">${escapeHtml(s)}</span>`)
      .join("");

    const nseUrl = it.nse_url || `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(it.ticker)}`;
    const wrapUrl = it.thewrap_url || `https://thewrap.in/india-data/company/${encodeURIComponent(it.ticker)}`;

    const filingsHtml = (it.filings && it.filings.length > 0)
      ? it.filings.slice(0, 3).map((f) => {
          const fUrl = f.url || nseUrl;
          const isPdf = fUrl.toLowerCase().endsWith(".pdf");
          return `
          <div class="fv-filing-row">
            <span class="fv-filing-date">${escapeHtml(f.date)}</span>
            <span class="wl-impact-pill">Impact ${f.impact}</span>
            <span class="wl-cat-pill">${escapeHtml(f.category)}</span>
            <a class="fv-filing-headline" href="${escapeHtml(fUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.headline)}${formatFilingValueSuffix(f.value_cr, f.headline)}${isPdf ? " [NSE PDF ↗]" : " [NSE ↗]"}</a>
            ${f.summary ? `<span class="fv-filing-summary">— ${escapeHtml(f.summary.slice(0, 140))}${f.summary.length > 140 ? "..." : ""}</span>` : ""}
          </div>
        `;
        }).join("")
      : `<div class="fv-filing-row"><a class="fv-filing-headline" href="${escapeHtml(nseUrl)}" target="_blank" rel="noopener noreferrer">View corporate filings on NSE India ↗</a></div>`;

    let rsBannerHtml = "";
    let rsQfinHtml = "";
    if (isRsTab) {
      const alsoTagsHtml = (it.also_qualified_tags || [])
        .map((tg) => `<span class="rs-qual-tag">★ ${escapeHtml(tg)}</span>`)
        .join("");
      const trigCls = rsTriggerTagClass(it.trigger_category);
      rsBannerHtml = `
        <div class="rs-card-banner">
          <div class="rs-card-banner-top">
            <div class="rs-card-badges">
              <span class="rs-rank-pill">#${it.rs_rank_in_section} ${escapeHtml(it.rs_section_label || "")}</span>
              <span class="rs-perf-pill mono">
                Stock <strong>${fmtSignedNumPct(it.period_return_pct, 2)}</strong> vs Nifty 500 ${fmtSignedNumPct(it.benchmark_return_pct, 2)}
                · <span class="pos">Alpha ${fmtSignedNumPct(it.alpha_vs_nifty500_pct, 2)}</span>
              </span>
              <span class="rs-tag ${trigCls}">${escapeHtml(it.trigger_label || "Outperformer")}</span>
              ${alsoTagsHtml}
            </div>
            <div class="rs-horizon-mini mono">
              <span>7D: <strong class="${signClass(it.ret_7d_pct)}">${fmtSignedNumPct(it.ret_7d_pct, 1)}</strong></span>
              <span>·</span>
              <span>30D: <strong class="${signClass(it.ret_30d_pct)}">${fmtSignedNumPct(it.ret_30d_pct, 1)}</strong></span>
              <span>·</span>
              <span>200D: <strong class="${signClass(it.ret_200d_pct)}">${fmtSignedNumPct(it.ret_200d_pct, 1)}</strong></span>
            </div>
          </div>
          ${it.outperformance_reason ? `
            <div class="rs-card-reason">
              <span class="rs-reason-kicker">WHY OUTPERFORMING:</span>
              <span>${escapeHtml(it.outperformance_reason)}</span>
            </div>
          ` : ""}
        </div>
      `;

      const fin = it.financials || {};
      const revLabel = fin.is_lender ? "Total Inc" : "Revenue";
      const opmLabel = fin.is_lender ? "PBT Margin%" : "EBITDA Margin%";
      const revVal = fin.rev_cr !== null && fin.rev_cr !== undefined ? formatCleanCr(fin.rev_cr) : "--";
      const opmVal = fin.ebitda_margin_pct !== null && fin.ebitda_margin_pct !== undefined ? `${Number(fin.ebitda_margin_pct).toFixed(1)}%` : "--";
      const epsVal = fin.eps !== null && fin.eps !== undefined ? formatCleanEps(fin.eps) : "--";

      rsQfinHtml = `
        <div class="rs-qfin-box">
          <div class="rs-qfin-hdr">
            <span>QUARTERLY FINANCIALS (${escapeHtml(fin.quarter || "Latest Qtr")})</span>
            <span class="mono muted">QoQ · YoY</span>
          </div>
          <div class="rs-qfin-table">
            <div class="rs-qfin-row">
              <span class="rs-qfin-k">${revLabel}</span>
              <span class="rs-qfin-val mono">${escapeHtml(revVal)}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.rev_qoq_str)}" title="Quarter-on-Quarter">QoQ ${escapeHtml(fin.rev_qoq_str || "--")}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.rev_yoy_str)}" title="Year-on-Year">YoY ${escapeHtml(fin.rev_yoy_str || "--")}</span>
            </div>
            <div class="rs-qfin-row">
              <span class="rs-qfin-k">${opmLabel}</span>
              <span class="rs-qfin-val mono">${escapeHtml(opmVal)}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.ebitda_margin_qoq_str)}" title="QoQ Margin Change">QoQ ${escapeHtml(fin.ebitda_margin_qoq_str || "--")}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.ebitda_margin_yoy_str)}" title="YoY Margin Change">YoY ${escapeHtml(fin.ebitda_margin_yoy_str || "--")}</span>
            </div>
            <div class="rs-qfin-row">
              <span class="rs-qfin-k">EPS</span>
              <span class="rs-qfin-val mono">${escapeHtml(epsVal)}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.eps_qoq_str)}" title="Quarter-on-Quarter EPS">QoQ ${escapeHtml(fin.eps_qoq_str || "--")}</span>
              <span class="rs-qfin-chg mono ${deltaColorClass(fin.eps_yoy_str)}" title="Year-on-Year EPS">YoY ${escapeHtml(fin.eps_yoy_str || "--")}</span>
            </div>
          </div>
        </div>
      `;
    }

    const peDisplay = it.pe !== null && it.pe !== undefined ? `${Number(it.pe).toFixed(1)}x` : "--";

    return `
      <article class="fv-card ${isRsTab ? "rs-fv-card" : ""}" ${isRsTab ? `id="rs-card-${escapeHtml(it.ticker)}"` : ""}>
        ${rsBannerHtml}
        <div class="fv-top-grid">
          <div class="fv-chart-wrap">
            <div class="fv-chart-header">
              <div class="fv-chart-title">
                <a class="fv-ticker-big" href="${tvUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(it.ticker)}</a>
                <span class="fv-ohlc-bar">${escapeHtml(ta.as_of)} · LTP ₹${ta.ltp.toLocaleString()}</span>
                <span class="mono ${chgCls}" style="font-weight:700;">${chgSign}${ta.chg_1d_pct.toFixed(2)}%</span>
              </div>
              <div class="fv-ohlc-bar">
                <span style="color:#38bdf8">8E:${ta.ema_8}</span> ·
                <span style="color:#f59e0b">21E:${ta.ema_21}</span> ·
                <span style="color:#ec4899">50S:${ta.sma_50 ?? "--"}</span> ·
                <span style="color:#e2e8f0">200S:${ta.sma_200 ?? "--"}</span>
              </div>
            </div>
            <button type="button" class="fv-mobile-toggle" data-toggle-idx="${canvasIdx}" aria-expanded="false">📈 Show 3-Pane TA Chart</button>
            <div class="fv-canvas-box mobile-collapsed" id="fv-box-${canvasIdx}">
              <canvas class="fv-canvas" data-iwl-idx="${canvasIdx}"></canvas>
            </div>
          </div>

          <div class="fv-stats-panel">
            <div class="fv-company-hdr">
              <div class="fv-company-row">
                <a class="fv-company-name" href="${escapeHtml(nseUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(it.company)} (NSE India)">${escapeHtml(it.company)}</a>
                <span style="display:inline-flex;gap:5px;flex-shrink:0;">
                  <a class="tv-link" href="${escapeHtml(wrapUrl)}" target="_blank" rel="noopener noreferrer" title="Open on TheWrap">Wrap ↗</a>
                  <a class="tv-link" href="${tvUrl}" target="_blank" rel="noopener noreferrer">TV ↗</a>
                </span>
              </div>
              <div class="fv-industry">${escapeHtml(it.industry)} · Stage ${escapeHtml(it.stage)}</div>
              <div class="fv-scan-pills">${scansHtml}</div>
            </div>

            ${rsQfinHtml}

            <div class="fv-kv-grid">
              <div class="fv-kv-row"><span class="fv-k">Market Cap</span><span class="fv-v">₹${Number(it.mcap_cr).toLocaleString()} Cr</span></div>
              <div class="fv-kv-row"><span class="fv-k">RS Rating</span><span class="fv-v pos">${it.rs}</span></div>
              ${isRsTab ? `<div class="fv-kv-row"><span class="fv-k">P/E Ratio</span><span class="fv-v">${escapeHtml(peDisplay)}</span></div>` : ""}
              <div class="fv-kv-row"><span class="fv-k">20D ADR%</span><span class="fv-v">${ta.adr_20_pct !== null ? ta.adr_20_pct.toFixed(2) + "%" : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">14D ATR%</span><span class="fv-v">${ta.atr_14_pct !== null ? ta.atr_14_pct.toFixed(2) + "%" : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">1Y Return</span><span class="fv-v">${escapeHtml(it.ret_1y)}</span></div>
              ${!isRsTab ? `
                <div class="fv-kv-row"><span class="fv-k">Sales Gr (4Q)</span><span class="fv-v">${escapeHtml(it.sales_growth)}</span></div>
                <div class="fv-kv-row"><span class="fv-k">Profit Gr (4Q)</span><span class="fv-v">${escapeHtml(it.profit_growth)}</span></div>
              ` : `
                <div class="fv-kv-row"><span class="fv-k">Nifty500 Alpha</span><span class="fv-v pos">${fmtSignedNumPct(it.alpha_vs_nifty500_pct, 1)}</span></div>
              `}
              <div class="fv-kv-row"><span class="fv-k">Delivery %</span><span class="fv-v" style="color:#38bdf8">${ta.latest_deliv_pct !== null ? ta.latest_deliv_pct.toFixed(1) + "%" : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">20D Avg Deliv</span><span class="fv-v">${ta.avg_deliv_pct_20 !== null ? ta.avg_deliv_pct_20.toFixed(1) + "%" : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">Traded Vol</span><span class="fv-v">${(ta.latest_volume / 1000).toFixed(0)}K</span></div>
              <div class="fv-kv-row"><span class="fv-k">Fib 38.2%</span><span class="fv-v">₹${fib382 ? fib382.price : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">Fib 61.8%</span><span class="fv-v">₹${fib618 ? fib618.price : "--"}</span></div>
              <div class="fv-kv-row"><span class="fv-k">52W Low</span><span class="fv-v">₹${ta.low_52w}</span></div>
              <div class="fv-kv-row"><span class="fv-k">52W High</span><span class="fv-v">₹${ta.high_52w}</span></div>
            </div>
          </div>
        </div>
        <div class="fv-filings">${filingsHtml}</div>
      </article>
    `;
  }

  function sortIndiaItems(list, isRsTab) {
    const arr = [...list];
    arr.sort((a, b) => {
      if (state.iwlSort === "perf" && isRsTab) {
        return ((b.period_return_pct ?? -999) - (a.period_return_pct ?? -999));
      }
      if (state.iwlSort === "impact") return ((b.latest_filing?.impact ?? 0) - (a.latest_filing?.impact ?? 0));
      if (state.iwlSort === "chg_1d") return ((b.ta?.chg_1d_pct ?? -999) - (a.ta?.chg_1d_pct ?? -999));
      if (state.iwlSort === "adr") return ((b.ta?.adr_20_pct ?? 0) - (a.ta?.adr_20_pct ?? 0));
      if (state.iwlSort === "deliv") return ((b.ta?.latest_deliv_pct ?? 0) - (a.ta?.latest_deliv_pct ?? 0));
      if (state.iwlSort === "mcap") return ((b.mcap_cr ?? 0) - (a.mcap_cr ?? 0));
      if (isRsTab && state.iwlSort === "perf") {
        return ((b.period_return_pct ?? -999) - (a.period_return_pct ?? -999));
      }
      return (b.rs - a.rs) || (b.mcap_cr - a.mcap_cr);
    });
    return arr;
  }

  function itemMatchesIndiaSearch(it, q) {
    if (!q) return true;
    const inTicker = it.ticker.toLowerCase().includes(q) || (it.company || "").toLowerCase().includes(q);
    const inInd = (it.industry || "").toLowerCase().includes(q);
    const inReason = (it.outperformance_reason || "").toLowerCase().includes(q) || (it.trigger_label || "").toLowerCase().includes(q);
    const inQual = (it.also_qualified_tags || []).some((t) => t.toLowerCase().includes(q));
    const inFil = (it.filings || []).some((f) => (f.headline || "").toLowerCase().includes(q) || (f.category || "").toLowerCase().includes(q));
    return inTicker || inInd || inReason || inQual || inFil;
  }

  function bindIndiaCardCanvases(renderedItems) {
    if (!isMobileViewport()) {
      requestAnimationFrame(() => {
        el.iwlCards.querySelectorAll("canvas[data-iwl-idx]").forEach((cv) => {
          const idx = Number(cv.dataset.iwlIdx);
          if (renderedItems[idx]) drawIndiaStockCardCanvas(cv, renderedItems[idx]);
        });
      });
    }

    el.iwlCards.querySelectorAll(".fv-mobile-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.toggleIdx);
        const box = document.getElementById(`fv-box-${idx}`);
        if (!box) return;
        const willOpen = box.classList.contains("mobile-collapsed");
        box.classList.toggle("mobile-collapsed", !willOpen);
        btn.setAttribute("aria-expanded", String(willOpen));
        btn.textContent = willOpen ? "▲ Hide 3-Pane TA Chart" : "📈 Show 3-Pane TA Chart";
        if (willOpen) {
          const cv = box.querySelector("canvas");
          if (cv && renderedItems[idx]) {
            requestAnimationFrame(() => drawIndiaStockCardCanvas(cv, renderedItems[idx]));
          }
        }
      });
    });
  }

  function renderIndiaWatchlist() {
    const data = state.indiaWatchlistData;
    if (!data || !data.watchlists?.length) {
      el.iwlCards.innerHTML = `<div class="wl-empty">No India Watchlist data available.</div>`;
      return;
    }

    const iwlTime = formatRefreshStamp(data.meta.generated_at_utc) || data.meta.display_time;
    setTabTimestamp(`INDIA WATCHLIST · ${iwlTime}`, `Refreshed: ${iwlTime}`);
    el.footerCoverage.textContent = `India Watchlists (${data.meta.fundamental_count || 30} Fund · ${data.meta.technical_count || 30} Tech · ${data.meta.hve_count || 0} HVE/HV52W · ${data.meta.rs_count || 0} Relative Strength) · NSE MCP + TheWrap`;

    // Render Watchlist Tabs (Fundamental / Technical / HVE-HV52W / Relative Strength)
    el.iwlTabs.innerHTML = data.watchlists
      .map((wl) => {
        const isActive = wl.id === state.activeIndiaWlId;
        return `
          <button
            type="button"
            class="iwl-tab-btn ${isActive ? "active" : ""}"
            data-iwl-id="${escapeHtml(wl.id)}"
            style="--iwl-color:${escapeHtml(wl.color)}"
          >
            <span>${escapeHtml(wl.name)}</span>
            <span class="iwl-tab-badge">${wl.count}</span>
          </button>
        `;
      })
      .join("");

    el.iwlTabs.querySelectorAll(".iwl-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextId = btn.dataset.iwlId;
        if (nextId !== state.activeIndiaWlId) {
          state.activeIndiaWlId = nextId;
          if (nextId === "relative-strength") {
            state.iwlSort = "perf";
          } else if (state.iwlSort === "perf") {
            state.iwlSort = "rs";
          }
          if (el.iwlSort) el.iwlSort.value = state.iwlSort;
        }
        renderIndiaWatchlist();
      });
    });

    const active = data.watchlists.find((w) => w.id === state.activeIndiaWlId) || data.watchlists[0];
    el.iwlSubtitle.textContent = active.subtitle;
    const q = state.iwlSearch.trim().toLowerCase();

    // =====================================================================
    // Relative Strength Tab (3 Sections + Attached Summary Dashboard Format)
    // =====================================================================
    if (active.id === "relative-strength" && active.rs_summary) {
      const rs = active.rs_summary;
      const n500 = rs.nifty500 || {};
      const kpis = rs.kpis || {};
      const sectionsRaw = rs.sections || [];

      if (el.iwlRsOverview) {
        el.iwlRsOverview.classList.remove("hidden");

        // Filter items across sections for table & cards
        const filteredSections = sectionsRaw
          .filter((sec) => state.rsSectionFilter === "all" || sec.id === state.rsSectionFilter)
          .map((sec) => {
            const secItems = sortIndiaItems(
              (sec.items || []).filter((it) => {
                if (state.rsTriggerFilter !== "all" && it.trigger_category !== state.rsTriggerFilter) return false;
                return itemMatchesIndiaSearch(it, q);
              }),
              true
            );
            return { ...sec, filteredItems: secItems };
          });

        const flatTableItems = filteredSections.flatMap((s) => s.filteredItems);
        el.iwlCount.textContent = `${flatTableItems.length} stocks`;

        const trigCounts = { all: (active.items || []).length };
        (active.items || []).forEach((it) => {
          const k = it.trigger_category || "earnings";
          trigCounts[k] = (trigCounts[k] || 0) + 1;
        });

        const tableRowsHtml = flatTableItems.length
          ? flatTableItems
              .map((it) => {
                const fin = it.financials || {};
                const trigCls = rsTriggerTagClass(it.trigger_category);
                const peTxt = it.pe !== null && it.pe !== undefined ? `${Number(it.pe).toFixed(1)}x` : "--";
                const revTxt = fin.rev_cr !== null && fin.rev_cr !== undefined ? formatCleanCr(fin.rev_cr) : "--";
                const opmTxt = fin.ebitda_margin_pct !== null && fin.ebitda_margin_pct !== undefined ? `${Number(fin.ebitda_margin_pct).toFixed(1)}%` : "--";
                const epsTxt = fin.eps !== null && fin.eps !== undefined ? formatCleanEps(fin.eps) : "--";
                const qualBadges = (it.also_qualified_tags || [])
                  .map((tg) => `<span class="rs-qual-mini">★ ${escapeHtml(tg)}</span>`)
                  .join("");

                return `
                  <tr class="rs-jump-row" data-jump-ticker="${escapeHtml(it.ticker)}" title="Click to jump to ${escapeHtml(it.ticker)} 3-Pane TA Chart">
                    <td>
                      <div class="rs-tbl-stock">
                        <strong>#${it.rs_rank_in_section} ${escapeHtml(it.company)}</strong>
                        <span class="rs-tbl-sub">
                          <span class="mono">NSE: ${escapeHtml(it.ticker)}</span>
                          <span class="rs-sec-mini rs-sec-${escapeHtml(it.rs_section)}">${escapeHtml(it.rs_section_label)}</span>
                        </span>
                        ${qualBadges ? `<div class="rs-tbl-quals">${qualBadges}</div>` : ""}
                      </div>
                    </td>
                    <td><span class="rs-tag ${trigCls}">${escapeHtml(it.trigger_label || "Momentum")}</span></td>
                    <td class="rs-num-col mono">
                      <strong class="${signClass(it.period_return_pct)}">${fmtSignedNumPct(it.period_return_pct, 1)}</strong>
                      <span class="rs-sub-metric pos">Alpha ${fmtSignedNumPct(it.alpha_vs_nifty500_pct, 1)}</span>
                    </td>
                    <td class="rs-num-col mono">
                      <strong>₹${Number(it.ta?.ltp || 0).toLocaleString()}</strong>
                      <span class="rs-sub-metric">P/E ${escapeHtml(peTxt)}</span>
                    </td>
                    <td class="rs-num-col mono">
                      <strong>${escapeHtml(revTxt)}</strong>
                      <span class="rs-sub-metric">
                        <span class="${deltaColorClass(fin.rev_qoq_str)}">Q:${escapeHtml(fin.rev_qoq_str || "--")}</span> ·
                        <span class="${deltaColorClass(fin.rev_yoy_str)}">Y:${escapeHtml(fin.rev_yoy_str || "--")}</span>
                      </span>
                    </td>
                    <td class="rs-num-col mono">
                      <strong>${escapeHtml(opmTxt)}</strong>
                      <span class="rs-sub-metric">
                        <span class="${deltaColorClass(fin.ebitda_margin_qoq_str)}">Q:${escapeHtml(fin.ebitda_margin_qoq_str || "--")}</span> ·
                        <span class="${deltaColorClass(fin.ebitda_margin_yoy_str)}">Y:${escapeHtml(fin.ebitda_margin_yoy_str || "--")}</span>
                      </span>
                    </td>
                    <td class="rs-num-col mono">
                      <strong>${escapeHtml(epsTxt)}</strong>
                      <span class="rs-sub-metric">
                        <span class="${deltaColorClass(fin.eps_qoq_str)}">Q:${escapeHtml(fin.eps_qoq_str || "--")}</span> ·
                        <span class="${deltaColorClass(fin.eps_yoy_str)}">Y:${escapeHtml(fin.eps_yoy_str || "--")}</span>
                      </span>
                    </td>
                    <td class="rs-reason-cell">${escapeHtml(it.outperformance_reason || "--")}</td>
                  </tr>
                `;
              })
              .join("")
          : `<tr><td colspan="8" class="wl-empty">No stocks match active section/trigger filters.</td></tr>`;

        el.iwlRsOverview.innerHTML = `
          <div class="rs-dash-wrap">
            <div class="rs-dash-hdr">
              <div>
                <h3 class="rs-dash-title">Relative Strength vs Nifty 500 Dashboard</h3>
                <p class="rs-dash-sub">
                  Shortlisting Top 20 NSE stocks outperforming Nifty 500 by &gt;5% across Weekly (7D), Monthly (30D) &amp; Year Till Date (200D) ·
                  Priority: <strong>Yearly &gt; Monthly &gt; Weekly</strong>
                </p>
              </div>
              <div class="rs-sunday-pill mono" title="Automatically refreshed every Sunday">
                <span>⟳ Auto-Refresh: ${escapeHtml(rs.auto_refresh_schedule || "Every Sunday")}</span>
              </div>
            </div>

            <div class="rs-metrics-grid">
              <div class="rs-metric-card">
                <div class="rs-metric-val rs-blue">${kpis.shortlisted_total || 60}</div>
                <div class="rs-metric-lbl">Shortlisted Top 20 × 3<br/><span class="mono">Universe &gt;+5%: 7D(${kpis.universe_beating_7d}) · 30D(${kpis.universe_beating_30d}) · 200D(${kpis.universe_beating_200d})</span></div>
              </div>
              <div class="rs-metric-card">
                <div class="rs-metric-val rs-green">+${Number(kpis.ytd_median_return_pct || 0).toFixed(1)}%</div>
                <div class="rs-metric-lbl">YTD (200D) Median Return<br/><span class="mono">All-Section Median Alpha +${Number(kpis.all_median_alpha_pct || 0).toFixed(1)}%</span></div>
              </div>
              <div class="rs-metric-card">
                <div class="rs-metric-val rs-orange">${kpis.median_pe ? kpis.median_pe + "x" : "--"}</div>
                <div class="rs-metric-lbl">Median P/E Ratio<br/><span class="mono">Nifty 500: 7D ${fmtSignedNumPct(n500.ret_7d, 1)} · 30D ${fmtSignedNumPct(n500.ret_30d, 1)} · 200D ${fmtSignedNumPct(n500.ret_200d, 1)}</span></div>
              </div>
              <div class="rs-metric-card">
                <div class="rs-metric-val rs-purple">${kpis.profit_growth_or_turnaround_count || 0}/${kpis.shortlisted_total || 60}</div>
                <div class="rs-metric-lbl">Profit Growth / Turnaround<br/><span class="mono">${kpis.multi_horizon_count || 0} stocks qualified across multiple horizons</span></div>
              </div>
            </div>

            <div class="rs-bottom-grid">
              <div class="rs-box">
                <div class="rs-box-title">Top Outperformance Triggers (TheWrap MCP)</div>
                <div class="rs-chart-legend">
                  <span class="rs-leg-item"><span class="rs-leg-swatch" style="background:#3b82f6"></span>Count of Stocks</span>
                  <span class="rs-leg-item"><span class="rs-leg-swatch" style="background:#10b981"></span>Median Section Return %</span>
                </div>
                <div class="rs-svg-wrap">${buildRsTriggerChartSvg(rs.trigger_chart)}</div>
              </div>

              <div class="rs-box rs-insights-box">
                <div class="rs-box-title">Key Insights &amp; Priority Rules</div>
                <ul>
                  ${(rs.insights || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
                </ul>
              </div>
            </div>

            <div class="rs-box rs-table-box">
              <div class="rs-table-hdr">
                <div>
                  <div class="rs-box-title" style="margin-bottom:4px;">Shortlisted Relative Strength Leaders — Triggers &amp; Quarterly Financials</div>
                  <div class="rs-table-hint">Click any row to jump directly to its 3-Pane NSE TA Chart, Delivery % &amp; Exchange Filings below</div>
                </div>
                <button type="button" class="icon-btn" id="rs-toggle-table-btn">${state.rsTableOpen ? "Hide Summary Table ▲" : "Show Summary Table ▾"}</button>
              </div>

              <div class="rs-filter-toolbar">
                <div class="rs-filter-group" role="group" aria-label="Filter by Horizon Section">
                  <button type="button" class="rs-filter-btn ${state.rsSectionFilter === "all" ? "active" : ""}" data-rs-sec="all">All 3 Sections (${active.count})</button>
                  ${sectionsRaw
                    .map(
                      (s) => `
                    <button type="button" class="rs-filter-btn ${state.rsSectionFilter === s.id ? "active" : ""}" data-rs-sec="${escapeHtml(s.id)}">
                      ${escapeHtml(s.short_label)} (${s.count})
                    </button>
                  `
                    )
                    .join("")}
                </div>
                <div class="rs-filter-group" role="group" aria-label="Filter by Trigger">
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "all" ? "active" : ""}" data-rs-trig="all">All Triggers (${trigCounts.all || 0})</button>
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "order" ? "active" : ""}" data-rs-trig="order">Order Win (${trigCounts.order || 0})</button>
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "capacity" ? "active" : ""}" data-rs-trig="capacity">Capacity (${trigCounts.capacity || 0})</button>
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "turnaround" ? "active" : ""}" data-rs-trig="turnaround">Turnaround (${trigCounts.turnaround || 0})</button>
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "earnings" ? "active" : ""}" data-rs-trig="earnings">Earnings (${trigCounts.earnings || 0})</button>
                  <button type="button" class="rs-filter-btn ${state.rsTriggerFilter === "strategic" ? "active" : ""}" data-rs-trig="strategic">Strategic (${trigCounts.strategic || 0})</button>
                </div>
              </div>

              <div class="rs-table-scroll ${state.rsTableOpen ? "" : "hidden"}">
                <table class="rs-summary-table">
                  <thead>
                    <tr>
                      <th>Stock &amp; Horizon</th>
                      <th>Main Trigger</th>
                      <th class="rs-num-col">Return vs Nifty 500</th>
                      <th class="rs-num-col">Price / P/E</th>
                      <th class="rs-num-col">Revenue (QoQ · YoY)</th>
                      <th class="rs-num-col">EBITDA Margin% (QoQ · YoY)</th>
                      <th class="rs-num-col">EPS (QoQ · YoY)</th>
                      <th>Reason for Outperformance (TheWrap)</th>
                    </tr>
                  </thead>
                  <tbody>${tableRowsHtml}</tbody>
                </table>
              </div>
            </div>
          </div>
        `;

        el.iwlRsOverview.querySelectorAll("[data-rs-sec]").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.rsSectionFilter = btn.dataset.rsSec;
            renderIndiaWatchlist();
          });
        });
        el.iwlRsOverview.querySelectorAll("[data-rs-trig]").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.rsTriggerFilter = btn.dataset.rsTrig;
            renderIndiaWatchlist();
          });
        });
        const toggleTblBtn = document.getElementById("rs-toggle-table-btn");
        if (toggleTblBtn) {
          toggleTblBtn.addEventListener("click", () => {
            state.rsTableOpen = !state.rsTableOpen;
            renderIndiaWatchlist();
          });
        }
        el.iwlRsOverview.querySelectorAll(".rs-jump-row").forEach((row) => {
          row.addEventListener("click", () => {
            const tk = row.dataset.jumpTicker;
            const target = document.getElementById(`rs-card-${tk}`);
            if (target) {
              target.scrollIntoView({ behavior: "smooth", block: "start" });
              target.classList.add("rs-card-flash");
              setTimeout(() => target.classList.remove("rs-card-flash"), 1600);
            }
          });
        });

        // Render the 3 Distinct Sections (Weekly 7D, Monthly 30D, Year Till Date 200D) with 3-Pane TA Stock Cards
        const renderedCardItems = [];
        let sectionsCardsHtml = "";

        filteredSections.forEach((sec) => {
          if (!sec.filteredItems.length) return;
          const cardsHtml = sec.filteredItems
            .map((it) => {
              const cIdx = renderedCardItems.length;
              renderedCardItems.push(it);
              return buildIndiaStockCardHtml(it, cIdx, true);
            })
            .join("");

          sectionsCardsHtml += `
            <div class="rs-cards-section" id="rs-sec-block-${escapeHtml(sec.id)}">
              <div class="rs-section-banner" style="--sec-accent:${escapeHtml(sec.color || "#38bdf8")}">
                <div class="rs-section-banner-left">
                  <span class="rs-section-dot" style="background:${escapeHtml(sec.color || "#38bdf8")}"></span>
                  <div>
                    <h3 class="rs-section-title">${escapeHtml(sec.name)}</h3>
                    <div class="rs-section-meta mono">
                      Window: ${escapeHtml(sec.window)} · Nifty 500 Return: <strong>${fmtSignedNumPct(sec.benchmark_return_pct, 2)}</strong> ·
                      Qualification Hurdle (&gt;+5% vs Nifty 500): <strong>&gt;${fmtSignedNumPct(sec.threshold_return_pct, 2)}</strong> ·
                      Universe Qualifiers: ${sec.total_qualified_in_universe}
                    </div>
                  </div>
                </div>
                <span class="rs-section-count mono">Showing ${sec.filteredItems.length} / Top ${sec.count}</span>
              </div>
              <div class="rs-section-cards-list">${cardsHtml}</div>
            </div>
          `;
        });

        el.iwlCards.innerHTML = sectionsCardsHtml || `<div class="wl-empty">No Relative Strength cards match your filter.</div>`;
        bindIndiaCardCanvases(renderedCardItems);
        return;
      }
    }

    // Standard India Watchlist Tabs (Fundamental, Technical, HVE/HV52W)
    if (el.iwlRsOverview) {
      el.iwlRsOverview.classList.add("hidden");
      el.iwlRsOverview.innerHTML = "";
    }

    let items = sortIndiaItems(
      (active.items || []).filter((it) => itemMatchesIndiaSearch(it, q)),
      false
    );

    el.iwlCount.textContent = `${items.length} stocks`;

    if (items.length === 0) {
      el.iwlCards.innerHTML = `<div class="wl-empty">No stocks match your filter.</div>`;
      return;
    }

    el.iwlCards.innerHTML = items.map((it, idx) => buildIndiaStockCardHtml(it, idx, false)).join("");
    bindIndiaCardCanvases(items);
  }

  el.iwlSort.addEventListener("change", (e) => {
    state.iwlSort = e.target.value;
    renderIndiaWatchlist();
  });
  el.iwlSearch.addEventListener("input", (e) => {
    state.iwlSearch = e.target.value;
    renderIndiaWatchlist();
  });

  // Theme Toggle & Mobile Scatter Collapse Toggle
  el.btnThemeToggle.addEventListener("click", () => {
    applyTheme(isLightMode() ? "dark" : "light");
  });

  if (el.btnMobileScatter) {
    el.btnMobileScatter.addEventListener("click", () => {
      const willOpen = el.canvasContainer.classList.contains("mobile-collapsed");
      el.canvasContainer.classList.toggle("mobile-collapsed", !willOpen);
      el.btnMobileScatter.setAttribute("aria-expanded", String(willOpen));
      el.btnMobileScatter.innerHTML = willOpen
        ? "<span>▲ Hide Scatter Chart</span>"
        : "<span>📊 Show Scatter Chart</span>";
      if (willOpen) {
        const data = currentData();
        if (data) requestAnimationFrame(() => drawScatterPlot(data));
      }
    });
  }

  // =========================================================================
  // 5-MINUTE PRE-OPEN MARKET SUMMARY TAB (INDIA & US SEPARATELY)
  // =========================================================================

  async function loadMarketSummary(marketKey, forceFetch = false) {
    if (!el.marketSummaryView) return;
    if (state.marketSummaryData && state.marketSummaryData[marketKey] && !forceFetch) {
      renderMarketSummary(marketKey);
      return;
    }
    el.marketSummaryView.innerHTML = `<div class="wl-empty">Loading ${marketKey.toUpperCase()} 5-Minute Pre-Open Market Summary...</div>`;
    try {
      const localData = await fetchFreshJson("data/market_summary.json", forceFetch);
      state.marketSummaryData = localData;
      renderMarketSummary(marketKey);
      if (!forceFetch && window.location.hostname.endsWith("github.io")) {
        fetchFreshJson("data/market_summary.json", true)
          .then((rawData) => {
            const locTs = localData?.meta?.updated_at_utc || "";
            const rawTs = rawData?.meta?.updated_at_utc || "";
            if (rawTs && rawTs > locTs) {
              state.marketSummaryData = rawData;
              if (state.market === "india-summary" || state.market === "us-summary") {
                renderMarketSummary(state.market === "india-summary" ? "india" : "us");
              }
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      el.marketSummaryView.innerHTML = `<div class="wl-empty">Could not load data/market_summary.json (${escapeHtml(err.message)}).</div>`;
    }
  }

  function buildNoviceBreadthSummaryHtml(b, marketKey) {
    const guideBase = `./breadth-guide.html?market=${encodeURIComponent(marketKey)}`;
    const quads = {};
    (b.quadrants || []).forEach((q) => {
      quads[q.key] = q;
    });
    const qBias = quads.bias || {};
    const qTrend = quads.trend || {};
    const qSwing = quads.swing || {};
    const qMom = quads.momentum || {};
    const emxp = Number(b.em_xp_score ?? 0);
    const gCnt = Number(b.green_quadrants ?? 0);
    const mktName = marketKey === "india" ? "Indian (NSE)" : "US (NYSE/NASDAQ)";
    const sampleCap = marketKey === "india" ? "₹1,00,000" : "$10,000";

    let decisionBadge = "";
    let decisionCls = "";
    let cashPill = "";
    let depictingText = "";
    let actionText = "";

    if (b.risk_tone === "on") {
      decisionBadge = "YES — Normal Swing Risk Allowed";
      decisionCls = "msum-nov-green";
      cashPill = "Hold 0%–20% Cash (Up to 80%–100% Invested)";
      depictingText = `Broad ${mktName} health is strong (${gCnt}/4 green signals, EM/XP ${emxp.toFixed(1)}/20 ≥ 9.0): a majority of stocks are trending above long- and short-term averages (${qBias.metric || ""}, ${qSwing.metric || ""}) and breakouts are holding gains.`;
      actionText = `Favorable conditions for beginners to trade leading themes at normal position risk (max ~1% of ${sampleCap} capital at risk per trade stop-loss).`;
    } else if (b.risk_tone === "selective") {
      decisionBadge = "SELECTIVE — Half-Size Risk Only";
      decisionCls = "msum-nov-blue";
      cashPill = "Hold 40%–60% Cash (40%–60% Max Invested)";
      depictingText = `The ${mktName} market is mixed (${gCnt}/4 green signals, EM/XP ${emxp.toFixed(1)}/20): institutional money is rotating into a few leading themes while weaker sectors lag (${qBias.metric || ""}, ${qSwing.metric || ""}).`;
      actionText = `Keep roughly half your account (${sampleCap} example → 40%–60%) in cash, cut per-trade risk in half (0.50%–0.75%), and focus strictly on the Top 3 leading sub-themes below.`;
    } else if (b.risk_tone === "caution") {
      decisionBadge = "CAUTION — Sit Mostly in Cash (Skip Breakouts)";
      decisionCls = "msum-nov-amber";
      cashPill = "Hold 70%–100% Cash (0%–30% Pilot Exposure Max)";
      depictingText = `This depicts a choppy "hard-money" ${mktName} tape (${gCnt}/4 green signals): even if short-term momentum bounces (${qMom.metric || ""}), broad stock participation is weak (${qBias.metric || ""}, ${qSwing.metric || ""}) and breakout follow-through is low (EM/XP ${emxp.toFixed(1)}/20, below the 9.0 safety mark).`;
      actionText = `Beginners should stay 70%–100% in cash and avoid chasing breakouts (most fizzle out). If taking a test trade in a #1 theme, use 1/4 normal risk (0.25x) and book profits fast.`;
    } else {
      decisionBadge = "NO — Protect Capital in Cash (Do Not Chase)";
      decisionCls = "msum-nov-red";
      cashPill = "Hold 85%–100% Cash (0%–15% Max Exposure)";
      depictingText = `This depicts a defensive Risk-Off ${mktName} market (${gCnt}/4 green signals): fewer than half of stocks hold above their 200-day and 50-day averages (${qBias.metric || ""}, ${qTrend.metric || ""}), short-term breadth is weak (${qSwing.metric || ""}), and breakouts are failing (EM/XP ${emxp.toFixed(1)}/20 vs 9.0 needed).`;
      actionText = `Novice guidance: stay 85%–100% in cash. Cash protects you from choppy losses — use the sub-themes and watchlists below purely as a stalking list until Swing & EM/XP turn back green.`;
    }

    const decoderItems = [
      { anchor: "risk-stance", label: "Risk Stance", summary: "Traffic light (0–4 green) showing if overall market tide helps or traps buyers." },
      { anchor: "bias", label: "Bias (200+)", summary: "Long-term tide: % of stocks above 200-day avg (<50% = Bear, >50% sustained = Bull)." },
      { anchor: "trend", label: "Trend (50+ / NNH)", summary: "Medium-term wave: % above 50-day avg + whether 52W highs beat 52W lows." },
      { anchor: "swing", label: "Swing (10+/20+)", summary: "1–2 week pulse: % above 10 & 20-day avgs; <50% means short-term pullback active." },
      { anchor: "momentum", label: "Momentum (MSWING)", summary: "Buyer speed (0–100, 50 midline): >50 & rising = accelerating; <50 = sellers lead." },
      { anchor: "emxp", label: "EM/XP (/20)", summary: "Breakout truth meter: do breakouts hold 5 days later? Below 9.0, most breakouts fail." },
      { anchor: "sizing", label: "Sizing & Cash %", summary: "Risk dial (0.00x–1.00x): cuts trade size & raises cash % automatically in weak breadth." },
      { anchor: "vix-sectors", label: `${b.vix_label || "VIX"} & Sectors`, summary: "Market volatility/fear gauge + resilient sectors holding up best for the next turn." },
    ];

    const decoderHtml = decoderItems
      .map(
        (d) => `
        <a class="msum-decoder-chip" href="${guideBase}#${d.anchor}" target="_blank" rel="noopener noreferrer" title="Open full ${escapeHtml(d.label)} explanation in new tab">
          <div class="msum-decoder-top">
            <strong>${escapeHtml(d.label)}</strong>
            <span class="msum-decoder-ext mono">Explain ↗</span>
          </div>
          <div class="msum-decoder-desc">${escapeHtml(d.summary)}</div>
        </a>
      `
      )
      .join("");

    return `
      <div class="msum-novice-box">
        <div class="msum-novice-top">
          <div class="msum-novice-pills">
            <span class="msum-novice-kicker mono">NOVICE TRADER GUIDE</span>
            <a class="msum-nov-verdict ${decisionCls}" href="${guideBase}#regime-matrix" target="_blank" rel="noopener noreferrer">${escapeHtml(decisionBadge)} ↗</a>
            <a class="msum-nov-cash mono" href="${guideBase}#sizing" target="_blank" rel="noopener noreferrer">💰 ${escapeHtml(cashPill)} ↗</a>
          </div>
        </div>
        <p class="msum-novice-text">
          <strong>What This Is Depicting:</strong> ${escapeHtml(depictingText)}
          <strong>What To Do:</strong> ${escapeHtml(actionText)}
        </p>
        <div class="msum-decoder-hdr">
          <span>WHAT EACH METRIC MEANS (CLICK ANY METRIC TO OPEN DETAILED EXPLANATION IN NEW TAB ↗)</span>
        </div>
        <div class="msum-decoder-grid">${decoderHtml}</div>
      </div>
    `;
  }

  function renderMarketSummary(marketKey) {
    if (!el.marketSummaryView) return;
    const allSum = state.marketSummaryData;
    const mData = allSum ? allSum[marketKey] : null;
    if (!mData) {
      el.marketSummaryView.innerHTML = `<div class="wl-empty">No ${marketKey.toUpperCase()} Market Summary available.</div>`;
      return;
    }

    const sumTime = formatRefreshStamp(mData.generated_at_utc) || mData.display_time;
    setTabTimestamp(`${marketKey.toUpperCase()} SUMMARY · ${sumTime}`, `Refreshed: ${sumTime} · ${mData.schedule_label}`);
    el.footerCoverage.textContent = `${mData.title} · ${mData.schedule_label} · 4-Quadrant Breadth (${mData.breadth?.universe_size || "--"} stocks)`;

    const b = mData.breadth || {};
    const ccy = mData.currency_symbol || (marketKey === "india" ? "₹" : "$");
    const toneCls =
      b.risk_tone === "on"
        ? "msum-risk-on"
        : b.risk_tone === "selective"
        ? "msum-risk-selective"
        : b.risk_tone === "caution"
        ? "msum-risk-caution"
        : "msum-risk-off";

    const guideUrl = `./breadth-guide.html?market=${encodeURIComponent(marketKey)}`;
    const quadPillsHtml = (b.quadrants || [])
      .map((q) => {
        const qCls = q.is_green ? "msum-q-green" : "msum-q-red";
        const anchor = q.key || "bias";
        return `
          <a class="msum-q-pill msum-clickable-pill ${qCls}" href="${guideUrl}#${escapeHtml(anchor)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(q.detail || "")} — Click to open explanation in new tab">
            <span class="msum-q-lbl">${escapeHtml(q.name)}:</span>
            <strong>${escapeHtml(q.state)}</strong>
            <span class="msum-q-num mono">(${escapeHtml(q.metric)}) ↗</span>
          </a>
        `;
      })
      .join("");

    const benchInlineHtml = (b.benchmarks || [])
      .slice(0, 3)
      .map((ix) => {
        const rCls = ix.ret_5d_pct >= 0 ? "pos" : "neg";
        return `<span class="mono">${escapeHtml(ix.name)} <strong>${Number(ix.close).toLocaleString()}</strong> (<span class="${rCls}">${fmtSignedNumPct(ix.ret_5d_pct, 1)} 1W</span>)</span>`;
      })
      .join(" · ");

    const leadSectorsTxt = (b.leading_sectors || [])
      .slice(0, 3)
      .map((s) => `${s.sector} (${fmtSignedNumPct(s.ret_21d_pct, 1)})`)
      .join(", ");

    // Top 3 Sub-Themes + Top 2 Stocks per Sub-Theme
    const hKey = state.summaryHorizon || "1m";
    const hLabel = HORIZON_LABELS[hKey] || "1M";
    const topSubthemes = (mData.top_subthemes_by_horizon || {})[hKey] || (mData.top_subthemes_by_horizon || {})["1m"] || [];

    const subthemesHtml = topSubthemes
      .map((st) => {
        const stocksHtml = (st.top_stocks || [])
          .map((stk) => {
            const tvUrl = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(stk.tv_symbol || stk.ticker)}`;
            const pxStr = stk.price !== null && stk.price !== undefined ? `${ccy}${Number(stk.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "--";
            return `
              <div class="msum-sub-stock-row">
                <div class="msum-sub-stock-left">
                  <a class="msum-tk-link mono" href="${tvUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(stk.ticker)} ↗</a>
                  <span class="msum-comp-trunc" title="${escapeHtml(stk.company || stk.ticker)}">${escapeHtml(stk.company || stk.ticker)}</span>
                </div>
                <div class="msum-sub-stock-right mono">
                  <span class="msum-px">${escapeHtml(pxStr)}</span>
                  <span class="${signClass(stk.ret_horizon)}" style="font-weight:700;">${fmtSignedNumPct(stk.ret_horizon, 1)}</span>
                  <span class="msum-rs-chip ${rsClass(stk.rs_rating || 50)}">RS ${stk.rs_rating ?? "--"}</span>
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <article class="msum-subtheme-card" style="--st-accent:${escapeHtml(st.color || "#38bdf8")}">
            <div class="msum-st-top">
              <div class="msum-st-title-wrap">
                <span class="msum-rank-badge">#${st.rank}</span>
                <div>
                  <div class="msum-st-parent">
                    <span class="msum-dot" style="background:${escapeHtml(st.color || "#38bdf8")}"></span>
                    <span>${escapeHtml(st.theme_name || "Theme")}</span>
                  </div>
                  <h4 class="msum-st-name">${escapeHtml(st.name)}</h4>
                </div>
              </div>
              <div class="msum-st-ret-box mono">
                <div class="msum-st-ret ${signClass(st.return_pct)}">${fmtSignedNumPct(st.return_pct, 1)}</div>
                <div class="msum-st-alpha ${signClass(st.alpha_pct)}">vs ${escapeHtml(mData.benchmark_label)} ${fmtSignedNumPct(st.alpha_pct, 1)}</div>
              </div>
            </div>

            <div class="msum-st-stats mono">
              <span>Avg RS: <strong>${st.avg_rs || "--"}</strong></span>
              <span>&gt;50 SMA: <strong>${st.breadth_50sma !== null && st.breadth_50sma !== undefined ? st.breadth_50sma.toFixed(0) + "%" : "--"}</strong></span>
              <span>20D ADR: <strong>${st.avg_adr20 !== null && st.avg_adr20 !== undefined ? st.avg_adr20.toFixed(1) + "%" : "--"}</strong></span>
            </div>

            <div class="msum-st-stocks-hdr">TOP 2 LEADING STOCKS (${hLabel})</div>
            <div class="msum-st-stocks-list">${stocksHtml}</div>
          </article>
        `;
      })
      .join("");

    // Top 2 Stocks from Each Watchlist
    const wlHighlightsHtml = (mData.watchlist_highlights || [])
      .map((grp) => {
        const stocksHtml = (grp.stocks || [])
          .map((stk) => {
            const tvUrl = `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(stk.tv_symbol || stk.ticker)}`;
            const pxStr = stk.price !== null && stk.price !== undefined ? `${ccy}${Number(stk.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "--";
            const chgCls = (stk.chg_1d_pct ?? 0) >= 0 ? "pos" : "neg";
            const alsoHtml = (stk.also_tags || [])
              .map((tg) => `<span class="msum-also-chip">${escapeHtml(tg)}</span>`)
              .join("");

            return `
              <div class="msum-wl-stock">
                <div class="msum-wl-stock-top">
                  <div class="msum-wl-stock-id">
                    <a class="msum-tk-link mono" href="${tvUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(stk.ticker)} ↗</a>
                    <span class="msum-wl-comp" title="${escapeHtml(stk.company)}">${escapeHtml(stk.company)}</span>
                  </div>
                  <div class="msum-wl-px-row mono">
                    <span>${escapeHtml(pxStr)}</span>
                    <span class="${chgCls}" style="font-weight:700;">${fmtSignedNumPct(stk.chg_1d_pct, 1)}</span>
                  </div>
                </div>

                <div class="msum-wl-badges">
                  <span class="msum-metric-chip mono">${escapeHtml(stk.headline_metric || "")}</span>
                  ${stk.badge ? `<span class="msum-trig-chip">${escapeHtml(stk.badge)}</span>` : ""}
                  ${alsoHtml}
                </div>

                ${stk.financial_line ? `<div class="msum-wl-fin mono">${escapeHtml(stk.financial_line)}</div>` : ""}

                ${stk.catalyst ? `
                  <div class="msum-wl-cat">
                    ${stk.catalyst_url
                      ? `<a href="${escapeHtml(stk.catalyst_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(stk.catalyst)} ↗</a>`
                      : `<span>${escapeHtml(stk.catalyst)}</span>`
                    }
                  </div>
                ` : ""}
              </div>
            `;
          })
          .join("");

        return `
          <article class="msum-wl-card" style="--wl-accent:${escapeHtml(grp.color || "#10b981")}">
            <div class="msum-wl-hdr">
              <div>
                <h4 class="msum-wl-title">${escapeHtml(grp.name)}</h4>
                <span class="msum-wl-sub mono">${escapeHtml(grp.subtitle || "Top 2 Leaders")}</span>
              </div>
              <button
                type="button"
                class="msum-jump-wl-btn"
                data-open-wl-market="${marketKey === "india" ? "india-watchlist" : "watchlist"}"
                data-open-wl-tab="${escapeHtml(grp.watchlist_tab_id || "")}"
                data-open-rs-sec="${escapeHtml(grp.rs_section_id || "")}"
              >
                View All →
              </button>
            </div>
            <div class="msum-wl-stocks-wrap">${stocksHtml || `<div class="muted mono" style="font-size:11.5px;">No stocks in screener.</div>`}</div>
          </article>
        `;
      })
      .join("");

    const noviceHtml = buildNoviceBreadthSummaryHtml(b, marketKey);

    el.marketSummaryView.innerHTML = `
      <!-- Line 1, Line 2 & Novice Trader Summary + Clickable Metric Decoder -->
      <div class="msum-breadth-bar">
        <div class="msum-breadth-line1">
          <div class="msum-breadth-left">
            <a class="msum-risk-badge msum-clickable-pill ${toneCls}" href="${guideUrl}#risk-stance" target="_blank" rel="noopener noreferrer" title="Click to open Risk-On vs Risk-Off explanation in new tab">● ${escapeHtml(b.risk_stance || "SELECTIVE")} ↗</a>
            ${quadPillsHtml}
            <a class="msum-emxp-pill msum-clickable-pill mono" href="${guideUrl}#emxp" target="_blank" rel="noopener noreferrer" title="Breakout Follow-Through Score (0-20; < 9.0 = breakouts prone to failure) — Click to open explanation in new tab">
              EM/XP: <strong>${b.em_xp_score ?? "--"}</strong>/20 ↗
            </a>
          </div>
          <div class="msum-breadth-right">
            <a class="msum-guide-btn" href="${guideUrl}" target="_blank" rel="noopener noreferrer" title="Open full Novice Trader Market Breadth & Cash Guide in a new tab">📖 Full Beginner Guide ↗</a>
            ${marketKey === "us" ? `<button type="button" class="wl-refresh-btn" id="msum-us-refresh-btn"><span class="wl-refresh-icon">⟳</span><span>Refresh US</span></button>` : ""}
          </div>
        </div>
        <div class="msum-breadth-line2">
          <a class="msum-inline-link" href="${guideUrl}#regime-matrix" target="_blank" rel="noopener noreferrer"><strong>Regime:</strong> ${escapeHtml(b.environment_label || "--")} (${b.green_quadrants ?? 0}/4 Green)</a>
          <span class="msum-sep">·</span>
          <a class="msum-inline-link" href="${guideUrl}#sizing" target="_blank" rel="noopener noreferrer"><strong>Sizing:</strong> <span class="mono">${escapeHtml(b.risk_factor || "--")}</span> (${escapeHtml(b.max_exposure || "--")})</a>
          <span class="msum-sep">·</span>
          <span>${benchInlineHtml}</span>
          ${b.vix !== null && b.vix !== undefined ? `<span class="msum-sep">·</span><a class="msum-inline-link mono" href="${guideUrl}#vix-sectors" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(b.vix_label)}:</strong> ${b.vix}</a>` : ""}
          ${leadSectorsTxt ? `<span class="msum-sep">·</span><a class="msum-inline-link" href="${guideUrl}#vix-sectors" target="_blank" rel="noopener noreferrer"><strong>Leading:</strong> ${escapeHtml(leadSectorsTxt)}</a>` : ""}
        </div>
        ${noviceHtml}
      </div>

      <!-- Part 2: Top 3 Highest Sub-Themes + Top 2 Component Stocks -->
      <div class="msum-section-block">
        <div class="msum-sec-hdr">
          <div>
            <h3 class="msum-sec-title">Top 3 Leading Sub-Themes &amp; Their Top 2 Stocks</h3>
            <span class="msum-sec-sub">Ranked by equal-weight sub-theme return against ${escapeHtml(mData.benchmark_label)}</span>
          </div>
          <div class="msum-sec-actions">
            <div class="segmented-control" role="group" aria-label="Summary Sub-Theme Horizon">
              <button type="button" class="seg-btn ${hKey === "1w" ? "active" : ""}" data-msum-h="1w">1W</button>
              <button type="button" class="seg-btn ${hKey === "1m" ? "active" : ""}" data-msum-h="1m">1M</button>
              <button type="button" class="seg-btn ${hKey === "3m" ? "active" : ""}" data-msum-h="3m">3M</button>
            </div>
            <button type="button" class="icon-btn" id="msum-open-themes-btn">Open Themes Scatter →</button>
          </div>
        </div>
        <div class="msum-subthemes-grid">${subthemesHtml}</div>
      </div>

      <!-- Part 3: Top 2 Stocks from Each Watchlist -->
      <div class="msum-section-block">
        <div class="msum-sec-hdr">
          <div>
            <h3 class="msum-sec-title">Top 2 Stocks From Each ${marketKey === "india" ? "India" : "US"} Watchlist</h3>
            <span class="msum-sec-sub">5-minute pre-open action list across every fundamental, technical, volume &amp; relative-strength scanner</span>
          </div>
        </div>
        <div class="msum-watchlists-grid">${wlHighlightsHtml}</div>
      </div>
    `;

    el.marketSummaryView.querySelectorAll("[data-msum-h]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.summaryHorizon = btn.dataset.msumH;
        renderMarketSummary(marketKey);
      });
    });

    const openThemesBtn = document.getElementById("msum-open-themes-btn");
    if (openThemesBtn) {
      openThemesBtn.addEventListener("click", () => {
        loadMarket(marketKey === "india" ? "india" : "us");
      });
    }

    const usRefBtn = document.getElementById("msum-us-refresh-btn");
    if (usRefBtn) {
      usRefBtn.addEventListener("click", async () => {
        await refreshWatchlistLive();
        await loadMarketSummary("us", true);
      });
    }

    el.marketSummaryView.querySelectorAll("[data-open-wl-market]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetMkt = btn.dataset.openWlMarket;
        const targetTab = btn.dataset.openWlTab;
        const rsSec = btn.dataset.openRsSec;
        if (targetMkt === "india-watchlist") {
          if (targetTab) state.activeIndiaWlId = targetTab;
          if (targetTab === "relative-strength") {
            state.iwlSort = "perf";
            state.rsSectionFilter = rsSec || "all";
            if (el.iwlSort) el.iwlSort.value = "perf";
          }
        } else if (targetMkt === "watchlist" && targetTab) {
          state.activeScreenerId = targetTab;
        }
        loadMarket(targetMkt);
      });
    });
  }

  // =========================================================================
  // KNOWLEDGE BASE HUB (Collapsed Primer & Weekly Filing Cards -> New Tab Deck)
  // =========================================================================

  async function loadKnowledgeBase() {
    if (state.kbData) {
      renderKnowledgeBase();
      return;
    }

    el.kbContent.innerHTML = `<div class="wl-empty">Loading Knowledge Base articles...</div>`;
    try {
      const res = await fetch(`./data/knowledge_base.json?t=${Date.now()}`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.kbData = await res.json();
      syncSidebarKbTabs();
      renderKnowledgeBase();
    } catch (err) {
      el.kbContent.innerHTML = `<div class="wl-empty">Failed to load knowledge_base.json (${escapeHtml(err.message)}).</div>`;
      console.error(err);
    }
  }

  function syncSidebarKbTabs() {
    const data = state.kbData;
    if (!data || !data.tabs?.length) return;
    if (el.sbKbCount) el.sbKbCount.textContent = String(data.tabs.length);
    if (el.sbKbSublist) {
      el.sbKbSublist.innerHTML = data.tabs
        .map((t) => {
          const isAct = state.market === "knowledge-base" && t.id === state.activeKbTabId;
          return `
            <button type="button" class="sb-subitem ${isAct ? "active" : ""}" data-market="knowledge-base" data-kb-tab="${escapeHtml(t.id)}">
              <span>${escapeHtml(t.label)}</span>
              <span class="sb-subtag">${(t.articles || []).length}</span>
            </button>
          `;
        })
        .join("");
    }
  }

  function articleMatchesQuery(article, q) {
    if (!q) return true;
    const chunks = [
      article.title,
      article.tabLabel,
      article.badge,
      article.date,
      article.summary,
      article.collapsedSummary,
      ...(article.collapsedHighlights || []),
      ...(article.companies || []).map(
        (c) =>
          `${c.name} ${c.subtitle} ${(c.molecules || [])
            .map((m) => `${m.name} ${m.brand} ${m.innovator} ${m.indication}`)
            .join(" ")}`
      ),
      ...(article.stories || []).map(
        (s) =>
          `${s.titleBlue} ${s.titleDark} ${s.category} ${s.subtitle} ${(s.rows || [])
            .map((r) => `${r.label} ${r.text}`)
            .join(" ")}`
      ),
      ...(article.fullReportSections || []).map(
        (sec) => `${sec.heading} ${sec.kicker || ""} ${(sec.paragraphs || []).join(" ")}`
      ),
    ];
    return chunks.join(" ").toLowerCase().includes(q);
  }

  function renderKnowledgeBase() {
    const data = state.kbData;
    if (!data || !data.tabs?.length) return;

    const activeTab = data.tabs.find((t) => t.id === state.activeKbTabId) || data.tabs[0];
    state.activeKbTabId = activeTab.id;
    syncToggleButtons();

    setTabTimestamp(`KNOWLEDGE BASE · ${data.meta.updated_at}`, `Refreshed: ${data.meta.updated_at}`);
    el.footerCoverage.textContent = `Knowledge Base · ${activeTab.label} · Click any brief to open detailed deck in new tab`;
    el.kbActiveTabTitle.textContent = activeTab.label;
    el.kbActiveTabDesc.textContent = activeTab.description;
    if (el.kbDisclaimerText && data.meta?.disclaimer) {
      el.kbDisclaimerText.textContent = `${data.meta.disclaimer} Source: ${data.meta.source}.`;
    }

    // Primary Category Pill Tabs (Industry Primers / Weekly Filings)
    el.kbPrimaryTabs.innerHTML = data.tabs
      .map((t) => {
        const isAct = t.id === activeTab.id;
        return `
          <button type="button" class="kb-cat-pill ${isAct ? "active" : ""}" data-kb-primary="${escapeHtml(t.id)}">
            <span>${escapeHtml(t.label)}</span>
            <span class="kb-cat-pill-count">${(t.articles || []).length}</span>
          </button>
        `;
      })
      .join("");

    el.kbPrimaryTabs.querySelectorAll("[data-kb-primary]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeKbTabId = btn.dataset.kbPrimary;
        localStorage.setItem("gmt_kb_tab", state.activeKbTabId);
        state.kbSearch = "";
        if (el.kbSearchInput) el.kbSearchInput.value = "";
        renderKnowledgeBase();
      });
    });

    const q = state.kbSearch.trim().toLowerCase();
    const articles = (activeTab.articles || []).filter((a) => articleMatchesQuery(a, q));
    el.kbResultCount.textContent = `${articles.length} ${articles.length === 1 ? "brief" : "briefs"}`;

    if (!articles.length) {
      el.kbContent.innerHTML = `<div class="wl-empty">No articles in ${escapeHtml(activeTab.label)} match "${escapeHtml(state.kbSearch)}".</div>`;
      return;
    }

    el.kbContent.innerHTML = articles
      .map((art) => {
        const deckUrl = `./deck.html?article=${encodeURIComponent(art.id)}`;
        const isExpanded = Boolean(state.expandedKbCards[art.id]);
        const statsHtml = (art.collapsedStats || [])
          .map(
            (s) => `
              <div class="kb-cstat">
                <span class="kb-cstat-val mono">${escapeHtml(s.value)}</span>
                <span class="kb-cstat-lbl">${escapeHtml(s.label)}</span>
              </div>
            `
          )
          .join("");

        const highlightsHtml = (art.collapsedHighlights || [])
          .map((h) => `<li>${escapeHtml(h)}</li>`)
          .join("");

        return `
          <article class="kb-collapsed-card" data-deck-url="${escapeHtml(deckUrl)}">
            <div class="kb-cc-header">
              <div class="kb-cc-meta">
                <span class="kb-cc-badge">${escapeHtml(art.badge || activeTab.label)}</span>
                <span class="kb-cc-date mono">${escapeHtml(art.date || data.meta.updated_at)}</span>
                <span class="kb-cc-author mono">${escapeHtml(art.author || "@itsTarH")} · TheWrap MCP</span>
              </div>
              <div class="kb-cc-actions">
                <button type="button" class="kb-cc-toggle-btn" data-toggle-summary="${escapeHtml(art.id)}" aria-expanded="${isExpanded}">
                  <span>${isExpanded ? "Hide Highlights ▲" : "Preview Highlights ▾"}</span>
                </button>
                <a class="kb-open-deck-btn" href="${escapeHtml(deckUrl)}" target="_blank" rel="noopener noreferrer">
                  <span>Open Detailed Deck</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>

            <a class="kb-cc-title-link" href="${escapeHtml(deckUrl)}" target="_blank" rel="noopener noreferrer">
              <h3 class="kb-cc-title">${escapeHtml(art.title)}</h3>
              <p class="kb-cc-summary">${escapeHtml(art.collapsedSummary || art.summary)}</p>
            </a>

            <div class="kb-cc-stats">${statsHtml}</div>

            <div class="kb-cc-details ${isExpanded ? "" : "hidden"}" id="kb-details-${escapeHtml(art.id)}">
              <div class="kb-cc-details-hdr">COMPILED KEY HIGHLIGHTS (OPEN FULL DECK FOR ALL SLIDES &amp; DEEP-DIVE NOTES)</div>
              <ul class="kb-cc-highlights">${highlightsHtml}</ul>
              <div class="kb-cc-details-foot">
                <a class="kb-open-deck-inline" href="${escapeHtml(deckUrl)}" target="_blank" rel="noopener noreferrer">Launch full interactive deck in new tab ↗</a>
                ${art.sourceUrl ? `<a class="kb-orig-link" href="${escapeHtml(art.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original X Post ↗</a>` : ""}
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    el.kbContent.querySelectorAll("[data-toggle-summary]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.toggleSummary;
        state.expandedKbCards[id] = !state.expandedKbCards[id];
        renderKnowledgeBase();
      });
    });
  }

  if (el.kbSearchInput) {
    el.kbSearchInput.addEventListener("input", (e) => {
      state.kbSearch = e.target.value;
      renderKnowledgeBase();
    });
  }

  // Responsive Canvas Resize
  const ro = new ResizeObserver(() => {
    const data = currentData();
    if (data && (state.market === "us" || state.market === "india")) {
      if (!isMobileViewport() || !el.canvasContainer.classList.contains("mobile-collapsed")) {
        drawScatterPlot(data);
      }
    }
  });
  ro.observe(el.canvasContainer);

  // Initialize Theme & Market (supports optional ?tab=knowledge-base&kb=weekly-filings)
  applyTheme(state.theme);
  const urlParams = new URLSearchParams(window.location.search);
  const paramTab = urlParams.get("tab");
  const paramKb = urlParams.get("kb");
  if (paramKb === "industry-primers" || paramKb === "weekly-filings") {
    state.activeKbTabId = paramKb;
    localStorage.setItem("gmt_kb_tab", paramKb);
  }
  const validViews = ["us", "india", "india-summary", "us-summary", "india-watchlist", "watchlist", "knowledge-base"];
  const requestedView = validViews.includes(paramTab) ? paramTab : state.market;
  const initMarket = validViews.includes(requestedView) ? requestedView : "india";
  loadMarket(initMarket);
})();
