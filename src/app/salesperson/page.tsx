"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { KpiCard, PageHeader, DataTable } from "@/components/EnterpriseUi";

export default function SalespersonDashboardPage() {
  const [stats, setStats] = useState({ customers: 0, orders: 0, sales: 0, dcr: 0 });
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [{ count: cust }, { data: ord }, { count: dcrCount }] = await Promise.all([
        supabase.from("b2b_customers").select("*", { count: "exact", head: true }).eq("created_by", user.id),
        supabase.from("sales_orders").select("order_number, status, total_amount").eq("salesperson_id", user.id).limit(10),
        supabase.from("daily_call_reports").select("*", { count: "exact", head: true }).eq("salesperson_id", user.id),
      ]);
      const sales = (ord || []).reduce((acc, o) => acc + Number(o.total_amount || 0), 0);
      setStats({ customers: cust || 0, orders: (ord || []).length, sales, dcr: dcrCount || 0 });
      setOrders(ord || []);
    }
    load();
  }, []);

  return (
    <div>
      <PageHeader title="My Field Sales Dashboard" subtitle="Deterministic Field Performance & B2B Order Tracking" />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="My B2B Customers" value={stats.customers} />
        <KpiCard label="My Orders" value={stats.orders} />
        <KpiCard label="Total Order Value" value={`₹${stats.sales.toLocaleString("en-IN")}`} />
        <KpiCard label="DCR Visits Logged" value={stats.dcr} />
      </div>
      <DataTable
        headers={["Order #", "Status", "Total (₹)"]}
        rows={orders.map((o) => [o.order_number, o.status, o.total_amount])}
      />
    </div>
  );
}
