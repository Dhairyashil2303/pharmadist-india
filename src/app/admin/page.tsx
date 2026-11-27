"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { KpiCard, PageHeader, DataTable, ExportBar } from "@/components/EnterpriseUi";

export default function AdminDashboardPage() {
  const [stats, setStats] = useState({
    distributors: 0,
    salespersons: 0,
    customers: 0,
    orders: 0,
    revenue: 0,
    pendingKyc: 0,
  });
  const [recentOrders, setRecentOrders] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    async function load() {
      const [
        { count: distCount },
        { count: spCount },
        { count: custCount },
        { data: orders },
        { count: kycCount },
      ] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "distributor"),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "salesperson"),
        supabase.from("b2b_customers").select("*", { count: "exact", head: true }),
        supabase.from("sales_orders").select("order_number, invoice_number, status, total_amount, created_at").order("created_at", { ascending: false }).limit(10),
        supabase.from("kyc_submissions").select("*", { count: "exact", head: true }).eq("status", "Pending Verification"),
      ]);

      const totalRev = (orders || []).reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
      setStats({
        distributors: distCount || 0,
        salespersons: spCount || 0,
        customers: custCount || 0,
        orders: (orders || []).length,
        revenue: totalRev,
        pendingKyc: kycCount || 0,
      });
      setRecentOrders(orders || []);
    }
    load();
  }, []);

  const headers = ["Order #", "Invoice #", "Status", "Total (INR)", "Date"];
  const exportRows = recentOrders.map((o) => [
    o.order_number,
    o.invoice_number || "Pending",
    o.status,
    Number(o.total_amount || 0).toFixed(2),
    new Date(o.created_at).toLocaleDateString("en-IN"),
  ]);

  return (
    <div>
      <PageHeader
        title="HQ Executive Dashboard"
        subtitle="Deterministic Pan-India B2B Distribution & BI Overview (Zero Dummy Data)"
        actions={<ExportBar filename="hq_dashboard_orders" title="HQ Recent Orders" headers={headers} rows={exportRows} />}
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <KpiCard label="Distributors" value={stats.distributors} />
        <KpiCard label="Salespersons" value={stats.salespersons} />
        <KpiCard label="B2B Customers" value={stats.customers} />
        <KpiCard label="Total Orders" value={stats.orders} />
        <KpiCard label="Gross Revenue" value={`₹${stats.revenue.toLocaleString("en-IN")}`} />
        <KpiCard label="Pending KYC" value={stats.pendingKyc} />
      </div>

      <DataTable
        headers={headers}
        rows={exportRows}
        emptyMessage="No sales orders yet. All KPIs start at 0 until real B2B orders are placed."
      />
    </div>
  );
}
