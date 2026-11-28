(function () {
  const { esc, fmtInr, fmtCr, teleCardHtml, renderBarTrendSvg, openDetailModal, exportBarHtml, bindExports, renderTable, downloadTemplateDocPdf } = window.PharmaApp;
  let adminFlash = null;

  function statusBadge(s) {
    if (["Approved", "Delivered", "Verified", "Restockable", "Posted", "approved"].includes(s)) return `<span class="badge badge-success">${esc(s)}</span>`;
    if (["Rejected", "Cancelled", "Damaged", "rejected", "suspended"].includes(s)) return `<span class="badge badge-danger">${esc(s)}</span>`;
    if (["Pending Verification", "Submitted", "Quarantined", "Pending", "Draft", "pending_verification"].includes(s)) return `<span class="badge badge-warning">${esc(s)}</span>`;
    return `<span class="badge badge-info">${esc(s)}</span>`;
  }

  async function renderAdminModule(mod, ctx) {
    const { client, profile, theme, lookups, main, reload, setModule } = ctx;

    // 1. HQ DASHBOARD (Command Telemetry Cards + MoM Chart + Regional Medicine Demand)
    if (mod === "hq_dashboard") {
      const [
        { count: distCnt },
        { count: spCnt },
        { data: custs },
        { count: medCnt },
        { count: pendingKycCnt },
        { data: allOrders },
        { data: orderItems },
        { data: collections },
        { data: batches },
      ] = await Promise.all([
        client.from("profiles").select("*", { count: "exact", head: true }).eq("role", "distributor"),
        client.from("profiles").select("*", { count: "exact", head: true }).eq("role", "salesperson"),
        client.from("b2b_customers").select("id, business_name, category, outstanding_balance, credit_limit, status"),
        client.from("medicines").select("*", { count: "exact", head: true }).eq("is_active", true),
        client.from("profiles").select("*", { count: "exact", head: true }).in("kyc_status", ["Pending Verification", "Draft"]).neq("role", "admin"),
        client.from("sales_orders").select("id, order_number, invoice_number, status, subtotal, gst_amount, total_amount, created_at, b2b_customers(business_name, category)").order("created_at", { ascending: false }),
        client.from("sales_order_items").select("medicine_id, qty, line_total, medicines(brand_name, medicine_category), sales_orders!inner(status, distributor_id, created_at)"),
        client.from("collections").select("amount, status, payment_method, collected_at, verified_at"),
        client.from("inventory_batches").select("qty_on_hand, expiry_date").lte("expiry_date", new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)),
      ]);

      const orders = allOrders || [];
      const approvedStatuses = ["Approved", "Processing", "Partially Fulfilled", "Dispatched", "Delivered"];
      const fulfilledStatuses = ["Dispatched", "Delivered"];
      const invoicedOrders = orders.filter((o) => approvedStatuses.includes(o.status));
      const totalRev = invoicedOrders.reduce((a, o) => a + Number(o.total_amount || 0), 0);
      const totalGst = invoicedOrders.reduce((a, o) => a + Number(o.gst_amount || 0), 0);

      const eligibleOrders = orders.filter((o) => !["Draft", "Cancelled"].includes(o.status));
      const fulfilledOrders = orders.filter((o) => fulfilledStatuses.includes(o.status));
      const otifPct = eligibleOrders.length > 0 ? (fulfilledOrders.length / eligibleOrders.length) * 100 : 0;

      const custList = custs || [];
      const totalOutstanding = custList.reduce((s, c) => s + Number(c.outstanding_balance || 0), 0);
      const verifiedCollections = (collections || []).filter((c) => c.status === "Verified").reduce((s, c) => s + Number(c.amount || 0), 0);
      const dsoDays = totalRev > 0 ? Math.min(365, (totalOutstanding / totalRev) * 30) : 0;

      const instCategories = ["Hospital", "Clinic", "Nursing Home", "Healthcare Institution"];
      const instCusts = custList.filter((c) => instCategories.includes(c.category));
      const instPct = custList.length > 0 ? (instCusts.length / custList.length) * 100 : 0;

      const medDemandMap = {};
      (orderItems || []).forEach((it) => {
        if (!it.medicines || it.sales_orders?.status === "Rejected" || it.sales_orders?.status === "Cancelled") return;
        const name = it.medicines.brand_name;
        if (!medDemandMap[name]) medDemandMap[name] = { name, category: it.medicines.medicine_category, qty: 0, value: 0 };
        medDemandMap[name].qty += Number(it.qty || 0);
        medDemandMap[name].value += Number(it.line_total || 0);
      });
      const topDemand = Object.values(medDemandMap).sort((a, b) => b.qty - a.qty).slice(0, 6);
      const maxDemandQty = Math.max(1, ...topDemand.map((d) => d.qty));

      function buildTrendPoints(range) {
        const now = Date.now();
        const daysMap = { "1M": 30, "3M": 90, "6M": 180, "1Y": 365, "ALL": 3650 };
        const cutoff = now - (daysMap[range] || 365) * 86400000;
        const buckets = {};
        invoicedOrders
          .filter((o) => new Date(o.created_at).getTime() >= cutoff)
          .forEach((o) => {
            const dt = new Date(o.created_at);
            const key = range === "1M"
              ? dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
              : dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
            if (!buckets[key]) buckets[key] = { label: key, ts: dt.getTime(), value: 0, secondary: 0, secondaryLabel: "Dispatched/Delivered" };
            buckets[key].value += Number(o.total_amount || 0);
            if (fulfilledStatuses.includes(o.status)) buckets[key].secondary += Number(o.total_amount || 0);
          });
        return Object.values(buckets).sort((a, b) => a.ts - b.ts);
      }

      const headers = ["Order #", "Invoice #", "Status", "Total (INR)", "Date"];
      const exportRows = orders.slice(0, 20).map((o) => [o.order_number, o.invoice_number || "Pending", o.status, Number(o.total_amount || 0).toFixed(2), new Date(o.created_at).toLocaleDateString("en-IN")]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">HQ Executive Command Dashboard</h1><p class="page-sub">Pan-India B2B Pharmaceutical Distribution Telemetry, GST Collection & Hospital Supply Chains</p></div>
          ${exportBarHtml("hq")}
        </div>
        <div class="dash-pills">
          <button type="button" class="dash-pill" data-hq-nav="leaderboards">Distribution Intelligence Engine</button>
          <button type="button" class="dash-pill" data-hq-nav="central_stock">Central Stock Depot (${(batches || []).length} near-expiry)</button>
          <button type="button" class="dash-pill dash-pill-primary" data-hq-nav="distributors_kyc">State Franchises &amp; Distributors (${distCnt || 0})</button>
          <button type="button" class="dash-pill" data-hq-nav="territories">Pan-India Territories</button>
        </div>

        <div class="tele-grid">
          ${teleCardHtml({
            attr: 'data-hq-card="gross_sales"',
            title: "Gross Invoiced Sales (YTD)",
            value: fmtCr(totalRev),
            sub: `GST Reconciled: ${fmtCr(totalGst)} (${invoicedOrders.length} Invoices)`,
            subTone: "teal",
            linkText: "Click for detailed breakdown",
            tone: "teal",
            iconHtml: "&#8377;",
            tooltip: "Click to view Gross Sales & GST invoice breakdown"
          })}
          ${teleCardHtml({
            attr: 'data-hq-card="otif"',
            title: "All-India OTIF Fill Rate",
            value: `${otifPct.toFixed(1)}%`,
            sub: eligibleOrders.length ? `${fulfilledOrders.length} / ${eligibleOrders.length} orders dispatched/delivered` : "No orders recorded yet",
            subTone: "teal",
            linkText: "Click for SLA metrics",
            tone: "teal",
            iconHtml: "&#9745;",
            tooltip: "Click to view OTIF SLA breakdown"
          })}
          ${teleCardHtml({
            attr: 'data-hq-card="dso"',
            title: "Avg Collection DSO",
            value: `${dsoDays.toFixed(1)} Days`,
            sub: `Indian Benchmark: 45.0 Days | Due: ${fmtInr(totalOutstanding)}`,
            subTone: "amber",
            linkText: "Click for cashflow telemetry",
            tone: "amber",
            iconHtml: "&#9201;",
            tooltip: "Click to view Cashflow & Receivables DSO telemetry"
          })}
          ${teleCardHtml({
            attr: 'data-hq-card="network"',
            title: "Institutional Network",
            value: `${instPct.toFixed(1)}%`,
            sub: `Hospital Chains & Institutional Buyers (${instCusts.length}/${custList.length})`,
            subTone: "blue",
            linkText: "Click for network telemetry",
            tone: "blue",
            iconHtml: "&#127973;",
            tooltip: "Click to view Institutional vs Chemist customer breakdown"
          })}
        </div>

        <div class="split-grid">
          <div class="card" style="margin-bottom:0;">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Monthly Invoiced Sales &amp; Dispatch Trend (MoM)</h2>
                <p class="panel-sub">Aggregated deterministic revenue performance in Indian Rupees (&#8377;)</p>
              </div>
              <div class="tf-tabs" id="hq-tf-tabs">
                ${["1M", "3M", "6M", "1Y", "ALL"].map((t, i) => `<button type="button" class="tf-btn ${i === 0 ? "active" : ""}" data-tf="${t}">${t}</button>`).join("")}
              </div>
            </div>
            <div id="hq-trend-chart">${renderBarTrendSvg(buildTrendPoints("1M"), "No Sales Data Available", "Start adding order dispatches and sales transactions to generate visual analytics.")}</div>
          </div>

          <div class="card" style="margin-bottom:0;cursor:pointer;" id="hq-demand-card" title="Click to open Medicine Master &amp; Orders">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Regional Medicine Demand</h2>
                <p class="panel-sub">Top ordered SKUs across territories</p>
              </div>
              <span class="badge badge-info">${topDemand.length} SKUs</span>
            </div>
            ${
              topDemand.length === 0
                ? `<div class="chart-empty"><strong>No Regional Demand Recorded</strong><span style="font-size:12px;">Orders placed by regional distributors and salespersons will appear here.</span></div>`
                : `<div class="hbar-list">${topDemand.map((d) => `
                    <div class="hbar-row">
                      <div class="hbar-meta"><strong>${esc(d.name)}</strong><span>${d.qty} units (${fmtInr(d.value)})</span></div>
                      <div class="hbar-track"><div class="hbar-fill" style="width:${Math.max(4, Math.round((d.qty / maxDemandQty) * 100))}%"></div></div>
                    </div>`).join("")}</div>`
            }
          </div>
        </div>

        <div class="kpi-grid">
          <button type="button" class="kpi-card" style="cursor:pointer;text-align:left;" data-hq-nav="distributors_kyc"><div class="kpi-label">Distributors</div><div class="kpi-value">${distCnt || 0}</div></button>
          <button type="button" class="kpi-card" style="cursor:pointer;text-align:left;" data-hq-nav="sales_hierarchy"><div class="kpi-label">Salespersons</div><div class="kpi-value">${spCnt || 0}</div></button>
          <button type="button" class="kpi-card" style="cursor:pointer;text-align:left;" data-hq-nav="b2b_customers"><div class="kpi-label">B2B Customers</div><div class="kpi-value">${custList.length}</div></button>
          <button type="button" class="kpi-card" style="cursor:pointer;text-align:left;" data-hq-nav="medicine_master"><div class="kpi-label">Active Medicines</div><div class="kpi-value">${medCnt || 0}</div></button>
          <button type="button" class="kpi-card" style="cursor:pointer;text-align:left;" data-hq-nav="compliance"><div class="kpi-label">Pending KYC</div><div class="kpi-value">${pendingKycCnt || 0}</div></button>
        </div>

        ${renderTable(headers, orders.slice(0, 20).map((o) => `<tr><td>${esc(o.order_number)}</td><td>${esc(o.invoice_number || "Pending")}</td><td>${statusBadge(o.status)}</td><td>${fmtInr(o.total_amount)}</td><td>${new Date(o.created_at).toLocaleDateString("en-IN")}</td></tr>`), "No sales orders yet. All KPIs start at 0 until real B2B orders are placed.")}
      `;
      bindExports(main, "hq", "hq_dashboard_orders", "HQ Dashboard Orders", headers, exportRows);

      main.querySelectorAll("[data-hq-nav]").forEach((el) => {
        el.onclick = () => setModule(el.getAttribute("data-hq-nav"));
      });
      document.getElementById("hq-demand-card").onclick = () => setModule("orders_tx");

      main.querySelectorAll("#hq-tf-tabs [data-tf]").forEach((btn) => {
        btn.onclick = () => {
          main.querySelectorAll("#hq-tf-tabs [data-tf]").forEach((x) => x.classList.remove("active"));
          btn.classList.add("active");
          document.getElementById("hq-trend-chart").innerHTML = renderBarTrendSvg(
            buildTrendPoints(btn.getAttribute("data-tf")),
            "No Sales Data Available",
            "Start adding order dispatches and sales transactions to generate visual analytics."
          );
        };
      });

      main.querySelectorAll("[data-hq-card]").forEach((card) => {
        card.onclick = () => {
          const type = card.getAttribute("data-hq-card");
          if (type === "gross_sales") {
            const subTot = invoicedOrders.reduce((s, o) => s + Number(o.subtotal || 0), 0);
            openDetailModal(
              "Gross Invoiced Sales & GST Breakdown",
              `Total Approved Revenue: ${fmtInr(totalRev)} | Reconciled GST: ${fmtInr(totalGst)}`,
              renderTable(["Order #", "Invoice #", "Customer", "Subtotal", "GST", "Total"], invoicedOrders.slice(0, 10).map((o) => `<tr><td>${esc(o.order_number)}</td><td>${esc(o.invoice_number || "-")}</td><td>${esc(o.b2b_customers?.business_name || "-")}</td><td>${fmtInr(o.subtotal)}</td><td>${fmtInr(o.gst_amount)}</td><td>${fmtInr(o.total_amount)}</td></tr>`), `Taxable Subtotal across ${invoicedOrders.length} invoices: ${fmtInr(subTot)}`),
              "Open Orders & Transactions",
              () => setModule("orders_tx")
            );
          } else if (type === "otif") {
            const statusCounts = ["Submitted", "Approved", "Dispatched", "Delivered", "Rejected"].map((st) => [st, orders.filter((o) => o.status === st).length]);
            openDetailModal(
              "All-India OTIF SLA Breakdown",
              `Fulfillment Fill Rate: ${otifPct.toFixed(1)}% (${fulfilledOrders.length} Dispatched/Delivered out of ${eligibleOrders.length} eligible orders)`,
              renderTable(["Order Stage", "Count", "Share %"], statusCounts.map(([st, c]) => `<tr><td>${statusBadge(st)}</td><td><strong>${c}</strong></td><td>${orders.length ? ((c / orders.length) * 100).toFixed(1) : "0.0"}%</td></tr>`)),
              "Open Orders & Transactions",
              () => setModule("orders_tx")
            );
          } else if (type === "dso") {
            openDetailModal(
              "Cashflow & Collection DSO Telemetry",
              `Calculated DSO: ${dsoDays.toFixed(1)} Days (Indian Pharma Benchmark: 45.0 Days)`,
              `<div class="kpi-grid"><div class="kpi-card"><div class="kpi-label">Verified Collections</div><div class="kpi-value">${fmtInr(verifiedCollections)}</div></div><div class="kpi-card"><div class="kpi-label">Outstanding Receivables</div><div class="kpi-value">${fmtInr(totalOutstanding)}</div></div></div>` +
              renderTable(["Customer", "Outstanding", "Credit Limit"], custList.filter((c) => Number(c.outstanding_balance || 0) > 0).slice(0, 10).map((c) => `<tr><td>${esc(c.business_name)}</td><td>${fmtInr(c.outstanding_balance)}</td><td>${fmtInr(c.credit_limit)}</td></tr>`), "No outstanding receivables recorded."),
              "Open Credit Ageing Report",
              () => setModule("reports")
            );
          } else if (type === "network") {
            const catMap = {};
            custList.forEach((c) => { catMap[c.category] = (catMap[c.category] || 0) + 1; });
            openDetailModal(
              "Institutional & Retail B2B Network Mix",
              `Institutional Buyers: ${instCusts.length} of ${custList.length} (${instPct.toFixed(1)}%)`,
              renderTable(["B2B Category", "Accounts", "Type"], Object.entries(catMap).map(([cat, cnt]) => `<tr><td><strong>${esc(cat)}</strong></td><td>${cnt}</td><td>${instCategories.includes(cat) ? '<span class="badge badge-info">Institutional</span>' : '<span class="badge badge-neutral">Retail B2B</span>'}</td></tr>`), "No B2B customer accounts registered yet."),
              "Open B2B Customer Network",
              () => setModule("b2b_customers")
            );
          }
        };
      });
      return;
    }

    // 2. DISTRIBUTORS & KYC (FIXED: Status-aware actions! No Approve/Reject shown when already Approved!)
    if (mod === "distributors_kyc") {
      const [{ data: dists }, { data: kycs }] = await Promise.all([
        client.from("profiles").select("*").eq("role", "distributor").order("created_at", { ascending: false }),
        client.from("kyc_submissions").select("*"),
      ]);
      const kycByUser = Object.fromEntries((kycs || []).map((k) => [k.user_id, k]));

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Distributors & KYC</h1><p class="page-sub">Provision Distributors, Review Compliance & Manage Field-Sales Permissions</p></div>
        </div>
        <div id="dist-msg" class="alert hidden"></div>
        <form id="add-dist-form" class="card">
          <div style="font-weight:700;margin-bottom:12px;">Add & Provision Distributor Account</div>
          <div class="form-grid">
            <div class="field"><label>Full / Firm Contact Name *</label><input id="d-name" required placeholder="e.g. Rajesh Pharma Pvt Ltd" /></div>
            <div class="field"><label>Email *</label><input id="d-email" type="email" required placeholder="distributor@example.com" /></div>
            <div class="field"><label>10-Digit Mobile</label><input id="d-mobile" pattern="[6-9][0-9]{9}" placeholder="9876543210" /></div>
            <div class="field"><label>Password (default universal)</label><input id="d-pass" value="PharmaDist@2026!" required minlength="8" /></div>
          </div>
          <div style="margin-top:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
              <input type="checkbox" id="d-fieldsales" style="width:auto;" /> Allow Distributor-as-Salesperson Field Mode
            </label>
            <button type="submit" class="btn btn-primary">Add & Provision Distributor</button>
          </div>
        </form>
        ${renderTable(
          ["Name", "Email", "Mobile", "Field Mode", "KYC Status", "Account Status", "Actions"],
          (dists || []).map((d) => {
            const kyc = kycByUser[d.id];
            let actionsHtml = "";
            if (d.kyc_status === "Pending Verification" || d.kyc_status === "Draft") {
              actionsHtml += `<button class="btn btn-success btn-sm" data-kyc="Approved:${d.id}">Approve KYC</button> `;
              actionsHtml += `<button class="btn btn-danger btn-sm" data-kyc="Rejected:${d.id}">Reject</button> `;
            } else if (d.kyc_status === "Approved") {
              actionsHtml += `<button class="btn btn-outline btn-sm" data-toggle-fs="${d.id}:${!d.can_act_as_salesperson}">${d.can_act_as_salesperson ? "Disable Field Mode" : "Enable Field Mode"}</button> `;
              actionsHtml += `<button class="btn btn-outline btn-sm" data-toggle-active="${d.id}:${!d.is_active}">${d.is_active ? "Suspend" : "Activate"}</button> `;
            } else if (d.kyc_status === "Rejected") {
              actionsHtml += `<button class="btn btn-success btn-sm" data-kyc="Approved:${d.id}">Re-Approve</button> `;
            }
            if (kyc) {
              actionsHtml += `<button class="btn btn-outline btn-sm" data-kyc-pdf="${d.id}">KYC PDF</button>`;
            }
            return `<tr>
              <td><strong>${esc(d.full_name)}</strong>${kyc?.business_name ? `<div style="font-size:11px;color:var(--text-secondary);">${esc(kyc.business_name)}</div>` : ""}</td>
              <td>${esc(d.email)}</td>
              <td>${esc(d.mobile || "-")}</td>
              <td>${d.can_act_as_salesperson ? `<span class="badge badge-info">Enabled</span>` : `<span class="badge badge-neutral">Off</span>`}</td>
              <td>${statusBadge(d.kyc_status)}</td>
              <td>${d.is_active ? `<span class="badge badge-success">Active</span>` : `<span class="badge badge-danger">Suspended</span>`}</td>
              <td style="white-space:nowrap;">${actionsHtml}</td>
            </tr>`;
          })
        )}
      `;

      const msgEl = document.getElementById("dist-msg");
      document.getElementById("add-dist-form").onsubmit = async (e) => {
        e.preventDefault();
        msgEl.className = "alert hidden";
        const { data, error } = await client.rpc("provision_user_account", {
          p_email: document.getElementById("d-email").value.trim(),
          p_mobile: document.getElementById("d-mobile").value.trim(),
          p_full_name: document.getElementById("d-name").value.trim(),
          p_role: "distributor",
          p_temp_password: document.getElementById("d-pass").value,
          p_can_act_as_salesperson: document.getElementById("d-fieldsales").checked,
        });
        if (error) {
          msgEl.className = "alert alert-error";
          msgEl.textContent = error.message;
        } else {
          msgEl.className = "alert alert-success";
          msgEl.textContent = `Distributor provisioned! Login: ${data.email} | Password: ${data.temp_password}`;
          setTimeout(reload, 900);
        }
      };

      main.querySelectorAll("[data-kyc]").forEach((btn) => {
        btn.onclick = async () => {
          const [status, uid] = btn.getAttribute("data-kyc").split(":");
          let remarks = null;
          if (status === "Rejected") {
            remarks = window.prompt("Enter rejection remarks:");
            if (remarks === null) return;
          }
          btn.disabled = true;
          const { error } = await client.rpc("review_user_kyc", { p_user_id: uid, p_status: status, p_remarks: remarks });
          if (error) {
            btn.disabled = false;
            msgEl.className = "alert alert-error";
            msgEl.textContent = error.message;
            return;
          }
          reload();
        };
      });

      main.querySelectorAll("[data-toggle-fs]").forEach((btn) => {
        btn.onclick = async () => {
          const [uid, val] = btn.getAttribute("data-toggle-fs").split(":");
          const { error } = await client.from("profiles").update({ can_act_as_salesperson: val === "true" }).eq("id", uid);
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; return; }
          reload();
        };
      });

      main.querySelectorAll("[data-toggle-active]").forEach((btn) => {
        btn.onclick = async () => {
          const [uid, val] = btn.getAttribute("data-toggle-active").split(":");
          const { error } = await client.rpc("toggle_team_member_active", { p_user_id: uid, p_is_active: val === "true" });
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; return; }
          reload();
        };
      });

      main.querySelectorAll("[data-kyc-pdf]").forEach((btn) => {
        btn.onclick = () => {
          const uid = btn.getAttribute("data-kyc-pdf");
          const d = (dists || []).find((x) => x.id === uid);
          const k = kycByUser[uid];
          if (!d || !k) return;
          downloadTemplateDocPdf("kyc_summary", `kyc_${d.full_name}`, "Distributor KYC Verification Summary", [
            ["Name", d.full_name],
            ["Email", d.email],
            ["Business Name", k.business_name],
            ["PAN", k.pan_number],
            ["GSTIN", k.gstin],
            ["Form 20B", k.drug_licence_20b],
            ["Form 21B", k.drug_licence_21b],
            ["Licence Expiry", k.drug_licence_expiry],
            ["Bank / IFSC", `${k.bank_name || "-"} / ${k.bank_ifsc || "-"}`],
            ["Masked Bank Account", k.bank_account_masked],
            ["KYC Status", k.status],
          ]);
        };
      });
      return;
    }

    // 3. SALES NETWORK HIERARCHY (Admin can also provision Salespersons & review any Partner KYC!)
    if (mod === "sales_hierarchy") {
      const [{ data: users }, { data: assigns }, { data: kycs }] = await Promise.all([
        client.from("profiles").select("*").order("role").order("full_name"),
        client.from("territory_assignments").select("user_id, territories(name, code)").eq("is_active", true),
        client.from("kyc_submissions").select("*"),
      ]);
      const byId = Object.fromEntries((users || []).map((u) => [u.id, u]));
      const kycByUser = Object.fromEntries((kycs || []).map((k) => [k.user_id, k]));
      const distOpts = (users || []).filter((u) => u.role === "distributor" && u.is_active);
      const terrByUser = {};
      (assigns || []).forEach((a) => {
        if (!terrByUser[a.user_id]) terrByUser[a.user_id] = [];
        if (a.territories) terrByUser[a.user_id].push(`${a.territories.code} (${a.territories.name})`);
      });

      const activeFlash = adminFlash;
      adminFlash = null;

      const headers = ["Name", "Role", "Reports To (Distributor)", "Active Mode", "Territories", "KYC Status"];
      const rows = (users || []).map((u) => [
        u.full_name,
        u.role.toUpperCase(),
        u.parent_distributor_id ? (byId[u.parent_distributor_id]?.full_name || u.parent_distributor_id) : "Head Office",
        u.active_mode,
        (terrByUser[u.id] || []).join(", ") || "Unassigned",
        u.kyc_status,
      ]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Sales Network Hierarchy</h1><p class="page-sub">Admin &rarr; Distributor &rarr; Salesperson Provisioning, KYC & Territory Mapping</p></div>
          ${exportBarHtml("hier")}
        </div>
        <div id="hier-msg" class="${activeFlash ? `alert ${activeFlash.type === "error" ? "alert-error" : "alert-success"}` : "alert hidden"}">${esc(activeFlash?.text || "")}</div>
        <form id="admin-add-sp-form" class="card">
          <div style="font-weight:700;margin-bottom:10px;">Add & Provision Salesperson (Assign to Distributor)</div>
          <div class="form-grid">
            <div class="field"><label>Parent Distributor *</label><select id="asp-dist" required>${distOpts.map((d) => `<option value="${d.id}">${esc(d.full_name)} (${esc(d.email)})</option>`).join("")}</select></div>
            <div class="field"><label>Full Name *</label><input id="asp-name" required placeholder="Salesperson Name" /></div>
            <div class="field"><label>Email *</label><input id="asp-email" type="email" required placeholder="salesperson@example.com" /></div>
            <div class="field"><label>10-Digit Mobile</label><input id="asp-mobile" pattern="[6-9][0-9]{9}" placeholder="Optional 10-digit mobile" /></div>
            <div class="field"><label>Password (default universal)</label><input id="asp-pass" value="PharmaDist@2026!" minlength="8" required /></div>
          </div>
          <button id="asp-btn" type="submit" class="btn btn-primary" style="margin-top:12px;">Add & Provision Salesperson</button>
        </form>
        ${renderTable([...headers, "Actions"], (users || []).map((u, idx) => {
          const kyc = kycByUser[u.id];
          let act = "";
          if (u.role !== "admin") {
            if (u.kyc_status !== "Approved") {
              act += `<button class="btn btn-success btn-sm" data-h-kyc="Approved:${u.id}">${u.kyc_status === "Rejected" ? "Re-Approve KYC" : "Approve KYC"}</button> `;
              if (u.kyc_status !== "Rejected") act += `<button class="btn btn-danger btn-sm" data-h-kyc="Rejected:${u.id}">Reject</button> `;
            }
            if (kyc) act += `<button class="btn btn-outline btn-sm" data-h-pdf="${u.id}">KYC PDF</button>`;
          } else {
            act = "-";
          }
          return `<tr><td><strong>${esc(rows[idx][0])}</strong><div style="font-size:11px;color:var(--text-secondary);">${esc(u.email)}</div></td><td><span class="badge badge-info">${esc(rows[idx][1])}</span></td><td>${esc(rows[idx][2])}</td><td>${esc(rows[idx][3])}</td><td>${esc(rows[idx][4])}</td><td>${statusBadge(u.kyc_status)}</td><td style="white-space:nowrap;">${act}</td></tr>`;
        }))}
      `;
      bindExports(main, "hier", "sales_network_hierarchy", "Sales Network Hierarchy", headers, rows);

      const hMsg = document.getElementById("hier-msg");
      document.getElementById("admin-add-sp-form").onsubmit = async (e) => {
        e.preventDefault();
        hMsg.className = "alert hidden";
        const btn = document.getElementById("asp-btn");
        btn.disabled = true;
        btn.textContent = "Provisioning...";
        const { data, error } = await client.rpc("provision_user_account", {
          p_email: document.getElementById("asp-email").value.trim(),
          p_mobile: document.getElementById("asp-mobile").value.trim(),
          p_full_name: document.getElementById("asp-name").value.trim(),
          p_role: "salesperson",
          p_temp_password: document.getElementById("asp-pass").value,
          p_parent_distributor_id: document.getElementById("asp-dist").value,
        });
        btn.disabled = false;
        btn.textContent = "Add & Provision Salesperson";
        if (error) {
          hMsg.className = "alert alert-error";
          hMsg.textContent = error.message;
        } else {
          adminFlash = { type: "success", text: `Salesperson provisioned! Login Email: ${data.email} | Password: ${data.temp_password}` };
          reload();
        }
      };
      main.querySelectorAll("[data-h-kyc]").forEach((b) => {
        b.onclick = async () => {
          const [st, uid] = b.getAttribute("data-h-kyc").split(":");
          let remarks = null;
          if (st === "Rejected") {
            remarks = window.prompt("Enter KYC rejection remarks:");
            if (remarks === null) return;
          }
          b.disabled = true;
          const { error } = await client.rpc("review_user_kyc", { p_user_id: uid, p_status: st, p_remarks: remarks });
          if (error) { b.disabled = false; hMsg.className = "alert alert-error"; hMsg.textContent = error.message; return; }
          adminFlash = { type: "success", text: `KYC updated to ${st}.` };
          reload();
        };
      });
      main.querySelectorAll("[data-h-pdf]").forEach((b) => {
        b.onclick = () => {
          const uid = b.getAttribute("data-h-pdf");
          const u = byId[uid];
          const k = kycByUser[uid];
          if (!u || !k) return;
          downloadTemplateDocPdf("kyc_summary", `kyc_${u.full_name}`, `${u.role.toUpperCase()} KYC Summary`, [
            ["Name", u.full_name], ["Role", u.role], ["Email", u.email], ["PAN", k.pan_number], ["Qualification / GSTIN", k.qualification || k.gstin || "-"], ["Bank (Masked)", k.bank_account_masked], ["Status", u.kyc_status],
          ]);
        };
      });
      return;
    }

    // 4. PAN-INDIA TERRITORIES (36 States/UTs + Districts/Cities/PINs + Territories + Assignment History)
    if (mod === "territories") {
      const [{ data: states }, { data: districts }, { data: cities }, { data: pins }, { data: territories }, { data: users }, { data: assigns }] = await Promise.all([
        client.from("indian_states_uts").select("*").order("name"),
        client.from("districts").select("*, indian_states_uts(name)").order("name"),
        client.from("cities").select("*, districts(name)").order("name"),
        client.from("pin_codes").select("*, indian_states_uts(name)").order("pin_code"),
        client.from("territories").select("*, indian_states_uts(name)").order("name"),
        client.from("profiles").select("id, full_name, role").neq("role", "admin").order("full_name"),
        client.from("territory_assignments").select("*, territories(name, code), profiles!territory_assignments_user_id_fkey(full_name, role)").order("created_at", { ascending: false }),
      ]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Pan-India Territories (All 36 States & UTs)</h1><p class="page-sub">State &rarr; District &rarr; City &rarr; PIN Code &rarr; Custom Territory & Historical Assignments</p></div>
        </div>
        <div id="terr-msg" class="alert hidden"></div>
        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">1. Add District / City / PIN Code</div>
          <div class="form-grid">
            <form id="dist-form" style="display:flex;gap:6px;flex-wrap:wrap;">
              <select id="df-state" required>${(states || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
              <input id="df-name" required placeholder="New District Name" />
              <button class="btn btn-outline btn-sm" type="submit">Add District</button>
            </form>
            <form id="city-form" style="display:flex;gap:6px;flex-wrap:wrap;">
              <select id="cf-dist" required>${(districts || []).map((d) => `<option value="${d.id}">${esc(d.name)} (${esc(d.indian_states_uts?.name || "")})</option>`).join("")}</select>
              <input id="cf-name" required placeholder="New City / Town Name" />
              <button class="btn btn-outline btn-sm" type="submit">Add City</button>
            </form>
            <form id="pin-form" style="display:flex;gap:6px;flex-wrap:wrap;">
              <select id="pf-state" required>${(states || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>
              <input id="pf-pin" required pattern="[1-9][0-9]{5}" placeholder="6-digit PIN" />
              <input id="pf-area" placeholder="Area Name" />
              <button class="btn btn-outline btn-sm" type="submit">Add PIN</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">2. Create Custom Territory & Assign Partner</div>
          <form id="terr-form" class="form-grid" style="margin-bottom:14px;">
            <div class="field"><label>Territory Code *</label><input id="t-code" required placeholder="e.g. MH-MUM-W" /></div>
            <div class="field"><label>Territory Name *</label><input id="t-name" required placeholder="e.g. Mumbai West Zone" /></div>
            <div class="field"><label>State / UT *</label><select id="t-state" required>${(states || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div>
            <div class="field"><label>District (Optional)</label><select id="t-dist"><option value="">-- Any --</option>${(districts || []).map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join("")}</select></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Create Territory</button></div>
          </form>

          <form id="assign-form" class="form-grid">
            <div class="field"><label>Territory *</label><select id="a-terr" required>${(territories || []).map((t) => `<option value="${t.id}">${esc(t.code)} - ${esc(t.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Distributor / Salesperson *</label><select id="a-user" required>${(users || []).map((u) => `<option value="${u.id}">${esc(u.full_name)} (${esc(u.role)})</option>`).join("")}</select></div>
            <div class="field"><label>Effective From *</label><input id="a-from" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-secondary" style="width:100%;">Assign Territory</button></div>
          </form>
        </div>

        <h3 style="margin:14px 0 8px;font-size:15px;">Territory Assignment History</h3>
        ${renderTable(["Territory", "Partner", "Role", "Effective From", "Effective To", "Status", "Action"], (assigns || []).map((a) => `<tr><td>${esc(a.territories?.code)} - ${esc(a.territories?.name)}</td><td>${esc(a.profiles?.full_name)}</td><td>${esc(a.profiles?.role)}</td><td>${esc(a.effective_from)}</td><td>${esc(a.effective_to || "Ongoing")}</td><td>${a.is_active ? `<span class="badge badge-success">Active</span>` : `<span class="badge badge-neutral">Ended</span>`}</td><td>${a.is_active ? `<button class="btn btn-outline btn-sm" data-end-ta="${a.id}">End Assignment</button>` : "-"}</td></tr>`))}

        <h3 style="margin:14px 0 8px;font-size:15px;">All 36 Indian States & Union Territories</h3>
        ${renderTable(["Code", "Name", "Type", "Zone"], (states || []).map((s) => `<tr><td><strong>${esc(s.code)}</strong></td><td>${esc(s.name)}</td><td>${esc(s.type)}</td><td>${esc(s.zone)}</td></tr>`))}
      `;

      const msgEl = document.getElementById("terr-msg");
      const showErr = (err) => { msgEl.className = "alert alert-error"; msgEl.textContent = err.message; };

      document.getElementById("dist-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("districts").insert({ state_id: Number(document.getElementById("df-state").value), name: document.getElementById("df-name").value.trim() });
        if (error) showErr(error); else reload();
      };
      document.getElementById("city-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("cities").insert({ district_id: document.getElementById("cf-dist").value, name: document.getElementById("cf-name").value.trim() });
        if (error) showErr(error); else reload();
      };
      document.getElementById("pin-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("pin_codes").insert({ state_id: Number(document.getElementById("pf-state").value), pin_code: document.getElementById("pf-pin").value.trim(), area_name: document.getElementById("pf-area").value.trim() || null });
        if (error) showErr(error); else reload();
      };
      document.getElementById("terr-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("territories").insert({
          code: document.getElementById("t-code").value.trim().toUpperCase(),
          name: document.getElementById("t-name").value.trim(),
          state_id: Number(document.getElementById("t-state").value),
          district_id: document.getElementById("t-dist").value || null,
        });
        if (error) showErr(error); else reload();
      };
      document.getElementById("assign-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("territory_assignments").insert({
          territory_id: document.getElementById("a-terr").value,
          user_id: document.getElementById("a-user").value,
          assigned_by: profile.id,
          effective_from: document.getElementById("a-from").value,
          is_active: true,
        });
        if (error) showErr(error); else reload();
      };
      main.querySelectorAll("[data-end-ta]").forEach((b) => {
        b.onclick = async () => {
          await client.from("territory_assignments").update({ is_active: false, effective_to: new Date().toISOString().slice(0, 10) }).eq("id", b.getAttribute("data-end-ta"));
          reload();
        };
      });
      return;
    }

    // 5. MEDICINE MASTER CATALOGUE (Complete Add Medicine + DPCO/MRP validation)
    if (mod === "medicine_master") {
      const { data: meds } = await client.from("medicines").select("*").order("created_at", { ascending: false });
      const dosageOpts = (lookups.dosage_form || []).map((l) => `<option value="${esc(l.label)}">${esc(l.label)}</option>`).join("") || `<option>Tablet</option><option>Capsule</option><option>Syrup</option><option>Injection</option>`;
      const gstOpts = (lookups.gst_slab || []).map((l) => `<option value="${l.numeric_value ?? 12}">${esc(l.label)}</option>`).join("") || `<option value="12">12% GST</option>`;
      const catOpts = (lookups.medicine_category || []).map((l) => `<option value="${esc(l.label)}">${esc(l.label)}</option>`).join("") || `<option value="General">General</option><option value="Antibiotic">Antibiotic</option><option value="Cardiac">Cardiac</option><option value="Diabetic">Diabetic</option>`;

      const headers = ["SKU", "Brand", "Generic", "Composition", "Form / Pack", "Schedule", "GST %", "Base PTS", "MRP", "DPCO Ceiling", "Status"];
      const exportRows = (meds || []).map((m) => [m.sku_code, m.brand_name, m.generic_name, `${m.composition} (${m.strength})`, `${m.dosage_form} ${m.pack_size}`, m.schedule_class, `${m.gst_slab}%`, m.base_pts, m.mrp, m.dpco_ceiling_price || "N/A", m.is_active ? "Active" : "Inactive"]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Medicine Master Catalogue</h1><p class="page-sub">DPCO Ceiling, MRP & Base PTS Pricing Governance</p></div>
          ${exportBarHtml("meds")}
        </div>
        <div id="med-msg" class="alert hidden"></div>
        <form id="med-form" class="card">
          <div style="font-weight:700;margin-bottom:12px;">Add New Medicine to Master Catalogue</div>
          <div class="form-grid">
            <div class="field"><label>SKU Code *</label><input id="m-sku" required placeholder="e.g. MED-001" /></div>
            <div class="field"><label>Brand Name *</label><input id="m-brand" required placeholder="e.g. Dolo 650" /></div>
            <div class="field"><label>Generic Name *</label><input id="m-generic" required placeholder="e.g. Paracetamol" /></div>
            <div class="field"><label>Manufacturer *</label><input id="m-mfg" required placeholder="e.g. Micro Labs" /></div>
            <div class="field"><label>Composition *</label><input id="m-comp" required placeholder="e.g. Paracetamol IP" /></div>
            <div class="field"><label>Strength *</label><input id="m-str" required placeholder="e.g. 650mg" /></div>
            <div class="field"><label>Dosage Form *</label><select id="m-form">${dosageOpts}</select></div>
            <div class="field"><label>Pack Size *</label><input id="m-pack" required value="10x10" /></div>
            <div class="field"><label>Category</label><select id="m-cat">${catOpts}</select></div>
            <div class="field"><label>HSN Code *</label><input id="m-hsn" required value="30049099" /></div>
            <div class="field"><label>GST Slab *</label><select id="m-gst">${gstOpts}</select></div>
            <div class="field"><label>Schedule Class *</label><select id="m-sched"><option>OTC</option><option>Schedule H</option><option>Schedule H1</option><option>Schedule X</option><option>Narcotic</option></select></div>
            <div class="field"><label>Base PTS (₹) *</label><input id="m-pts" type="number" step="0.01" min="0.01" required /></div>
            <div class="field"><label>MRP (₹) *</label><input id="m-mrp" type="number" step="0.01" min="0.01" required /></div>
            <div class="field"><label>DPCO Ceiling (₹)</label><input id="m-dpco" type="number" step="0.01" min="0.01" placeholder="Optional" /></div>
          </div>
          <div style="margin-top:14px;"><button type="submit" class="btn btn-primary">Add Medicine to Catalogue</button></div>
        </form>
        ${renderTable(headers, (meds || []).map((m) => `<tr><td><strong>${esc(m.sku_code)}</strong></td><td>${esc(m.brand_name)}<div style="font-size:11px;color:var(--text-secondary);">${esc(m.manufacturer)}</div></td><td>${esc(m.generic_name)}</td><td>${esc(m.composition)} (${esc(m.strength)})</td><td>${esc(m.dosage_form)} • ${esc(m.pack_size)}</td><td>${esc(m.schedule_class)}</td><td>${m.gst_slab}%</td><td>${fmtInr(m.base_pts)}</td><td>${fmtInr(m.mrp)}</td><td>${m.dpco_ceiling_price ? fmtInr(m.dpco_ceiling_price) : "N/A"}</td><td><button class="btn btn-outline btn-sm" data-toggle-med="${m.id}:${!m.is_active}">${m.is_active ? "Active" : "Inactive"}</button></td></tr>`))}
      `;
      bindExports(main, "meds", "medicine_master_catalogue", "Medicine Master Catalogue", headers, exportRows);

      const msgEl = document.getElementById("med-msg");
      document.getElementById("med-form").onsubmit = async (e) => {
        e.preventDefault();
        msgEl.className = "alert hidden";
        const mrp = Number(document.getElementById("m-mrp").value);
        const pts = Number(document.getElementById("m-pts").value);
        const dpcoVal = document.getElementById("m-dpco").value;
        const dpco = dpcoVal ? Number(dpcoVal) : null;

        if (pts > mrp) { msgEl.className = "alert alert-error"; msgEl.textContent = "Base PTS cannot exceed MRP."; return; }
        if (dpco !== null && mrp > dpco) { msgEl.className = "alert alert-error"; msgEl.textContent = "MRP exceeds DPCO legal ceiling price."; return; }

        const { error } = await client.from("medicines").insert({
          sku_code: document.getElementById("m-sku").value.trim().toUpperCase(),
          brand_name: document.getElementById("m-brand").value.trim(),
          generic_name: document.getElementById("m-generic").value.trim(),
          manufacturer: document.getElementById("m-mfg").value.trim(),
          composition: document.getElementById("m-comp").value.trim(),
          strength: document.getElementById("m-str").value.trim(),
          dosage_form: document.getElementById("m-form").value,
          pack_size: document.getElementById("m-pack").value.trim(),
          medicine_category: document.getElementById("m-cat").value,
          hsn_code: document.getElementById("m-hsn").value.trim(),
          gst_slab: Number(document.getElementById("m-gst").value),
          schedule_class: document.getElementById("m-sched").value,
          base_pts: pts,
          mrp,
          dpco_ceiling_price: dpco,
        });
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; }
        else { reload(); }
      };
      main.querySelectorAll("[data-toggle-med]").forEach((b) => {
        b.onclick = async () => {
          const [id, v] = b.getAttribute("data-toggle-med").split(":");
          await client.from("medicines").update({ is_active: v === "true" }).eq("id", id);
          reload();
        };
      });
      return;
    }

    // 6. CENTRAL STOCK DEPOT (Warehouses + FEFO Batches)
    if (mod === "central_stock") {
      const [{ data: warehouses }, { data: meds }, { data: batches }, { data: states }] = await Promise.all([
        client.from("warehouses").select("*").order("name"),
        client.from("medicines").select("id, sku_code, brand_name, mrp, dpco_ceiling_price").eq("is_active", true).order("brand_name"),
        client.from("inventory_batches").select("*, medicines(brand_name, sku_code), warehouses(name, code)").order("expiry_date", { ascending: true }),
        client.from("indian_states_uts").select("id, name").order("name"),
      ]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Central Stock Depot (FEFO)</h1><p class="page-sub">Manage Depots, Batches & Expiry Controls (Sorted Earliest Expiry First)</p></div>
          ${exportBarHtml("stock")}
        </div>
        <div id="stk-msg" class="alert hidden"></div>
        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">1. Create Central / Depot Warehouse</div>
          <form id="wh-form" class="form-grid">
            <div class="field"><label>Code *</label><input id="wh-code" required placeholder="WH-HQ-01" /></div>
            <div class="field"><label>Warehouse Name *</label><input id="wh-name" required placeholder="Mumbai Central Depot" /></div>
            <div class="field"><label>State *</label><select id="wh-state">${(states || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Address</label><input id="wh-addr" placeholder="Bhiwandi Logistics Park" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-outline" style="width:100%;">Create Warehouse</button></div>
          </form>
        </div>
        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">2. Add Batch Stock</div>
          <form id="batch-form" class="form-grid">
            <div class="field"><label>Warehouse *</label><select id="b-wh" required>${(warehouses || []).map((w) => `<option value="${w.id}">${esc(w.code)} - ${esc(w.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Medicine *</label><select id="b-med" required>${(meds || []).map((m) => `<option value="${m.id}">${esc(m.sku_code)} - ${esc(m.brand_name)}</option>`).join("")}</select></div>
            <div class="field"><label>Batch # *</label><input id="b-num" required placeholder="BATCH-2026A" /></div>
            <div class="field"><label>Mfg Date *</label><input id="b-mfg" type="date" required /></div>
            <div class="field"><label>Expiry Date *</label><input id="b-exp" type="date" required /></div>
            <div class="field"><label>Cost Price (₹) *</label><input id="b-cost" type="number" step="0.01" min="0.01" required /></div>
            <div class="field"><label>Qty On Hand *</label><input id="b-qty" type="number" min="1" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Add Batch Stock</button></div>
          </form>
        </div>
        ${renderTable(
          ["Medicine", "Warehouse", "Batch #", "Expiry (FEFO)", "Cost", "On Hand", "Reserved", "Quarantined", "Damaged"],
          (batches || []).map((b) => {
            const expired = new Date(b.expiry_date) <= new Date();
            return `<tr><td><strong>${esc(b.medicines?.brand_name)}</strong> (${esc(b.medicines?.sku_code)})</td><td>${esc(b.warehouses?.name)}</td><td>${esc(b.batch_number)}</td><td>${esc(b.expiry_date)} ${expired ? `<span class="badge badge-danger">EXPIRED</span>` : ""}</td><td>${fmtInr(b.cost_price)}</td><td><strong>${b.qty_on_hand}</strong></td><td>${b.qty_reserved}</td><td>${b.qty_quarantined}</td><td>${b.qty_damaged}</td></tr>`;
          })
        )}
      `;
      const headers = ["Medicine", "Warehouse", "Batch #", "Expiry", "Cost", "On Hand", "Reserved", "Quarantined", "Damaged"];
      const exportRows = (batches || []).map((b) => [b.medicines?.brand_name || "", b.warehouses?.name || "", b.batch_number, b.expiry_date, b.cost_price, b.qty_on_hand, b.qty_reserved, b.qty_quarantined, b.qty_damaged]);
      bindExports(main, "stock", "central_stock_fefo", "Central Stock FEFO", headers, exportRows);

      const msgEl = document.getElementById("stk-msg");
      document.getElementById("wh-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("warehouses").insert({
          code: document.getElementById("wh-code").value.trim().toUpperCase(),
          name: document.getElementById("wh-name").value.trim(),
          warehouse_type: "central_depot",
          owner_id: profile.id,
          state_id: Number(document.getElementById("wh-state").value),
          address: document.getElementById("wh-addr").value.trim(),
        });
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; } else reload();
      };
      document.getElementById("batch-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("inventory_batches").insert({
          warehouse_id: document.getElementById("b-wh").value,
          medicine_id: document.getElementById("b-med").value,
          batch_number: document.getElementById("b-num").value.trim(),
          mfg_date: document.getElementById("b-mfg").value,
          expiry_date: document.getElementById("b-exp").value,
          cost_price: Number(document.getElementById("b-cost").value),
          qty_on_hand: Number(document.getElementById("b-qty").value),
        });
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; } else reload();
      };
      return;
    }

    // 7. ORDERS & TRANSACTIONS
    if (mod === "orders_tx") {
      const { data: orders } = await client
        .from("sales_orders")
        .select("*, b2b_customers(business_name), dist:profiles!sales_orders_distributor_id_fkey(full_name), sp:profiles!sales_orders_salesperson_id_fkey(full_name)")
        .order("created_at", { ascending: false });
      const headers = ["Order #", "Invoice #", "Distributor", "Salesperson", "Customer", "Direct Sale", "Status", "Total (INR)"];
      const exportRows = (orders || []).map((o) => [o.order_number, o.invoice_number || "-", o.dist?.full_name || "-", o.sp?.full_name || "Direct", o.b2b_customers?.business_name || "-", o.is_distributor_direct_sale ? "Yes" : "No", o.status, o.total_amount]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Orders & Transactions</h1><p class="page-sub">All Pan-India B2B Sales Orders & Invoices</p></div>
          ${exportBarHtml("ord")}
        </div>
        ${renderTable(headers, (orders || []).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.invoice_number || "Pending")}</td><td>${esc(o.dist?.full_name || "-")}</td><td>${esc(o.sp?.full_name || "Direct")}</td><td>${esc(o.b2b_customers?.business_name || "-")}</td><td>${o.is_distributor_direct_sale ? `<span class="badge badge-info">Direct</span>` : "Field"}</td><td>${statusBadge(o.status)}</td><td>${fmtInr(o.total_amount)}</td></tr>`))}
      `;
      bindExports(main, "ord", "pan_india_orders", "Orders & Transactions", headers, exportRows);
      return;
    }

    // 8. B2B CUSTOMER NETWORK
    if (mod === "b2b_customers") {
      const { data: custs } = await client.from("b2b_customers").select("*, profiles!b2b_customers_distributor_id_fkey(full_name)").order("created_at", { ascending: false });
      const headers = ["Business Name", "Category", "Distributor", "Mobile", "Drug Licence", "Expiry", "Credit Limit", "Outstanding", "Status"];
      const exportRows = (custs || []).map((c) => [c.business_name, c.category, c.profiles?.full_name || "-", c.mobile, c.drug_licence_no, c.drug_licence_expiry, c.credit_limit, c.outstanding_balance, c.status]);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">B2B Customer Network</h1><p class="page-sub">Licensed Medical Stores, Chemists, Hospitals & Clinics (Zero Consumer Accounts)</p></div>
          ${exportBarHtml("cust")}
        </div>
        ${renderTable(headers, (custs || []).map((c) => {
          const expSoon = new Date(c.drug_licence_expiry) <= new Date(Date.now() + 30 * 86400000);
          return `<tr><td><strong>${esc(c.business_name)}</strong></td><td>${esc(c.category)}</td><td>${esc(c.profiles?.full_name || "-")}</td><td>${esc(c.mobile)}</td><td>${esc(c.drug_licence_no)}</td><td>${esc(c.drug_licence_expiry)} ${expSoon ? `<span class="badge badge-danger">Expiring/Expired</span>` : ""}</td><td>${fmtInr(c.credit_limit)}</td><td>${fmtInr(c.outstanding_balance)}</td><td>${statusBadge(c.status)}</td></tr>`;
        }))}
      `;
      bindExports(main, "cust", "b2b_customer_network", "B2B Customer Network", headers, exportRows);
      return;
    }

    // 9. DETERMINISTIC LEADERBOARDS
    if (mod === "leaderboards") {
      const [{ data: orders }, { data: dists }, { data: sps }] = await Promise.all([
        client.from("sales_orders").select("distributor_id, salesperson_id, is_distributor_direct_sale, total_amount, status").in("status", ["Approved", "Dispatched", "Delivered"]),
        client.from("profiles").select("id, full_name").eq("role", "distributor"),
        client.from("profiles").select("id, full_name").eq("role", "salesperson"),
      ]);
      const distMap = Object.fromEntries((dists || []).map((d) => [d.id, { name: d.full_name, orders: 0, revenue: 0 }]));
      const spMap = Object.fromEntries((sps || []).map((s) => [s.id, { name: s.full_name, orders: 0, revenue: 0 }]));

      (orders || []).forEach((o) => {
        if (distMap[o.distributor_id]) { distMap[o.distributor_id].orders += 1; distMap[o.distributor_id].revenue += Number(o.total_amount || 0); }
        if (!o.is_distributor_direct_sale && o.salesperson_id && spMap[o.salesperson_id]) { spMap[o.salesperson_id].orders += 1; spMap[o.salesperson_id].revenue += Number(o.total_amount || 0); }
      });

      const distRank = Object.values(distMap).sort((a, b) => b.revenue - a.revenue);
      const spRank = Object.values(spMap).sort((a, b) => b.revenue - a.revenue);

      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Deterministic Leaderboards</h1><p class="page-sub">Ranked strictly by SQL-aggregated Approved/Dispatched/Delivered Revenue (No double-counting)</p></div></div>
        <h3 style="margin:0 0 8px;">Top Distributors</h3>
        ${renderTable(["Rank", "Distributor", "Orders", "Revenue"], distRank.map((r, i) => `<tr><td>#${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.orders}</td><td>${fmtInr(r.revenue)}</td></tr>`))}
        <h3 style="margin:14px 0 8px;">Top Salespersons</h3>
        ${renderTable(["Rank", "Salesperson", "Orders", "Revenue"], spRank.map((r, i) => `<tr><td>#${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.orders}</td><td>${fmtInr(r.revenue)}</td></tr>`))}
      `;
      return;
    }

    // 10. FINANCIALS & DOUBLE-ENTRY P&L
    if (mod === "financials") {
      const [{ data: coa }, { data: jes }, { data: lines }] = await Promise.all([
        client.from("chart_of_accounts").select("*").order("account_code"),
        client.from("journal_entries").select("*").order("created_at", { ascending: false }),
        client.from("journal_entry_lines").select("account_id, debit, credit"),
      ]);
      const acctTotals = {};
      (coa || []).forEach((a) => { acctTotals[a.id] = { ...a, debit: 0, credit: 0 }; });
      (lines || []).forEach((l) => {
        if (acctTotals[l.account_id]) {
          acctTotals[l.account_id].debit += Number(l.debit || 0);
          acctTotals[l.account_id].credit += Number(l.credit || 0);
        }
      });

      const tbRows = Object.values(acctTotals);
      const rev = tbRows.filter((a) => a.account_type === "Revenue").reduce((s, a) => s + (a.credit - a.debit), 0);
      const exp = tbRows.filter((a) => a.account_type === "Expense").reduce((s, a) => s + (a.debit - a.credit), 0);
      const netProfit = rev - exp;

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Financials & Double-Entry Accounting</h1><p class="page-sub">Chart of Accounts, Trial Balance, P&L & Controlled Journal Reversals</p></div>
          ${exportBarHtml("fin")}
        </div>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Total Revenue</div><div class="kpi-value">${fmtInr(rev)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Total Expenses / COGS</div><div class="kpi-value">${fmtInr(exp)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Net Profit / (Loss)</div><div class="kpi-value">${fmtInr(netProfit)}</div></div>
        </div>
        <h3 style="margin:0 0 8px;">Trial Balance</h3>
        ${renderTable(["Code", "Account Name", "Type", "Total Debit", "Total Credit", "Net Balance"], tbRows.map((a) => `<tr><td><strong>${esc(a.account_code)}</strong></td><td>${esc(a.account_name)}</td><td>${esc(a.account_type)}</td><td>${fmtInr(a.debit)}</td><td>${fmtInr(a.credit)}</td><td>${fmtInr(a.debit - a.credit)}</td></tr>`))}
        <h3 style="margin:14px 0 8px;">Journal Entries Ledger</h3>
        ${renderTable(["Entry #", "Date", "Reference", "Narration", "Debit", "Credit", "Status", "Action"], (jes || []).map((j) => `<tr><td><strong>${esc(j.entry_number)}</strong></td><td>${esc(j.entry_date)}</td><td>${esc(j.reference_type)}</td><td>${esc(j.narration)}</td><td>${fmtInr(j.total_debit)}</td><td>${fmtInr(j.total_credit)}</td><td>${j.is_reversed ? `<span class="badge badge-danger">Reversed</span>` : `<span class="badge badge-success">Posted</span>`}</td><td>${!j.is_reversed ? `<button class="btn btn-outline btn-sm" data-rev-je="${j.id}">Reverse</button>` : "-"}</td></tr>`))}
      `;
      const headers = ["Code", "Account", "Type", "Debit", "Credit"];
      bindExports(main, "fin", "trial_balance", "Trial Balance", headers, tbRows.map((a) => [a.account_code, a.account_name, a.account_type, a.debit, a.credit]));

      main.querySelectorAll("[data-rev-je]").forEach((b) => {
        b.onclick = async () => {
          const reason = window.prompt("Enter reversal reason:");
          if (!reason) return;
          const { error } = await client.rpc("reverse_journal_entry", { p_entry_id: b.getAttribute("data-rev-je"), p_actor_id: profile.id, p_reason: reason });
          if (error) alert(error.message); else reload();
        };
      });
      return;
    }

    // 11. COMPLIANCE & DOCUMENT CENTRE
    if (mod === "compliance") {
      const [{ data: kycs }, { data: tpls }] = await Promise.all([
        client.from("kyc_submissions").select("*, profiles!kyc_submissions_user_id_fkey(full_name, email, role)").order("updated_at", { ascending: false }),
        client.from("document_templates").select("*").order("template_type"),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Compliance & Document Centre</h1><p class="page-sub">All KYC Submissions & Official Document Templates</p></div></div>
        <div id="comp-msg" class="alert hidden"></div>
        ${renderTable(["Partner", "Role", "PAN", "GSTIN / Qual", "Licence 20B/21B", "Bank (Masked)", "Status", "Actions"], (kycs || []).map((k) => `<tr><td><strong>${esc(k.profiles?.full_name)}</strong><div style="font-size:11px;color:var(--text-secondary);">${esc(k.business_name || k.profiles?.email || "-")}</div></td><td>${esc(k.profiles?.role)}</td><td>${esc(k.pan_number)}</td><td>${esc(k.gstin || k.qualification || "-")}</td><td>${esc(k.drug_licence_20b || "-")} / ${esc(k.drug_licence_21b || "-")}</td><td>${esc(k.bank_account_masked || "-")}</td><td>${statusBadge(k.status)}</td><td style="white-space:nowrap;">${k.status !== "Approved" ? `<button class="btn btn-success btn-sm" data-kyc-ok="${k.user_id}">${k.status === "Rejected" ? "Re-Approve" : "Approve"}</button> ${k.status !== "Rejected" ? `<button class="btn btn-danger btn-sm" data-kyc-no="${k.user_id}">Reject</button>` : ""}` : `<span class="badge badge-success">Approved</span>`}</td></tr>`))}
        <h3 style="margin:14px 0 8px;">Document Templates</h3>
        ${(tpls || []).map((t) => `
          <form class="card tpl-form" data-tpl="${t.id}">
            <div style="font-weight:700;margin-bottom:8px;text-transform:uppercase;">${esc(t.template_type)}</div>
            <div class="form-grid">
              <div class="field"><label>Header</label><input name="header_text" value="${esc(t.header_text)}" /></div>
              <div class="field"><label>Footer</label><input name="footer_text" value="${esc(t.footer_text)}" /></div>
              <div class="field"><label>Bank Notes</label><input name="bank_display_notes" value="${esc(t.bank_display_notes || "")}" /></div>
            </div>
            <div class="field" style="margin-top:8px;"><label>Terms & Conditions</label><textarea name="terms_and_conditions" rows="2">${esc(t.terms_and_conditions)}</textarea></div>
            <button type="submit" class="btn btn-outline btn-sm" style="margin-top:8px;">Save Template</button>
          </form>
        `).join("")}
      `;
      const compMsg = document.getElementById("comp-msg");
      main.querySelectorAll("[data-kyc-ok]").forEach((b) => {
        b.onclick = async () => {
          const uid = b.getAttribute("data-kyc-ok");
          b.disabled = true;
          const { error } = await client.rpc("review_user_kyc", { p_user_id: uid, p_status: "Approved", p_remarks: null });
          if (error) { b.disabled = false; compMsg.className = "alert alert-error"; compMsg.textContent = error.message; return; }
          reload();
        };
      });
      main.querySelectorAll("[data-kyc-no]").forEach((b) => {
        b.onclick = async () => {
          const uid = b.getAttribute("data-kyc-no");
          const rem = window.prompt("Rejection remarks:");
          if (rem === null) return;
          b.disabled = true;
          const { error } = await client.rpc("review_user_kyc", { p_user_id: uid, p_status: "Rejected", p_remarks: rem || "Incomplete documents" });
          if (error) { b.disabled = false; compMsg.className = "alert alert-error"; compMsg.textContent = error.message; return; }
          reload();
        };
      });
      main.querySelectorAll(".tpl-form").forEach((f) => {
        f.onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(f);
          await client.from("document_templates").update({
            header_text: fd.get("header_text"),
            footer_text: fd.get("footer_text"),
            bank_display_notes: fd.get("bank_display_notes"),
            terms_and_conditions: fd.get("terms_and_conditions"),
          }).eq("id", f.getAttribute("data-tpl"));
          alert("Template saved!");
        };
      });
      return;
    }

    // 12. REPORTS & EXPORTS
    if (mod === "reports") {
      const [{ data: custs }, { data: orders }] = await Promise.all([
        client.from("b2b_customers").select("*"),
        client.from("sales_orders").select("customer_id, total_amount, created_at, status").in("status", ["Approved", "Dispatched", "Delivered"]),
      ]);
      const now = Date.now();
      const ageing = (custs || []).map((c) => {
        const latest = (orders || []).filter((o) => o.customer_id === c.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
        const days = latest ? Math.floor((now - new Date(latest.created_at).getTime()) / 86400000) : 0;
        let bucket = "Current";
        if (c.outstanding_balance > 0) {
          if (days > 90) bucket = "90+ Days";
          else if (days > 60) bucket = "61-90 Days";
          else if (days > 30) bucket = "31-60 Days";
          else if (days > 0) bucket = "1-30 Days";
        }
        return [c.business_name, c.category, c.credit_limit, c.outstanding_balance, bucket];
      });
      const headers = ["Customer", "Category", "Credit Limit (INR)", "Outstanding (INR)", "Ageing Bucket"];
      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Reports & Exports (Credit Ageing BI)</h1><p class="page-sub">Deterministic Credit Ageing Buckets (Current, 1-30, 31-60, 61-90, 90+ Days)</p></div>
          ${exportBarHtml("rep")}
        </div>
        ${renderTable(headers, ageing.map((r) => `<tr><td><strong>${esc(r[0])}</strong></td><td>${esc(r[1])}</td><td>${fmtInr(r[2])}</td><td>${fmtInr(r[3])}</td><td>${statusBadge(r[4])}</td></tr>`))}
      `;
      bindExports(main, "rep", "credit_ageing_report", "B2B Credit Ageing Report", headers, ageing);
      return;
    }

    // 13. NOTIFICATIONS & ANNOUNCEMENTS (+ Event Calendar)
    if (mod === "notifications") {
      const [{ data: anns }, { data: evs }] = await Promise.all([
        client.from("announcements").select("*").order("created_at", { ascending: false }),
        client.from("event_calendar").select("*").order("event_date"),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Notifications, Announcements & Event Calendar</h1><p class="page-sub">Broadcast Portal Notices & Festival Greetings</p></div></div>
        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">Publish Announcement</div>
          <form id="ann-form" class="form-grid">
            <div class="field"><label>Title *</label><input id="an-title" required /></div>
            <div class="field"><label>Target Role</label><select id="an-role"><option value="all">All Portals</option><option value="distributor">Distributors</option><option value="salesperson">Salespersons</option></select></div>
            <div class="field"><label>Message *</label><input id="an-body" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Publish</button></div>
          </form>
        </div>
        ${renderTable(["Title", "Target", "Message", "Status"], (anns || []).map((a) => `<tr><td><strong>${esc(a.title)}</strong></td><td>${esc(a.target_role)}</td><td>${esc(a.body)}</td><td>${a.is_active ? `<span class="badge badge-success">Active</span>` : "Inactive"}</td></tr>`))}
        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">Add Festival / Event Greeting</div>
          <form id="ev-form" class="form-grid">
            <div class="field"><label>Date *</label><input id="ev-date" type="date" required /></div>
            <div class="field"><label>Title *</label><input id="ev-title" required placeholder="e.g. Diwali" /></div>
            <div class="field"><label>Greeting Message *</label><input id="ev-msg" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-outline" style="width:100%;">Add Event</button></div>
          </form>
        </div>
        ${renderTable(["Date", "Event", "Greeting"], (evs || []).map((e) => `<tr><td>${esc(e.event_date)}</td><td><strong>${esc(e.title)}</strong></td><td>${esc(e.greeting_message)}</td></tr>`))}
      `;
      document.getElementById("ann-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("announcements").insert({ title: document.getElementById("an-title").value.trim(), target_role: document.getElementById("an-role").value, body: document.getElementById("an-body").value.trim(), created_by: profile.id });
        reload();
      };
      document.getElementById("ev-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("event_calendar").insert({ event_date: document.getElementById("ev-date").value, title: document.getElementById("ev-title").value.trim(), greeting_message: document.getElementById("ev-msg").value.trim() });
        reload();
      };
      return;
    }

    // 14. AUDIT LOGS
    if (mod === "audit_logs") {
      const { data: logs } = await client.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(100);
      const headers = ["Timestamp", "Action", "Entity", "Entity ID", "Details"];
      const exportRows = (logs || []).map((l) => [new Date(l.created_at).toLocaleString("en-IN"), l.action, l.entity_type, l.entity_id || "-", JSON.stringify(l.details || {})]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Immutable Audit Logs</h1><p class="page-sub">Tamper-Evident Security & Operational Trail</p></div>${exportBarHtml("aud")}</div>
        ${renderTable(headers, exportRows.map((r) => `<tr><td>${esc(r[0])}</td><td><strong>${esc(r[1])}</strong></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td style="max-width:300px;overflow:hidden;text-overflow:ellipsis;">${esc(r[4])}</td></tr>`))}
      `;
      bindExports(main, "aud", "audit_logs", "Immutable Audit Logs", headers, exportRows);
      return;
    }

    // 15. SYSTEM & UI CONFIGURATION
    if (mod === "system_config") {
      const [{ data: navs }, { data: allLookups }] = await Promise.all([
        client.from("ui_navigation_config").select("*").order("portal_role").order("sort_order"),
        client.from("system_lookups").select("*").order("lookup_category").order("sort_order"),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">System & Database-Driven UI Config</h1><p class="page-sub">Runtime Theme Variables, Dynamic Sidebar Labels & System Lookups</p></div></div>
        <form id="theme-form" class="card">
          <div style="font-weight:700;margin-bottom:10px;">Live Brand & Theme Configuration</div>
          <div class="form-grid">
            <div class="field"><label>Company Name</label><input id="th-name" value="${esc(theme.company_name)}" /></div>
            <div class="field"><label>Tagline</label><input id="th-tag" value="${esc(theme.tagline)}" /></div>
            <div class="field"><label>Primary Color</label><input id="th-pri" type="color" value="${esc(theme.primary_color)}" style="height:38px;" /></div>
            <div class="field"><label>Secondary Color</label><input id="th-sec" type="color" value="${esc(theme.secondary_color)}" style="height:38px;" /></div>
          </div>
          <div class="field" style="margin-top:10px;"><label>Login Notice Text</label><input id="th-not" value="${esc(theme.login_notice_text || "")}" /></div>
          <button type="submit" class="btn btn-primary" style="margin-top:12px;">Save Theme Config</button>
        </form>

        <div class="card">
          <div style="font-weight:700;margin-bottom:10px;">Add System Lookup Option</div>
          <form id="lkp-form" class="form-grid">
            <div class="field"><label>Category</label><select id="lk-cat"><option>medicine_category</option><option>dosage_form</option><option>gst_slab</option><option>customer_category</option><option>payment_method</option><option>expense_category</option><option>unit_of_measure</option></select></div>
            <div class="field"><label>Code *</label><input id="lk-code" required /></div>
            <div class="field"><label>Label *</label><input id="lk-lbl" required /></div>
            <div class="field"><label>Numeric Value</label><input id="lk-num" type="number" step="0.01" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-outline" style="width:100%;">Add Lookup</button></div>
          </form>
        </div>

        <h3 style="margin:12px 0 8px;">Sidebar Navigation Items (${(navs || []).length})</h3>
        ${renderTable(["Portal", "Key", "Label", "Enabled"], (navs || []).map((n) => `<tr><td>${esc(n.portal_role)}</td><td>${esc(n.module_key)}</td><td>${esc(n.display_label)}</td><td><button class="btn btn-outline btn-sm" data-nav-tog="${n.id}:${!n.is_enabled}">${n.is_enabled ? "Enabled" : "Hidden"}</button></td></tr>`))}

        <h3 style="margin:12px 0 8px;">System Lookups (${(allLookups || []).length})</h3>
        ${renderTable(["Category", "Code", "Label", "Value"], (allLookups || []).map((l) => `<tr><td>${esc(l.lookup_category)}</td><td>${esc(l.code)}</td><td>${esc(l.label)}</td><td>${l.numeric_value ?? "-"}</td></tr>`))}
      `;
      document.getElementById("theme-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("ui_theme_config").update({
          company_name: document.getElementById("th-name").value.trim(),
          tagline: document.getElementById("th-tag").value.trim(),
          primary_color: document.getElementById("th-pri").value,
          secondary_color: document.getElementById("th-sec").value,
          login_notice_text: document.getElementById("th-not").value.trim(),
        }).eq("id", theme.id);
        window.location.reload();
      };
      document.getElementById("lkp-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("system_lookups").insert({
          lookup_category: document.getElementById("lk-cat").value,
          code: document.getElementById("lk-code").value.trim().toUpperCase(),
          label: document.getElementById("lk-lbl").value.trim(),
          numeric_value: document.getElementById("lk-num").value ? Number(document.getElementById("lk-num").value) : null,
        });
        reload();
      };
      main.querySelectorAll("[data-nav-tog]").forEach((b) => {
        b.onclick = async () => {
          const [id, v] = b.getAttribute("data-nav-tog").split(":");
          await client.from("ui_navigation_config").update({ is_enabled: v === "true" }).eq("id", id);
          window.location.reload();
        };
      });
    }
  }

  window.PharmaApp.mountPortalShell("admin", renderAdminModule);
})();