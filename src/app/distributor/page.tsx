"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { KpiCard, PageHeader, DataTable } from "@/components/EnterpriseUi";

export default function DistributorDashboardPage() {
  const [stats, setStats] = useState({ team: 0, customers: 0, orders: 0, revenue: 0 });
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [{ count: team }, { count: cust }, { data: ord }] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("parent_distributor_id", user.id),
        supabase.from("b2b_customers").select("*", { count: "exact", head: true }).eq("distributor_id", user.id),
        supabase.from("sales_orders").select("order_number, invoice_number, status, total_amount").eq("distributor_id", user.id).limit(10),
      ]);
      const rev = (ord || []).reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
      setStats({ team: team || 0, customers: cust || 0, orders: (ord || []).length, revenue: rev });
      setOrders(ord || []);
    }
    load();
  }, []);

  return (
    <div>
      <PageHeader title="Territory Dashboard" subtitle="Distributor Operations & Deterministic Territory BI" />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="Sales Team" value={stats.team} />
        <KpiCard label="B2B Customers" value={stats.customers} />
        <KpiCard label="Territory Orders" value={stats.orders} />
        <KpiCard label="Territory Revenue" value={`₹${stats.revenue.toLocaleString("en-IN")}`} />
      </div>
      <DataTable
        headers={["Order #", "Invoice #", "Status", "Total (₹)"]}
        rows={orders.map((o) => [o.order_number, o.invoice_number || "Pending", o.status, o.total_amount])}
      />
    </div>
  );
}
