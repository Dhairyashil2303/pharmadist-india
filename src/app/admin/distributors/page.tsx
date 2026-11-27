"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable } from "@/components/EnterpriseUi";

export default function AdminDistributorsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, email, mobile, kyc_status, is_active, created_at")
      .eq("role", "distributor")
      .order("created_at", { ascending: false });
    setRows(data || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleApproveKyc(userId: string, status: "Approved" | "Rejected") {
    const supabase = createClient();
    await supabase.from("profiles").update({ kyc_status: status }).eq("id", userId);
    await supabase.from("kyc_submissions").update({ status, reviewed_at: new Date().toISOString() }).eq("user_id", userId);
    load();
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const supabase = createClient();
    const tempPassword = `Pharma@${Math.floor(1000 + Math.random() * 9000)}`;
    const { data, error } = await supabase.rpc("provision_invited_user", {
      p_email: email.trim(),
      p_mobile: mobile.trim(),
      p_full_name: fullName.trim(),
      p_role: "distributor",
      p_temp_password: tempPassword,
    });
    if (error) {
      setMsg(error.message);
    } else {
      setMsg(`Distributor added! Login: ${data.email} | Temp Password: ${data.temp_password}`);
      setEmail("");
      setFullName("");
      setMobile("");
      load();
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Distributors & KYC" subtitle="Hierarchical Distributor Onboarding & Compliance Approval" />

      <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 rounded-lg border border-[#E6EBF0] bg-white p-4 sm:grid-cols-4">
        <input
          type="text"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Distributor Name"
          className="rounded-md border border-[#E6EBF0] px-3 py-2 text-xs"
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Distributor Email"
          className="rounded-md border border-[#E6EBF0] px-3 py-2 text-xs"
        />
        <input
          type="text"
          value={mobile}
          onChange={(e) => setMobile(e.target.value)}
          placeholder="10-digit Mobile"
          className="rounded-md border border-[#E6EBF0] px-3 py-2 text-xs"
        />
        <button type="submit" className="rounded-md bg-[#079B83] px-4 py-2 text-xs font-semibold text-white">
          Add & Provision Distributor
        </button>
        {msg && <div className="col-span-full text-xs font-medium text-[#079B83]">{msg}</div>}
      </form>

      <DataTable
        headers={["Name", "Email", "Mobile", "KYC Status", "Actions"]}
        rows={rows.map((r) => [
          r.full_name,
          r.email,
          r.mobile || "-",
          r.kyc_status,
          <div key={r.id} className="flex gap-2">
            <button onClick={() => handleApproveKyc(r.id, "Approved")} className="text-xs font-semibold text-[#159B65] hover:underline">
              Approve
            </button>
            <button onClick={() => handleApproveKyc(r.id, "Rejected")} className="text-xs font-semibold text-[#D94B53] hover:underline">
              Reject
            </button>
          </div>,
        ])}
      />
    </div>
  );
}
