(function () {
  const { esc, fmtInr, fmtCr, teleCardHtml, renderBarTrendSvg, openDetailModal, exportBarHtml, bindExports, renderTable, downloadTemplateDocPdf } = window.PharmaApp;
  let teamFlash = null;

  function statusBadge(s) {
    if (["Approved", "Delivered", "Verified", "Restockable", "Posted", "approved"].includes(s)) return `<span class="badge badge-success">${esc(s)}</span>`;
    if (["Rejected", "Cancelled", "Damaged", "rejected", "suspended"].includes(s)) return `<span class="badge badge-danger">${esc(s)}</span>`;
    if (["Pending Verification", "Submitted", "Quarantined", "Pending", "Draft", "pending_verification"].includes(s)) return `<span class="badge badge-warning">${esc(s)}</span>`;
    return `<span class="badge badge-info">${esc(s)}</span>`;
  }

  async function renderDistributorModule(mod, ctx) {
    const { client, profile, lookups, main, reload, setModule } = ctx;

    // 1. TERRITORY DASHBOARD (Clickable Telemetry Cards + Inbound Queue + Sales Team Quota + Trend Chart)
    if (mod === "territory_dashboard") {
      const monthKey = new Date().toISOString().slice(0, 7);
      const [
        { data: team },
        { data: custs },
        { data: orders },
        { data: batches },
        { data: markups },
        { data: targets },
      ] = await Promise.all([
        client.from("profiles").select("id, full_name, kyc_status, is_active").eq("parent_distributor_id", profile.id).order("full_name"),
        client.from("b2b_customers").select("id, created_by").eq("distributor_id", profile.id),
        client.from("sales_orders").select("id, order_number, invoice_number, status, total_amount, subtotal, gst_amount, is_distributor_direct_sale, salesperson_id, created_at, b2b_customers(business_name)").eq("distributor_id", profile.id).order("created_at", { ascending: false }),
        client.from("inventory_batches").select("qty_on_hand, warehouses!inner(owner_id)").eq("warehouses.owner_id", profile.id),
        client.from("distributor_price_markups").select("markup_percent").eq("distributor_id", profile.id),
        client.from("sales_targets").select("user_id, target_amount, achieved_amount, period_month").eq("period_month", monthKey),
      ]);

      const orderList = orders || [];
      const approvedStatuses = ["Approved", "Processing", "Partially Fulfilled", "Dispatched", "Delivered"];
      const approvedOrders = orderList.filter((o) => approvedStatuses.includes(o.status));
      const rev = approvedOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
      const pendingOrders = orderList.filter((o) => ["Submitted", "Draft"].includes(o.status));
      const stockUnits = (batches || []).reduce((s, b) => s + Number(b.qty_on_hand || 0), 0);

      const mkList = markups || [];
      const avgMarkup = mkList.length > 0 ? mkList.reduce((s, m) => s + Number(m.markup_percent || 0), 0) / mkList.length : 0;

      const repList = team || [];
      const approvedReps = repList.filter((r) => r.kyc_status === "Approved").length;
      const targetByUser = Object.fromEntries((targets || []).map((t) => [t.user_id, t]));
      const custByRep = {};
      (custs || []).forEach((c) => {
        if (c.created_by) custByRep[c.created_by] = (custByRep[c.created_by] || 0) + 1;
      });
      const revByRep = {};
      approvedOrders.forEach((o) => {
        if (!o.is_distributor_direct_sale && o.salesperson_id) {
          revByRep[o.salesperson_id] = (revByRep[o.salesperson_id] || 0) + Number(o.total_amount || 0);
        }
      });

      const buckets = {};
      approvedOrders.forEach((o) => {
        const dt = new Date(o.created_at);
        const key = dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
        if (!buckets[key]) buckets[key] = { label: key, ts: dt.getTime(), value: 0, secondary: 0, secondaryLabel: "Dispatched" };
        buckets[key].value += Number(o.total_amount || 0);
        if (["Dispatched", "Delivered"].includes(o.status)) buckets[key].secondary += Number(o.total_amount || 0);
      });
      const trendPts = Object.values(buckets).sort((a, b) => a.ts - b.ts);

      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Territory Command Dashboard</h1><p class="page-sub">Distributor Operations, Order Queue, Medical Rep Performance &amp; Deterministic BI</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" data-d-nav="place_order">+ Place Order</button>
            <button type="button" class="btn btn-primary btn-sm" data-d-nav="territory_stock">Stock: ${stockUnits} Units</button>
          </div>
        </div>

        <div class="tele-grid">
          ${teleCardHtml({
            attr: 'data-d-card="revenue"',
            title: "Territory Gross Sales",
            value: fmtCr(rev),
            sub: `Regional Invoiced Volume: ${fmtInr(rev)}`,
            subTone: "teal",
            linkText: "Click for revenue breakdown",
            tone: "teal",
            iconHtml: "&#8377;"
          })}
          ${teleCardHtml({
            attr: 'data-d-nav="order_approval"',
            title: "Pending Order Queue",
            value: `${pendingOrders.length} Orders`,
            sub: pendingOrders.length === 0 ? "Queue Clear" : `${pendingOrders.length} awaiting FEFO verification`,
            subTone: "amber",
            linkText: "Click for order queue details",
            linkTone: "amber",
            tone: "amber",
            iconHtml: "&#9201;"
          })}
          ${teleCardHtml({
            attr: 'data-d-nav="sales_team"',
            title: "Medical Rep Force",
            value: `${repList.length} Reps`,
            sub: `${approvedReps} KYC Approved • Active in Territory`,
            subTone: "teal",
            linkText: "Click for team breakdown",
            linkTone: "blue",
            tone: "blue",
            iconHtml: "&#128101;"
          })}
          ${teleCardHtml({
            attr: 'data-d-nav="price_markups"',
            title: "Avg Territory Markup",
            value: `${avgMarkup.toFixed(1)}%`,
            sub: mkList.length ? `DPCO Compliant Margin (${mkList.length} SKUs priced)` : "No custom markups configured yet",
            subTone: "teal",
            linkText: "Click for pricing analysis",
            tone: "teal",
            iconHtml: "%"
          })}
        </div>

        <div class="split-grid-eq">
          <div class="card" style="margin-bottom:0;">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Inbound Clinic &amp; Hospital Orders</h2>
                <p class="panel-sub">Orders submitted for FEFO stock allocation</p>
              </div>
              <button type="button" class="btn btn-outline btn-sm" data-d-nav="order_approval">Verify Orders &rarr;</button>
            </div>
            ${renderTable(
              ["Order #", "Hospital / Chemist Account", "Total Amount (₹)", "Status"],
              pendingOrders.slice(0, 8).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.b2b_customers?.business_name || "-")}</td><td>${fmtInr(o.total_amount)}</td><td>${statusBadge(o.status)}</td></tr>`),
              "No inbound clinic orders in queue."
            )}
          </div>

          <div class="card" style="margin-bottom:0;">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Territory Medical Sales Team</h2>
                <p class="panel-sub">Live approved revenue &amp; ${esc(monthKey)} quota attainment</p>
              </div>
              <button type="button" class="btn btn-outline btn-sm" data-d-nav="sales_team">Manage Team &rarr;</button>
            </div>
            ${
              repList.length === 0
                ? `<div class="chart-empty"><strong>No Salespersons Added Yet</strong><span style="font-size:12px;">Click "Manage Team" to add &amp; provision your sales representatives.</span></div>`
                : `<div class="rep-list">${repList.map((r) => {
                    const repRev = revByRep[r.id] || 0;
                    const tgt = targetByUser[r.id];
                    const quotaPct = tgt && Number(tgt.target_amount) > 0 ? ((Number(tgt.achieved_amount || repRev) / Number(tgt.target_amount)) * 100).toFixed(0) + "% Quota" : "No Target";
                    return `
                      <div class="rep-row" data-d-nav="sales_team">
                        <div>
                          <strong>${esc(r.full_name)}</strong>
                          <div style="font-size:11.5px;color:var(--text-secondary);">${custByRep[r.id] || 0} Accounts &bull; KYC: ${esc(r.kyc_status)}</div>
                        </div>
                        <div style="text-align:right;">
                          <div style="font-weight:700;color:var(--primary-color);">${fmtCr(repRev)}</div>
                          <span class="badge badge-info" style="margin-top:2px;">${esc(quotaPct)}</span>
                        </div>
                      </div>`;
                  }).join("")}</div>`
            }
          </div>
        </div>

        <div class="card">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Territory Monthly Sales &amp; Dispatch Trend</h2>
              <p class="panel-sub">B2B Customers: ${(custs || []).length} | Territory Stock Units: ${stockUnits}</p>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-d-nav="analytics">Full Analytics &rarr;</button>
          </div>
          ${renderBarTrendSvg(trendPts, "No Territory Sales Data Yet", "Approved direct or sales-team orders will automatically plot monthly trends here.")}
        </div>

        ${renderTable(["Order #", "Invoice #", "Mode", "Status", "Total"], orderList.slice(0, 15).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.invoice_number || "Pending")}</td><td>${o.is_distributor_direct_sale ? "Direct Field" : "Sales Team"}</td><td>${statusBadge(o.status)}</td><td>${fmtInr(o.total_amount)}</td></tr>`))}
      `;

      main.querySelectorAll("[data-d-nav]").forEach((el) => {
        el.onclick = () => setModule(el.getAttribute("data-d-nav"));
      });
      main.querySelectorAll('[data-d-card="revenue"]').forEach((el) => {
        el.onclick = () => {
          const directRev = approvedOrders.filter((o) => o.is_distributor_direct_sale).reduce((s, o) => s + Number(o.total_amount || 0), 0);
          const teamRev = rev - directRev;
          openDetailModal(
            "Territory Revenue Breakdown",
            `Total Approved Revenue: ${fmtInr(rev)} (${approvedOrders.length} Orders)`,
            `<div class="kpi-grid"><div class="kpi-card"><div class="kpi-label">Direct Field Sales</div><div class="kpi-value">${fmtInr(directRev)}</div></div><div class="kpi-card"><div class="kpi-label">Sales Team Sales</div><div class="kpi-value">${fmtInr(teamRev)}</div></div></div>` +
            renderTable(["Order #", "Invoice #", "Customer", "Mode", "Total"], approvedOrders.slice(0, 10).map((o) => `<tr><td>${esc(o.order_number)}</td><td>${esc(o.invoice_number || "-")}</td><td>${esc(o.b2b_customers?.business_name || "-")}</td><td>${o.is_distributor_direct_sale ? "Direct" : "Team"}</td><td>${fmtInr(o.total_amount)}</td></tr>`), "No approved territory invoices yet."),
            "Open Analytics & Reports",
            () => setModule("analytics")
          );
        };
      });
      return;
    }

    // 2. ANALYTICS & REPORTS
    if (mod === "analytics") {
      const { data: orders } = await client.from("sales_orders").select("order_number, invoice_number, status, subtotal, gst_amount, total_amount, created_at").eq("distributor_id", profile.id).order("created_at", { ascending: false });
      const headers = ["Order #", "Invoice #", "Status", "Subtotal", "GST", "Total"];
      const rows = (orders || []).map((o) => [o.order_number, o.invoice_number || "-", o.status, o.subtotal, o.gst_amount, o.total_amount]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Territory Analytics & Reports</h1><p class="page-sub">Sales & GST Summary</p></div>${exportBarHtml("dan")}</div>
        ${renderTable(headers, rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${statusBadge(r[2])}</td><td>${fmtInr(r[3])}</td><td>${fmtInr(r[4])}</td><td>${fmtInr(r[5])}</td></tr>`))}
      `;
      bindExports(main, "dan", "distributor_analytics", "Territory Sales Analytics", headers, rows);
      return;
    }

    // 3. ORDER APPROVAL (ATOMIC FEFO + REJECT)
    if (mod === "order_approval") {
      const { data: orders } = await client.from("sales_orders").select("*, b2b_customers(business_name, credit_limit, outstanding_balance, drug_licence_expiry)").eq("distributor_id", profile.id).in("status", ["Submitted", "Draft"]).order("created_at", { ascending: false });
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Order Approval (Atomic FEFO)</h1><p class="page-sub">Allocates non-expired stock in earliest-expiry order, generates invoice & balanced journal</p></div></div>
        <div id="app-msg" class="alert hidden"></div>
        ${renderTable(["Order #", "Customer", "Licence Exp", "Total", "Status", "Actions"], (orders || []).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.b2b_customers?.business_name)}</td><td>${esc(o.b2b_customers?.drug_licence_expiry)}</td><td>${fmtInr(o.total_amount)}</td><td>${statusBadge(o.status)}</td><td style="white-space:nowrap;"><button class="btn btn-success btn-sm" data-fefo="${o.id}">Approve FEFO</button> <button class="btn btn-danger btn-sm" data-rej="${o.id}">Reject</button></td></tr>`))}
      `;
      const msgEl = document.getElementById("app-msg");
      main.querySelectorAll("[data-fefo]").forEach((b) => {
        b.onclick = async () => {
          const { data, error } = await client.rpc("approve_sales_order_fefo", { p_order_id: b.getAttribute("data-fefo"), p_actor_id: profile.id });
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; }
          else { msgEl.className = "alert alert-success"; msgEl.textContent = `Order approved! Invoice: ${data.invoice_number}`; setTimeout(reload, 900); }
        };
      });
      main.querySelectorAll("[data-rej]").forEach((b) => {
        b.onclick = async () => {
          const rem = window.prompt("Rejection reason:") || "Rejected by Distributor";
          await client.from("sales_orders").update({ status: "Rejected", remarks: rem }).eq("id", b.getAttribute("data-rej"));
          reload();
        };
      });
      return;
    }

    // 4. PLACE ORDER (Interactive Multi-Item Builder)
    if (mod === "place_order") {
      const [{ data: custs }, { data: meds }, { data: markups }] = await Promise.all([
        client.from("b2b_customers").select("*").eq("distributor_id", profile.id).eq("status", "approved").order("business_name"),
        client.from("medicines").select("*").eq("is_active", true).order("brand_name"),
        client.from("distributor_price_markups").select("*").eq("distributor_id", profile.id),
      ]);
      const mkMap = Object.fromEntries((markups || []).map((m) => [m.medicine_id, m]));
      const cart = [];

      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Place B2B Order</h1><p class="page-sub">DPCO-Compliant Pricing, GST Calculation & Direct-Sale Tracking</p></div></div>
        <div id="ord-msg" class="alert hidden"></div>
        <div class="card">
          <div class="form-grid" style="margin-bottom:14px;">
            <div class="field"><label>Approved B2B Customer *</label><select id="o-cust">${(custs || []).map((c) => `<option value="${c.id}">${esc(c.business_name)} (Avail Credit: ${fmtInr(Math.max(0, c.credit_limit - c.outstanding_balance))})</option>`).join("")}</select></div>
            <div class="field"><label>Order Remarks</label><input id="o-rem" placeholder="Optional delivery note" /></div>
          </div>
          <div class="form-grid" style="align-items:flex-end;">
            <div class="field"><label>Medicine</label><select id="o-med">${(meds || []).map((m) => `<option value="${m.id}">${esc(m.brand_name)} (${esc(m.pack_size)}) - PTS ${fmtInr(mkMap[m.id]?.selling_price || m.base_pts)}</option>`).join("")}</select></div>
            <div class="field"><label>Quantity</label><input id="o-qty" type="number" min="1" value="1" /></div>
            <div><button id="add-item-btn" type="button" class="btn btn-outline">Add Line Item</button></div>
          </div>
        </div>
        <div id="cart-area"></div>
        <button id="submit-order-btn" type="button" class="btn btn-primary">Submit B2B Order</button>
      `;

      function drawCart() {
        const area = document.getElementById("cart-area");
        const sub = cart.reduce((s, i) => s + i.qty * i.unit_price, 0);
        const gst = cart.reduce((s, i) => s + (i.qty * i.unit_price * i.gst_slab) / 100, 0);
        area.innerHTML = renderTable(["Medicine", "Qty", "Unit Price", "GST %", "Line Total", "Remove"], cart.map((i, idx) => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${fmtInr(i.unit_price)}</td><td>${i.gst_slab}%</td><td>${fmtInr(i.qty * i.unit_price * (1 + i.gst_slab / 100))}</td><td><button class="btn btn-danger btn-sm" data-rm="${idx}">Remove</button></td></tr>`), "Add at least one medicine above.") +
          `<div class="card" style="display:flex;justify-content:space-between;font-weight:700;"><span>Subtotal: ${fmtInr(sub)} | GST: ${fmtInr(gst)}</span><span>Grand Total: ${fmtInr(sub + gst)}</span></div>`;
        area.querySelectorAll("[data-rm]").forEach((b) => { b.onclick = () => { cart.splice(Number(b.getAttribute("data-rm")), 1); drawCart(); }; });
      }
      drawCart();

      document.getElementById("add-item-btn").onclick = () => {
        const medId = document.getElementById("o-med").value;
        const m = (meds || []).find((x) => x.id === medId);
        if (!m) return;
        const qty = Math.max(1, Number(document.getElementById("o-qty").value || 1));
        const price = Number(mkMap[m.id]?.selling_price || m.base_pts);
        cart.push({ medicine_id: m.id, name: m.brand_name, qty, unit_price: price, gst_slab: Number(m.gst_slab) });
        drawCart();
      };

      document.getElementById("submit-order-btn").onclick = async () => {
        const msgEl = document.getElementById("ord-msg");
        const custId = document.getElementById("o-cust").value;
        if (!custId || cart.length === 0) { msgEl.className = "alert alert-error"; msgEl.textContent = "Select an approved customer and add at least 1 medicine."; return; }
        const sub = cart.reduce((s, i) => s + i.qty * i.unit_price, 0);
        const gst = cart.reduce((s, i) => s + (i.qty * i.unit_price * i.gst_slab) / 100, 0);
        const orderNo = `ORD-${Date.now().toString().slice(-8)}`;
        const { data: ord, error } = await client.from("sales_orders").insert({
          order_number: orderNo,
          distributor_id: profile.id,
          salesperson_id: profile.id,
          customer_id: custId,
          is_distributor_direct_sale: true,
          status: "Submitted",
          subtotal: sub,
          gst_amount: gst,
          total_amount: sub + gst,
          remarks: document.getElementById("o-rem").value.trim(),
        }).select().single();
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; return; }
        await client.from("sales_order_items").insert(cart.map((i) => ({
          order_id: ord.id,
          medicine_id: i.medicine_id,
          qty: i.qty,
          unit_price: i.unit_price,
          gst_slab: i.gst_slab,
          line_total: i.qty * i.unit_price * (1 + i.gst_slab / 100),
        })));
        msgEl.className = "alert alert-success";
        msgEl.textContent = `Order ${orderNo} submitted! Go to Order Approval to run FEFO allocation.`;
      };
      return;
    }

    // 5. SALES TEAM (Add & Provision Salesperson + View/Approve/Reject Salesperson KYC + Targets + Leaves/Expenses)
    if (mod === "sales_team") {
      const [
        { data: team, error: teamErr },
        { data: kycs, error: kycErr },
        { data: leaves },
        { data: exps },
      ] = await Promise.all([
        client.from("profiles").select("*").eq("parent_distributor_id", profile.id).order("created_at", { ascending: false }),
        client.from("kyc_submissions").select("*"),
        client.from("leave_requests").select("*, profiles!leave_requests_user_id_fkey(full_name)").eq("distributor_id", profile.id).order("created_at", { ascending: false }),
        client.from("expense_claims").select("*, profiles!expense_claims_user_id_fkey(full_name)").eq("distributor_id", profile.id).order("created_at", { ascending: false }),
      ]);
      const kycByUser = Object.fromEntries((kycs || []).map((k) => [k.user_id, k]));
      const activeFlash = teamFlash;
      teamFlash = null;
      const loadErr = teamErr?.message || kycErr?.message || "";
      const initAlertClass = loadErr ? "alert alert-error" : activeFlash ? `alert ${activeFlash.type === "error" ? "alert-error" : "alert-success"}` : "alert hidden";
      const initAlertText = loadErr || activeFlash?.text || "";

      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Sales Team Management</h1><p class="page-sub">Add Salespersons, Verify Submitted KYC, Set Targets & Review Leave/Expense Claims</p></div></div>
        <div id="sp-msg" class="${initAlertClass}">${esc(initAlertText)}</div>
        <form id="add-sp-form" class="card">
          <div style="font-weight:700;margin-bottom:10px;">Add & Provision Salesperson</div>
          <div class="form-grid">
            <div class="field"><label>Full Name *</label><input id="sp-name" required placeholder="e.g. Siddhesh Jadhav" /></div>
            <div class="field"><label>Email *</label><input id="sp-email" type="email" required placeholder="salesperson@example.com" /></div>
            <div class="field"><label>10-Digit Mobile</label><input id="sp-mobile" pattern="[6-9][0-9]{9}" placeholder="Optional 10-digit mobile" /></div>
            <div class="field"><label>Password (default universal)</label><input id="sp-pass" value="PharmaDist@2026!" minlength="8" required /></div>
          </div>
          <button id="add-sp-btn" type="submit" class="btn btn-primary" style="margin-top:12px;">Add & Provision Salesperson</button>
        </form>
        ${renderTable(["Name", "Email & Mobile", "Submitted KYC Details", "KYC Status", "Account Status", "Actions"], (team || []).map((s) => {
          const kyc = kycByUser[s.id];
          const kycDetails = kyc
            ? `<div><strong>PAN:</strong> ${esc(kyc.pan_number)} • <strong>Qual:</strong> ${esc(kyc.qualification || "-")}</div>
               <div style="font-size:11px;color:var(--text-secondary);">Bank: ${esc(kyc.bank_name || "-")} (${esc(kyc.bank_account_masked || "-")}) • Emg: ${esc(kyc.emergency_contact_mobile || "-")}</div>`
            : `<span style="font-size:12px;color:var(--text-secondary);">KYC form not submitted yet</span>`;
          let act = "";
          if (s.kyc_status !== "Approved") {
            act += `<button class="btn btn-success btn-sm" data-sp-kyc="Approved:${s.id}">${s.kyc_status === "Rejected" ? "Re-Approve KYC" : "Approve KYC"}</button> `;
            if (s.kyc_status !== "Rejected") {
              act += `<button class="btn btn-danger btn-sm" data-sp-kyc="Rejected:${s.id}">Reject</button> `;
            }
          } else {
            act += `<button class="btn btn-outline btn-sm" data-set-tgt="${s.id}">Set Target</button> `;
            act += `<button class="btn btn-outline btn-sm" data-sp-active="${s.id}:${!s.is_active}">${s.is_active ? "Suspend" : "Activate"}</button> `;
          }
          if (kyc) {
            act += `<button class="btn btn-outline btn-sm" data-sp-kyc-pdf="${s.id}">KYC PDF</button>`;
          }
          return `<tr>
            <td><strong>${esc(s.full_name)}</strong></td>
            <td><div>${esc(s.email)}</div><div style="font-size:11px;color:var(--text-secondary);">${esc(s.mobile || "No mobile")}</div></td>
            <td>${kycDetails}</td>
            <td>${statusBadge(s.kyc_status)}${s.kyc_remarks ? `<div style="font-size:11px;color:var(--danger-color);margin-top:3px;">${esc(s.kyc_remarks)}</div>` : ""}</td>
            <td>${s.is_active ? `<span class="badge badge-success">Active</span>` : `<span class="badge badge-danger">Suspended</span>`}</td>
            <td style="white-space:nowrap;">${act}</td>
          </tr>`;
        }))}
        <h3 style="margin:14px 0 8px;">Leave Requests</h3>
        ${renderTable(["Salesperson", "From", "To", "Reason", "Status", "Action"], (leaves || []).map((l) => `<tr><td>${esc(l.profiles?.full_name)}</td><td>${esc(l.from_date)}</td><td>${esc(l.to_date)}</td><td>${esc(l.reason)}</td><td>${statusBadge(l.status)}</td><td>${l.status === "Pending" ? `<button class="btn btn-success btn-sm" data-lv="Approved:${l.id}">Approve</button> <button class="btn btn-danger btn-sm" data-lv="Rejected:${l.id}">Reject</button>` : "-"}</td></tr>`))}
        <h3 style="margin:14px 0 8px;">Expense Claims</h3>
        ${renderTable(["Salesperson", "Date", "Category", "Amount", "Status", "Action"], (exps || []).map((x) => `<tr><td>${esc(x.profiles?.full_name)}</td><td>${esc(x.expense_date)}</td><td>${esc(x.category)}</td><td>${fmtInr(x.amount)}</td><td>${statusBadge(x.status)}</td><td>${x.status === "Pending" ? `<button class="btn btn-success btn-sm" data-ex="Approved:${x.id}">Approve</button> <button class="btn btn-danger btn-sm" data-ex="Rejected:${x.id}">Reject</button>` : "-"}</td></tr>`))}
      `;
      const msgEl = document.getElementById("sp-msg");
      const addBtn = document.getElementById("add-sp-btn");
      document.getElementById("add-sp-form").onsubmit = async (e) => {
        e.preventDefault();
        msgEl.className = "alert hidden";
        addBtn.disabled = true;
        addBtn.textContent = "Provisioning...";
        const { data, error } = await client.rpc("provision_user_account", {
          p_email: document.getElementById("sp-email").value.trim(),
          p_mobile: document.getElementById("sp-mobile").value.trim(),
          p_full_name: document.getElementById("sp-name").value.trim(),
          p_role: "salesperson",
          p_temp_password: document.getElementById("sp-pass").value,
          p_parent_distributor_id: profile.id,
        });
        addBtn.disabled = false;
        addBtn.textContent = "Add & Provision Salesperson";
        if (error) {
          msgEl.className = "alert alert-error";
          msgEl.textContent = error.message;
        } else {
          teamFlash = { type: "success", text: `Salesperson provisioned! Login Email: ${data.email} | Password: ${data.temp_password}` };
          reload();
        }
      };
      main.querySelectorAll("[data-sp-kyc]").forEach((b) => {
        b.onclick = async () => {
          const [st, uid] = b.getAttribute("data-sp-kyc").split(":");
          const sp = (team || []).find((x) => x.id === uid);
          let remarks = null;
          if (st === "Rejected") {
            remarks = window.prompt(`Enter KYC rejection remarks for ${sp?.full_name || "salesperson"}:`);
            if (remarks === null) return;
          }
          msgEl.className = "alert hidden";
          b.disabled = true;
          const { error } = await client.rpc("review_user_kyc", {
            p_user_id: uid,
            p_status: st,
            p_remarks: remarks,
          });
          if (error) {
            b.disabled = false;
            msgEl.className = "alert alert-error";
            msgEl.textContent = error.message;
            return;
          }
          teamFlash = { type: "success", text: `KYC ${st} for ${sp?.full_name || "salesperson"}.` };
          reload();
        };
      });
      main.querySelectorAll("[data-sp-active]").forEach((b) => {
        b.onclick = async () => {
          const [uid, val] = b.getAttribute("data-sp-active").split(":");
          const { error } = await client.rpc("toggle_team_member_active", {
            p_user_id: uid,
            p_is_active: val === "true",
          });
          if (error) {
            msgEl.className = "alert alert-error";
            msgEl.textContent = error.message;
            return;
          }
          reload();
        };
      });
      main.querySelectorAll("[data-sp-kyc-pdf]").forEach((b) => {
        b.onclick = () => {
          const uid = b.getAttribute("data-sp-kyc-pdf");
          const s = (team || []).find((x) => x.id === uid);
          const k = kycByUser[uid];
          if (!s || !k) return;
          downloadTemplateDocPdf("kyc_summary", `kyc_${s.full_name}`, "Salesperson KYC Verification Summary", [
            ["Name", s.full_name],
            ["Email", s.email],
            ["Mobile", s.mobile || "-"],
            ["Qualification", k.qualification],
            ["PAN", k.pan_number],
            ["Emergency Contact", `${k.emergency_contact_name || "-"} (${k.emergency_contact_mobile || "-"})`],
            ["Bank / IFSC", `${k.bank_name || "-"} / ${k.bank_ifsc || "-"}`],
            ["Masked Bank Account", k.bank_account_masked],
            ["KYC Status", s.kyc_status],
          ]);
        };
      });
      main.querySelectorAll("[data-set-tgt]").forEach((b) => {
        b.onclick = async () => {
          const amt = window.prompt("Monthly target amount (INR):");
          if (!amt) return;
          const inc = window.prompt("Incentive % (e.g. 2.5):", "2") || "0";
          const month = new Date().toISOString().slice(0, 7);
          const { error } = await client.from("sales_targets").upsert({ user_id: b.getAttribute("data-set-tgt"), period_month: month, target_amount: Number(amt), incentive_rate_percent: Number(inc) }, { onConflict: "user_id,period_month" });
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; }
          else { teamFlash = { type: "success", text: `Monthly target (${month}) saved!` }; reload(); }
        };
      });
      main.querySelectorAll("[data-lv]").forEach((b) => {
        b.onclick = async () => {
          const [st, id] = b.getAttribute("data-lv").split(":");
          const { error } = await client.from("leave_requests").update({ status: st, reviewed_by: profile.id }).eq("id", id);
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; } else reload();
        };
      });
      main.querySelectorAll("[data-ex]").forEach((b) => {
        b.onclick = async () => {
          const [st, id] = b.getAttribute("data-ex").split(":");
          const { error } = await client.from("expense_claims").update({ status: st, reviewed_by: profile.id }).eq("id", id);
          if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; } else reload();
        };
      });
      return;
    }

    // 6. PRICE MARKUPS (Markup % & Gross Margin % + DPCO/MRP enforcement)
    if (mod === "price_markups") {
      const [{ data: meds }, { data: mks }] = await Promise.all([
        client.from("medicines").select("*").eq("is_active", true).order("brand_name"),
        client.from("distributor_price_markups").select("*").eq("distributor_id", profile.id),
      ]);
      const mkMap = Object.fromEntries((mks || []).map((m) => [m.medicine_id, m]));
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Price Markups & Margin Governance</h1><p class="page-sub">Markup % = ((Selling - Cost)/Cost)*100 | Gross Margin % = ((Selling - Cost)/Selling)*100</p></div></div>
        <div id="mk-msg" class="alert hidden"></div>
        <form id="mk-form" class="card form-grid">
          <div class="field"><label>Medicine</label><select id="mk-med">${(meds || []).map((m) => `<option value="${m.id}">${esc(m.brand_name)} (PTS: ${m.base_pts}, MRP: ${m.mrp}${m.dpco_ceiling_price ? `, DPCO: ${m.dpco_ceiling_price}` : ""})</option>`).join("")}</select></div>
          <div class="field"><label>Selling Price (₹) *</label><input id="mk-price" type="number" step="0.01" min="0.01" required /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Save Markup</button></div>
        </form>
        ${renderTable(["Medicine", "Base PTS", "Selling Price", "MRP", "Markup %", "Gross Margin %"], (meds || []).map((m) => {
          const sell = Number(mkMap[m.id]?.selling_price || m.base_pts);
          const markup = ((sell - m.base_pts) / m.base_pts) * 100;
          const gm = ((sell - m.base_pts) / sell) * 100;
          return `<tr><td><strong>${esc(m.brand_name)}</strong></td><td>${fmtInr(m.base_pts)}</td><td>${fmtInr(sell)}</td><td>${fmtInr(m.mrp)}</td><td>${markup.toFixed(2)}%</td><td>${gm.toFixed(2)}%</td></tr>`;
        }))}
      `;
      document.getElementById("mk-form").onsubmit = async (e) => {
        e.preventDefault();
        const msgEl = document.getElementById("mk-msg");
        const med = (meds || []).find((x) => x.id === document.getElementById("mk-med").value);
        const sell = Number(document.getElementById("mk-price").value);
        if (sell > med.mrp) { msgEl.className = "alert alert-error"; msgEl.textContent = "Selling price cannot exceed MRP."; return; }
        if (med.dpco_ceiling_price && sell > med.dpco_ceiling_price) { msgEl.className = "alert alert-error"; msgEl.textContent = "Selling price exceeds DPCO ceiling."; return; }
        const markupPct = ((sell - med.base_pts) / med.base_pts) * 100;
        const { error } = await client.from("distributor_price_markups").upsert({ distributor_id: profile.id, medicine_id: med.id, markup_percent: Math.max(0, markupPct), selling_price: sell }, { onConflict: "distributor_id,medicine_id" });
        if (error) { msgEl.className = "alert alert-error"; msgEl.textContent = error.message; } else reload();
      };
      return;
    }

    // 7. TERRITORY STOCK
    if (mod === "territory_stock") {
      const [{ data: whs }, { data: meds }, { data: batches }] = await Promise.all([
        client.from("warehouses").select("*").eq("owner_id", profile.id),
        client.from("medicines").select("id, sku_code, brand_name").eq("is_active", true),
        client.from("inventory_batches").select("*, medicines(brand_name), warehouses!inner(name, owner_id)").eq("warehouses.owner_id", profile.id).order("expiry_date"),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Territory Stock (FEFO)</h1><p class="page-sub">Manage Territory Warehouse & Non-Expired Batches</p></div></div>
        <div class="card">
          <form id="dwh-form" class="form-grid" style="margin-bottom:14px;">
            <div class="field"><label>Warehouse Code</label><input id="dw-code" required placeholder="WH-DIST-01" /></div>
            <div class="field"><label>Warehouse Name</label><input id="dw-name" required placeholder="My Territory Godown" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button class="btn btn-outline" type="submit">Create Warehouse</button></div>
          </form>
          <form id="db-form" class="form-grid">
            <div class="field"><label>Warehouse</label><select id="db-wh" required>${(whs || []).map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Medicine</label><select id="db-med" required>${(meds || []).map((m) => `<option value="${m.id}">${esc(m.brand_name)}</option>`).join("")}</select></div>
            <div class="field"><label>Batch #</label><input id="db-num" required /></div>
            <div class="field"><label>Mfg Date</label><input id="db-mfg" type="date" required /></div>
            <div class="field"><label>Expiry Date</label><input id="db-exp" type="date" required /></div>
            <div class="field"><label>Cost Price</label><input id="db-cost" type="number" step="0.01" required /></div>
            <div class="field"><label>Qty</label><input id="db-qty" type="number" min="1" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button class="btn btn-primary" type="submit">Add Opening Stock</button></div>
          </form>
        </div>
        ${renderTable(["Medicine", "Warehouse", "Batch #", "Expiry", "On Hand", "Reserved", "Quarantined", "Damaged"], (batches || []).map((b) => `<tr><td>${esc(b.medicines?.brand_name)}</td><td>${esc(b.warehouses?.name)}</td><td>${esc(b.batch_number)}</td><td>${esc(b.expiry_date)}</td><td><strong>${b.qty_on_hand}</strong></td><td>${b.qty_reserved}</td><td>${b.qty_quarantined}</td><td>${b.qty_damaged}</td></tr>`))}
      `;
      document.getElementById("dwh-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("warehouses").insert({ code: document.getElementById("dw-code").value.trim().toUpperCase(), name: document.getElementById("dw-name").value.trim(), warehouse_type: "distributor_depot", owner_id: profile.id });
        reload();
      };
      document.getElementById("db-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("inventory_batches").insert({
          warehouse_id: document.getElementById("db-wh").value,
          medicine_id: document.getElementById("db-med").value,
          batch_number: document.getElementById("db-num").value.trim(),
          mfg_date: document.getElementById("db-mfg").value,
          expiry_date: document.getElementById("db-exp").value,
          cost_price: Number(document.getElementById("db-cost").value),
          qty_on_hand: Number(document.getElementById("db-qty").value),
        });
        reload();
      };
      return;
    }

    // 8. B2B CUSTOMERS
    if (mod === "b2b_customers") {
      const { data: custs } = await client.from("b2b_customers").select("*").eq("distributor_id", profile.id).order("created_at", { ascending: false });
      const catOpts = (lookups.customer_category || []).map((l) => `<option>${esc(l.label)}</option>`).join("") || `<option>Medical Store</option><option>Chemist</option><option>Pharmacy</option><option>Hospital</option><option>Clinic</option>`;
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">B2B Customers</h1><p class="page-sub">Register & Approve B2B Retail/Hospital Accounts</p></div></div>
        <div id="cu-msg" class="alert hidden"></div>
        <form id="cu-form" class="card form-grid">
          <div class="field"><label>Business Name *</label><input id="cu-name" required /></div>
          <div class="field"><label>Category *</label><select id="cu-cat">${catOpts}</select></div>
          <div class="field"><label>Contact Person *</label><input id="cu-cp" required /></div>
          <div class="field"><label>10-Digit Mobile *</label><input id="cu-mob" required pattern="[6-9][0-9]{9}" /></div>
          <div class="field"><label>GSTIN</label><input id="cu-gst" /></div>
          <div class="field"><label>Drug Licence # *</label><input id="cu-dl" required /></div>
          <div class="field"><label>Licence Expiry *</label><input id="cu-exp" type="date" required /></div>
          <div class="field"><label>Credit Limit (₹)</label><input id="cu-cl" type="number" min="0" value="50000" /></div>
          <div class="field"><label>Address *</label><input id="cu-addr" required /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary" style="width:100%;">Add Approved Customer</button></div>
        </form>
        ${renderTable(["Business", "Category", "Mobile", "Licence & Expiry", "Credit Limit", "Outstanding", "Status", "Action"], (custs || []).map((c) => `<tr><td><strong>${esc(c.business_name)}</strong></td><td>${esc(c.category)}</td><td>${esc(c.mobile)}</td><td>${esc(c.drug_licence_no)} (${esc(c.drug_licence_expiry)})</td><td>${fmtInr(c.credit_limit)}</td><td>${fmtInr(c.outstanding_balance)}</td><td>${statusBadge(c.status)}</td><td>${c.status === "pending_verification" ? `<button class="btn btn-success btn-sm" data-cu="approved:${c.id}">Approve</button> <button class="btn btn-danger btn-sm" data-cu="rejected:${c.id}">Reject</button>` : `<span class="badge badge-neutral">${esc(c.status)}</span>`}</td></tr>`))}
      `;
      document.getElementById("cu-form").onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await client.from("b2b_customers").insert({
          distributor_id: profile.id,
          created_by: profile.id,
          business_name: document.getElementById("cu-name").value.trim(),
          category: document.getElementById("cu-cat").value,
          contact_person: document.getElementById("cu-cp").value.trim(),
          mobile: document.getElementById("cu-mob").value.trim(),
          gstin: document.getElementById("cu-gst").value.trim() || null,
          drug_licence_no: document.getElementById("cu-dl").value.trim(),
          drug_licence_expiry: document.getElementById("cu-exp").value,
          credit_limit: Number(document.getElementById("cu-cl").value || 0),
          address: document.getElementById("cu-addr").value.trim(),
          status: "approved",
        });
        if (error) { const m = document.getElementById("cu-msg"); m.className = "alert alert-error"; m.textContent = error.message; } else reload();
      };
      main.querySelectorAll("[data-cu]").forEach((b) => { b.onclick = async () => { const [st, id] = b.getAttribute("data-cu").split(":"); await client.from("b2b_customers").update({ status: st }).eq("id", id); reload(); }; });
      return;
    }

    // 9. PROCUREMENT (Suppliers + PO + GRN Post RPC)
    if (mod === "procurement") {
      const [{ data: sups }, { data: pos }, { data: whs }, { data: meds }, { data: grns }] = await Promise.all([
        client.from("suppliers").select("*").eq("distributor_id", profile.id),
        client.from("purchase_orders").select("*, suppliers(name)").eq("distributor_id", profile.id).order("created_at", { ascending: false }),
        client.from("warehouses").select("*").eq("owner_id", profile.id),
        client.from("medicines").select("id, brand_name, base_pts").eq("is_active", true),
        client.from("grns").select("*, purchase_orders(po_number)").order("created_at", { ascending: false }),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Purchase & Suppliers</h1><p class="page-sub">Suppliers, Purchase Orders & GRN Stock Verification</p></div></div>
        <div class="card">
          <form id="sup-form" class="form-grid" style="margin-bottom:14px;">
            <div class="field"><label>Supplier Name *</label><input id="su-name" required /></div>
            <div class="field"><label>GSTIN</label><input id="su-gst" /></div>
            <div class="field"><label>Mobile</label><input id="su-mob" /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-outline">Add Supplier</button></div>
          </form>
          <form id="po-form" class="form-grid">
            <div class="field"><label>Supplier *</label><select id="po-sup" required>${(sups || []).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Warehouse *</label><select id="po-wh" required>${(whs || []).map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Medicine *</label><select id="po-med" required>${(meds || []).map((m) => `<option value="${m.id}">${esc(m.brand_name)}</option>`).join("")}</select></div>
            <div class="field"><label>Qty *</label><input id="po-qty" type="number" min="1" required /></div>
            <div class="field"><label>Unit Cost *</label><input id="po-cost" type="number" step="0.01" min="0.01" required /></div>
            <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Create PO & GRN</button></div>
          </form>
        </div>
        ${renderTable(["GRN #", "PO #", "Status", "Action"], (grns || []).map((g) => `<tr><td><strong>${esc(g.grn_number)}</strong></td><td>${esc(g.purchase_orders?.po_number || "-")}</td><td>${statusBadge(g.status)}</td><td>${g.status === "Draft" ? `<button class="btn btn-success btn-sm" data-post-grn="${g.id}">Verify & Post GRN</button>` : "Posted to Stock & AP"}</td></tr>`))}
      `;
      document.getElementById("sup-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("suppliers").insert({ distributor_id: profile.id, name: document.getElementById("su-name").value.trim(), gstin: document.getElementById("su-gst").value.trim(), mobile: document.getElementById("su-mob").value.trim() });
        reload();
      };
      document.getElementById("po-form").onsubmit = async (e) => {
        e.preventDefault();
        const qty = Number(document.getElementById("po-qty").value);
        const cost = Number(document.getElementById("po-cost").value);
        const whId = document.getElementById("po-wh").value;
        const medId = document.getElementById("po-med").value;
        const poNo = `PO-${Date.now().toString().slice(-6)}`;
        const { data: po } = await client.from("purchase_orders").insert({ po_number: poNo, distributor_id: profile.id, supplier_id: document.getElementById("po-sup").value, warehouse_id: whId, status: "Ordered", total_amount: qty * cost, created_by: profile.id }).select().single();
        await client.from("purchase_order_items").insert({ po_id: po.id, medicine_id: medId, qty_ordered: qty, unit_cost: cost });
        const { data: grn } = await client.from("grns").insert({ grn_number: `GRN-${Date.now().toString().slice(-6)}`, po_id: po.id, warehouse_id: whId, status: "Draft" }).select().single();
        await client.from("grn_items").insert({ grn_id: grn.id, medicine_id: medId, batch_number: `B-${Date.now().toString().slice(-5)}`, mfg_date: new Date().toISOString().slice(0, 10), expiry_date: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10), qty_received: qty, unit_cost: cost });
        reload();
      };
      main.querySelectorAll("[data-post-grn]").forEach((b) => {
        b.onclick = async () => {
          const { error } = await client.rpc("post_grn_and_stock", { p_grn_id: b.getAttribute("data-post-grn"), p_actor_id: profile.id });
          if (error) alert(error.message); else reload();
        };
      });
      return;
    }

    // 10. SALES RETURNS (Quarantine + Inspect RPC)
    if (mod === "sales_returns") {
      const [{ data: rets }, { data: orders }, { data: batches }] = await Promise.all([
        client.from("sales_returns").select("*, b2b_customers(business_name)").eq("distributor_id", profile.id).order("created_at", { ascending: false }),
        client.from("sales_orders").select("id, order_number, customer_id").eq("distributor_id", profile.id).in("status", ["Approved", "Dispatched", "Delivered"]),
        client.from("inventory_batches").select("id, batch_number, medicine_id, medicines(brand_name)"),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Sales Returns & Quarantine Inspection</h1><p class="page-sub">Returns enter Quarantine until authorized disposition (Restockable / Damaged / Rejected)</p></div></div>
        <form id="ret-form" class="card form-grid">
          <div class="field"><label>Order *</label><select id="r-ord" required>${(orders || []).map((o) => `<option value="${o.id}:${o.customer_id}">${esc(o.order_number)}</option>`).join("")}</select></div>
          <div class="field"><label>Batch *</label><select id="r-bat" required>${(batches || []).map((b) => `<option value="${b.id}:${b.medicine_id}">${esc(b.medicines?.brand_name)} (${esc(b.batch_number)})</option>`).join("")}</select></div>
          <div class="field"><label>Qty *</label><input id="r-qty" type="number" min="1" required /></div>
          <div class="field"><label>Credit Amount (₹) *</label><input id="r-amt" type="number" step="0.01" min="0" required /></div>
          <div class="field"><label>Reason *</label><input id="r-rsn" required /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Log Return to Quarantine</button></div>
        </form>
        ${renderTable(["Return #", "Customer", "Reason", "Credit", "Status", "Disposition"], (rets || []).map((r) => `<tr><td><strong>${esc(r.return_number)}</strong></td><td>${esc(r.b2b_customers?.business_name)}</td><td>${esc(r.reason)}</td><td>${fmtInr(r.total_credit_amount)}</td><td>${statusBadge(r.status)}</td><td>${r.status === "Quarantined" ? `<button class="btn btn-success btn-sm" data-ins="Restockable:${r.id}">Restockable</button> <button class="btn btn-danger btn-sm" data-ins="Damaged:${r.id}">Damaged</button>` : esc(r.status)}</td></tr>`))}
      `;
      document.getElementById("ret-form").onsubmit = async (e) => {
        e.preventDefault();
        const [orderId, custId] = document.getElementById("r-ord").value.split(":");
        const [batchId, medId] = document.getElementById("r-bat").value.split(":");
        const qty = Number(document.getElementById("r-qty").value);
        const amt = Number(document.getElementById("r-amt").value);
        const { data: ret } = await client.from("sales_returns").insert({ return_number: `RET-${Date.now().toString().slice(-6)}`, order_id: orderId, distributor_id: profile.id, customer_id: custId, reason: document.getElementById("r-rsn").value.trim(), total_credit_amount: amt, status: "Quarantined" }).select().single();
        await client.from("sales_return_items").insert({ return_id: ret.id, medicine_id: medId, batch_id: batchId, qty, unit_price: amt / qty });
        const { data: bRow } = await client.from("inventory_batches").select("qty_quarantined").eq("id", batchId).single();
        await client.from("inventory_batches").update({ qty_quarantined: (bRow?.qty_quarantined || 0) + qty }).eq("id", batchId);
        reload();
      };
      main.querySelectorAll("[data-ins]").forEach((b) => {
        b.onclick = async () => {
          const [disp, id] = b.getAttribute("data-ins").split(":");
          const { error } = await client.rpc("inspect_sales_return", { p_return_id: id, p_disposition: disp, p_actor_id: profile.id });
          if (error) alert(error.message); else reload();
        };
      });
      return;
    }

    // 11. DELIVERY & DISPATCH
    if (mod === "dispatch") {
      const [{ data: orders }, { data: challans }] = await Promise.all([
        client.from("sales_orders").select("*, b2b_customers(business_name)").eq("distributor_id", profile.id).in("status", ["Approved", "Dispatched", "Delivered"]).order("created_at", { ascending: false }),
        client.from("delivery_challans").select("*").order("dispatched_at", { ascending: false }),
      ]);
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Delivery & Dispatch</h1><p class="page-sub">Generate Delivery Challans, Deduct Stock & Record POD</p></div></div>
        ${renderTable(["Order #", "Invoice #", "Customer", "Total", "Status", "Actions"], (orders || []).map((o) => `<tr><td><strong>${esc(o.order_number)}</strong></td><td>${esc(o.invoice_number || "-")}</td><td>${esc(o.b2b_customers?.business_name)}</td><td>${fmtInr(o.total_amount)}</td><td>${statusBadge(o.status)}</td><td>${o.status === "Approved" ? `<button class="btn btn-primary btn-sm" data-disp="${o.id}">Dispatch Now</button>` : o.status === "Dispatched" ? `<button class="btn btn-success btn-sm" data-deliv="${o.id}">Mark Delivered (POD)</button>` : "Completed"}</td></tr>`))}
        <h3 style="margin:14px 0 8px;">Delivery Challans</h3>
        ${renderTable(["Challan #", "Transporter", "Vehicle #", "LR #", "Dispatched At", "PDF"], (challans || []).map((c) => `<tr><td><strong>${esc(c.challan_number)}</strong></td><td>${esc(c.transporter_name || "-")}</td><td>${esc(c.vehicle_no || "-")}</td><td>${esc(c.lr_number || "-")}</td><td>${new Date(c.dispatched_at).toLocaleString("en-IN")}</td><td><button class="btn btn-outline btn-sm" data-dc-pdf="${c.id}">Challan PDF</button></td></tr>`))}
      `;
      main.querySelectorAll("[data-disp]").forEach((b) => {
        b.onclick = async () => {
          const t = window.prompt("Transporter Name:", "BlueDart Pharma") || "Self";
          const v = window.prompt("Vehicle No:", "MH12AB1234") || "-";
          const lr = window.prompt("LR / Waybill No:", "LR-001") || "-";
          const { error } = await client.rpc("dispatch_sales_order", { p_order_id: b.getAttribute("data-disp"), p_transporter: t, p_vehicle_no: v, p_lr_number: lr, p_actor_id: profile.id });
          if (error) alert(error.message); else reload();
        };
      });
      main.querySelectorAll("[data-deliv]").forEach((b) => {
        b.onclick = async () => {
          await client.from("sales_orders").update({ status: "Delivered" }).eq("id", b.getAttribute("data-deliv"));
          reload();
        };
      });
      main.querySelectorAll("[data-dc-pdf]").forEach((b) => {
        b.onclick = () => {
          const c = (challans || []).find((x) => x.id === b.getAttribute("data-dc-pdf"));
          if (c) downloadTemplateDocPdf("delivery_challan", c.challan_number, "Delivery Challan", [["Challan #", c.challan_number], ["Transporter", c.transporter_name], ["Vehicle #", c.vehicle_no], ["LR #", c.lr_number]]);
        };
      });
      return;
    }

    // 12. COLLECTIONS & RECEIVABLES
    if (mod === "collections") {
      const [{ data: cols }, { data: custs }] = await Promise.all([
        client.from("collections").select("*, b2b_customers(business_name)").eq("distributor_id", profile.id).order("collected_at", { ascending: false }),
        client.from("b2b_customers").select("*").eq("distributor_id", profile.id).eq("status", "approved"),
      ]);
      const pmOpts = (lookups.payment_method || []).map((l) => `<option>${esc(l.label)}</option>`).join("") || `<option>NEFT / RTGS</option><option>UPI</option><option>Cash</option>`;
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Collections & Receivables</h1><p class="page-sub">Verify Salesperson Collections & Reconcile Customer Balances</p></div></div>
        <form id="col-form" class="card form-grid">
          <div class="field"><label>Customer *</label><select id="c-cust" required>${(custs || []).map((c) => `<option value="${c.id}">${esc(c.business_name)} (Due: ${fmtInr(c.outstanding_balance)})</option>`).join("")}</select></div>
          <div class="field"><label>Amount (₹) *</label><input id="c-amt" type="number" step="0.01" min="1" required /></div>
          <div class="field"><label>Payment Method</label><select id="c-pm">${pmOpts}</select></div>
          <div class="field"><label>Reference #</label><input id="c-ref" /></div>
          <div class="field" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary">Record Collection</button></div>
        </form>
        ${renderTable(["Receipt #", "Customer", "Amount", "Method", "Ref #", "Status", "Action"], (cols || []).map((c) => `<tr><td><strong>${esc(c.receipt_number)}</strong></td><td>${esc(c.b2b_customers?.business_name)}</td><td>${fmtInr(c.amount)}</td><td>${esc(c.payment_method)}</td><td>${esc(c.reference_no || "-")}</td><td>${statusBadge(c.status)}</td><td>${c.status === "Pending Verification" ? `<button class="btn btn-success btn-sm" data-ver="Verified:${c.id}">Verify</button> <button class="btn btn-danger btn-sm" data-ver="Rejected:${c.id}">Reject</button>` : "-"}</td></tr>`))}
      `;
      document.getElementById("col-form").onsubmit = async (e) => {
        e.preventDefault();
        await client.from("collections").insert({
          receipt_number: `RCP-${Date.now().toString().slice(-6)}`,
          distributor_id: profile.id,
          salesperson_id: profile.id,
          customer_id: document.getElementById("c-cust").value,
          amount: Number(document.getElementById("c-amt").value),
          payment_method: document.getElementById("c-pm").value,
          reference_no: document.getElementById("c-ref").value.trim(),
          status: "Pending Verification",
        });
        reload();
      };
      main.querySelectorAll("[data-ver]").forEach((b) => {
        b.onclick = async () => {
          const [st, id] = b.getAttribute("data-ver").split(":");
          const { error } = await client.rpc("verify_collection", { p_collection_id: id, p_status: st, p_actor_id: profile.id });
          if (error) alert(error.message); else reload();
        };
      });
      return;
    }

    // 13. TERRITORY P&L
    if (mod === "territory_pnl") {
      const { data: jes } = await client.from("journal_entries").select("*").eq("distributor_id", profile.id).order("created_at", { ascending: false });
      main.innerHTML = `
        <div class="page-head"><div><h1 class="page-title">Territory P&L & Ledger</h1><p class="page-sub">Double-Entry Accounting Scoped to Your Distributorship</p></div></div>
        ${renderTable(["Entry #", "Date", "Reference", "Narration", "Debit", "Credit", "Status"], (jes || []).map((j) => `<tr><td><strong>${esc(j.entry_number)}</strong></td><td>${esc(j.entry_date)}</td><td>${esc(j.reference_type)}</td><td>${esc(j.narration)}</td><td>${fmtInr(j.total_debit)}</td><td>${fmtInr(j.total_credit)}</td><td>${j.is_reversed ? "Reversed" : "Posted"}</td></tr>`))}
      `;
      return;
    }

    // 14. DOCUMENTS & COMPLIANCE (Encrypted Distributor KYC Submission + PDF)
    if (mod === "documents") {
      const { data: kyc } = await client.from("kyc_submissions").select("*").eq("user_id", profile.id).maybeSingle();
      main.innerHTML = `
        <div class="page-head">
          <div><h1 class="page-title">Distributor KYC & Compliance</h1><p class="page-sub">AES-256-GCM Encrypted Bank Storage • Form 20B/21B Drug Licence</p></div>
          ${kyc ? `<button id="dl-kyc-pdf" class="btn btn-outline btn-sm">Download KYC Summary PDF</button>` : ""}
        </div>
        <div id="kyc-msg" class="alert hidden"></div>
        <form id="dkyc-form" class="card">
          <div class="form-grid">
            <div class="field"><label>Business Name *</label><input id="k-biz" required value="${esc(kyc?.business_name || "")}" /></div>
            <div class="field"><label>PAN Number *</label><input id="k-pan" required value="${esc(kyc?.pan_number || "")}" /></div>
            <div class="field"><label>GSTIN</label><input id="k-gst" value="${esc(kyc?.gstin || "")}" /></div>
            <div class="field"><label>Form 20B Licence *</label><input id="k-20b" required value="${esc(kyc?.drug_licence_20b || "")}" /></div>
            <div class="field"><label>Form 21B Licence *</label><input id="k-21b" required value="${esc(kyc?.drug_licence_21b || "")}" /></div>
            <div class="field"><label>Licence Expiry *</label><input id="k-exp" type="date" required value="${esc(kyc?.drug_licence_expiry || "")}" /></div>
            <div class="field"><label>Bank Name *</label><input id="k-bank" required value="${esc(kyc?.bank_name || "")}" /></div>
            <div class="field"><label>IFSC Code *</label><input id="k-ifsc" required value="${esc(kyc?.bank_ifsc || "")}" /></div>
            <div class="field"><label>Bank Account # (Encrypted Server-Side) *</label><input id="k-acct" type="password" required placeholder="${kyc?.bank_account_masked || "Enter account number"}" /></div>
          </div>
          <button type="submit" class="btn btn-primary" style="margin-top:14px;">Submit Distributor KYC for Approval</button>
        </form>
      `;
      if (kyc && document.getElementById("dl-kyc-pdf")) {
        document.getElementById("dl-kyc-pdf").onclick = () => downloadTemplateDocPdf("kyc_summary", "distributor_kyc_summary", "Distributor KYC Summary", [
          ["Name", profile.full_name], ["Business", kyc.business_name], ["PAN", kyc.pan_number], ["GSTIN", kyc.gstin], ["Form 20B", kyc.drug_licence_20b], ["Form 21B", kyc.drug_licence_21b], ["Bank (Masked)", kyc.bank_account_masked], ["Status", kyc.status],
        ]);
      }
      document.getElementById("dkyc-form").onsubmit = async (e) => {
        e.preventDefault();
        const { data: { session } } = await client.auth.getSession();
        const res = await fetch("/api/kyc", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({
            business_name: document.getElementById("k-biz").value.trim(),
            pan_number: document.getElementById("k-pan").value.trim(),
            gstin: document.getElementById("k-gst").value.trim(),
            drug_licence_20b: document.getElementById("k-20b").value.trim(),
            drug_licence_21b: document.getElementById("k-21b").value.trim(),
            drug_licence_expiry: document.getElementById("k-exp").value,
            bank_name: document.getElementById("k-bank").value.trim(),
            bank_ifsc: document.getElementById("k-ifsc").value.trim(),
            bank_account_number: document.getElementById("k-acct").value.trim(),
          }),
        });
        const out = await res.json();
        const msgEl = document.getElementById("kyc-msg");
        if (!res.ok) { msgEl.className = "alert alert-error"; msgEl.textContent = out.error; }
        else { msgEl.className = "alert alert-success"; msgEl.textContent = `KYC submitted! Masked Bank: ${out.bank_account_masked}`; setTimeout(reload, 1000); }
      };
    }
  }

  window.PharmaApp.mountPortalShell("distributor", renderDistributorModule);
})();