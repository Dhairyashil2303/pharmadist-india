"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable, ExportBar } from "@/components/EnterpriseUi";

const SP_MODULES: Record<string, { title: string; table: string; headers: string[]; cols: string[] }> = {
  customers: { title: "B2B Customer Directory", table: "b2b_customers", headers: ["Business", "Category", "Mobile", "Status"], cols: ["business_name", "category", "mobile", "status"] },
  "register-customer": { title: "Register B2B Customer & KYC", table: "b2b_customers", headers: ["Business", "Drug Licence", "Expiry", "Status"], cols: ["business_name", "drug_licence_no", "drug_licence_expiry", "status"] },
  "place-order": { title: "Place B2B Order", table: "sales_orders", headers: ["Order #", "Status", "Total (₹)"], cols: ["order_number", "status", "total_amount"] },
  orders: { title: "My Orders", table: "sales_orders", headers: ["Order #", "Invoice #", "Status", "Total (₹)"], cols: ["order_number", "invoice_number", "status", "total_amount"] },
  collections: { title: "Collect Payments", table: "collections", headers: ["Receipt #", "Amount (₹)", "Method", "Status"], cols: ["receipt_number", "amount", "payment_method", "status"] },
  dcr: { title: "Daily Call Report (DCR)", table: "daily_call_reports", headers: ["Date", "Outcome", "Order Value (₹)", "Notes"], cols: ["visit_date", "outcome", "order_value", "notes"] },
  route: { title: "Route & Territory", table: "territories", headers: ["Code", "Territory Name", "Active"], cols: ["code", "name", "is_active"] },
  targets: { title: "Targets & Earnings", table: "sales_targets", headers: ["Month", "Target (₹)", "Achieved (₹)", "Incentive %"], cols: ["period_month", "target_amount", "achieved_amount", "incentive_rate_percent"] },
  performance: { title: "My Performance", table: "sales_orders", headers: ["Order #", "Status", "Total (₹)"], cols: ["order_number", "status", "total_amount"] },
  "leave-expenses": { title: "Leave & Expenses", table: "expense_claims", headers: ["Date", "Category", "Amount (₹)", "Status"], cols: ["expense_date", "category", "amount", "status"] },
  profile: { title: "Profile & KYC Documents", table: "kyc_submissions", headers: ["PAN", "Qualification", "Bank (Masked)", "Status"], cols: ["pan_number", "qualification", "bank_account_masked", "status"] },
};

export default function SalespersonDynamicModulePage() {
  const params = useParams<{ module: string }>();
  const mod = SP_MODULES[params.module] || {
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
        subtitle="Salesperson Portal Module"
        actions={<ExportBar filename={`salesperson_${params.module}`} title={mod.title} headers={mod.headers} rows={tableRows} />}
      />
      <DataTable headers={mod.headers} rows={tableRows} />
    </div>
  );
}
