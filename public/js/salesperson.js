(function () {
  const { esc, fmtInr, fmtCr, teleCardHtml, renderBarTrendSvg, exportBarHtml, bindExports, renderTable, downloadTemplateDocPdf } = window.PharmaApp;
  let spDocFlash = null;

  function statusBadge(s) {
    if (["Approved", "Delivered", "Verified", "approved"].includes(s)) return `<span class="badge badge-success">${esc(s)}</span>`;
    if (["Rejected", "Cancelled", "rejected"].includes(s)) return `<span class="badge badge-danger">${esc(s)}</span>`;
    if (["Pending Verification", "Submitted", "Pending", "Draft", "pending_verification"].includes(s)) return `<span class="badge badge-warning">${esc(s)}</span>`;
    return `<span class="badge badge-info">${esc(s)}</span>`;
  }

  async function renderSalespersonModule(mod, ctx) {
    const { client, profile, lookups, main, reload, setModule } = ctx;
    const distId = profile.parent_distributor_id || profile.id;
    const isDirectDist = profile.role === "distributor";

    // 1. MY DASHBOARD (Target Progress Bar + 4 Clickable Cards + Monthly Chart + Recent Orders Log)
    if (mod === "my_dashboard") {
      const monthKey = new Date().toISOString().slice(0, 7);
      const [{ data: custs }, { data: orders }, { data: dcrs }, { data: cols }, { data: tgtRow }] = await Promise.all([
        client.from("b2b_customers").select("id, status").eq("distributor_id", distId),
        client.from("sales_orders").select("id, order_number, invoice_number, status, subtotal, gst_amount, total_amount, created_at, b2b_customers(business_name)").eq("salesperson_id", profile.id).order("created_at", { ascending: false }),
        client.from("daily_call_reports").select("outcome, visit_date, order_value").eq("salesperson_id", profile.id),
        client.from("collections").select("amount, status").eq("salesperson_id", profile.id),
        client.from("sales_targets").select("*").eq("user_id", profile.id).eq("period_month", monthKey).maybeSingle(),
      ]);

      const orderList = orders || [];
      const approvedStatuses = ["Approved", "Processing", "Partially Fulfilled", "Dispatched", "Delivered"];
      const approvedOrders = orderList.filter((o) => approvedStatuses.includes(o.status));
      const approvedOrderVal = approvedOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
      const colList = cols || [];
      const colVal = colList.filter((c) => c.status === "Verified").reduce((s, c) => s + Number(c.amount || 0), 0);
      const pendingColVal = colList.filter((c) => c.status === "Pending Verification").reduce((s, c) => s + Number(c.amount || 0), 0);

      const custList = custs || [];
      const approvedCustCnt = custList.filter((c) => c.status === "approved").length;
      const targetAmt = Number(tgtRow?.target_amount || 0);
      const achievedAmt = Number(tgtRow?.achieved_amount || 0) > 0 ? Number(tgtRow.achieved_amount) : approvedOrderVal;
      const incentivePct = Number(tgtRow?.incentive_rate_percent || 0);
      const estEarnings = (achievedAmt * incentivePct) / 100;
      const targetPct = targetAmt > 0 ? Math.min(100, (achievedAmt / targetAmt) * 100) : 0;

      const buckets = {};
      orderList.forEach((o) => {
        const dt = new Date(o.created_at);
        const key = dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
        if (!buckets[key]) buckets[key] = { label: key, ts: dt.getTime(), value: 0, secondary: 0, secondaryLabel: "Approved" };
        buckets[key].value += Number(o.total_amount || 0);
        if (approvedStatuses.includes(o.status)) buckets[key].secondary += Number(o.total_amount || 0);
      });
      const trendPts = Object.values(buckets).sort((a, b) => a.ts - b.ts);

      const dcrCounts = {};
      (dcrs || []).forEach((d) => { dcrCounts[d.outcome] = (dcrCounts[d.outcome] || 0) + 1; });
      const dcrMax = Math.max(1, ...Object.values(dcrCounts));

      function mapApproval(st) {
        if (approvedStatuses.includes(st)) return statusBadge("Approved");
        if (["Rejected", "Cancelled"].includes(st)) return statusBadge(st);
        return statusBadge("Pending");
      }
      function mapDelivery(st) {
        if (st === "Delivered") return statusBadge("Delivered");
        if (st === "Dispatched") return `<span class="badge badge-info">Dispatched</span>`;
        if (["Approved", "Processing", "Partially Fulfilled"].includes(st)) return `<span class="badge badge-info">Ready</span>`;
        if (["Rejected", "Cancelled"].includes(st)) return `<span class="badge badge-neutral">Closed</span>`;
        return `<span class="badge badge-neutral">Awaiting</span>`;
      }

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">My Field Sales Dashboard</h1><p class="page-sub">${isDirectDist ? "Distributor Direct Field-Sales Mode" : "Medical Representative Operations"}</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" data-s-nav="dcr">Log DCR (${(dcrs || []).length})</button>
            <button type="button" class="btn btn-primary btn-sm" data-s-nav="place_order">+ Place B2B Order</button>
          </div>
        </div>

        <div class="progress-card" data-s-nav="targets_earnings" title="Click to open Targets &amp; Incentive Earnings">
          <div class="panel-head" style="margin-bottom:0;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="tele-icon teal" style="width:26px;height:26px;font-size:13px;">&#9678;</span>
              <div>
                <h2 class="panel-title">Monthly Sales Target Progress (INR)</h2>
                <p class="panel-sub">Period: ${esc(monthKey)} ${tgtRow ? "" : "• Target not assigned by Distributor yet"}</p>
              </div>
            </div>
            <span class="badge badge-success">${targetPct.toFixed(0)}% Achieved &nearr;</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${targetPct.toFixed(1)}%;"></div></div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);">
            <span>Actual: <strong style="color:var(--primary-color);">${fmtInr(achievedAmt)}</strong></span>
            <span>Target: <strong>${targetAmt > 0 ? fmtCr(targetAmt) : "Not Assigned"}</strong></span>
          </div>
        </div>

        <div class="tele-grid">
          ${teleCardHtml({
            attr: 'data-s-nav="my_performance"',
            title: "My Total B2B Sales",
            value: fmtInr(approvedOrderVal),
            sub: `Approved Orders: ${approvedOrders.length} / Total: ${orderList.length}`,
            subTone: "teal",
            linkText: "Click for sales breakdown",
            tone: "teal",
            iconHtml: "&#8377;"
          })}
          ${teleCardHtml({
            attr: 'data-s-nav="collect_payments"',
            title: "Collections Reconciled",
            value: fmtInr(colVal),
            sub: `UPI / NEFT / Cash Verified (Pending: ${fmtInr(pendingColVal)})`,
            subTone: "teal",
            linkText: "Click for cashflow details",
            linkTone: "blue",
            tone: "teal",
            iconHtml: "&#128179;"
          })}
          ${teleCardHtml({
            attr: 'data-s-nav="customer_directory"',
            title: "Assigned B2B Accounts",
            value: `${custList.length} Accounts`,
            sub: `Hospital & Chemist Network (${approvedCustCnt} Approved)`,
            subTone: "teal",
            linkText: "Click for clinic details",
            linkTone: "blue",
            tone: "blue",
            iconHtml: "&#127973;"
          })}
          ${teleCardHtml({
            attr: 'data-s-nav="targets_earnings"',
            title: "MR Earnings (Est.)",
            value: fmtInr(estEarnings),
            sub: incentivePct > 0 ? `${incentivePct}% Commission Tier` : "0% Commission Tier (Target Unset)",
            subTone: "amber",
            linkText: "Click for earnings details",
            linkTone: "amber",
            tone: "amber",
            iconHtml: "&#127942;"
          })}
        </div>

        <div class="split-grid">
          <div class="card" style="margin-bottom:0;">
            <div class="panel-head">
              <div><h2 class="panel-title">My Order Volume Trend</h2><p class="panel-sub">Submitted vs Distributor-Approved B2B Sales</p></div>
              <button type="button" class="btn btn-outline btn-sm" data-s-nav="my_performance">Performance &rarr;</button>
            </div>
            ${renderBarTrendSvg(trendPts, "No Order History Yet", "Place your first field B2B order to visualize sales trends.")}
          </div>

          <div class="card" style="margin-bottom:0;cursor:pointer;" data-s-nav="dcr" title="Click to log or view Daily Call Reports">
            <div class="panel-head">
              <div><h2 class="panel-title">DCR Field Activity Mix</h2><p class="panel-sub">${(dcrs || []).length} total logged visits</p></div>
              <span class="badge badge-info">Log Visit &rarr;</span>
            </div>
            ${
              (dcrs || []).length === 0
                ? `<div class="chart-empty"><strong>No DCR Visits Logged</strong><span style="font-size:12px;">Click here to record customer visits &amp; detailing outcomes.</span></div>`
                : `<div class="hbar-list">${Object.entries(dcrCounts).map(([k, cnt]) => `
                    <div class="hbar-row">
                      <div class="hbar-meta"><strong>${esc(k)}</strong><span>${cnt} visits</span></div>
                      <div class="hbar-track"><div class="hbar-fill" style="width:${Math.max(5, Math.round((cnt / dcrMax) * 100))}%"></div></div>
                    </div>`).join("")}</div>`
            }
          </div>
        </div>

        <div class="card" style="margin-bottom:0;">
          <div class="panel-head">
            <div><h2 class="panel-title">Recent B2B Hospital &amp; Chemist Orders</h2><p class="panel-sub">Live Approval, Dispatch &amp; GST Invoice Status</p></div>
            <button type="button" class="btn btn-outline btn-sm" data-s-nav="my_orders">View All Logs &rarr;</button>
          </div>
          ${renderTable(
            ["Order ID", "Chemist / Hospital Account", "Order Date", "Total Value (₹)", "Distributor Approval", "Delivery Status", "Invoice"],
            orderList.slice(0, 10).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.b2b_customers?.business_name || "-")}</td><td>${new Date(o.created_at).toLocaleDateString("en-IN")}</td><td>${fmtInr(o.total_amount)}</td><td>${mapApproval(o.status)}</td><td>${mapDelivery(o.status)}</td><td>${o.invoice_number ? `<button class="btn btn-outline btn-sm" data-sp-inv="${o.id}">Invoice PDF</button>` : '<span style="color:var(--text-secondary);">Pending</span>'}</td></tr>`),
            'No recent B2B orders found. Click "+ Place B2B Order" to enter an order.'
          )}
        </div>
      `;

      main.querySelectorAll("[data-s-nav]").forEach((el) => {
        el.onclick = () => setModule(el.getAttribute("data-s-nav"));
      });
      main.querySelectorAll("[data-sp-inv]").forEach((b) => {
        b.onclick = () => {
          const o = orderList.find((x) => x.id === b.getAttribute("data-sp-inv"));
          if (o) downloadTemplateDocPdf("sales_invoice", o.invoice_number, "B2B Tax Invoice", [["Invoice #", o.invoice_number], ["Order #", o.order_number], ["Customer", o.b2b_customers?.business_name], ["Subtotal", fmtInr(o.subtotal)], ["GST", fmtInr(o.gst_amount)], ["Grand Total", fmtInr(o.total_amount)]]);
        };
      });
      return;
    }

    // 2. B2B CUSTOMER DIRECTORY
    if (mod === "customer_directory") {
      const { data: custs } = await client.from("b2b_customers").select("*").eq("distributor_id", distId).order("business_name");
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">B2B Customer Directory</h1><p class="page-sub">Assigned Distributor Customer Network</p></div></div>
        ${renderTable(["Business", "Category", "Mobile", "Licence Expiry", "Credit Limit", "Outstanding", "Status"], (custs || []).map((c) => `<tr><td><strong>${esc(c.business_name)}</strong></td><td>${esc(c.category)}</td><td>${esc(c.mobile)}</td><td>${esc(c.drug_licence_expiry)}</td><td>${fmtInr(c.credit_limit)}</td><td>${fmtInr(c.outstanding_balance)}</td><td>${statusBadge(c.status)}</td></tr>`))}
      `;
      return;
    }

    // 3. REGISTER CUSTOMER & KYC
    if (mod === "register_customer") {
      const catOpts = (lookups.customer_category || []).map((l) => `<option>${esc(l.label)}</option>`).join("") || `<option>Medical Store</option><option>Chemist</option><option>Pharmacy</option><option>Hospital</option><option>Clinic</option>`;
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Register B2B Customer & KYC</h1><p class="page-sub">Salesperson-created customers start as Pending Verification for Distributor approval</p></div></div>
        <div id="rc-msg" class="alert hidden"></div>
        <form id="rc-form" class="card form-grid">
          <div class="field"><label>Business Name *</label><input id="rc-name" required /></div>
          <div class="field"><label>Category *</label><select id="rc-cat">${catOpts}</select></div>
          <div class="field"><label>Contact Person *</label><input id="rc-cp" required /></div>
          <div class="field"><label>10-Digit Mobile *</label><input id="rc-mob" required pattern="[6-9][0-9]{9}" /></div>
          <div class="field"><label>GSTIN</label><input id="rc-gst" /></div>
          <div class="field"><label>Drug Licence # *</label><input id="rc-dl" required /></div>
          <div class="field"><label>Licence Expiry *</label><input id="rc-exp" type="date" required /></div>
          <div class="field"><label>Address *</label><input id="rc-addr" required /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Submit Customer for Verification</button></div>
        </form>
      `;
      document.getElementById("rc-form").onsubmit = async (e) => {
        e.preventDefault();
        const msgEl = document.getElementById("rc-msg");
        const { error } = await client.from("b2b_customers").insert({
          distributor_id: distId,
          created_by: profile.id,
          business_name: document.getElementById("rc-name").value.trim(),
          category: document.getElementById("rc-cat").value,
          contact_person: document.getElementById("rc-cp").value.trim(),
          mobile: document.getElementById("rc-mob").value.trim(),
          gstin: document.getElementById("rc-gst").value.trim() || null,
          drug_licence_no: document.getElementById("rc-dl").value.trim(),
          drug_licence_expiry: document.getElementById("rc-exp").value,
          address: document.getElementById("rc-addr").value.trim(),
          status: "pending_verification",
        });
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; }
        else { msgEl.className = "alert alert-success"; msgEl.textContent = "Customer submitted for Distributor verification!"; e.target.reset(); }
      };
      return;
    }

    // 4. PLACE ORDER
    if (mod === "place_order") {
      const [{ data: custs }, { data: meds }, { data: markups }] = await Promise.all([
        client.from("b2b_customers").select("*").eq("distributor_id", distId).eq("status", "approved").order("business_name"),
        client.from("medicines").select("*").eq("is_active", true).order("brand_name"),
        client.from("distributor_price_markups").select("*").eq("distributor_id", distId),
      ]);
      const mkMap = Object.fromEntries((markups || []).map((m) => [m.medicine_id, m]));
      const cart = [];
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Place Field B2B Order</h1><p class="page-sub">Submits order to Distributor for Atomic FEFO Allocation</p></div></div>
        <div id="spo-msg" class="alert hidden"></div>
        <div class="card">
          <div class="form-grid" style="margin-bottom:12px;">
            <div class="field"><label>Approved Customer *</label><select id="so-cust">${(custs || []).map((c) => `<option value="${c.id}">${esc(c.business_name)}</option>`).join("")}</select></div>
            <div class="field"><label>Remarks</label><input id="so-rem" /></div>
          </div>
          <div class="form-grid" style="align-items:flex-end;">
            <div class="field"><label>Medicine</label><select id="so-med">${(meds || []).map((m) => `<option value="${m.id}">${esc(m.brand_name)} (${fmtInr(mkMap[m.id]?.selling_price || m.base_pts)})</option>`).join("")}</select></div>
            <div class="field"><label>Qty</label><input id="so-qty" type="number" min="1" value="1" /></div>
            <div><button id="so-add" type="button" class="btn btn-outline">Add Item</button></div>
          </div>
        </div>
        <div id="so-cart"></div>
        <button id="so-sub" type="button" class="btn btn-primary">Submit Order</button>
      `;
      function draw() {
        const el = document.getElementById("so-cart");
        const tot = cart.reduce((s, i) => s + i.qty * i.unit_price * (1 + i.gst_slab / 100), 0);
        el.innerHTML = renderTable(["Medicine", "Qty", "Price", "GST %", "Total"], cart.map((i) => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${fmtInr(i.unit_price)}</td><td>${i.gst_slab}%</td><td>${fmtInr(i.qty * i.unit_price * (1 + i.gst_slab / 100))}</td></tr>`)) + `<div class="card" style="font-weight:700;">Total with GST: ${fmtInr(tot)}</div>`;
      }
      draw();
      document.getElementById("so-add").onclick = () => {
        const m = (meds || []).find((x) => x.id === document.getElementById("so-med").value);
        if (!m) return;
        cart.push({ medicine_id: m.id, name: m.brand_name, qty: Math.max(1, Number(document.getElementById("so-qty").value || 1)), unit_price: Number(mkMap[m.id]?.selling_price || m.base_pts), gst_slab: Number(m.gst_slab) });
        draw();
      };
      document.getElementById("so-sub").onclick = async () => {
        const msgEl = document.getElementById("spo-msg");
        const custId = document.getElementById("so-cust").value;
        if (!custId || !cart.length) { msgEl.className = "alert alert-error"; msgEl.textContent = "Select a customer and add items."; return; }
        const sub = cart.reduce((s, i) => s + i.qty * i.unit_price, 0);
        const gst = cart.reduce((s, i) => s + (i.qty * i.unit_price * i.gst_slab) / 100, 0);
        const orderNo = `ORD-${Date.now().toString().slice(-8)}`;
        const { data: ord, error } = await client.from("sales_orders").insert({
          order_number: orderNo, distributor_id: distId, salesperson_id: profile.id, customer_id: custId, is_distributor_direct_sale: isDirectDist, status: "Submitted", subtotal: sub, gst_amount: gst, total_amount: sub + gst, remarks: document.getElementById("so-rem").value.trim(),
        }).select().single();
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; return; }
        await client.from("sales_order_items").insert(cart.map((i) => ({ order_id: ord.id, medicine_id: i.medicine_id, qty: i.qty, unit_price: i.unit_price, gst_slab: i.gst_slab, line_total: i.qty * i.unit_price * (1 + i.gst_slab / 100) })));
        msgEl.className = "alert alert-success"; msgEl.textContent = `Order ${orderNo} submitted to Distributor!`;
      };
      return;
    }

    // 5. MY ORDERS
    if (mod === "my_orders") {
      const { data: orders } = await client.from("sales_orders").select("*, b2b_customers(business_name)").eq("salesperson_id", profile.id).order("created_at", { ascending: false });
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">My Orders</h1><p class="page-sub">Live Order & Invoice Tracking</p></div></div>
        ${renderTable(["Order #", "Invoice #", "Customer", "Status", "Total", "PDF"], (orders || []).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.invoice_number || "Pending")}</td><td>${esc(o.b2b_customers?.business_name)}</td><td>${statusBadge(o.status)}</td><td>${fmtInr(o.total_amount)}</td><td>${o.invoice_number ? `<button class="btn btn-outline btn-sm" data-inv="${o.id}">Invoice PDF</button>` : "-"}</td></tr>`))}
      `;
      main.querySelectorAll("[data-inv]").forEach((b) => {
        b.onclick = () => {
          const o = (orders || []).find((x) => x.id === b.getAttribute("data-inv"));
          if (o) downloadTemplateDocPdf("sales_invoice", o.invoice_number, "B2B Tax Invoice", [["Invoice #", o.invoice_number], ["Order #", o.order_number], ["Customer", o.b2b_customers?.business_name], ["Subtotal", fmtInr(o.subtotal)], ["GST", fmtInr(o.gst_amount)], ["Grand Total", fmtInr(o.total_amount)]]);
        };
      });
      return;
    }

    // 6. COLLECT PAYMENTS
    if (mod === "collect_payments") {
      const [{ data: custs }, { data: cols }] = await Promise.all([
        client.from("b2b_customers").select("*").eq("distributor_id", distId).eq("status", "approved"),
        client.from("collections").select("*, b2b_customers(business_name)").eq("salesperson_id", profile.id).order("collected_at", { ascending: false }),
      ]);
      const pmOpts = (lookups.payment_method || []).map((l) => `<option>${esc(l.label)}</option>`).join("") || `<option>UPI</option><option>NEFT / RTGS</option><option>Cash</option>`;
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Collect Payments</h1><p class="page-sub">Logged receipts stay Pending Verification until reconciled by Distributor</p></div></div>
        <form id="sp-col" class="card form-grid">
          <div class="field"><label>Customer *</label><select id="sc-cust">${(custs || []).map((c) => `<option value="${c.id}">${esc(c.business_name)} (Due: ${fmtInr(c.outstanding_balance)})</option>`).join("")}</select></div>
          <div class="field"><label>Amount (₹) *</label><input id="sc-amt" type="number" step="0.01" min="1" required /></div>
          <div class="field"><label>Method</label><select id="sc-pm">${pmOpts}</select></div>
          <div class="field"><label>Ref #</label><input id="sc-ref" /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Submit Receipt</button></div>
        </form>
        ${renderTable(["Receipt #", "Customer", "Amount", "Method", "Status"], (cols || []).map((c) => `<tr><td><strong>${esc(c.receipt_number)}</strong></td><td>${esc(c.b2b_customers?.business_name)}</td><td>${fmtInr(c.amount)}</td><td>${esc(c.payment_method)}</td><td>${statusBadge(c.status)}</td></tr>`))}
      `;
      document.getElementById("sp-col").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("collections").insert({
          receipt_number: `RCP-${Date.now().toString().slice(-6)}`, distributor_id: distId, salesperson_id: profile.id, customer_id: document.getElementById("sc-cust").value, amount: Number(document.getElementById("sc-amt").value), payment_method: document.getElementById("sc-pm").value, reference_no: document.getElementById("sc-ref").value.trim(), status: "Pending Verification",
        });
        reload();
      };
      return;
    }

    // 7. DAILY CALL REPORT (DCR)
    if (mod === "dcr") {
      const [{ data: custs }, { data: dcrs }] = await Promise.all([
        client.from("b2b_customers").select("id, business_name").eq("distributor_id", distId),
        client.from("daily_call_reports").select("*, b2b_customers(business_name)").eq("salesperson_id", profile.id).order("visit_date", { ascending: false }),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Daily Call Report (DCR)</h1><p class="page-sub">Field Visit Logging & Outcome Tracking</p></div></div>
        <form id="dcr-form" class="card form-grid">
          <div class="field"><label>Customer Visited</label><select id="dc-cust">${(custs || []).map((c) => `<option value="${c.id}">${esc(c.business_name)}</option>`).join("")}</select></div>
          <div class="field"><label>Visit Date *</label><input id="dc-date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
          <div class="field"><label>Outcome *</label><select id="dc-out"><option>Order Booked</option><option>Payment Collected</option><option>Follow-up Scheduled</option><option>Product Detailing</option></select></div>
          <div class="field"><label>Order Value (₹)</label><input id="dc-val" type="number" min="0" value="0" /></div>
          <div class="field"><label>Notes</label><input id="dc-note" /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Log DCR</button></div>
        </form>
        ${renderTable(["Date", "Customer", "Outcome", "Order Value", "Notes"], (dcrs || []).map((d) => `<tr><td>${esc(d.visit_date)}</td><td>${esc(d.b2b_customers?.business_name || "-")}</td><td>${esc(d.outcome)}</td><td>${fmtInr(d.order_value)}</td><td>${esc(d.notes || "-")}</td></tr>`))}
      `;
      document.getElementById("dcr-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("daily_call_reports").insert({ salesperson_id: profile.id, customer_id: document.getElementById("dc-cust").value || null, visit_date: document.getElementById("dc-date").value, outcome: document.getElementById("dc-out").value, order_value: Number(document.getElementById("dc-val").value || 0), notes: document.getElementById("dc-note").value.trim() });
        reload();
      };
      return;
    }

    // 8. ROUTE & TERRITORY
    if (mod === "route_territory") {
      const { data: assigns } = await client.from("territory_assignments").select("*, territories(code, name, indian_states_uts(name))").eq("user_id", profile.id).eq("is_active", true);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">My Assigned Route & Territory</h1><p class="page-sub">Active Territory Assignments</p></div></div>
        ${renderTable(["Code", "Territory", "State / UT", "Effective From"], (assigns || []).map((a) => `<tr><td><strong>${esc(a.territories?.code)}</strong></td><td>${esc(a.territories?.name)}</td><td>${esc(a.territories?.indian_states_uts?.name)}</td><td>${esc(a.effective_from)}</td></tr>`))}
      `;
      return;
    }

    // 9. TARGETS & EARNINGS
    if (mod === "targets_earnings") {
      const { data: tgts } = await client.from("sales_targets").select("*").eq("user_id", profile.id).order("period_month", { ascending: false });
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Targets & Incentive Earnings</h1><p class="page-sub">Deterministic Monthly Target Attainment</p></div></div>
        ${renderTable(["Month", "Target", "Achieved", "Attainment %", "Incentive %", "Est. Earnings"], (tgts || []).map((t) => {
          const pct = t.target_amount > 0 ? (t.achieved_amount / t.target_amount) * 100 : 0;
          const earn = (t.achieved_amount * t.incentive_rate_percent) / 100;
          return `<tr><td><strong>${esc(t.period_month)}</strong></td><td>${fmtInr(t.target_amount)}</td><td>${fmtInr(t.achieved_amount)}</td><td>${pct.toFixed(1)}%</td><td>${t.incentive_rate_percent}%</td><td>${fmtInr(earn)}</td></tr>`;
        }))}
      `;
      return;
    }

    // 10. MY PERFORMANCE
    if (mod === "my_performance") {
      const { data: orders } = await client.from("sales_orders").select("order_number, status, total_amount, created_at").eq("salesperson_id", profile.id);
      const headers = ["Order #", "Status", "Total (INR)", "Date"];
      const rows = (orders || []).map((o) => [o.order_number, o.status, o.total_amount, new Date(o.created_at).toLocaleDateString("en-IN")]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">My Performance</h1><p class="page-sub">Deterministic Order & Revenue Summary</p></div>${exportBarHtml("perf")}</div>
        ${renderTable(headers, rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${statusBadge(r[1])}</td><td>${fmtInr(r[2])}</td><td>${esc(r[3])}</td></tr>`))}
      `;
      bindExports(main, "perf", "my_performance", "My Sales Performance", headers, rows);
      return;
    }

    // 11. LEAVE & EXPENSES
    if (mod === "leave_expenses") {
      const [{ data: leaves }, { data: exps }] = await Promise.all([
        client.from("leave_requests").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }),
        client.from("expense_claims").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }),
      ]);
      const expCats = (lookups.expense_category || []).map((l) => `<option>${esc(l.label)}</option>`).join("") || `<option>Travel & Fuel</option><option>Lodging & DA</option>`;
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Leave & Expense Claims</h1><p class="page-sub">Submit Requests to Your Distributor</p></div></div>
        <div class="card">
          <form id="lv-form" class="form-grid" style="margin-bottom:14px;">
            <div class="field"><label>Leave From *</label><input id="lv-f" type="date" required /></div>
            <div class="field"><label>Leave To *</label><input id="lv-t" type="date" required /></div>
            <div class="field"><label>Reason *</label><input id="lv-r" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-outline">Apply Leave</button></div>
          </form>
          <form id="ex-form" class="form-grid">
            <div class="field"><label>Expense Date *</label><input id="ex-d" type="date" required /></div>
            <div class="field"><label>Category</label><select id="ex-c">${expCats}</select></div>
            <div class="field"><label>Amount (₹) *</label><input id="ex-a" type="number" min="1" required /></div>
            <div class="field"><label>Description</label><input id="ex-desc" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Submit Expense</button></div>
          </form>
        </div>
        ${renderTable(["Leave From", "To", "Reason", "Status"], (leaves || []).map((l) => `<tr><td>${esc(l.from_date)}</td><td>${esc(l.to_date)}</td><td>${esc(l.reason)}</td><td>${statusBadge(l.status)}</td></tr>`))}
        ${renderTable(["Expense Date", "Category", "Amount", "Status"], (exps || []).map((x) => `<tr><td>${esc(x.expense_date)}</td><td>${esc(x.category)}</td><td>${fmtInr(x.amount)}</td><td>${statusBadge(x.status)}</td></tr>`))}
      `;
      document.getElementById("lv-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("leave_requests").insert({ user_id: profile.id, distributor_id: distId, from_date: document.getElementById("lv-f").value, to_date: document.getElementById("lv-t").value, reason: document.getElementById("lv-r").value.trim() });
        reload();
      };
      document.getElementById("ex-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("expense_claims").insert({ user_id: profile.id, distributor_id: distId, expense_date: document.getElementById("ex-d").value, category: document.getElementById("ex-c").value, amount: Number(document.getElementById("ex-a").value), description: document.getElementById("ex-desc").value.trim() });
        reload();
      };
      return;
    }

    // 12. PROFILE & DOCUMENTS (Salesperson KYC — No Drug Licence Required!)
    if (mod === "profile_docs") {
      const { data: kyc } = await client.from("kyc_submissions").select("*").eq("user_id", profile.id).maybeSingle();
      const activeFlash = spDocFlash;
      spDocFlash = null;
      let statusNotice = "";
      if (profile.kyc_status === "Approved") {
        statusNotice = `<div class="alert alert-success" style="margin-bottom:14px;">KYC Verified & Approved! All Salesperson Portal modules are unlocked.</div>`;
      } else if (profile.kyc_status === "Rejected") {
        statusNotice = `<div class="alert alert-error" style="margin-bottom:14px;">KYC Rejected${profile.kyc_remarks ? `: ${esc(profile.kyc_remarks)}` : "."} Please review and resubmit your details below.</div>`;
      } else if (kyc) {
        statusNotice = `<div class="notice-box" style="margin-bottom:14px;border-color:rgba(217,151,37,0.45);">KYC submission received on ${new Date(kyc.submitted_at || kyc.updated_at).toLocaleString("en-IN")} and is awaiting Distributor approval.</div>`;
      } else {
        statusNotice = `<div class="notice-box" style="margin-bottom:14px;">Complete your KYC details below and submit them for your Distributor's verification.</div>`;
      }

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Profile & KYC Documents</h1><p class="page-sub">AES-256-GCM Encrypted Bank Storage (No Drug Licence Required for Salespersons)</p></div>
          <div style="display:flex;gap:8px;align-items:center;">
            ${statusBadge(profile.kyc_status)}
            ${kyc ? `<button id="sp-kyc-pdf" class="btn btn-outline btn-sm">Download KYC Summary PDF</button>` : ""}
          </div>
        </div>
        ${statusNotice}
        <div id="sp-kyc-msg" class="alert ${activeFlash ? "alert-success" : "hidden"}">${esc(activeFlash || "")}</div>
        <form id="sp-kyc-form" class="card">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border-color);font-size:12.5px;color:var(--text-secondary);">
            <span><strong>Account:</strong> ${esc(profile.full_name)} (${esc(profile.email)})</span>
            <span><strong>Mobile:</strong> ${esc(profile.mobile || "Not set")}</span>
          </div>
          <div class="form-grid">
            <div class="field"><label>Qualification *</label><input id="sk-qual" required value="${esc(kyc?.qualification || "")}" placeholder="e.g. B.Pharm / B.Sc" /></div>
            <div class="field"><label>PAN Number *</label><input id="sk-pan" required value="${esc(kyc?.pan_number || "")}" /></div>
            <div class="field"><label>Emergency Contact Name *</label><input id="sk-emg-n" required value="${esc(kyc?.emergency_contact_name || "")}" /></div>
            <div class="field"><label>Emergency Mobile *</label><input id="sk-emg-m" required value="${esc(kyc?.emergency_contact_mobile || "")}" /></div>
            <div class="field"><label>Bank Name *</label><input id="sk-bank" required value="${esc(kyc?.bank_name || "")}" /></div>
            <div class="field"><label>IFSC Code *</label><input id="sk-ifsc" required value="${esc(kyc?.bank_ifsc || "")}" /></div>
            <div class="field"><label>Bank Account # (Encrypted Server-Side)${kyc?.bank_account_masked ? "" : " *"}</label><input id="sk-acct" type="password" ${kyc?.bank_account_masked ? "" : "required"} placeholder="${kyc?.bank_account_masked ? `Saved: ${kyc.bank_account_masked} (leave blank to keep)` : "Enter account number"}" /></div>
          </div>
          <button id="sp-kyc-sub-btn" type="submit" class="btn btn-primary" style="margin-top:14px;">${kyc ? "Update & Resubmit KYC" : "Submit Salesperson KYC"}</button>
        </form>
      `;
      if (kyc && document.getElementById("sp-kyc-pdf")) {
        document.getElementById("sp-kyc-pdf").onclick = () => downloadTemplateDocPdf("kyc_summary", "salesperson_kyc_summary", "Salesperson KYC Summary", [
          ["Name", profile.full_name], ["Qualification", kyc.qualification], ["PAN", kyc.pan_number], ["Emergency Contact", `${kyc.emergency_contact_name} (${kyc.emergency_contact_mobile})`], ["Bank (Masked)", kyc.bank_account_masked], ["Status", profile.kyc_status],
        ]);
      }
      document.getElementById("sp-kyc-form").onsubmit = async (e) => {
        e.preventDefault();
        const subBtn = document.getElementById("sp-kyc-sub-btn");
        const msgEl = document.getElementById("sp-kyc-msg");
        msgEl.className = "alert hidden";
        subBtn.disabled = true;
        subBtn.textContent = "Submitting KYC...";
        try {
          const { data: { session } } = await client.auth.getSession();
          const acctVal = document.getElementById("sk-acct").value.trim();
          const res = await fetch("/api/kyc", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({
              qualification: document.getElementById("sk-qual").value.trim(),
              pan_number: document.getElementById("sk-pan").value.trim(),
              emergency_contact_name: document.getElementById("sk-emg-n").value.trim(),
              emergency_contact_mobile: document.getElementById("sk-emg-m").value.trim(),
              bank_name: document.getElementById("sk-bank").value.trim(),
              bank_ifsc: document.getElementById("sk-ifsc").value.trim(),
              ...(acctVal ? { bank_account_number: acctVal } : {}),
            }),
          });
          const out = await res.json();
          if (!res.ok) {
            subBtn.disabled = false;
            subBtn.textContent = kyc ? "Update & Resubmit KYC" : "Submit Salesperson KYC";
            msgEl.className = "alert alert-error";
            msgEl.textContent = out.error || "KYC submission failed";
            return;
          }
          spDocFlash = `KYC submitted for verification!${out.bank_account_masked ? ` Masked Bank: ${out.bank_account_masked}` : ""}`;
          reload();
        } catch (err) {
          subBtn.disabled = false;
          subBtn.textContent = kyc ? "Update & Resubmit KYC" : "Submit Salesperson KYC";
          msgEl.className = "alert alert-error";
          msgEl.textContent = err.message || "Network error submitting KYC";
        }
      };
    }
  }

  window.PharmaApp.mountPortalShell("salesperson", renderSalespersonModule);
})();