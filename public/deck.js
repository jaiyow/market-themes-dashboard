/**
 * Standalone Detailed Research Deck Viewer (opens in new tab from Knowledge Base)
 * Renders complete TheWrap-style editorial decks + deep-dive institutional explanations.
 */
(function () {
  "use strict";

  const state = {
    theme: localStorage.getItem("gmt_theme") || "dark",
    article: null,
    tab: null,
    meta: null,
    viewMode: "grid", // "grid" | "slide"
    showDeepDive: true,
    search: "",
    facet: "",
    slideIndex: 0,
  };

  const el = {
    catCrumb: document.getElementById("deck-cat-crumb"),
    dateBadge: document.getElementById("deck-date-badge"),
    modeGrid: document.getElementById("deck-mode-grid"),
    modeSlide: document.getElementById("deck-mode-slide"),
    modeReport: document.getElementById("deck-mode-report"),
    toggleDeep: document.getElementById("deck-toggle-deep"),
    themeToggle: document.getElementById("deck-theme-toggle"),
    printBtn: document.getElementById("deck-print-btn"),
    sourceLink: document.getElementById("deck-source-link"),
    kicker: document.getElementById("deck-kicker"),
    title: document.getElementById("deck-title"),
    lead: document.getElementById("deck-lead"),
    statsStrip: document.getElementById("deck-stats-strip"),
    execCard: document.getElementById("deck-exec-card"),
    execTitle: document.getElementById("deck-exec-title"),
    execOverview: document.getElementById("deck-exec-overview"),
    execThemes: document.getElementById("deck-exec-themes"),
    searchInput: document.getElementById("deck-search-input"),
    facetPills: document.getElementById("deck-facet-pills"),
    resultCount: document.getElementById("deck-result-count"),
    disclaimerText: document.getElementById("deck-disclaimer-text"),
    content: document.getElementById("deck-content"),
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
    el.themeToggle.textContent = state.theme === "light" ? "🌙 Night" : "☀ Day";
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

    const deepDiveHtml =
      state.showDeepDive && comp.deepDive
        ? `
          <div class="tw-deep-dive">
            <div class="tw-deep-hdr">DETAILED ANALYSIS &amp; MOAT BREAKDOWN</div>
            <div class="tw-deep-item"><strong>Core Capability &amp; Moat:</strong> ${escapeHtml(comp.deepDive.moat)}</div>
            <div class="tw-deep-item"><strong>Commercial Drivers:</strong> ${escapeHtml(comp.deepDive.commercialDrivers)}</div>
            <div class="tw-deep-item"><strong>Key Watchpoints:</strong> ${escapeHtml(comp.deepDive.watchpoints)}</div>
          </div>
        `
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
        ${deepDiveHtml}
        <div class="tw-card-footer">
          <span>${escapeHtml(comp.footer)}</span>
          <span class="tw-card-footer-brand">Built with TheWrap MCP<br/>thewrap.in</span>
        </div>
      </article>
    `;
  }

  function renderPrimerCoverCard(article) {
    const cov = article.cover || {};
    const maxVal = Math.max(1, ...(cov.bars || []).map((b) => b.pct || 1));
    const barsHtml = (cov.bars || [])
      .map((b) => {
        const w = Math.max(6, Math.round(((b.pct || 10) / maxVal) * 84));
        return `
          <button type="button" class="tw-cdmo-bar-row ${b.highlight ? "is-top" : ""}" data-jump-story="${escapeHtml(b.storyId || "")}" title="Jump to ${escapeHtml(b.name)}">
            <span class="tw-cdmo-bar-name">${escapeHtml(b.name)}</span>
            <span class="tw-cdmo-bar-track">
              <span class="tw-cdmo-bar-fill" style="width:${w}%"></span>
              <span class="tw-cdmo-bar-val">${escapeHtml(b.valueText)}</span>
            </span>
          </button>
        `;
      })
      .join("");

    return `
      <article class="tw-cover-card" id="kb-cover-primer">
        <div class="tw-cover-body">
          <div class="tw-cover-topbar">
            <span class="tw-brand-mark">${escapeHtml(cov.brand || "TheWrap")} 🌯</span>
            <span class="tw-author-mono">${escapeHtml(cov.author || article.author || "Research Desk")}</span>
          </div>
          <h3 class="tw-cover-headline">${escapeHtml(cov.titleWhite || "")}<br/><span class="tw-blue">${escapeHtml(cov.titleBlue || "").replace(/\n/g, "<br/>")}</span></h3>
          <p class="tw-cover-sub"><strong>${escapeHtml(cov.subtitleBold || "")}</strong> ${escapeHtml(cov.subtitleRest || "")}</p>
          <div class="tw-cdmo-chart-title">${escapeHtml(cov.chartTitle || "")} <span style="opacity:0.65">(click any layer to jump)</span></div>
          <div class="tw-cdmo-bars">${barsHtml}</div>
        </div>
        <div class="tw-cover-footer">
          <div class="tw-cover-footer-sub" style="color:#475569">${escapeHtml(cov.footerLeft || "")}</div>
          <div class="tw-cover-footer-right">${escapeHtml(cov.footerRight || "thewrap.in")}</div>
        </div>
      </article>
    `;
  }

  function renderFullPrimerReport(article) {
    const sections = article.fullReportSections || [];
    if (!sections.length) {
      return `<div class="wl-empty">No full report sections attached to this deck.</div>`;
    }
    const tocHtml = sections
      .map(
        (sec, i) =>
          `<a class="primer-toc-chip" href="#primer-sec-${i + 1}">${i + 1}. ${escapeHtml(sec.shortTitle || sec.heading)}</a>`
      )
      .join("");

    const secsHtml = sections
      .map((sec, i) => {
        const parasHtml = (sec.paragraphs || [])
          .map((p) => `<p class="primer-p">${escapeHtml(p)}</p>`)
          .join("");

        const calloutHtml = sec.analogy
          ? `<div class="primer-analogy-box"><div class="primer-analogy-lbl">GRADUATE MENTAL MODEL · PLAIN-ENGLISH ANALOGY</div><div class="primer-analogy-txt">${escapeHtml(sec.analogy)}</div></div>`
          : "";

        const bulletsHtml =
          sec.bullets && sec.bullets.length
            ? `<ul class="primer-ul">${sec.bullets
                .map((b) => `<li><strong>${escapeHtml(b.lead)}</strong> ${escapeHtml(b.text)}</li>`)
                .join("")}</ul>`
            : "";

        let tableHtml = "";
        if (sec.table && sec.table.headers && sec.table.rows) {
          const ths = sec.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
          const trs = sec.table.rows
            .map(
              (row) =>
                `<tr>${row.map((cell, ci) => `<td class="${ci === 0 ? "primer-td-strong" : ""}">${escapeHtml(cell)}</td>`).join("")}</tr>`
            )
            .join("");
          tableHtml = `
            <div class="primer-table-wrap">
              ${sec.table.caption ? `<div class="primer-table-cap">${escapeHtml(sec.table.caption)}</div>` : ""}
              <table class="primer-table">
                <thead><tr>${ths}</tr></thead>
                <tbody>${trs}</tbody>
              </table>
            </div>
          `;
        }

        return `
          <section class="primer-sec-card" id="primer-sec-${i + 1}">
            <div class="primer-sec-kicker mono">${escapeHtml(sec.kicker || `SECTION ${i + 1}`)}</div>
            <h2 class="primer-sec-title">${escapeHtml(sec.heading)}</h2>
            ${calloutHtml}
            ${parasHtml}
            ${bulletsHtml}
            ${tableHtml}
          </section>
        `;
      })
      .join("");

    return `
      <div class="primer-report-wrap">
        <nav class="primer-toc-bar" aria-label="Primer Table of Contents">
          <span class="primer-toc-lbl mono">JUMP TO SECTION:</span>
          ${tocHtml}
        </nav>
        ${secsHtml}
      </div>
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
              <linearGradient id="jetTrailDeck" x1="170" y1="70" x2="25" y2="290" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.72"/>
                <stop offset="100%" stop-color="#1e3a8a" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <polygon points="156,74 172,88 30,295 8,280" fill="url(#jetTrailDeck)"/>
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

    const deepDiveHtml =
      state.showDeepDive && story.deepDive
        ? `
          <div class="tw-deep-dive">
            <div class="tw-deep-hdr">DETAILED FILING ANALYSIS &amp; WATCHPOINTS</div>
            <div class="tw-deep-item"><strong>Why It Matters:</strong> ${escapeHtml(story.deepDive.whyItMatters)}</div>
            <div class="tw-deep-item"><strong>What to Track Next:</strong> ${escapeHtml(story.deepDive.watchpoints)}</div>
          </div>
        `
        : "";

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
        ${deepDiveHtml}
        <div class="tw-card-footer">
          <span>${escapeHtml(story.footer)}</span>
          <span class="tw-card-footer-brand">Built with TheWrap MCP<br/>thewrap.in</span>
        </div>
      </article>
    `;
  }

  function renderFacetPills(options) {
    el.facetPills.innerHTML = [
      `<button type="button" class="kb-facet-btn ${state.facet === "" ? "active" : ""}" data-facet="">All</button>`,
      ...options.map(
        (opt) =>
          `<button type="button" class="kb-facet-btn ${state.facet === opt ? "active" : ""}" data-facet="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`
      ),
    ].join("");
    el.facetPills.querySelectorAll("[data-facet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.facet = btn.dataset.facet;
        state.slideIndex = 0;
        renderDeck();
      });
    });
  }

  function renderSlideDeck(slides) {
    if (!slides.length) {
      el.content.innerHTML = `<div class="wl-empty">No cards match your filter.</div>`;
      return;
    }
    if (state.slideIndex >= slides.length) state.slideIndex = 0;
    if (state.slideIndex < 0) state.slideIndex = slides.length - 1;
    const current = slides[state.slideIndex];

    const jumpHtml = slides
      .map(
        (s, idx) =>
          `<button type="button" class="kb-jump-dot ${idx === state.slideIndex ? "active" : ""}" data-slide-idx="${idx}" title="${escapeHtml(s.label)}">${idx === 0 ? "Cover" : idx}</button>`
      )
      .join("");

    el.content.innerHTML = `
      <div class="kb-slide-wrap">
        <div class="kb-slide-controls">
          <button type="button" class="kb-slide-btn" id="deck-slide-prev" ${state.slideIndex === 0 ? "disabled" : ""}>← Previous</button>
          <span class="mono muted">Slide ${state.slideIndex + 1} / ${slides.length} · ${escapeHtml(current.label)}</span>
          <button type="button" class="kb-slide-btn" id="deck-slide-next" ${state.slideIndex === slides.length - 1 ? "disabled" : ""}>Next →</button>
        </div>
        <div class="kb-slide-stage">${current.html}</div>
        <div class="kb-slide-jump">${jumpHtml}</div>
      </div>
    `;

    const prevBtn = document.getElementById("deck-slide-prev");
    const nextBtn = document.getElementById("deck-slide-next");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.slideIndex > 0) {
          state.slideIndex -= 1;
          renderDeck();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (state.slideIndex < slides.length - 1) {
          state.slideIndex += 1;
          renderDeck();
        }
      });
    }
    el.content.querySelectorAll("[data-slide-idx]").forEach((b) => {
      b.addEventListener("click", () => {
        state.slideIndex = Number(b.dataset.slideIdx);
        renderDeck();
      });
    });
  }

  function renderDeck() {
    const article = state.article;
    if (!article) return;

    el.modeGrid.classList.toggle("active", state.viewMode === "grid");
    el.modeSlide.classList.toggle("active", state.viewMode === "slide");
    if (el.modeReport) {
      const hasReport = Boolean(article.fullReportSections && article.fullReportSections.length);
      el.modeReport.classList.toggle("hidden", !hasReport);
      el.modeReport.classList.toggle("active", state.viewMode === "report");
    }
    el.toggleDeep.classList.toggle("active", state.showDeepDive);
    el.toggleDeep.textContent = state.showDeepDive ? "Detailed Notes: ON" : "Detailed Notes: OFF";

    if (state.viewMode === "report" && article.fullReportSections?.length) {
      renderFacetPills([]);
      el.resultCount.textContent = `${article.fullReportSections.length} comprehensive chapters`;
      el.content.innerHTML = renderFullPrimerReport(article);
      return;
    }

    const q = state.search.trim().toLowerCase();
    const facet = state.facet;

    if (article.type === "cdmo_deck") {
      const statuses = ["On sale", "US approved", "EU approved", "Phase 3", "Filed", "Phase 2", "In trials", "Early stage"];
      renderFacetPills(statuses);

      let companies = article.companies || [];
      if (q || facet) {
        companies = companies
          .map((comp) => {
            const deepText = comp.deepDive
              ? `${comp.deepDive.moat} ${comp.deepDive.commercialDrivers} ${comp.deepDive.watchpoints}`
              : "";
            const compMatches =
              !q ||
              comp.name.toLowerCase().includes(q) ||
              comp.subtitle.toLowerCase().includes(q) ||
              deepText.toLowerCase().includes(q) ||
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
      el.resultCount.textContent = `${companies.length} CDMOs · ${totalMols} molecule rows`;

      const slides = [];
      if (!q && !facet) {
        slides.push({ id: "cover", label: "Cover · 19 CDMOs", html: renderCdmoCoverCard(article) });
      }
      companies.forEach((c) => {
        slides.push({ id: c.id, label: c.name, html: renderCdmoCompanyCard(c, article) });
      });

      if (state.viewMode === "slide") {
        renderSlideDeck(slides);
      } else {
        el.content.innerHTML = slides.length
          ? `<div class="kb-deck-grid">${slides.map((s) => s.html).join("")}</div>`
          : `<div class="wl-empty">No CDMO cards match "${escapeHtml(state.search || facet)}".</div>`;
      }

      el.content.querySelectorAll("[data-jump-company]").forEach((barBtn) => {
        barBtn.addEventListener("click", () => {
          const cid = barBtn.dataset.jumpCompany;
          if (state.viewMode === "slide") {
            const idx = slides.findIndex((s) => s.id === cid);
            if (idx >= 0) {
              state.slideIndex = idx;
              renderDeck();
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

    if (article.type === "weekly_filings_deck" || article.type === "primer_deck") {
      const isPrimer = article.type === "primer_deck";
      const cats = Array.from(new Set((article.stories || []).map((s) => s.category)));
      renderFacetPills(cats);

      let stories = article.stories || [];
      if (facet) {
        stories = stories.filter((s) => s.category === facet);
      }
      if (q) {
        stories = stories.filter((s) => {
          const deepText = s.deepDive
            ? `${s.deepDive.whyItMatters} ${s.deepDive.watchpoints}`
            : "";
          const hay = [
            s.titleBlue,
            s.titleDark,
            s.category,
            s.tag,
            s.subtitle,
            deepText,
            ...(s.kpis || []).map((k) => `${k.value} ${k.label}`),
            ...(s.bars || []).map((b) => `${b.label} ${b.valueText}`),
            ...(s.rows || []).map((r) => `${r.label} ${r.text}`),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });
      }

      el.resultCount.textContent = `${stories.length} ${isPrimer ? "primer modules" : "filing briefs"}`;

      const slides = [];
      if (!q && !facet) {
        slides.push({
          id: "cover",
          label: isPrimer ? `Cover · ${article.tabLabel || "Industry Primer"}` : "Cover · 21–27 Dec 2026",
          html: isPrimer ? renderPrimerCoverCard(article) : renderWeeklyFilingsCoverCard(article),
        });
      }
      stories.forEach((st) => {
        slides.push({
          id: st.id,
          label: `${st.cardNumber} ${st.titleBlue} ${st.titleDark}`,
          html: renderWeeklyFilingStoryCard(st, article),
        });
      });

      if (state.viewMode === "slide") {
        renderSlideDeck(slides);
      } else {
        el.content.innerHTML = slides.length
          ? `<div class="kb-deck-grid">${slides.map((s) => s.html).join("")}</div>`
          : `<div class="wl-empty">No cards match "${escapeHtml(state.search || facet)}".</div>`;
      }

      el.content.querySelectorAll("[data-filter-cat]").forEach((tagBtn) => {
        tagBtn.addEventListener("click", () => {
          const cat = tagBtn.dataset.filterCat;
          state.facet = state.facet === cat ? "" : cat;
          state.slideIndex = 0;
          renderDeck();
        });
      });

      el.content.querySelectorAll("[data-jump-story]").forEach((barBtn) => {
        barBtn.addEventListener("click", () => {
          const sid = barBtn.dataset.jumpStory;
          if (!sid) return;
          if (state.viewMode === "slide") {
            const idx = slides.findIndex((s) => s.id === sid);
            if (idx >= 0) {
              state.slideIndex = idx;
              renderDeck();
            }
          } else {
            const target = document.getElementById(`filing-${sid}`);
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
    }
  }

  async function init() {
    applyTheme(state.theme);

    const params = new URLSearchParams(window.location.search);
    const articleId = params.get("article") || "cdmo-molecules-india";

    try {
      const res = await fetch(`./data/knowledge_base.json?t=${Date.now()}`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const kb = await res.json();
      state.meta = kb.meta;

      let foundArticle = null;
      let foundTab = null;
      for (const tab of kb.tabs || []) {
        const match = (tab.articles || []).find((a) => a.id === articleId);
        if (match) {
          foundArticle = match;
          foundTab = tab;
          break;
        }
      }
      if (!foundArticle && kb.tabs?.[0]?.articles?.[0]) {
        foundTab = kb.tabs[0];
        foundArticle = kb.tabs[0].articles[0];
      }

      state.tab = foundTab;
      state.article = foundArticle;

      document.title = `${foundArticle.title} — Knowledge Base`;
      el.catCrumb.textContent = foundTab.label;
      el.dateBadge.textContent = foundArticle.date || kb.meta.updated_at;
      el.kicker.textContent = `${foundTab.label.toUpperCase()} · ${foundArticle.badge || "RESEARCH DECK"} · ${foundArticle.author || "@itsTarH"}`;
      el.title.textContent = foundArticle.title;
      el.lead.textContent = foundArticle.collapsedSummary || foundArticle.summary;

      if (foundArticle.sourceUrl) {
        el.sourceLink.href = foundArticle.sourceUrl;
        el.sourceLink.classList.remove("hidden");
      }

      el.statsStrip.innerHTML = (foundArticle.collapsedStats || [])
        .map(
          (s) => `
            <div class="deck-stat-box">
              <div class="deck-stat-val mono">${escapeHtml(s.value)}</div>
              <div class="deck-stat-lbl">${escapeHtml(s.label)}</div>
            </div>
          `
        )
        .join("");

      if (foundArticle.executiveBrief) {
        const eb = foundArticle.executiveBrief;
        el.execTitle.textContent = eb.title;
        el.execOverview.textContent = eb.overview;
        el.execThemes.innerHTML = (eb.themes || [])
          .map(
            (th) => `
              <div class="deck-exec-theme-box">
                <div class="deck-exec-theme-name">${escapeHtml(th.name)}</div>
                <div class="deck-exec-theme-detail">${escapeHtml(th.detail)}</div>
              </div>
            `
          )
          .join("");
        el.execCard.classList.remove("hidden");
      }

      if (kb.meta?.disclaimer) {
        el.disclaimerText.textContent = `${kb.meta.disclaimer} Source: ${kb.meta.source}.`;
      }

      renderDeck();
    } catch (err) {
      el.content.innerHTML = `<div class="wl-empty">Failed to load research deck (${escapeHtml(err.message)}).</div>`;
      console.error(err);
    }
  }

  el.modeGrid.addEventListener("click", () => {
    state.viewMode = "grid";
    renderDeck();
  });
  el.modeSlide.addEventListener("click", () => {
    state.viewMode = "slide";
    state.slideIndex = 0;
    renderDeck();
  });
  if (el.modeReport) {
    el.modeReport.addEventListener("click", () => {
      state.viewMode = "report";
      renderDeck();
    });
  }
  el.toggleDeep.addEventListener("click", () => {
    state.showDeepDive = !state.showDeepDive;
    renderDeck();
  });
  el.themeToggle.addEventListener("click", () => {
    applyTheme(state.theme === "light" ? "dark" : "light");
  });
  el.printBtn.addEventListener("click", () => {
    window.print();
  });
  el.searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    state.slideIndex = 0;
    renderDeck();
  });

  document.addEventListener("keydown", (e) => {
    if (state.viewMode !== "slide") return;
    if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    if (e.key === "ArrowRight") {
      const nextBtn = document.getElementById("deck-slide-next");
      if (nextBtn && !nextBtn.disabled) nextBtn.click();
    } else if (e.key === "ArrowLeft") {
      const prevBtn = document.getElementById("deck-slide-prev");
      if (prevBtn && !prevBtn.disabled) prevBtn.click();
    }
  });

  init();
})();
