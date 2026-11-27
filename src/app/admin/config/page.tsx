"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/EnterpriseUi";

export default function AdminConfigPage() {
  const [config, setConfig] = useState<any>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.from("ui_theme_config").select("*").limit(1).single().then(({ data }) => {
      if (data) setConfig(data);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    const supabase = createClient();
    await supabase.from("ui_theme_config").update({
      company_name: config.company_name,
      tagline: config.tagline,
      primary_color: config.primary_color,
      secondary_color: config.secondary_color,
      login_notice_text: config.login_notice_text,
    }).eq("id", config.id);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  if (!config) return <div className="text-xs text-[#69798B]">Loading configuration...</div>;

  return (
    <div className="space-y-6">
      <PageHeader title="System & UI Configuration" subtitle="Database-Driven Branding & Theme Variables" />
      <form onSubmit={handleSave} className="max-w-xl space-y-4 rounded-lg border border-[#E6EBF0] bg-white p-6">
        <div>
          <label className="mb-1 block text-xs font-semibold">Company Name</label>
          <input value={config.company_name} onChange={(e) => setConfig({ ...config, company_name: e.target.value })} className="w-full rounded border border-[#E6EBF0] px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Tagline</label>
          <input value={config.tagline} onChange={(e) => setConfig({ ...config, tagline: e.target.value })} className="w-full rounded border border-[#E6EBF0] px-3 py-2 text-xs" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Primary Color</label>
            <input type="color" value={config.primary_color} onChange={(e) => setConfig({ ...config, primary_color: e.target.value })} className="h-9 w-full rounded border border-[#E6EBF0]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Secondary Color</label>
            <input type="color" value={config.secondary_color} onChange={(e) => setConfig({ ...config, secondary_color: e.target.value })} className="h-9 w-full rounded border border-[#E6EBF0]" />
          </div>
        </div>
        <button type="submit" className="rounded-md bg-[#079B83] px-4 py-2 text-xs font-semibold text-white">
          Save Live Theme Config
        </button>
        {saved && <span className="ml-3 text-xs font-medium text-[#159B65]">Saved to database!</span>}
      </form>
    </div>
  );
}
