window.PharmaApp = (function () {
  const SUPABASE_FALLBACK_URL = "https://yvhijfxqapippxxkmywu.supabase.co";
  const SUPABASE_FALLBACK_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl2aGlqZnhxYXBpcHB4eGtteXd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3OTAzNDUsImV4cCI6MjExMTM2NjM0NX0.D_vnQfH2xyAWY0RH6eEh4t36Dp2ZRs_LYvMSVtiI8iE";

  let sb = null;
  let theme = {
    company_name: "PharmaDist India",
    tagline: "Enterprise B2B Pharmaceutical Distribution & BI",
    primary_color: "#079B83",
    secondary_color: "#2785CE",
    canvas_bg: "#F6F8FA",
    card_bg: "#FFFFFF",
    sidebar_bg: "#FFFFFF",
    text_primary: "#172B3A",
    text_secondary: "#69798B",
    border_color: "#E6EBF0",
    login_notice_text: "Authorized B2B Pharmaceutical Distribution Portal. Strictly for licensed Distributors, Salespersons & Head Office."
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtInr(n) {
    const num = Number(n || 0);
    return "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCr(n) {
    const num = Number(n || 0);
    if (num === 0) return "₹0.00 Cr";
    if (Math.abs(num) >= 10000000) return "₹" + (num / 10000000).toFixed(2) + " Cr";
    if (Math.abs(num) >= 100000) return "₹" + (num / 100000).toFixed(2) + " Lakh";
    return fmtInr(num);
  }

  function teleCardHtml(opts) {
    const tone = opts.tone || "teal";
    const linkTone = opts.linkTone || tone;
    const subTone = opts.subTone || tone;
    return `
      <button type="button" class="tele-card" ${opts.attr || ""} ${opts.tooltip ? `title="${esc(opts.tooltip)}"` : ""}>
        <span class="tele-top" style="width:100%;">
          <span class="tele-title">${esc(opts.title)}</span>
          <span class="tele-icon ${esc(tone)}">${opts.iconHtml || ""}</span>
        </span>
        <span class="tele-val" style="display:block;">${esc(opts.value)}</span>
        <span class="tele-sub ${esc(subTone)}" style="display:block;">${esc(opts.sub || "")}</span>
        <span class="tele-link ${esc(linkTone)}">${esc(opts.linkText || "View details")} &nearr;</span>
      </button>
    `;
  }

  function renderBarTrendSvg(points, emptyTitle, emptySub) {
    if (!points || points.length === 0 || points.every((p) => p.value === 0 && (p.secondary || 0) === 0)) {
      return `
        <div class="chart-empty">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#69798B" stroke-width="1.6">
            <path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>
          </svg>
          <strong>${esc(emptyTitle || "No Sales Data Available")}</strong>
          <span style="font-size:12px;">${esc(emptySub || "Start adding order dispatches and sales transactions to generate visual analytics.")}</span>
        </div>
      `;
    }

    const w = 640;
    const h = 230;
    const padL = 56;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxVal = Math.max(1, ...points.map((p) => Math.max(p.value || 0, p.secondary || 0)));
    const step = plotW / points.length;
    const barW = Math.min(34, Math.max(12, step * 0.42));

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      const tickVal = maxVal * (1 - i / 4);
      grid += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#E6EBF0" stroke-dasharray="3,3" />`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#69798B">${esc(fmtCr(tickVal).replace("₹", ""))}</text>`;
    }

    let bars = "";
    const linePts = [];
    points.forEach((p, idx) => {
      const cx = padL + step * idx + step / 2;
      const bh = ((p.value || 0) / maxVal) * plotH;
      const y = padT + plotH - bh;
      bars += `<g><rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${Math.max(2, bh)}" rx="4" fill="#079B83" opacity="0.88"><title>${esc(p.label)}: ${esc(fmtInr(p.value))}${p.secondaryLabel ? ` | ${p.secondaryLabel}: ${fmtInr(p.secondary)}` : ""}</title></rect>`;
      if (p.secondary !== undefined) {
        const sy = padT + plotH - ((p.secondary || 0) / maxVal) * plotH;
        linePts.push(`${cx},${sy}`);
      }
      bars += `<text x="${cx}" y="${h - 12}" text-anchor="middle" font-size="10" fill="#69798B">${esc(p.label)}</text></g>`;
    });

    const lineSvg = linePts.length > 1
      ? `<polyline fill="none" stroke="#2785CE" stroke-width="2.2" points="${linePts.join(" ")}" />`
      : "";

    return `
      <div class="svg-chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" style="width:100%;max-height:240px;display:block;">
          ${grid}
          ${bars}
          ${lineSvg}
        </svg>
        <div style="display:flex;gap:16px;font-size:11px;color:var(--text-secondary);margin-top:6px;">
          <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:2px;background:#079B83;display:inline-block;"></span> Invoiced Sales</span>
          ${linePts.length > 1 ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:12px;height:2.5px;background:#2785CE;display:inline-block;"></span> Dispatched / Verified</span>` : ""}
        </div>
      </div>
    `;
  }

  function openDetailModal(title, subtitle, bodyHtml, actionLabel, onAction) {
    const existing = document.getElementById("pharma-detail-modal");
    if (existing) existing.remove();
    const wrap = document.createElement("div");
    wrap.id = "pharma-detail-modal";
    wrap.className = "modal-backdrop";
    wrap.innerHTML = `
      <div class="modal-box">
        <div class="panel-head">
          <div>
            <h2 class="panel-title" style="font-size:17px;">${esc(title)}</h2>
            ${subtitle ? `<p class="panel-sub">${esc(subtitle)}</p>` : ""}
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="pdm-close">Close</button>
        </div>
        <div>${bodyHtml}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
          ${actionLabel ? `<button type="button" class="btn btn-primary btn-sm" id="pdm-act">${esc(actionLabel)} &rarr;</button>` : ""}
          <button type="button" class="btn btn-outline btn-sm" id="pdm-close-2">Done</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.onclick = (e) => { if (e.target === wrap) close(); };
    document.getElementById("pdm-close").onclick = close;
    document.getElementById("pdm-close-2").onclick = close;
    if (actionLabel && onAction) {
      document.getElementById("pdm-act").onclick = () => { close(); onAction(); };
    }
  }

  async function initSupabase() {
    if (sb) return sb;
    let url = SUPABASE_FALLBACK_URL;
    let key = SUPABASE_FALLBACK_KEY;
    try {
      const r = await fetch("/api/config");
      if (r.ok) {
        const cfg = await r.json();
        if (cfg.supabaseUrl) url = cfg.supabaseUrl;
        if (cfg.supabaseAnonKey) key = cfg.supabaseAnonKey;
      }
    } catch (_) {}
    sb = window.supabase.createClient(url, key);
    return sb;
  }

  async function loadTheme() {
    const client = await initSupabase();
    try {
      const { data } = await client
        .from("ui_theme_config")
        .select("*")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (data) {
        theme = data;
        const root = document.documentElement;
        root.style.setProperty("--primary-color", data.primary_color || "#079B83");
        root.style.setProperty("--secondary-color", data.secondary_color || "#2785CE");
        root.style.setProperty("--canvas-bg", data.canvas_bg || "#F6F8FA");
        root.style.setProperty("--card-bg", data.card_bg || "#FFFFFF");
        root.style.setProperty("--sidebar-bg", data.sidebar_bg || "#FFFFFF");
        root.style.setProperty("--text-primary", data.text_primary || "#172B3A");
        root.style.setProperty("--text-secondary", data.text_secondary || "#69798B");
        root.style.setProperty("--border-color", data.border_color || "#E6EBF0");
      }
    } catch (_) {}
    return theme;
  }

  function exportCsv(filename, headers, rows) {
    const csv = [
      headers.join(","),
      ...rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${filename}.csv`;
    a.click();
  }

  function exportXlsx(filename, sheetName, headers, rows) {
    if (!window.XLSX) return exportCsv(filename, headers, rows);
    const ws = window.XLSX.utils.aoa_to_sheet([
      [`${theme.company_name} — Deterministic ERP Report`],
      [`Generated: ${new Date().toLocaleString("en-IN")}`],
      [],
      headers,
      ...rows,
    ]);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, String(sheetName || "Report").slice(0, 30));
    window.XLSX.writeFile(wb, `${filename}.xlsx`);
  }

  function exportPdf(filename, title, headers, rows) {
    if (!window.jspdf) return alert("PDF library loading...");
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.setTextColor(23, 43, 58);
    doc.text(theme.company_name, 14, 15);
    doc.setFontSize(10);
    doc.setTextColor(105, 121, 139);
    doc.text(`${title} | Generated: ${new Date().toLocaleString("en-IN")}`, 14, 22);
    doc.autoTable({
      startY: 28,
      head: [headers],
      body: rows,
      headStyles: { fillColor: [7, 155, 131] },
      styles: { fontSize: 8 },
    });
    doc.save(`${filename}.pdf`);
  }

  function exportBarHtml(idPrefix) {
    return `
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" data-export="${idPrefix}:csv">CSV</button>
        <button type="button" class="btn btn-outline btn-sm" data-export="${idPrefix}:xlsx">XLSX</button>
        <button type="button" class="btn btn-outline btn-sm" data-export="${idPrefix}:pdf">PDF</button>
      </div>
    `;
  }

  function bindExports(container, idPrefix, filename, title, headers, rows) {
    container.querySelectorAll(`[data-export^="${idPrefix}:"]`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const fmt = btn.getAttribute("data-export").split(":")[1];
        if (fmt === "csv") exportCsv(filename, headers, rows);
        if (fmt === "xlsx") exportXlsx(filename, title, headers, rows);
        if (fmt === "pdf") exportPdf(filename, title, headers, rows);
      });
    });
  }

  async function downloadTemplateDocPdf(templateType, filename, docTitle, kvPairs, tableHeaders, tableRows) {
    const client = await initSupabase();
    const { data: tpl } = await client
      .from("document_templates")
      .select("*")
      .eq("template_type", templateType)
      .limit(1)
      .maybeSingle();

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.setTextColor(7, 155, 131);
    doc.text(tpl?.header_text || theme.company_name, 14, 16);
    doc.setFontSize(11);
    doc.setTextColor(23, 43, 58);
    doc.text(docTitle, 14, 24);
    doc.setFontSize(9);
    doc.setTextColor(105, 121, 139);
    let y = 32;
    kvPairs.forEach(([k, v]) => {
      doc.text(`${k}: ${v ?? "-"}`, 14, y);
      y += 6;
    });
    if (tableHeaders && tableRows && tableRows.length) {
      doc.autoTable({
        startY: y + 2,
        head: [tableHeaders],
        body: tableRows,
        headStyles: { fillColor: [7, 155, 131] },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 10;
    } else {
      y += 8;
    }
    doc.setFontSize(8);
    doc.setTextColor(105, 121, 139);
    if (tpl?.bank_display_notes) { doc.text(`Bank Notes: ${tpl.bank_display_notes}`, 14, y); y += 6; }
    if (tpl?.terms_and_conditions) { doc.text(`Terms: ${tpl.terms_and_conditions}`, 14, y, { maxWidth: 180 }); y += 10; }
    if (tpl?.footer_text) { doc.text(tpl.footer_text, 14, y); }
    doc.save(`${filename}.pdf`);
  }

  function renderTable(headers, rowsHtml, emptyMsg) {
    return `
      <div class="table-wrap">
        <table>
          <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
          <tbody>
            ${
              rowsHtml.length === 0
                ? `<tr><td colspan="${headers.length}" style="text-align:center;padding:28px;color:var(--text-secondary);">${esc(emptyMsg || "No records found. All metrics start at 0 until real transactions are created.")}</td></tr>`
                : rowsHtml.join("")
            }
          </tbody>
        </table>
      </div>
    `;
  }

  async function mountPortalShell(role, renderModule) {
    const client = await initSupabase();
    await loadTheme();

    const { data: authData } = await client.auth.getUser();
    const user = authData?.user;
    if (!user) {
      window.location.replace("/login");
      return;
    }

    const [{ data: profile }, { data: navItems }, { data: lookups }, { data: spotlight }] = await Promise.all([
      client.from("profiles").select("*").eq("id", user.id).single(),
      client.from("ui_navigation_config").select("*").eq("portal_role", role).eq("is_enabled", true).order("sort_order"),
      client.from("system_lookups").select("*").eq("is_active", true).order("sort_order"),
      client.rpc("get_login_spotlight"),
    ]);

    let currentProfile = profile;
    if (!currentProfile || !currentProfile.is_active) {
      await client.auth.signOut();
      window.location.replace("/login");
      return;
    }

    const canFieldSales = currentProfile.role === "distributor" && currentProfile.can_act_as_salesperson && role === "salesperson";
    if (currentProfile.role !== role && !canFieldSales) {
      window.location.replace(`/${currentProfile.role}`);
      return;
    }

    const lookupMap = {};
    (lookups || []).forEach((l) => {
      if (!lookupMap[l.lookup_category]) lookupMap[l.lookup_category] = [];
      lookupMap[l.lookup_category].push(l);
    });

    const params = new URLSearchParams(window.location.search);
    const navList = navItems || [];
    let currentModule = params.get("m") || (navList[0]?.module_key || "");

    const kycModuleKey = role === "distributor" ? "documents" : "profile_docs";

    function isKycBlocked() {
      return currentProfile.kyc_status !== "Approved" && currentProfile.role !== "admin";
    }

    function syncProfileUi() {
      document.getElementById("user-pill").textContent = currentProfile.full_name;
      const kycBadge = document.getElementById("kyc-badge");
      kycBadge.textContent = `KYC: ${currentProfile.kyc_status}`;
      kycBadge.className = `badge ${currentProfile.kyc_status === "Approved" ? "badge-success" : currentProfile.kyc_status === "Rejected" ? "badge-danger" : "badge-warning"}`;
    }

    document.getElementById("brand-name").textContent = theme.company_name;
    document.getElementById("portal-role-label").textContent = `${role} Portal`;
    document.getElementById("topbar-tagline").textContent = theme.tagline;
    syncProfileUi();

    // Field sales switcher
    const switchBtn = document.getElementById("switch-mode-btn");
    if (currentProfile.role === "distributor" && currentProfile.can_act_as_salesperson) {
      switchBtn.classList.remove("hidden");
      switchBtn.textContent = role === "distributor" ? "Switch to Field Sales Mode" : "Switch to Distributor Mode";
      switchBtn.onclick = async () => {
        const nextMode = role === "distributor" ? "field_sales" : "default";
        await client.from("profiles").update({ active_mode: nextMode }).eq("id", currentProfile.id);
        window.location.href = nextMode === "field_sales" ? "/salesperson" : "/distributor";
      };
    }

    document.getElementById("logout-btn").onclick = async () => {
      await client.auth.signOut();
      window.location.replace("/login");
    };

    // Greeting Banner (~9s fade-out)
    const banner = document.getElementById("greeting-banner");
    const today = new Date().toISOString().slice(0, 10);
    const { data: eventRow } = await client.from("event_calendar").select("title, greeting_message").eq("event_date", today).eq("is_active", true).limit(1).maybeSingle();
    const hr = new Date().getHours();
    const tod = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
    const isBday = currentProfile.date_of_birth && currentProfile.date_of_birth.slice(5, 10) === today.slice(5, 10);
    let spotText = "";
    if (spotlight?.top_distributor) spotText += ` | Top Distributor: ${spotlight.top_distributor.full_name} (${fmtInr(spotlight.top_distributor.total_sales)})`;
    if (spotlight?.top_salesperson) spotText += ` | Top Salesperson: ${spotlight.top_salesperson.full_name} (${fmtInr(spotlight.top_salesperson.total_sales)})`;

    document.getElementById("greeting-text").innerHTML =
      `<strong>${esc(tod)}, ${esc(currentProfile.full_name)}!</strong>` +
      (isBday ? ` <span class="badge badge-warning">Happy Birthday!</span>` : "") +
      (eventRow ? ` <span style="color:var(--text-secondary);">• ${esc(eventRow.title)}: ${esc(eventRow.greeting_message)}</span>` : "") +
      (spotText ? `<span style="color:var(--primary-color);font-size:12px;">${esc(spotText)}</span>` : "");

    banner.classList.remove("hidden");
    document.getElementById("dismiss-greeting").onclick = () => banner.classList.add("hidden");
    setTimeout(() => banner.classList.add("fading"), 8000);
    setTimeout(() => banner.classList.add("hidden"), 9000);

    function drawNav() {
      const navEl = document.getElementById("sidebar-nav");
      navEl.innerHTML = navList
        .map(
          (item) => `
          <button type="button" class="nav-item ${item.module_key === currentModule ? "active" : ""}" data-mod="${esc(item.module_key)}">
            <span>${esc(item.display_label)}</span>
          </button>`
        )
        .join("");
      navEl.querySelectorAll("[data-mod]").forEach((btn) => {
        btn.onclick = () => {
          currentModule = btn.getAttribute("data-mod");
          const nextUrl = `${window.location.pathname}?m=${encodeURIComponent(currentModule)}`;
          window.history.replaceState({}, "", nextUrl);
          drawNav();
          loadContent();
        };
      });
    }

    async function loadContent() {
      const main = document.getElementById("main-content");
      const { data: freshProfile } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (freshProfile) {
        if (!freshProfile.is_active) {
          await client.auth.signOut();
          window.location.replace("/login");
          return;
        }
        currentProfile = freshProfile;
        syncProfileUi();
      }

      if (isKycBlocked() && currentModule !== kycModuleKey) {
        main.innerHTML = `
          <div class="card" style="border-color:rgba(217,151,37,0.45);">
            <h2 style="margin:0 0 8px;font-size:17px;">Mandatory KYC Verification Required</h2>
            <p style="margin:0 0 14px;color:var(--text-secondary);font-size:13px;">
              Operational access is blocked until your KYC submission is approved by your reviewer.
              Current KYC status: <strong>${esc(currentProfile.kyc_status)}</strong>.
              ${currentProfile.kyc_remarks ? `<br>Remarks: ${esc(currentProfile.kyc_remarks)}` : ""}
            </p>
            <button type="button" id="go-kyc-btn" class="btn btn-primary">Complete / View KYC Submission</button>
          </div>
        `;
        document.getElementById("go-kyc-btn").onclick = () => {
          currentModule = kycModuleKey;
          const nextUrl = `${window.location.pathname}?m=${encodeURIComponent(currentModule)}`;
          window.history.replaceState({}, "", nextUrl);
          drawNav();
          loadContent();
        };
        return;
      }

      main.innerHTML = `<div class="card" style="color:var(--text-secondary);">Loading module...</div>`;
      await renderModule(currentModule, {
        client,
        profile: currentProfile,
        theme,
        lookups: lookupMap,
        main,
        reload: loadContent,
        setModule: (m) => {
          currentModule = m;
          const nextUrl = `${window.location.pathname}?m=${encodeURIComponent(currentModule)}`;
          window.history.replaceState({}, "", nextUrl);
          drawNav();
          loadContent();
        },
      });
    }

    drawNav();
    await loadContent();
  }

  return {
    esc,
    fmtInr,
    fmtCr,
    teleCardHtml,
    renderBarTrendSvg,
    openDetailModal,
    initSupabase,
    loadTheme,
    exportCsv,
    exportXlsx,
    exportPdf,
    exportBarHtml,
    bindExports,
    downloadTemplateDocPdf,
    renderTable,
    mountPortalShell,
  };
})();