"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function ActivateForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setStatus(error.message);
      return;
    }
    router.replace("/login");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] px-4">
      <div className="w-full max-w-md rounded-xl border border-[#E6EBF0] bg-white p-8">
        <h1 className="text-lg font-bold text-[#172B3A]">Activate Invited Account</h1>
        <p className="mt-1 text-xs text-[#69798B]">
          Token: {token ? `${token.slice(0, 8)}...` : "Missing invite token"}
        </p>
        {status && <p className="mt-2 text-xs text-[#D94B53]">{status}</p>}
        <form onSubmit={handleActivate} className="mt-4 space-y-4">
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Set your password (min 8 chars)"
            className="w-full rounded-md border border-[#E6EBF0] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-md bg-[#079B83] py-2 text-sm font-semibold text-white"
          >
            Activate & Continue
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading...</div>}>
      <ActivateForm />
    </Suspense>
  );
}
