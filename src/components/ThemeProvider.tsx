"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { UiThemeConfig } from "@/lib/types";

const defaultTheme: UiThemeConfig = {
  id: "default",
  company_name: "PharmaDist India",
  tagline: "Enterprise B2B Pharmaceutical Distribution & BI",
  logo_url: null,
  favicon_url: null,
  primary_color: "#079B83",
  secondary_color: "#2785CE",
  canvas_bg: "#F6F8FA",
  card_bg: "#FFFFFF",
  sidebar_bg: "#FFFFFF",
  text_primary: "#172B3A",
  text_secondary: "#69798B",
  border_color: "#E6EBF0",
  login_notice_text:
    "Authorized B2B Pharmaceutical Distribution Portal. Strictly for licensed Distributors, Salespersons & Head Office.",
};

const ThemeContext = createContext<UiThemeConfig>(defaultTheme);

export function useUiTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<UiThemeConfig>(defaultTheme);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("ui_theme_config")
      .select("*")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setTheme(data as UiThemeConfig);
          const root = document.documentElement;
          root.style.setProperty("--primary-color", data.primary_color);
          root.style.setProperty("--secondary-color", data.secondary_color);
          root.style.setProperty("--canvas-bg", data.canvas_bg);
          root.style.setProperty("--card-bg", data.card_bg);
          root.style.setProperty("--sidebar-bg", data.sidebar_bg);
          root.style.setProperty("--text-primary", data.text_primary);
          root.style.setProperty("--text-secondary", data.text_secondary);
          root.style.setProperty("--border-color", data.border_color);
        }
      });
  }, []);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
