"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/types";

export function TransientGreetingBanner({ profile }: { profile: UserProfile }) {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [eventMsg, setEventMsg] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const today = new Date().toISOString().slice(0, 10);
    supabase
      .from("event_calendar")
      .select("title, greeting_message")
      .eq("event_date", today)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setEventMsg(`${data.title}: ${data.greeting_message}`);
      });

    const fadeTimer = setTimeout(() => setFading(true), 8000);
    const hideTimer = setTimeout(() => setVisible(false), 9000);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  const hour = new Date().getHours();
  const timeGreeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const isBirthday =
    profile.date_of_birth &&
    profile.date_of_birth.slice(5, 10) === new Date().toISOString().slice(5, 10);

  return (
    <div
      className={`mb-4 flex items-center justify-between rounded-lg border border-[#E6EBF0] bg-white px-4 py-3 shadow-xs transition-opacity duration-700 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#079B83]/10 text-[#079B83]">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="text-sm">
          <span className="font-semibold text-[#172B3A]">
            {timeGreeting}, {profile.full_name}!
          </span>
          {isBirthday && (
            <span className="ml-2 rounded bg-[#D99725]/15 px-2 py-0.5 text-xs font-medium text-[#D99725]">
              Happy Birthday!
            </span>
          )}
          {eventMsg && (
            <span className="ml-2 text-[#69798B]">• {eventMsg}</span>
          )}
        </div>
      </div>
      <button
        onClick={() => setVisible(false)}
        className="rounded p-1 text-[#69798B] hover:bg-[#F6F8FA] hover:text-[#172B3A]"
        aria-label="Dismiss greeting"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
