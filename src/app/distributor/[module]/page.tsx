"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable, ExportBar } from "@/components/EnterpriseUi";

const DIST_MODULES: Record<string, { title: string; table: string; headers: string[]; cols: string[] }> = {
  analytics: { title: "Territory Analytics & Reports", table: "sales_orders", headers: ["Order #", "Status", "Total (₹)"], cols: ["order_number", "status", "total_amount"] },
  "place-order": { title: "Place Direct Field Order", table: "sales_orders", headers: ["Order #", "Direct Sale", "Status", "Total (₹)"], cols: ["order_number", "is_distributor_direct_sale", "status", "total_amount"] },
  team: { title: "Sales Team Management", table: "profiles", headers: ["Name", "Email", "Mobile", "KYC Status"], cols: ["full_name", "email", "mobile", "kyc_status"] },
  markups: { title: "Price Markups & Margins", table: "distributor_price_markups", headers: ["Medicine ID", "Markup %", "Selling Price (₹)"], cols: ["medicine_id", "markup_percent", "selling_price"] },
  stock: { title: "Territory Stock (FEFO)", table: "inventory_batches", headers: ["Batch #", "Expiry", "On Hand", "Reserved"], cols: ["batch_number", "expiry_date", "qty_on_hand", "qty_reserved"] },
  customers: { title: "B2B Customers", table: "b2b_customers", headers: ["Business", "Category", "Mobile", "Status", "Outstanding (₹)"], cols: ["business_name", "category", "mobile", "status", "outstanding_balance"] },
  procurement: { title: "Purchase & Suppliers", table: "purchase_orders", headers: ["PO #", "Status", "Total (₹)"], cols: ["po_number", "status", "total_amount"] },
  returns: { title: "Sales Returns & Quarantine", table: "sales_returns", headers: ["Return #", "Reason", "Status", "Credit (₹)"], cols: ["return_number", "reason", "status", "total_credit_amount"] },
  dispatch: { title: "Delivery & Dispatch", table: "delivery_challans", headers: ["Challan #", "Transporter", "Vehicle #", "Dispatched"], cols: ["challan_number", "transporter_name", "vehicle_no", "dispatched_at"] },
  collections: { title: "Collections & Receivables", table: "collections", headers: ["Receipt #", "Amount (₹)", "Method", "Status"], cols: ["receipt_number", "amount", "payment_method", "status"] },
  pnl: { title: "Territory P&L", table: "journal_entries", headers: ["Entry #", "Date", "Narration", "Debit (₹)", "Credit (₹)"], cols: ["entry_number", "entry_date", "narration", "total_debit", "total_credit"] },
  compliance: { title: "Documents & Compliance (KYC)", table: "kyc_submissions", headers: ["Business", "PAN", "GSTIN", "Status"], cols: ["business_name", "pan_number", "gstin", "status"] },
};

export default function DistributorDynamicModulePage() {
  const params = useParams<{ module: string }>();
  const mod = DIST_MODULES[params.module] || {
    title: params.module,
    table: "sales_orders",
    headers: ["Order #", "Status"],
    cols: ["order_number", "status"],
  };
  const [rows, setRows] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    supabase.from(mod.table).select("*").limit(50).then(({ data }) => setRows(data || []));
  }, [mod.table]);

  const tableRows = rows.map((r) => mod.cols.map((c) => String(r[c] ?? "-")));

  return (
    <div>
      <PageHeader
        title={mod.title}
        subtitle="Distributor Portal Module"
        actions={<ExportBar filename={`distributor_${params.module}`} title={mod.title} headers={mod.headers} rows={tableRows} />}
      />
      <DataTable headers={mod.headers} rows={tableRows} />
    </div>
  );
}
