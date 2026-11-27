"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useUiTheme } from "@/components/ThemeProvider";

export default function LoginPage() {
  const theme = useUiTheme();
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      let emailToUse = identifier.trim();

      if (/^[6-9]\d{9}$/.test(emailToUse)) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("email")
          .eq("mobile", emailToUse)
          .maybeSingle();
        if (!prof?.email) {
          throw new Error("No account found for this 10-digit mobile number.");
        }
        emailToUse = prof.email;
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password,
      });

      if (signInError || !data.user) {
        throw new Error(signInError?.message || "Invalid credentials");
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", data.user.id)
        .single();

      if (!profile || !profile.is_active) {
        await supabase.auth.signOut();
        throw new Error("Account is inactive or not provisioned.");
      }

      router.replace(`/${profile.role}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--canvas-bg)] px-4">
      <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)] p-8 shadow-xs">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--primary-color)] text-lg font-bold text-white">
            P
          </div>
          <div>
            <h1 className="text-lg font-bold text-[var(--text-primary)]">
              {theme.company_name}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">{theme.tagline}</p>
          </div>
        </div>

        {theme.login_notice_text && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-[#E6EBF0] bg-[#F6F8FA] p-3 text-xs text-[#69798B]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#079B83]" />
            <span>{theme.login_notice_text}</span>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-md border border-[#D94B53]/30 bg-[#D94B53]/10 px-3 py-2 text-xs font-medium text-[#D94B53]">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#172B3A]">
              Email or 10-Digit Mobile Number
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="admin@pharmadist.in or 9876543210"
              className="w-full rounded-md border border-[#E6EBF0] bg-white px-3 py-2 text-sm text-[#172B3A] outline-none focus:border-[#079B83]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#172B3A]">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-md border border-[#E6EBF0] bg-white px-3 py-2 pr-10 text-sm text-[#172B3A] outline-none focus:border-[#079B83]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-2.5 text-[#69798B] hover:text-[#172B3A]"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-[#69798B]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-[#E6EBF0]"
              />
              Remember me
            </label>
            <Link href="/forgot-password" className="font-medium text-[#2785CE] hover:underline">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--primary-color)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Signing in..." : "Sign In to Portal"}
          </button>
        </form>
      </div>
    </div>
  );
}
