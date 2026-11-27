"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable } from "@/components/EnterpriseUi";

export default function DistributorApprovalsPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("sales_orders")
      .select("id, order_number, status, total_amount, created_at")
      .in("status", ["Submitted", "Draft"])
      .order("created_at", { ascending: false });
    setOrders(data || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function approveFefo(orderId: string) {
    setMsg(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase.rpc("approve_sales_order_fefo", {
      p_order_id: orderId,
      p_actor_id: user.id,
    });
    if (error) {
      setMsg(`RPC Error: ${error.message}`);
    } else {
      setMsg(`Approved! Invoice: ${data?.invoice_number}`);
      load();
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Order Approval (Atomic FEFO)" subtitle="Allocates non-expired stock by earliest expiry, generates invoice & posts balanced journal" />
      {msg && <div className="rounded-md border border-[#E6EBF0] bg-white p-3 text-xs font-medium text-[#172B3A]">{msg}</div>}
      <DataTable
        headers={["Order #", "Status", "Total (₹)", "Action"]}
        rows={orders.map((o) => [
          o.order_number,
          o.status,
          o.total_amount,
          <button key={o.id} onClick={() => approveFefo(o.id)} className="rounded bg-[#079B83] px-2.5 py-1 text-xs font-semibold text-white">
            Approve FEFO
          </button>,
        ])}
      />
    </div>
  );
}
