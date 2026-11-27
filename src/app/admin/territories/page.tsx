"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader, DataTable } from "@/components/EnterpriseUi";

export default function AdminTerritoriesPage() {
  const [states, setStates] = useState<any[]>([]);
  const [territories, setTerritories] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from("indian_states_uts").select("*").order("name"),
      supabase.from("territories").select("*").order("name"),
    ]).then(([sRes, tRes]) => {
      setStates(sRes.data || []);
      setTerritories(tRes.data || []);
    });
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pan-India Territories (36 States & UTs)"
        subtitle="All 28 States & 8 Union Territories seeded for multi-distributor territory mapping"
      />
      <DataTable
        headers={["Code", "State / UT Name", "Type", "Zone"]}
        rows={states.map((s) => [s.code, s.name, s.type, s.zone])}
      />
      {territories.length > 0 && (
        <DataTable
          headers={["Territory Code", "Name", "Active"]}
          rows={territories.map((t) => [t.code, t.name, t.is_active ? "Yes" : "No"])}
        />
      )}
    </div>
  );
}
