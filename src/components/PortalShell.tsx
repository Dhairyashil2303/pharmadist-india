"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Network,
  MapPin,
  Pill,
  Warehouse,
  ShoppingBag,
  Store,
  Trophy,
  Landmark,
  FileCheck,
  FileSpreadsheet,
  Bell,
  ShieldCheck,
  Settings,
  BarChart3,
  CheckCircle2,
  PlusCircle,
  Users,
  Percent,
  Package,
  Truck,
  RotateCcw,
  Send,
  IndianRupee,
  ClipboardList,
  Target,
  TrendingUp,
  CalendarDays,
  UserCheck,
  UserPlus,
  LogOut,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useUiTheme } from "@/components/ThemeProvider";
import { TransientGreetingBanner } from "@/components/TransientGreetingBanner";
import type { PortalRole, UiNavItem, UserProfile } from "@/lib/types";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  Network,
  MapPin,
  Pill,
  Warehouse,
  ShoppingBag,
  Store,
  Trophy,
  Landmark,
  FileCheck,
  FileSpreadsheet,
  Bell,
  ShieldCheck,
  Settings,
  BarChart3,
  CheckCircle2,
  PlusCircle,
  Users,
  Percent,
  Package,
  Truck,
  RotateCcw,
  Send,
  IndianRupee,
  ClipboardList,
  Target,
  TrendingUp,
  CalendarDays,
  UserCheck,
  UserPlus,
};

export function PortalShell({
  role,
  children,
}: {
  role: PortalRole;
  children: React.ReactNode;
}) {
  const theme = useUiTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [navItems, setNavItems] = useState<UiNavItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }

      const [{ data: prof }, { data: nav }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).single(),
        supabase
          .from("ui_navigation_config")
          .select("*")
          .eq("portal_role", role)
          .eq("is_enabled", true)
          .order("sort_order", { ascending: true }),
      ]);

      if (!prof) {
        router.replace("/login");
        return;
      }
      if (prof.role !== role && !(prof.role === "distributor" && prof.can_act_as_salesperson && role === "salesperson")) {
        router.replace(`/${prof.role}`);
        return;
      }

      setProfile(prof as UserProfile);
      setNavItems((nav as UiNavItem[]) || []);
      setLoading(false);
    }
    load();
  }, [role, router]);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  async function toggleFieldSalesMode() {
    if (!profile) return;
    const nextMode = profile.active_mode === "default" ? "field_sales" : "default";
    const supabase = createClient();
    await supabase.from("profiles").update({ active_mode: nextMode }).eq("id", profile.id);
    router.push(nextMode === "field_sales" ? "/salesperson" : "/distributor");
  }

  if (loading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] text-sm text-[#69798B]">
        Loading {theme.company_name}...
      </div>
    );
  }

  const isKycBlocked = profile.kyc_status !== "Approved" && profile.role !== "admin";

  return (
    <div className="flex min-h-screen bg-[var(--canvas-bg)] text-[var(--text-primary)]">
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--sidebar-bg)]">
        <div className="flex h-16 items-center gap-2.5 border-b border-[var(--border-color)] px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-color)] text-sm font-bold text-white">
            P
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[var(--text-primary)]">
              {theme.company_name}
            </div>
            <div className="truncate text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              {role} Portal
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {navItems.map((item) => {
            const Icon = ICON_MAP[item.icon_name] || LayoutDashboard;
            const active = pathname === item.route_path;
            return (
              <Link
                key={item.id}
                href={item.route_path}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[var(--primary-color)]/10 text-[var(--primary-color)] font-semibold"
                    : "text-[var(--text-secondary)] hover:bg-[#F6F8FA] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.display_label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-color)] p-3">
          {profile.role === "distributor" && profile.can_act_as_salesperson && (
            <button
              onClick={toggleFieldSalesMode}
              className="mb-2 flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-color)] bg-[#F6F8FA] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[#E6EBF0]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Switch to {role === "distributor" ? "Field Sales" : "Distributor"}
            </button>
          )}
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#D94B53] hover:bg-[#D94B53]/10"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-[var(--border-color)] bg-white px-6">
          <div className="text-sm font-medium text-[var(--text-secondary)]">
            {theme.tagline}
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-[var(--border-color)] bg-[#F6F8FA] px-3 py-1 text-xs font-medium text-[var(--text-primary)]">
              {profile.full_name}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                profile.kyc_status === "Approved"
                  ? "bg-[#159B65]/10 text-[#159B65]"
                  : "bg-[#D99725]/10 text-[#D99725]"
              }`}
            >
              KYC: {profile.kyc_status}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6">
          <TransientGreetingBanner profile={profile} />

          {isKycBlocked ? (
            <div className="rounded-lg border border-[#D99725]/40 bg-white p-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 text-[#D99725]" />
                <div>
                  <h2 className="text-base font-semibold text-[#172B3A]">
                    Mandatory KYC Verification Required
                  </h2>
                  <p className="mt-1 text-sm text-[#69798B]">
                    Operational access is restricted until your KYC submission is approved.
                    Current status: <strong>{profile.kyc_status}</strong>.
                    {profile.kyc_remarks && ` Remarks: ${profile.kyc_remarks}`}
                  </p>
                  <Link
                    href={role === "distributor" ? "/distributor/compliance" : "/salesperson/profile"}
                    className="mt-4 inline-flex items-center rounded-md bg-[#079B83] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    Complete / View KYC Submission
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
