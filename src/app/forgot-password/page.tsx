"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Check, KeyRound } from "lucide-react";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [step, setStep] = useState<"request" | "verify" | "done">("request");
  const [displayOtp, setDisplayOtp] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [copied, setCopied] = useState(false);
  const [otpInput, setOtpInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (step !== "verify" || secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [step, secondsLeft]);

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", identifier }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate OTP");
      setDisplayOtp(data.otp);
      setSecondsLeft(900);
      setStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", identifier, otp: otpInput, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  function copyOtp() {
    if (!displayOtp) return;
    navigator.clipboard.writeText(displayOtp);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] px-4">
      <div className="w-full max-w-md rounded-xl border border-[#E6EBF0] bg-white p-8">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[#079B83]" />
          <h1 className="text-lg font-bold text-[#172B3A]">On-Screen Password Reset OTP</h1>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-[#D94B53]/30 bg-[#D94B53]/10 p-3 text-xs text-[#D94B53]">
            {error}
          </div>
        )}

        {step === "request" && (
          <form onSubmit={requestOtp} className="space-y-4">
            <p className="text-xs text-[#69798B]">
              Enter your registered email or 10-digit mobile number to generate a temporary 6-digit OTP on screen.
            </p>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Email or 10-digit mobile"
              className="w-full rounded-md border border-[#E6EBF0] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[#079B83] py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              {loading ? "Generating..." : "Generate 6-Digit OTP"}
            </button>
          </form>
        )}

        {step === "verify" && (
          <form onSubmit={verifyOtp} className="space-y-4">
            {displayOtp && (
              <div className="rounded-lg border border-[#079B83]/30 bg-[#079B83]/5 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#69798B]">
                    Temporary On-Screen OTP (Expires in {mins}:{secs})
                  </span>
                  <button
                    type="button"
                    onClick={copyOtp}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#079B83]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <div className="mt-2 font-mono text-2xl font-bold tracking-widest text-[#172B3A]">
                  {displayOtp}
                </div>
              </div>
            )}

            <input
              type="text"
              required
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="w-full rounded-md border border-[#E6EBF0] px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New strong password (min 8 chars)"
              className="w-full rounded-md border border-[#E6EBF0] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-[#079B83] py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              {loading ? "Verifying..." : "Verify OTP & Reset Password"}
            </button>
          </form>
        )}

        {step === "done" && (
          <div className="space-y-4 text-center">
            <p className="text-sm font-medium text-[#159B65]">
              Password reset successful. Prior sessions have been invalidated.
            </p>
            <Link
              href="/login"
              className="inline-block rounded-md bg-[#079B83] px-4 py-2 text-sm font-semibold text-white"
            >
              Return to Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
