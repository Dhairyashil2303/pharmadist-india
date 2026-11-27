"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable, ExportBar } from "@/components/EnterpriseUi";

const MODULE_META: Record<string, { title: string; table: string; headers: string[]; cols: string[] }> = {
  hierarchy: { title: "Sales Network Hierarchy", table: "profiles", headers: ["Name", "Role", "Email", "KYC Status"], cols: ["full_name", "role", "email", "kyc_status"] },
  stock: { title: "Central Stock Depot (FEFO)", table: "inventory_batches", headers: ["Batch #", "Expiry", "On Hand", "Reserved", "Quarantined"], cols: ["batch_number", "expiry_date", "qty_on_hand", "qty_reserved", "qty_quarantined"] },
  orders: { title: "Orders & Transactions", table: "sales_orders", headers: ["Order #", "Invoice #", "Status", "Total (₹)"], cols: ["order_number", "invoice_number", "status", "total_amount"] },
  customers: { title: "B2B Customer Network", table: "b2b_customers", headers: ["Business Name", "Category", "Mobile", "Status", "Outstanding (₹)"], cols: ["business_name", "category", "mobile", "status", "outstanding_balance"] },
  leaderboards: { title: "Deterministic Leaderboards", table: "sales_orders", headers: ["Order #", "Status", "Total (₹)"], cols: ["order_number", "status", "total_amount"] },
  financials: { title: "Financials & Double-Entry P&L", table: "journal_entries", headers: ["Entry #", "Date", "Narration", "Debit (₹)", "Credit (₹)"], cols: ["entry_number", "entry_date", "narration", "total_debit", "total_credit"] },
  compliance: { title: "Compliance & Document Centre", table: "kyc_submissions", headers: ["Business", "PAN", "GSTIN", "Status"], cols: ["business_name", "pan_number", "gstin", "status"] },
  reports: { title: "Reports & Exports", table: "sales_orders", headers: ["Order #", "Invoice #", "Status", "Total (₹)"], cols: ["order_number", "invoice_number", "status", "total_amount"] },
  notifications: { title: "Notifications & Announcements", table: "announcements", headers: ["Title", "Target Role", "Active"], cols: ["title", "target_role", "is_active"] },
  "audit-logs": { title: "Immutable Audit Logs", table: "audit_logs", headers: ["Action", "Entity", "Entity ID", "Timestamp"], cols: ["action", "entity_type", "entity_id", "created_at"] },
};

export default function AdminDynamicModulePage() {
  const params = useParams<{ module: string }>();
  const mod = MODULE_META[params.module] || {
    title: params.module,
    table: "audit_logs",
    headers: ["Action", "Entity", "Timestamp"],
    cols: ["action", "entity_type", "created_at"],
  };
  const [rows, setRows] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    supabase.from(mod.table).select("*").limit(50).then(({ data }) => {
      setRows(data || []);
    });
  }, [mod.table]);

  const tableRows = rows.map((r) => mod.cols.map((c) => String(r[c] ?? "-")));

  return (
    <div>
      <PageHeader
        title={mod.title}
        subtitle="Live PostgreSQL-backed module"
        actions={<ExportBar filename={`admin_${params.module}`} title={mod.title} headers={mod.headers} rows={tableRows} />}
      />
      <DataTable headers={mod.headers} rows={tableRows} />
    </div>
  );
}
