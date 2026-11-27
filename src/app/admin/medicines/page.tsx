"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable, ExportBar } from "@/components/EnterpriseUi";

export default function AdminMedicinesPage() {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [form, setForm] = useState({
    sku_code: "",
    brand_name: "",
    generic_name: "",
    manufacturer: "",
    composition: "",
    strength: "",
    dosage_form: "Tablet",
    pack_size: "10x10",
    hsn_code: "3004",
    gst_slab: "12",
    mrp: "",
    base_pts: "",
    dpco_ceiling_price: "",
  });

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("medicines").select("*").order("created_at", { ascending: false });
    setMedicines(data || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    await supabase.from("medicines").insert({
      ...form,
      gst_slab: Number(form.gst_slab),
      mrp: Number(form.mrp),
      base_pts: Number(form.base_pts),
      dpco_ceiling_price: form.dpco_ceiling_price ? Number(form.dpco_ceiling_price) : null,
    });
    setForm({ ...form, sku_code: "", brand_name: "", generic_name: "", mrp: "", base_pts: "" });
    load();
  }

  const headers = ["SKU", "Brand", "Generic", "Form", "GST %", "MRP (₹)", "Base PTS (₹)", "DPCO Ceiling"];
  const rows = medicines.map((m) => [
    m.sku_code,
    m.brand_name,
    m.generic_name,
    m.dosage_form,
    `${m.gst_slab}%`,
    m.mrp,
    m.base_pts,
    m.dpco_ceiling_price || "N/A",
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medicine Master Catalogue"
        subtitle="DPCO Ceiling & MRP/PTS Pricing Governance"
        actions={<ExportBar filename="medicine_master" title="Medicine Master Catalogue" headers={headers} rows={rows} />}
      />

      <form onSubmit={handleAdd} className="grid grid-cols-2 gap-3 rounded-lg border border-[#E6EBF0] bg-white p-4 sm:grid-cols-4">
        <input required placeholder="SKU Code" value={form.sku_code} onChange={(e) => setForm({ ...form, sku_code: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required placeholder="Brand Name" value={form.brand_name} onChange={(e) => setForm({ ...form, brand_name: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required placeholder="Generic Name" value={form.generic_name} onChange={(e) => setForm({ ...form, generic_name: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required placeholder="Manufacturer" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required placeholder="Composition" value={form.composition} onChange={(e) => setForm({ ...form, composition: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required placeholder="Strength (e.g. 500mg)" value={form.strength} onChange={(e) => setForm({ ...form, strength: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required type="number" step="0.01" placeholder="MRP (₹)" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <input required type="number" step="0.01" placeholder="Base PTS (₹)" value={form.base_pts} onChange={(e) => setForm({ ...form, base_pts: e.target.value })} className="rounded border border-[#E6EBF0] px-2.5 py-1.5 text-xs" />
        <button type="submit" className="col-span-full rounded-md bg-[#079B83] py-2 text-xs font-semibold text-white sm:col-span-1">
          Add Medicine
        </button>
      </form>

      <DataTable headers={headers} rows={rows} />
    </div>
  );
}
