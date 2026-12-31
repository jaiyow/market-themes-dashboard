/**
 * Standalone Novice Trader Guide for the 4-Quadrant Market Breadth & Cash/Risk Indicator.
 * Opens in a new tab when any metric pill or decoder card is clicked in Market Summary.
 */
(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const state = {
    market: params.get("market") === "us" ? "us" : "india",
    theme: localStorage.getItem("gmt_theme") || "dark",
    accountSize: params.get("market") === "us" ? 10000 : 100000,
    summaryData: null,
  };

  const el = {
    backLink: document.getElementById("bg-back-link"),
    asofBadge: document.getElementById("bg-asof-badge"),
    btnIndia: document.getElementById("bg-mkt-india"),
    btnUs: document.getElementById("bg-mkt-us"),
    btnTheme: document.getElementById("bg-theme-toggle"),
    livePanel: document.getElementById("bg-live-panel"),
    metricsList: document.getElementById("bg-metrics-list"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyTheme(mode) {
    state.theme = mode === "light" ? "light" : "dark";
    localStorage.setItem("gmt_theme", state.theme);
    document.documentElement.setAttribute("data-theme", state.theme);
    if (el.btnTheme) {
      el.btnTheme.textContent = state.theme === "light" ? "🌙 Night" : "☀ Day";
    }
  }

  function getRegimeCalcParams(tone) {
    if (tone === "on") {
      return {
        cashMinPct: 0,
        cashMaxPct: 20,
        expMaxPct: 100,
        riskPerTradePct: 1.0,
        actionHeadline: "YES — Normal Swing Risk Allowed",
        actionClass: "pos",
        noviceSummary:
          "The market tide is strongly in your favor. Breakouts have statistical follow-through. You can take standard swing setups in leading sub-themes while still respecting stop-losses.",
      };
    }
    if (tone === "selective") {
      return {
        cashMinPct: 40,
        cashMaxPct: 60,
        expMaxPct: 60,
        riskPerTradePct: 0.5,
        actionHeadline: "SELECTIVELY — Half-Size Risk in Top Themes Only",
        actionClass: "",
        noviceSummary:
          "Half the signals are green and half are warning. Do not buy random stocks — keep ~50% of your money in cash, risk half your normal amount per trade, and focus strictly on the Top 3 leading sub-themes.",
      };
    }
    if (tone === "caution") {
      return {
        cashMinPct: 70,
        cashMaxPct: 100,
        expMaxPct: 30,
        riskPerTradePct: 0.25,
        actionHeadline: "CAUTION — Sit Mostly in Cash (Tiny Pilots Only)",
        actionClass: "warn-txt",
        noviceSummary:
          "This is a 'hard-money' choppy market where breakouts often pop for one day and then reverse lower. Novice traders do best staying 70%–100% in cash. If you take a trade at all, risk only 0.25% of your account and take partial profits quickly.",
      };
    }
    return {
      cashMinPct: 85,
      cashMaxPct: 100,
      expMaxPct: 15,
      riskPerTradePct: 0.0,
      actionHeadline: "NO — Stay 85%–100% in Cash & Protect Your Capital",
      actionClass: "neg",
      noviceSummary:
        "All major breadth gauges are defensive and recent breakouts are failing. Cash IS a position! In a Risk-Off market, preserving your capital while building a stalking watchlist puts you ahead of 90% of beginners who overtrade chop.",
    };
  }

  function formatMoney(amount, market) {
    const ccy = market === "india" ? "₹" : "$";
    const loc = market === "india" ? "en-IN" : "en-US";
    return `${ccy}${Math.round(amount).toLocaleString(loc)}`;
  }

  function getMetricDefinitions(b, mData, marketKey) {
    const quads = {};
    (b.quadrants || []).forEach((q) => {
      quads[q.key] = q;
    });
    const qBias = quads.bias || { state: "--", metric: "--", detail: "--", is_green: false };
    const qTrend = quads.trend || { state: "--", metric: "--", detail: "--", is_green: false };
    const qSwing = quads.swing || { state: "--", metric: "--", detail: "--", is_green: false };
    const qMom = quads.momentum || { state: "--", metric: "--", detail: "--", is_green: false };
    const leadTxt = (b.leading_sectors || []).map((s) => `${s.sector} (${s.ret_21d_pct >= 0 ? "+" : ""}${s.ret_21d_pct}%)`).join(", ") || "None";

    return [
      {
        id: "risk-stance",
        num: "01",
        title: "Risk Stance Badge (Risk-On vs. Risk-Off)",
        liveBadge: `${b.risk_stance || "--"} (${b.green_quadrants ?? 0}/4 Green)`,
        liveGreen: b.risk_tone === "on" || b.risk_tone === "selective",
        analogy: "Think of it as the highway weather report before you drive.",
        whatItMeans:
          "Combines all 4 breadth quadrants (Bias, Trend, Swing, Momentum) plus the EM/XP breakout score into one clear directional traffic light. Even great companies struggle to rise when institutions are pulling cash out of the broad market.",
        thresholds: [
          "🟢 RISK-ON: 3–4 green quadrants AND EM/XP ≥ 9.0 → Clear highway; normal swing trading works.",
          "🔵 SELECTIVE RISK-ON: 2 green quadrants → Two-lane road; stick strictly to Top 3 leading themes with half-size risk.",
          "🟠 CAUTION · HARD-MONEY: 1 green quadrant or EM/XP < 9.0 → Slippery road; breakouts frequently fail. Hold 70%–100% cash.",
          "🔴 RISK-OFF: 0/4 green quadrants → Storm warning; sit 85%–100% in cash and protect capital.",
        ],
        noviceMistake: "Ignoring a Risk-Off badge because headline Nifty 50 / S&P 500 only dipped 0.5% — beneath the surface, most mid/small-cap stocks are falling much harder.",
      },
      {
        id: "bias",
        num: "02",
        title: "Bias — Long-Term Market Tide (% Stocks > 200-Day Average)",
        liveBadge: `${qBias.state} (${qBias.metric} · ${qBias.detail})`,
        liveGreen: qBias.is_green,
        analogy: "The deep ocean tide — tells you whether the multi-month structural backdrop is Bull or Bear.",
        whatItMeans:
          "Measures what percentage of stocks in the market are trading above their 200-day simple moving average (200-DMA, roughly 10 months of trading). Institutional funds use the 200-DMA as the dividing line between healthy long-term uptrends and long-term downtrends.",
        thresholds: [
          "🔴 Bear (< 50% above 200-DMA): More than half of all stocks are stuck in long-term downtrends.",
          "🟡 Transitional (> 50% above 200-DMA for 3 to 19 days): Early healing phase — market is climbing back above water.",
          "🟢 Bull (> 50% above 200-DMA for 20+ consecutive sessions): Established bull market backdrop.",
        ],
        noviceMistake: "Assuming 'Bear Bias' means you must short stocks — for most beginners, Bear Bias simply means holding more cash and refusing to chase extended rallies.",
      },
      {
        id: "trend",
        num: "03",
        title: "Trend — Intermediate Wave (% Stocks > 50-DMA & 52W Net New Highs)",
        liveBadge: `${qTrend.state} (${qTrend.metric} · ${qTrend.detail})`,
        liveGreen: qTrend.is_green,
        analogy: "The multi-week wave riding on top of the ocean tide.",
        whatItMeans:
          "Requires two things at the same time: (1) more than 50% of stocks trading above their 50-day moving average (roughly 2.5 months), AND (2) positive 52-Week Net New Highs (NNH% = stocks hitting 1-year highs minus stocks hitting 1-year lows). If more stocks are printing 52-week lows than highs, the intermediate trend is marked Downtrend.",
        thresholds: [
          "🟢 Uptrend: > 50% of stocks above 50-DMA AND 52-Week Highs consistently beat 52-Week Lows over 3+ sessions.",
          "🔴 Downtrend: ≤ 50% of stocks above 50-DMA OR 52-Week Lows outnumber 52-Week Highs (NNH ≤ 0%).",
        ],
        noviceMistake: "Buying 'cheap-looking' stocks making 52-week lows during a Downtrend — weak stocks usually get weaker before they bottom.",
      },
      {
        id: "swing",
        num: "04",
        title: "Swing — Short-Term 1–2 Week Pulse (10-DMA vs. 20-DMA & MBI)",
        liveBadge: `${qSwing.state} (${qSwing.metric} · ${qSwing.detail})`,
        liveGreen: qSwing.is_green,
        analogy: "Your 1-to-2 week timing window — tells you if a short-term pullback is currently underway.",
        whatItMeans:
          "Compares the % of stocks above their 10-day average ('10+') against their 20-day average ('20+'), alongside MBI (Market Breadth Index: net daily count of +4% big winners minus -4% big losers) and EM/XP. Swing traders make their easiest money catching the fresh turn from Downswing to Upswing.",
        thresholds: [
          "🟢 Upswing: 10+ ≥ 50%, 10+ ≥ 20+, and EM/XP ≥ 9.0 → Short-term buyers are stepping in across the board.",
          "🔴 Downswing: 10+ < 50% or below 20+, or EM/XP < 9.0 → Short-term selling wave active; wait for support to hold.",
        ],
        noviceMistake: "Deploying 100% of cash on Day 1 of a Downswing instead of waiting for 10-day breadth and MBI expansion bursts to turn back up.",
      },
      {
        id: "momentum",
        num: "05",
        title: "Momentum — Buyer Velocity Speedometer (MSWING 0–100)",
        liveBadge: `${qMom.state} (${qMom.metric} · ${qMom.detail})`,
        liveGreen: qMom.is_green,
        analogy: "A car's speedometer + accelerator pedal — shows both speed (above/below 50) and whether it's speeding up or braking.",
        whatItMeans:
          "MSWING combines 14-day Relative Strength Index (RSI) and 20-day price range position across the equal-weight stock basket onto a 0–100 scale (midline = 50), then compares it to its own 10-day average (MA10).",
        thresholds: [
          "🟢 Positive & improving (MSWING > 50 and > MA10): Strongest state — buyers are in control and accelerating.",
          "🟡 Positive & weakening (MSWING > 50 but ≤ MA10): Still above water, but upside speed is cooling off.",
          "🟡 Negative & improving (MSWING ≤ 50 but > MA10): Early bounce attempt from oversold levels.",
          "🔴 Negative & worsening (MSWING ≤ 50 and ≤ MA10): Sellers dominate and downward pressure is accelerating.",
        ],
        noviceMistake: "Confusing a 1-day oversold bounce during 'Negative & worsening' momentum with a brand-new bull market.",
      },
      {
        id: "emxp",
        num: "06",
        title: "EM/XP Score — Breakout Follow-Through Meter (0–20 Scale)",
        liveBadge: `EM/XP: ${b.em_xp_score ?? "--"} / 20`,
        liveGreen: (b.em_xp_score ?? 0) >= 9.0,
        analogy: "Truth detector for chart breakouts — answers: 'Did people who bought breakouts last week make money or get trapped?'",
        whatItMeans:
          "Tests every 20-day high breakout across the market over the trailing month and measures how many were still profitable 5 trading days later and by how much, scaled from 0 to 20. The critical dividing line is 9.0.",
        thresholds: [
          "🟢 EM/XP ≥ 9.0 (Healthy Follow-Through): Breakouts are holding their gains 5 days later; momentum entries have positive expectancy.",
          "🔴 EM/XP < 9.0 (Breakout Failure Zone): Most conventional chart breakouts are fizzling out or reversing into losses. Sit on hands or wait for pullbacks.",
        ],
        noviceMistake: "Chasing a stock up +6% intraday on a breakout when EM/XP is 4.6/20 — in low-EM/XP markets, strength gets sold into.",
      },
      {
        id: "sizing",
        num: "07",
        title: "Position Sizing (0.00x–1.00x) & Cash Exposure Rules",
        liveBadge: `${b.risk_factor || "--"} · ${b.max_exposure || "--"}`,
        liveGreen: b.risk_tone === "on" || b.risk_tone === "selective",
        analogy: "Your volume knob — you turn volume up when reception is crystal clear, and turn it way down during static.",
        whatItMeans:
          "'1.00x Standard Risk' means risking at most 1.0% of your total trading capital if your stop-loss is hit on a trade (for example, on a ₹1,00,000 account, risking ₹1,000 if a stock drops 5% from entry = a ₹20,000 position). 'Max Exposure' caps how much of your total account is invested across all open trades combined — the rest stays safely in Cash.",
        thresholds: [
          "1.00x Risk (80%–100% Max Exposure / 0%–20% Cash): Easy-Money Risk-On markets only.",
          "0.50x–0.75x Risk (40%–60% Exposure / 40%–60% Cash): Selective markets — half risk per trade.",
          "0.25x–0.35x Pilot Risk (0%–30% Exposure / 70%–100% Cash): Hard-money chop — tiny test positions only.",
          "0.00x–0.15x Risk (0%–15% Exposure / 85%–100% Cash): Risk-Off — protect capital so you have dry powder for the next uptrend.",
        ],
        noviceMistake: "Betting the exact same full position size in a 0/4 Risk-Off market as in a 4/4 Bull market — slowly bleeding 15%–25% of capital to 'death by a thousand paper cuts.'",
      },
      {
        id: "vix-sectors",
        num: "08",
        title: "Volatility Gauge (India VIX / CBOE VIX) & Leading Sectors",
        liveBadge: `${b.vix_label || "VIX"}: ${b.vix ?? "--"} · Top: ${leadTxt}`,
        liveGreen: (b.vix ?? 20) < 18,
        analogy: "VIX is the market's heart rate; Leading Sectors show where big institutional money is hiding or attacking.",
        whatItMeans:
          "VIX measures implied 30-day option volatility. Calm uptrends usually happen with VIX below ~16–18; readings above 20–25 mean wide daily price swings where tight stop-losses get hit easily. Meanwhile, 'Leading Sectors' ranks sector indices by momentum — even in a weak market, the sectors holding up best today often lead the next bull leg first.",
        thresholds: [
          "VIX < 16: Calm daily ranges; normal technical stop-losses behave predictably.",
          "VIX 16–22: Elevated swings; widen stops slightly and reduce position size proportionally.",
          "VIX > 22: High turbulence / fear; avoid leverage and keep high cash reserves.",
          "Leading Sectors: Focus your stalking list on top-ranked sectors/sub-themes rather than bottom laggards.",
        ],
        noviceMistake: "Using a super-tight 2% stop-loss on a volatile stock when VIX is elevated — normal daily noise shakes you out right before the move.",
      },
    ];
  }

  function renderGuide() {
    if (el.btnIndia && el.btnUs) {
      el.btnIndia.classList.toggle("active", state.market === "india");
      el.btnUs.classList.toggle("active", state.market === "us");
    }
    if (el.backLink) {
      el.backLink.href = `./?tab=${state.market === "us" ? "us-summary" : "india-summary"}`;
    }

    const mData = state.summaryData ? state.summaryData[state.market] : null;
    if (!mData) return;

    const b = mData.breadth || {};
    if (el.asofBadge) {
      el.asofBadge.textContent = `${state.market.toUpperCase()} · As of ${b.as_of_date || mData.display_time}`;
    }

    const calc = getRegimeCalcParams(b.risk_tone);
    const acct = Math.max(1000, Number(state.accountSize) || (state.market === "india" ? 100000 : 10000));
    const cashMinAmt = (acct * calc.cashMinPct) / 100;
    const cashMaxAmt = (acct * calc.cashMaxPct) / 100;
    const maxInvestedAmt = (acct * calc.expMaxPct) / 100;
    const maxLossPerTrade = (acct * calc.riskPerTradePct) / 100;

    const toneCls =
      b.risk_tone === "on"
        ? "msum-risk-on"
        : b.risk_tone === "selective"
        ? "msum-risk-selective"
        : b.risk_tone === "caution"
        ? "msum-risk-caution"
        : "msum-risk-off";

    const presets =
      state.market === "india"
        ? [50000, 100000, 500000, 1000000]
        : [5000, 10000, 25000, 100000];

    el.livePanel.innerHTML = `
      <div class="bg-live-hdr">
        <div>
          <div class="bg-card-kicker">TODAY'S LIVE ${state.market.toUpperCase()} READING (${escapeHtml(b.as_of_date || "")})</div>
          <h2 class="bg-live-title">
            <span class="msum-risk-badge ${toneCls}">● ${escapeHtml(b.risk_stance)}</span>
            <span>${escapeHtml(b.environment_label || "")} (${b.green_quadrants ?? 0}/4 Green · EM/XP ${b.em_xp_score ?? "--"}/20)</span>
          </h2>
        </div>
      </div>

      <div class="bg-verdict-banner">
        <div class="bg-verdict-q">Novice Verdict — Should You Take Risk or Stay in Cash Today?</div>
        <div class="bg-verdict-a ${calc.actionClass}">${escapeHtml(calc.actionHeadline)}</div>
        <p class="bg-verdict-p">${escapeHtml(calc.noviceSummary)}</p>
      </div>

      <div class="bg-calc-box">
        <div class="bg-calc-top">
          <span class="bg-calc-lbl">Interactive Beginner Cash &amp; Risk Simulator — Pick Your Capital:</span>
          <div class="bg-preset-btns">
            ${presets
              .map(
                (p) => `
              <button type="button" class="rs-filter-btn ${acct === p ? "active" : ""}" data-acct-preset="${p}">
                ${escapeHtml(formatMoney(p, state.market))}
              </button>
            `
              )
              .join("")}
          </div>
        </div>
        <div class="bg-calc-grid">
          <div class="bg-calc-stat">
            <span class="bg-calc-k">Keep Safely in Cash (${calc.cashMinPct}%–${calc.cashMaxPct}%)</span>
            <span class="bg-calc-v mono">${escapeHtml(formatMoney(cashMinAmt, state.market))} – ${escapeHtml(formatMoney(cashMaxAmt, state.market))}</span>
          </div>
          <div class="bg-calc-stat">
            <span class="bg-calc-k">Max Total Invested (${calc.expMaxPct}% Cap)</span>
            <span class="bg-calc-v mono">Up to ${escapeHtml(formatMoney(maxInvestedAmt, state.market))}</span>
          </div>
          <div class="bg-calc-stat">
            <span class="bg-calc-k">Max Stop-Loss Risk / Trade (${calc.riskPerTradePct.toFixed(2)}%)</span>
            <span class="bg-calc-v mono">${calc.riskPerTradePct === 0 ? `${formatMoney(0, state.market)} (Sit in Cash)` : escapeHtml(formatMoney(maxLossPerTrade, state.market))}</span>
          </div>
        </div>
      </div>
    `;

    el.livePanel.querySelectorAll("[data-acct-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.accountSize = Number(btn.dataset.acctPreset);
        renderGuide();
      });
    });

    const defs = getMetricDefinitions(b, mData, state.market);
    el.metricsList.innerHTML = defs
      .map(
        (d) => `
        <article class="bg-card bg-metric-card" id="${escapeHtml(d.id)}">
          <div class="bg-metric-top">
            <span class="bg-metric-num mono">${escapeHtml(d.num)}</span>
            <span class="msum-q-pill ${d.liveGreen ? "msum-q-green" : "msum-q-red"} mono">
              Live ${state.market.toUpperCase()}: <strong>${escapeHtml(d.liveBadge)}</strong>
            </span>
          </div>
          <h3 class="bg-card-title">${escapeHtml(d.title)}</h3>
          <div class="bg-analogy">💡 <strong>Simple Analogy:</strong> ${escapeHtml(d.analogy)}</div>
          <p class="bg-card-p">${escapeHtml(d.whatItMeans)}</p>
          <div class="bg-rules-box">
            <div class="bg-rules-hdr">HOW TO READ THE NUMBERS</div>
            <ul>
              ${d.thresholds.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
            </ul>
          </div>
          <div class="bg-trap-box">
            <strong>⚠️ Common Novice Mistake to Avoid:</strong> ${escapeHtml(d.noviceMistake)}
          </div>
        </article>
      `
      )
      .join("");
  }

  function highlightHashTarget() {
    const rawHash = (window.location.hash || "").replace(/^#/, "");
    if (!rawHash) return;
    const node = document.getElementById(rawHash);
    if (node) {
      setTimeout(() => {
        node.scrollIntoView({ behavior: "smooth", block: "start" });
        node.classList.add("rs-card-flash");
        setTimeout(() => node.classList.remove("rs-card-flash"), 2400);
      }, 120);
    }
  }

  if (el.btnIndia) {
    el.btnIndia.addEventListener("click", () => {
      state.market = "india";
      state.accountSize = 100000;
      renderGuide();
    });
  }
  if (el.btnUs) {
    el.btnUs.addEventListener("click", () => {
      state.market = "us";
      state.accountSize = 10000;
      renderGuide();
    });
  }
  if (el.btnTheme) {
    el.btnTheme.addEventListener("click", () => {
      applyTheme(state.theme === "light" ? "dark" : "light");
    });
  }
  window.addEventListener("hashchange", highlightHashTarget);

  applyTheme(state.theme);

  fetch(`./data/market_summary.json?t=${Date.now()}`, { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((json) => {
      state.summaryData = json;
      renderGuide();
      highlightHashTarget();
    })
    .catch((err) => {
      if (el.livePanel) {
        el.livePanel.innerHTML = `<div class="wl-empty">Could not load live summary (${escapeHtml(err.message)}).</div>`;
      }
    });
})();
