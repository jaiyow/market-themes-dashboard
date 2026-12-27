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
    // Sidebar & Knowledge Base
    lastThemesMarket: localStorage.getItem("gmt_last_themes_market") || "us",
    kbData: null,
    activeKbTabId: localStorage.getItem("gmt_kb_tab") || "industry-primers",
    activeKbArticleId: null,
    kbViewMode: "grid", // "grid" | "slide"
    kbSearch: "",
    kbFacet: "",
    kbSlideIndex: 0,
    renderedPoints: [], // Hit-test geometry from last canvas draw
  };

  // DOM References
  const el = {
    canvas: document.getElementById("scatter-canvas"),
    canvasContainer: document.getElementById("canvas-container"),
    canvasLoading: document.getElementById("canvas-loading"),
    tooltip: document.getElementById("scatter-tooltip"),
    asofText: document.getElementById("asof-text"),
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
    // India Watchlist
    indiaWatchlistView: document.getElementById("india-watchlist-view"),
    iwlTabs: document.getElementById("iwl-tabs"),
    iwlSort: document.getElementById("iwl-sort"),
    iwlSearch: document.getElementById("iwl-search"),
    iwlSubtitle: document.getElementById("iwl-subtitle"),
    iwlCount: document.getElementById("iwl-count"),
    iwlCards: document.getElementById("iwl-cards"),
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
    sbNavScatter: document.getElementById("sb-nav-scatter"),
    sbToolsHeading: document.getElementById("sb-tools-heading"),
    sbKbSublist: document.getElementById("sb-kb-sublist"),
    sbKbCount: document.getElementById("sb-kb-count"),
    stageTitle: document.getElementById("stage-title"),
    stageSubtitle: document.getElementById("stage-subtitle"),
    // Knowledge Base
    knowledgeBaseView: document.getElementById("knowledge-base-view"),
    kbActiveTabTitle: document.getElementById("kb-active-tab-title"),
    kbActiveTabDesc: document.getElementById("kb-active-tab-desc"),
    kbPrimaryTabs: document.getElementById("kb-primary-tabs"),
    kbArticleTabs: document.getElementById("kb-article-tabs"),
    kbSourceLink: document.getElementById("kb-source-link"),
    kbSearchInput: document.getElementById("kb-search-input"),
    kbFacetPills: document.getElementById("kb-facet-pills"),
    kbResultCount: document.getElementById("kb-result-count"),
    kbDisclaimerText: document.getElementById("kb-disclaimer-text"),
    kbContent: document.getElementById("kb-content"),
    kbModeGrid: document.getElementById("kb-mode-grid"),
    kbModeSlide: document.getElementById("kb-mode-slide"),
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
  }

  const ctx = el.canvas.getContext("2d");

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
    if (marketCode === "knowledge-base") {
      el.stageTitle.textContent = "Knowledge Base";
      el.stageSubtitle.textContent = "Industry Primers, Corporate Filing Digests & Research Decks · TheWrap MCP";
    } else if (marketCode === "india-watchlist") {
      el.stageTitle.textContent = "India Watchlist";
      el.stageSubtitle.textContent = "TheWrap Fundamental & Technical Scanners · NSE MCP 3-Pane TA";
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
    if (marketCode === "us" || marketCode === "india") {
      state.lastThemesMarket = marketCode;
      localStorage.setItem("gmt_last_themes_market", marketCode);
    }
    closeMobileSidebar();
    updateStageHeader(marketCode);
    syncToggleButtons();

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
      const res = await fetch(`./data/${marketCode}.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.cache[marketCode] = data;
      el.canvasLoading.classList.add("hidden");
      renderAll();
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
    document.querySelectorAll("[data-market]").forEach((btn) => {
      if (btn.classList.contains("sb-market-pill")) {
        const activeRegion =
          state.market === "india" || state.market === "india-watchlist" || state.market === "knowledge-base"
            ? (state.market === "knowledge-base" ? state.lastThemesMarket : "india")
            : "us";
        btn.classList.toggle("active", btn.dataset.market === activeRegion);
        return;
      }
      if (btn.dataset.kbTab) {
        btn.classList.toggle(
          "active",
          state.market === "knowledge-base" && btn.dataset.kbTab === state.activeKbTabId
        );
        return;
      }
      btn.classList.toggle("active", btn.dataset.market === state.market);
    });

    if (el.sbNavScatter) {
      el.sbNavScatter.classList.toggle(
        "active",
        state.market === "us" || state.market === "india"
      );
    }

    if (el.sbToolsHeading) {
      const regionLabel =
        state.market === "india" || state.market === "india-watchlist"
          ? "INDIA TOOLS"
          : state.market === "us" || state.market === "watchlist"
            ? "US TOOLS"
            : "MARKET TOOLS";
      el.sbToolsHeading.textContent = regionLabel;
    }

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

    if (data.meta.nse_mcp_timestamp) {
      const tag = data.meta.session_tag ? ` (${data.meta.session_tag})` : "";
      el.asofText.textContent = `INDIA · NSE ${data.meta.nse_mcp_timestamp} IST${tag}`;
    } else {
      el.asofText.textContent = `${data.meta.market_code.toUpperCase()} · As of ${data.meta.data_as_of}`;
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

  // Event Wiring (Delegated for dynamic sidebar & topbar buttons)
  document.addEventListener("click", (e) => {
    const mBtn = e.target.closest("[data-market]");
    if (mBtn) {
      const m = mBtn.dataset.market;
      const kbTab = mBtn.dataset.kbTab;
      if (kbTab) {
        state.activeKbTabId = kbTab;
        localStorage.setItem("gmt_kb_tab", kbTab);
        state.activeKbArticleId = null;
        state.kbSearch = "";
        state.kbFacet = "";
        state.kbSlideIndex = 0;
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
      loadMarket(state.lastThemesMarket || "us");
    });
  }

  if (el.sbNavScatter) {
    el.sbNavScatter.addEventListener("click", () => {
      state.selectedThemeId = null;
      closeDrawer();
      loadMarket(state.lastThemesMarket || "us");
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
      const res = await fetch(`./data/us_watchlist.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.watchlistData = await res.json();
      if (!state.activeScreenerId && state.watchlistData.screeners?.length) {
        state.activeScreenerId = state.watchlistData.screeners[0].id;
      }
      renderWatchlist();
    } catch (err) {
      el.wlRows.innerHTML = `<div class="wl-empty">Could not load data/us_watchlist.json (${escapeHtml(err.message)}). Run pipeline/fetch_finviz_watchlist.py or start server.py and click Refresh.</div>`;
    }
  }

  const GH_REPO = "jaiyow/market-themes-dashboard";
  const GH_WORKFLOW = "us_watchlist_refresh.yml";
  const GH_PAT_KEY = "gmt_gh_pat";

  function getGhPat() {
    return (localStorage.getItem(GH_PAT_KEY) || "").trim();
  }

  function syncGhDot() {
    if (el.wlGearDot) {
      el.wlGearDot.classList.toggle("connected", Boolean(getGhPat()));
    }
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
        throw new Error("GitHub token rejected (needs Actions: Read & Write permission).");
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
      const rawRes = await fetch(
        `https://raw.githubusercontent.com/${GH_REPO}/main/public/data/us_watchlist.json?t=${Date.now()}`,
        { cache: "no-store" }
      );
      if (rawRes.ok) {
        state.watchlistData = await rawRes.json();
        if (!state.activeScreenerId && state.watchlistData.screeners?.length) {
          state.activeScreenerId = state.watchlistData.screeners[0].id;
        }
        renderWatchlist();
      } else {
        await loadWatchlist(true);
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

    el.wlTimestamp.textContent = data.meta.display_time || data.meta.generated_at_utc;
    el.asofText.textContent = `US WATCHLIST · ${data.meta.display_time || ""}`;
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
    el.wlStatusMsg.textContent = "GitHub token saved in browser. Click Refresh to run Finviz on GitHub.";
  });
  el.ghTokenClear.addEventListener("click", () => {
    localStorage.removeItem(GH_PAT_KEY);
    el.ghTokenInput.value = "";
    syncGhDot();
    closeGhModal();
    el.wlStatusMsg.textContent = "GitHub token cleared.";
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
  // India Watchlist Tab (TheWrap Scanners + Filings + NSE MCP 3-Pane TA Cards)
  // =========================================================================

  async function loadIndiaWatchlist(forceFetch = false) {
    if (state.indiaWatchlistData && !forceFetch) {
      renderIndiaWatchlist();
      return;
    }
    el.iwlCards.innerHTML = `<div class="wl-empty">Loading India Watchlist (TheWrap + NSE MCP)...</div>`;
    try {
      const res = await fetch(`./data/india_watchlist.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.indiaWatchlistData = await res.json();
      renderIndiaWatchlist();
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

  function renderIndiaWatchlist() {
    const data = state.indiaWatchlistData;
    if (!data || !data.watchlists?.length) {
      el.iwlCards.innerHTML = `<div class="wl-empty">No India Watchlist data available.</div>`;
      return;
    }

    el.asofText.textContent = `INDIA WATCHLIST · ${data.meta.display_time}`;
    el.footerCoverage.textContent = `TheWrap Top 20 Fundamental & Top 20 Technical · NSE MCP + Delivered Volume`;

    // Render Fundamental / Technical tabs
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
        state.activeIndiaWlId = btn.dataset.iwlId;
        renderIndiaWatchlist();
      });
    });

    const active = data.watchlists.find((w) => w.id === state.activeIndiaWlId) || data.watchlists[0];
    el.iwlSubtitle.textContent = active.subtitle;

    const q = state.iwlSearch.trim().toLowerCase();
    let items = [...(active.items || [])].filter((it) => {
      if (!q) return true;
      const inTicker = it.ticker.toLowerCase().includes(q) || (it.company || "").toLowerCase().includes(q);
      const inInd = (it.industry || "").toLowerCase().includes(q);
      const inFil = (it.filings || []).some((f) => (f.headline || "").toLowerCase().includes(q) || (f.category || "").toLowerCase().includes(q));
      return inTicker || inInd || inFil;
    });

    items.sort((a, b) => {
      if (state.iwlSort === "impact") return ((b.latest_filing?.impact ?? 0) - (a.latest_filing?.impact ?? 0));
      if (state.iwlSort === "chg_1d") return ((b.ta?.chg_1d_pct ?? -999) - (a.ta?.chg_1d_pct ?? -999));
      if (state.iwlSort === "adr") return ((b.ta?.adr_20_pct ?? 0) - (a.ta?.adr_20_pct ?? 0));
      if (state.iwlSort === "deliv") return ((b.ta?.latest_deliv_pct ?? 0) - (a.ta?.latest_deliv_pct ?? 0));
      if (state.iwlSort === "mcap") return ((b.mcap_cr ?? 0) - (a.mcap_cr ?? 0));
      return (b.rs - a.rs) || (b.mcap_cr - a.mcap_cr);
    });

    el.iwlCount.textContent = `${items.length} stocks`;

    if (items.length === 0) {
      el.iwlCards.innerHTML = `<div class="wl-empty">No stocks match your filter.</div>`;
      return;
    }

    el.iwlCards.innerHTML = items
      .map((it, idx) => {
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
        const filingsHtml = (it.filings && it.filings.length > 0)
          ? it.filings.slice(0, 3).map((f) => {
              const fUrl = f.url || nseUrl;
              const isPdf = fUrl.toLowerCase().endsWith(".pdf");
              return `
              <div class="fv-filing-row">
                <span class="fv-filing-date">${escapeHtml(f.date)}</span>
                <span class="wl-impact-pill">Impact ${f.impact}</span>
                <span class="wl-cat-pill">${escapeHtml(f.category)}</span>
                <a class="fv-filing-headline" href="${escapeHtml(fUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.headline)}${f.value_cr ? ` (₹${escapeHtml(f.value_cr)} Cr)` : ""}${isPdf ? " [NSE PDF ↗]" : " [NSE ↗]"}</a>
                ${f.summary ? `<span class="fv-filing-summary">— ${escapeHtml(f.summary.slice(0, 140))}${f.summary.length > 140 ? "..." : ""}</span>` : ""}
              </div>
            `;
            }).join("")
          : `<div class="fv-filing-row"><a class="fv-filing-headline" href="${escapeHtml(nseUrl)}" target="_blank" rel="noopener noreferrer">View corporate filings on NSE India ↗</a></div>`;

        return `
          <article class="fv-card">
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
                <button type="button" class="fv-mobile-toggle" data-toggle-idx="${idx}" aria-expanded="false">📈 Show 3-Pane TA Chart</button>
                <div class="fv-canvas-box mobile-collapsed" id="fv-box-${idx}">
                  <canvas class="fv-canvas" data-iwl-idx="${idx}"></canvas>
                </div>
              </div>

              <div class="fv-stats-panel">
                <div class="fv-company-hdr">
                  <div class="fv-company-row">
                    <a class="fv-company-name" href="${escapeHtml(nseUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(it.company)} (NSE India)">${escapeHtml(it.company)}</a>
                    <a class="tv-link" href="${tvUrl}" target="_blank" rel="noopener noreferrer">TV ↗</a>
                  </div>
                  <div class="fv-industry">${escapeHtml(it.industry)} · Stage ${escapeHtml(it.stage)}</div>
                  <div class="fv-scan-pills">${scansHtml}</div>
                </div>

                <div class="fv-kv-grid">
                  <div class="fv-kv-row"><span class="fv-k">Market Cap</span><span class="fv-v">₹${Number(it.mcap_cr).toLocaleString()} Cr</span></div>
                  <div class="fv-kv-row"><span class="fv-k">RS Rating</span><span class="fv-v pos">${it.rs}</span></div>
                  <div class="fv-kv-row"><span class="fv-k">20D ADR%</span><span class="fv-v">${ta.adr_20_pct !== null ? ta.adr_20_pct.toFixed(2) + "%" : "--"}</span></div>
                  <div class="fv-kv-row"><span class="fv-k">14D ATR%</span><span class="fv-v">${ta.atr_14_pct !== null ? ta.atr_14_pct.toFixed(2) + "%" : "--"}</span></div>
                  <div class="fv-kv-row"><span class="fv-k">1Y Return</span><span class="fv-v">${escapeHtml(it.ret_1y)}</span></div>
                  <div class="fv-kv-row"><span class="fv-k">Sales Gr (4Q)</span><span class="fv-v">${escapeHtml(it.sales_growth)}</span></div>
                  <div class="fv-kv-row"><span class="fv-k">Profit Gr (4Q)</span><span class="fv-v">${escapeHtml(it.profit_growth)}</span></div>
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
      })
      .join("");

    // On desktop render all canvases immediately; on mobile render lazily when user clicks "Show 3-Pane TA Chart"
    if (!isMobileViewport()) {
      requestAnimationFrame(() => {
        el.iwlCards.querySelectorAll("canvas[data-iwl-idx]").forEach((cv) => {
          const idx = Number(cv.dataset.iwlIdx);
          if (items[idx]) drawIndiaStockCardCanvas(cv, items[idx]);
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
          if (cv && items[idx]) {
            requestAnimationFrame(() => drawIndiaStockCardCanvas(cv, items[idx]));
          }
        }
      });
    });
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
  // KNOWLEDGE BASE HUB (Industry Primers + Weekly Filings + Extensible Tabs)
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

  function statusBadgeClass(status) {
    const s = (status || "").toLowerCase();
    if (s === "on sale" || s === "us approved" || s === "eu approved") return "st-live";
    if (s.includes("phase 3") || s === "filed") return "st-mid";
    return "st-early";
  }

  function renderCdmoCoverCard(article) {
    const cov = article.cover;
    const maxCount = Math.max(1, ...(cov.bars || []).map((b) => b.count));
    const barsHtml = (cov.bars || [])
      .map((b) => {
        const w = Math.max(4, Math.round((b.count / maxCount) * 84));
        return `
          <button type="button" class="tw-cdmo-bar-row ${b.highlight ? "is-top" : ""}" data-jump-company="${escapeHtml(b.companyId)}" title="Jump to ${escapeHtml(b.name)}">
            <span class="tw-cdmo-bar-name">${escapeHtml(b.name)}</span>
            <span class="tw-cdmo-bar-track">
              <span class="tw-cdmo-bar-fill" style="width:${w}%"></span>
              <span class="tw-cdmo-bar-val">${b.count}</span>
            </span>
          </button>
        `;
      })
      .join("");

    return `
      <article class="tw-cover-card" id="kb-cover-cdmo">
        <div class="tw-cover-body">
          <div class="tw-cover-topbar">
            <span class="tw-brand-mark">${escapeHtml(cov.brand)} 🌯</span>
            <span class="tw-author-mono">${escapeHtml(cov.author)}</span>
          </div>
          <h3 class="tw-cover-headline">${escapeHtml(cov.titleWhite)}<br/><span class="tw-blue">${escapeHtml(cov.titleBlue).replace(/\n/g, "<br/>")}</span></h3>
          <p class="tw-cover-sub"><strong>${escapeHtml(cov.subtitleBold)}</strong> ${escapeHtml(cov.subtitleRest)}</p>
          <div class="tw-cdmo-chart-title">${escapeHtml(cov.chartTitle)} <span style="opacity:0.65">(click any bar to jump)</span></div>
          <div class="tw-cdmo-bars">${barsHtml}</div>
        </div>
        <div class="tw-cover-footer">
          <div class="tw-cover-footer-sub" style="color:#475569">${escapeHtml(cov.footerLeft)}</div>
          <div class="tw-cover-footer-right">${escapeHtml(cov.footerRight)}</div>
        </div>
      </article>
    `;
  }

  function renderCdmoCompanyCard(comp, article) {
    const phasesHtml = (comp.phases || [])
      .map(
        (p) => `
          <span class="tw-phase-item">
            <span class="tw-phase-val">${escapeHtml(p.value)}</span>
            <span class="tw-phase-lbl">${escapeHtml(p.label)}</span>
          </span>
        `
      )
      .join("");

    const segsHtml = (comp.phases || [])
      .map(
        (p) =>
          `<span class="tw-phase-seg tone-${escapeHtml(p.tone || "primary")}" style="width:${p.pct}%"></span>`
      )
      .join("");

    const molsHtml = (comp.molecules || [])
      .map((m) => {
        const isUndisc = (m.innovator || "").toLowerCase() === "undisclosed";
        return `
          <div class="tw-mol-row">
            <div>
              <div class="tw-mol-name">${escapeHtml(m.name)}${m.brand ? `<span class="tw-mol-brand">${escapeHtml(m.brand)}</span>` : ""}</div>
              <div class="tw-mol-ind">${escapeHtml(m.indication)}</div>
            </div>
            <div>
              <div class="tw-mol-role">${escapeHtml(m.role)}</div>
              <div class="tw-mol-detail">${escapeHtml(m.detail)}</div>
            </div>
            <div class="tw-mol-innov ${isUndisc ? "is-undisclosed" : ""}">
              <span class="tw-innov-name">${escapeHtml(m.innovator || "Undisclosed")}</span>
              ${m.ticker ? `<span class="tw-innov-ticker">${escapeHtml(m.ticker)}</span>` : ""}
              ${m.status ? `<span class="tw-status-badge ${statusBadgeClass(m.status)}">${escapeHtml(m.status)}</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    const notesHtml =
      comp.notes && comp.notes.length
        ? `<div class="tw-card-notes">${comp.notes
            .map((n) => `<div><strong>${escapeHtml(n.label)}</strong> ${escapeHtml(n.text)}</div>`)
            .join("")}</div>`
        : "";

    return `
      <article class="tw-card tw-cdmo-card" id="cdmo-${escapeHtml(comp.id)}">
        <div class="tw-card-topbar">
          <span class="tw-brand-mark">TheWrap 🌯</span>
          <span class="tw-author-mono">${escapeHtml(article.author || "@itsTarH")}</span>
        </div>
        <h3 class="tw-headline">${escapeHtml(comp.headlinePrefix)} <span class="tw-blue">${escapeHtml(comp.name)}</span></h3>
        <p class="tw-subtitle"><strong>${escapeHtml(comp.mcap)}</strong> ${escapeHtml(comp.subtitle)}</p>
        <div class="tw-phase-banner">
          <div class="tw-phase-cap">${escapeHtml(comp.phaseCaption)}</div>
          <div class="tw-phase-metrics">${phasesHtml}</div>
          <div class="tw-phase-bar">${segsHtml}</div>
        </div>
        <div class="tw-mol-list">${molsHtml}</div>
        ${notesHtml}
        <div class="tw-card-footer">
          <span>${escapeHtml(comp.footer)}</span>
          <span class="tw-card-footer-brand">Built with TheWrap MCP<br/>thewrap.in</span>
        </div>
      </article>
    `;
  }

  function renderWeeklyFilingsCoverCard(article) {
    const cov = article.cover;
    const linesHtml = (cov.lines || [])
      .map((l) => {
        const html = escapeHtml(l.text).replace(/\n/g, "<br/>");
        return l.accent ? `<span class="tw-blue">${html}</span>` : `<span>${html}</span>`;
      })
      .join("<br/>");

    return `
      <article class="tw-cover-card" id="kb-cover-filings">
        <div class="tw-cover-body" style="min-height:420px;display:flex;flex-direction:column;justify-content:space-between;">
          <div>
            <div class="tw-cover-topbar">
              <span class="tw-brand-mark">${escapeHtml(cov.brand)} 🌯</span>
              <span class="tw-author-mono">${escapeHtml(cov.author)}</span>
            </div>
            <div class="tw-date-badge">${escapeHtml(cov.dateBadge)}</div>
            <h3 class="tw-cover-headline" style="font-size:48px;margin-top:8px;">${linesHtml}</h3>
          </div>
          <svg class="tw-jet-art" viewBox="0 0 220 300" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="jetTrail" x1="170" y1="70" x2="25" y2="290" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.72"/>
                <stop offset="100%" stop-color="#1e3a8a" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <polygon points="156,74 172,88 30,295 8,280" fill="url(#jetTrail)"/>
            <g transform="translate(115,15) rotate(32)">
              <path d="M44 0 L53 38 L92 64 L88 74 L54 64 L54 92 L72 104 L69 112 L44 103 L19 112 L16 104 L34 92 L34 64 L0 74 L-4 64 L35 38 Z" fill="#639bff"/>
              <path d="M44 12 L47 36 L44 42 L41 36 Z" fill="#0b1535"/>
            </g>
          </svg>
        </div>
        <div class="tw-cover-footer">
          <div>
            <h4 class="tw-cover-footer-title">${escapeHtml(cov.footerTitle)}</h4>
            <div class="tw-cover-footer-sub">${escapeHtml(cov.footerSubtitle)}</div>
          </div>
          <div class="tw-cover-footer-right">${escapeHtml(cov.footerRight)}</div>
        </div>
      </article>
    `;
  }

  function renderWeeklyFilingStoryCard(story, article) {
    const kpisHtml = (story.kpis || [])
      .map(
        (k) => `
          <div>
            <div class="tw-kpi-val">${escapeHtml(k.value)}</div>
            <div class="tw-kpi-lbl">${escapeHtml(k.label)}</div>
          </div>
        `
      )
      .join("");

    const barsHtml =
      story.bars && story.bars.length
        ? `
          <div class="tw-bars-section">
            ${story.barsTitle ? `<div class="tw-bars-title">${escapeHtml(story.barsTitle)}</div>` : ""}
            ${story.bars
              .map(
                (b) => `
                  <div class="tw-bar-row ${b.highlight ? "is-hl" : ""}">
                    <span class="tw-bar-label">${escapeHtml(b.label)}</span>
                    <span class="tw-bar-track">
                      <span class="tw-bar-fill" style="width:${Math.max(2, Math.min(82, Math.round(b.pct * 0.82)))}%"></span>
                      <span class="tw-bar-val">${escapeHtml(b.valueText)}</span>
                    </span>
                  </div>
                `
              )
              .join("")}
          </div>
        `
        : "";

    const rowsHtml = (story.rows || [])
      .map(
        (r) => `
          <div class="tw-row ${r.highlight ? "is-hl" : ""}">
            <span class="tw-row-label">${escapeHtml(r.label)}</span>
            <span class="tw-row-text">${escapeHtml(r.text)}</span>
          </div>
        `
      )
      .join("");

    return `
      <article class="tw-card tw-filing-card" id="filing-${escapeHtml(story.id)}">
        <div class="tw-card-topbar">
          <span class="tw-brand-mark">TheWrap 🌯</span>
          <span class="tw-author-mono">${escapeHtml(story.cardNumber)} &nbsp;${escapeHtml(article.author || "@itsTarH")}</span>
        </div>
        <button type="button" class="tw-cat-tag" data-filter-cat="${escapeHtml(story.category)}">${escapeHtml(story.tag)}</button>
        <h3 class="tw-headline"><span class="tw-blue">${escapeHtml(story.titleBlue)}</span> ${escapeHtml(story.titleDark)}</h3>
        <p class="tw-subtitle">${story.mcap ? `<strong>${escapeHtml(story.mcap)}</strong> ` : ""}${escapeHtml(story.subtitle)}</p>
        <div class="tw-kpi-banner">${kpisHtml}</div>
        ${barsHtml}
        <div class="tw-rows">${rowsHtml}</div>
        <div class="tw-card-footer">
          <span>${escapeHtml(story.footer)}</span>
          <span class="tw-card-footer-brand">Built with TheWrap MCP<br/>thewrap.in</span>
        </div>
      </article>
    `;
  }

  function renderPrimerDirectory(article, q, facet) {
    let items = [...(article.items || [])];
    if (facet) {
      items = items.filter((it) => it.sector === facet);
    }
    if (q) {
      items = items.filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          it.sector.toLowerCase().includes(q) ||
          it.summary.toLowerCase().includes(q)
      );
    }
    el.kbResultCount.textContent = `${items.length} primers`;
    if (!items.length) {
      el.kbContent.innerHTML = `<div class="wl-empty">No industry primers match your filter.</div>`;
      return;
    }
    el.kbContent.innerHTML = `
      <div class="kb-dir-grid">
        ${items
          .map(
            (it) => `
              <a class="kb-dir-card" href="${escapeHtml(it.url)}" target="_blank" rel="noopener noreferrer">
                <span class="kb-dir-sector">${escapeHtml(it.sector)}</span>
                <h3 class="kb-dir-title">${escapeHtml(it.title)}</h3>
                <p class="kb-dir-summary">${escapeHtml(it.summary)}</p>
                <span class="kb-dir-cta">Read full primer on TheWrap ↗</span>
              </a>
            `
          )
          .join("")}
      </div>
    `;
  }

  function renderSlideDeck(slides) {
    if (!slides.length) {
      el.kbContent.innerHTML = `<div class="wl-empty">No cards match your filter.</div>`;
      return;
    }
    if (state.kbSlideIndex >= slides.length) state.kbSlideIndex = 0;
    if (state.kbSlideIndex < 0) state.kbSlideIndex = slides.length - 1;
    const current = slides[state.kbSlideIndex];

    const jumpHtml = slides
      .map(
        (s, idx) =>
          `<button type="button" class="kb-jump-dot ${idx === state.kbSlideIndex ? "active" : ""}" data-slide-idx="${idx}" title="${escapeHtml(s.label)}">${idx === 0 ? "Cover" : idx}</button>`
      )
      .join("");

    el.kbContent.innerHTML = `
      <div class="kb-slide-wrap">
        <div class="kb-slide-controls">
          <button type="button" class="kb-slide-btn" id="kb-slide-prev" ${state.kbSlideIndex === 0 ? "disabled" : ""}>← Previous</button>
          <span class="mono muted">Slide ${state.kbSlideIndex + 1} / ${slides.length} · ${escapeHtml(current.label)}</span>
          <button type="button" class="kb-slide-btn" id="kb-slide-next" ${state.kbSlideIndex === slides.length - 1 ? "disabled" : ""}>Next →</button>
        </div>
        <div class="kb-slide-stage">${current.html}</div>
        <div class="kb-slide-jump">${jumpHtml}</div>
      </div>
    `;

    const prevBtn = document.getElementById("kb-slide-prev");
    const nextBtn = document.getElementById("kb-slide-next");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.kbSlideIndex > 0) {
          state.kbSlideIndex -= 1;
          renderKnowledgeBase();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (state.kbSlideIndex < slides.length - 1) {
          state.kbSlideIndex += 1;
          renderKnowledgeBase();
        }
      });
    }
    el.kbContent.querySelectorAll("[data-slide-idx]").forEach((b) => {
      b.addEventListener("click", () => {
        state.kbSlideIndex = Number(b.dataset.slideIdx);
        renderKnowledgeBase();
      });
    });
  }

  function renderKnowledgeBase() {
    const data = state.kbData;
    if (!data || !data.tabs?.length) return;

    const activeTab = data.tabs.find((t) => t.id === state.activeKbTabId) || data.tabs[0];
    state.activeKbTabId = activeTab.id;
    syncToggleButtons();

    const articles = activeTab.articles || [];
    const activeArticle =
      articles.find((a) => a.id === state.activeKbArticleId) || articles[0];
    state.activeKbArticleId = activeArticle ? activeArticle.id : null;

    el.asofText.textContent = `KNOWLEDGE BASE · ${data.meta.updated_at}`;
    el.footerCoverage.textContent = `Knowledge Base · ${data.tabs.length} tabs · ${activeArticle ? activeArticle.title : ""}`;
    el.kbActiveTabTitle.textContent = activeTab.label;
    el.kbActiveTabDesc.textContent = activeArticle?.summary || activeTab.description;
    if (el.kbDisclaimerText && data.meta?.disclaimer) {
      el.kbDisclaimerText.textContent = `${data.meta.disclaimer} Source: ${data.meta.source}.`;
    }

    // Primary Category Pill Tabs (Industry Primers, Weekly Filings, ...)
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
        state.activeKbArticleId = null;
        state.kbSearch = "";
        state.kbFacet = "";
        state.kbSlideIndex = 0;
        if (el.kbSearchInput) el.kbSearchInput.value = "";
        renderKnowledgeBase();
      });
    });

    // Article Sub-Tabs inside the active Category Tab
    el.kbArticleTabs.innerHTML = articles
      .map((a) => {
        const isAct = activeArticle && a.id === activeArticle.id;
        return `
          <button type="button" class="kb-article-pill ${isAct ? "active" : ""}" data-kb-article="${escapeHtml(a.id)}">
            <span>${escapeHtml(a.tabLabel || a.title)}</span>
            ${a.badge ? `<span class="kb-article-badge">${escapeHtml(a.badge)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    el.kbArticleTabs.querySelectorAll("[data-kb-article]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeKbArticleId = btn.dataset.kbArticle;
        state.kbSearch = "";
        state.kbFacet = "";
        state.kbSlideIndex = 0;
        if (el.kbSearchInput) el.kbSearchInput.value = "";
        renderKnowledgeBase();
      });
    });

    // Source link & View mode buttons
    if (activeArticle?.sourceUrl) {
      el.kbSourceLink.href = activeArticle.sourceUrl;
      el.kbSourceLink.textContent = activeArticle.sourceUrl.includes("x.com")
        ? "Original X Post ↗"
        : "TheWrap Primers ↗";
      el.kbSourceLink.classList.remove("hidden");
    } else {
      el.kbSourceLink.classList.add("hidden");
    }

    if (el.kbModeGrid && el.kbModeSlide) {
      const isDir = activeArticle?.type === "primer_directory";
      el.kbModeGrid.parentElement.classList.toggle("hidden", isDir);
      el.kbModeGrid.classList.toggle("active", state.kbViewMode === "grid");
      el.kbModeSlide.classList.toggle("active", state.kbViewMode === "slide");
    }

    if (!activeArticle) {
      el.kbContent.innerHTML = `<div class="wl-empty">No articles in this category yet.</div>`;
      return;
    }

    const q = state.kbSearch.trim().toLowerCase();
    const facet = state.kbFacet;

    // Render Facets + Content by Article Type
    if (activeArticle.type === "primer_directory") {
      const sectors = Array.from(new Set((activeArticle.items || []).map((i) => i.sector)));
      renderKbFacetPills(sectors);
      renderPrimerDirectory(activeArticle, q, facet);
      return;
    }

    if (activeArticle.type === "cdmo_deck") {
      const statuses = ["On sale", "US approved", "EU approved", "Phase 3", "Filed", "Phase 2", "In trials", "Early stage"];
      renderKbFacetPills(statuses);

      let companies = activeArticle.companies || [];
      if (q || facet) {
        companies = companies
          .map((comp) => {
            const compMatches =
              !q ||
              comp.name.toLowerCase().includes(q) ||
              comp.subtitle.toLowerCase().includes(q) ||
              (comp.notes || []).some((n) => n.text.toLowerCase().includes(q));
            const matchingMols = (comp.molecules || []).filter((m) => {
              const fOk = !facet || (m.status || "").toLowerCase().includes(facet.toLowerCase());
              const qOk =
                !q ||
                compMatches ||
                m.name.toLowerCase().includes(q) ||
                (m.brand || "").toLowerCase().includes(q) ||
                (m.indication || "").toLowerCase().includes(q) ||
                (m.role || "").toLowerCase().includes(q) ||
                (m.detail || "").toLowerCase().includes(q) ||
                (m.innovator || "").toLowerCase().includes(q) ||
                (m.ticker || "").toLowerCase().includes(q);
              return fOk && qOk;
            });
            if (!matchingMols.length) return null;
            return { ...comp, molecules: matchingMols };
          })
          .filter(Boolean);
      }

      const totalMols = companies.reduce((acc, c) => acc + (c.molecules || []).length, 0);
      el.kbResultCount.textContent = `${companies.length} CDMOs · ${totalMols} rows`;

      const slides = [];
      if (!q && !facet) {
        slides.push({ id: "cover", label: "Cover · 19 CDMOs", html: renderCdmoCoverCard(activeArticle) });
      }
      companies.forEach((c) => {
        slides.push({ id: c.id, label: c.name, html: renderCdmoCompanyCard(c, activeArticle) });
      });

      if (state.kbViewMode === "slide") {
        renderSlideDeck(slides);
      } else {
        el.kbContent.innerHTML = slides.length
          ? `<div class="kb-deck-grid">${slides.map((s) => s.html).join("")}</div>`
          : `<div class="wl-empty">No CDMO cards match "${escapeHtml(state.kbSearch || facet)}".</div>`;
      }

      // Wire clickable bars on CDMO Cover Card to jump straight to that CDMO
      el.kbContent.querySelectorAll("[data-jump-company]").forEach((barBtn) => {
        barBtn.addEventListener("click", () => {
          const cid = barBtn.dataset.jumpCompany;
          if (state.kbViewMode === "slide") {
            const idx = slides.findIndex((s) => s.id === cid);
            if (idx >= 0) {
              state.kbSlideIndex = idx;
              renderKnowledgeBase();
            }
          } else {
            const target = document.getElementById(`cdmo-${cid}`);
            if (target) {
              target.scrollIntoView({ behavior: "smooth", block: "start" });
              target.style.boxShadow = "0 0 0 3px #3b82f6, 0 18px 40px rgba(37,99,235,0.35)";
              setTimeout(() => {
                target.style.boxShadow = "";
              }, 1600);
            }
          }
        });
      });
      return;
    }

    if (activeArticle.type === "weekly_filings_deck") {
      const cats = Array.from(new Set((activeArticle.stories || []).map((s) => s.category)));
      renderKbFacetPills(cats);

      let stories = activeArticle.stories || [];
      if (facet) {
        stories = stories.filter((s) => s.category === facet);
      }
      if (q) {
        stories = stories.filter((s) => {
          const hay = [
            s.titleBlue,
            s.titleDark,
            s.category,
            s.tag,
            s.subtitle,
            ...(s.kpis || []).map((k) => `${k.value} ${k.label}`),
            ...(s.bars || []).map((b) => `${b.label} ${b.valueText}`),
            ...(s.rows || []).map((r) => `${r.label} ${r.text}`),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });
      }

      el.kbResultCount.textContent = `${stories.length} stories`;

      const slides = [];
      if (!q && !facet) {
        slides.push({ id: "cover", label: "Cover · 21–27 Dec 2026", html: renderWeeklyFilingsCoverCard(activeArticle) });
      }
      stories.forEach((st) => {
        slides.push({
          id: st.id,
          label: `${st.cardNumber} ${st.titleBlue} ${st.titleDark}`,
          html: renderWeeklyFilingStoryCard(st, activeArticle),
        });
      });

      if (state.kbViewMode === "slide") {
        renderSlideDeck(slides);
      } else {
        el.kbContent.innerHTML = slides.length
          ? `<div class="kb-deck-grid">${slides.map((s) => s.html).join("")}</div>`
          : `<div class="wl-empty">No filing stories match "${escapeHtml(state.kbSearch || facet)}".</div>`;
      }

      // Clicking a card's blue category badge filters by that category
      el.kbContent.querySelectorAll("[data-filter-cat]").forEach((tagBtn) => {
        tagBtn.addEventListener("click", () => {
          const cat = tagBtn.dataset.filterCat;
          state.kbFacet = state.kbFacet === cat ? "" : cat;
          state.kbSlideIndex = 0;
          renderKnowledgeBase();
        });
      });
    }
  }

  function renderKbFacetPills(options) {
    const html = [
      `<button type="button" class="kb-facet-btn ${state.kbFacet === "" ? "active" : ""}" data-kb-facet="">All</button>`,
      ...options.map(
        (opt) =>
          `<button type="button" class="kb-facet-btn ${state.kbFacet === opt ? "active" : ""}" data-kb-facet="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`
      ),
    ].join("");
    el.kbFacetPills.innerHTML = html;
    el.kbFacetPills.querySelectorAll("[data-kb-facet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.kbFacet = btn.dataset.kbFacet;
        state.kbSlideIndex = 0;
        renderKnowledgeBase();
      });
    });
  }

  if (el.kbSearchInput) {
    el.kbSearchInput.addEventListener("input", (e) => {
      state.kbSearch = e.target.value;
      state.kbSlideIndex = 0;
      renderKnowledgeBase();
    });
  }

  [el.kbModeGrid, el.kbModeSlide].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      state.kbViewMode = btn.dataset.kbMode;
      state.kbSlideIndex = 0;
      renderKnowledgeBase();
    });
  });

  document.addEventListener("keydown", (e) => {
    if (state.market !== "knowledge-base" || state.kbViewMode !== "slide") return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.key === "ArrowRight") {
      const nextBtn = document.getElementById("kb-slide-next");
      if (nextBtn && !nextBtn.disabled) nextBtn.click();
    } else if (e.key === "ArrowLeft") {
      const prevBtn = document.getElementById("kb-slide-prev");
      if (prevBtn && !prevBtn.disabled) prevBtn.click();
    }
  });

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
  const validViews = ["us", "india", "india-watchlist", "watchlist", "knowledge-base"];
  const requestedView = validViews.includes(paramTab) ? paramTab : state.market;
  const initMarket = validViews.includes(requestedView) ? requestedView : "us";
  loadMarket(initMarket);
})();
