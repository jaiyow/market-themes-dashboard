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
  };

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

  // Data Loading
  async function loadMarket(marketCode) {
    state.market = marketCode;
    localStorage.setItem("gmt_market", marketCode);
    syncToggleButtons();

    if (marketCode === "watchlist") {
      el.themesDashboardView.classList.add("hidden");
      el.watchlistView.classList.remove("hidden");
      await loadWatchlist(false);
      return;
    }

    el.watchlistView.classList.add("hidden");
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
      btn.classList.toggle("active", btn.dataset.market === state.market);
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
    const xTicks = niceTicks(xMin, xMax, 6);
    const yTicks = niceTicks(yMin, yMax, 6);

    ctx.lineWidth = 1;
    ctx.font = "500 11px 'JetBrains Mono', monospace";

    xTicks.forEach((t) => {
      const px = toPxX(t);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.beginPath();
      ctx.moveTo(px, pad.top);
      ctx.lineTo(px, pad.top + plotH);
      ctx.stroke();

      ctx.fillStyle = "#64748b";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(`${t.toFixed(state.xaxis === "adr" ? 1 : 0)}%`, px, pad.top + plotH + 8);
    });

    yTicks.forEach((t) => {
      const py = toPxY(t);
      ctx.strokeStyle = t === 0 ? "rgba(148, 163, 184, 0.22)" : "rgba(148, 163, 184, 0.08)";
      ctx.beginPath();
      ctx.moveTo(pad.left, py);
      ctx.lineTo(pad.left + plotW, py);
      ctx.stroke();

      ctx.fillStyle = "#64748b";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const sign = t > 0 ? "+" : "";
      ctx.fillText(`${sign}${t.toFixed(0)}%`, pad.left - 10, py);
    });

    // Plot Border
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    // Quadrant Watermarks
    ctx.font = "600 10px Inter, sans-serif";
    ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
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
    ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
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
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.strokeStyle = "#070b12";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-4.5, -4.5, 9, 9);
    ctx.restore();

    // Benchmark Pill Labels
    const benchLabel = `${data.benchmark.label} ${fmtPct(benchY)}`;
    ctx.font = "600 10.5px 'JetBrains Mono', monospace";
    const bTextW = ctx.measureText(benchLabel).width + 12;
    const pillX = Math.min(pad.left + plotW - bTextW - 4, Math.max(pad.left + 4, pad.left + plotW - bTextW - 6));
    const pillY = Math.max(pad.top + 22, Math.min(pad.top + plotH - 22, byPx - 10));
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.strokeStyle = "rgba(248, 250, 252, 0.35)";
    ctx.lineWidth = 1;
    roundRect(ctx, pillX, pillY, bTextW, 19, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(benchLabel, pillX + 6, pillY + 9.5);

    // Axis Titles
    ctx.fillStyle = "#94a3b8";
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
        ctx.fillStyle = isHovered ? "#ffffff" : "rgba(226, 232, 240, 0.86)";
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

  // Event Wiring
  document.querySelectorAll("[data-market]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.market;
      if (m !== state.market) {
        state.selectedThemeId = null;
        closeDrawer();
        loadMarket(m);
      }
    });
  });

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

  // Responsive Canvas Resize
  const ro = new ResizeObserver(() => {
    const data = currentData();
    if (data && state.market !== "watchlist") drawScatterPlot(data);
  });
  ro.observe(el.canvasContainer);

  // Initialize
  const initMarket = ["us", "india", "watchlist"].includes(state.market) ? state.market : "us";
  loadMarket(initMarket);
})();
