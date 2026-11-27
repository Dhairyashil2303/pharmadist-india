import { NextResponse } from "next/server";
import crypto from "crypto";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { hashOtp } from "@/lib/crypto";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, identifier, otp, newPassword } = body;
    const supabase = await createServerSupabaseClient();

    if (!identifier) {
      return NextResponse.json({ error: "Identifier is required" }, { status: 400 });
    }

    const isMobile = /^[6-9]\d{9}$/.test(identifier.trim());
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, email, token_version")
      .eq(isMobile ? "mobile" : "email", identifier.trim())
      .maybeSingle();

    if (!profile) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    if (action === "generate") {
      const rawOtp = String(crypto.randomInt(100000, 999999));
      const otpHash = hashOtp(rawOtp);

      await supabase.from("password_reset_otps").insert({
        user_id: profile.id,
        otp_hash: otpHash,
      });

      return NextResponse.json({ otp: rawOtp, expiresInSeconds: 900 });
    }

    if (action === "verify") {
      if (!otp || !newPassword || newPassword.length < 8) {
        return NextResponse.json({ error: "Valid OTP and strong password required" }, { status: 400 });
      }

      const { data: record } = await supabase
        .from("password_reset_otps")
        .select("*")
        .eq("user_id", profile.id)
        .is("used_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!record) {
        return NextResponse.json({ error: "No active OTP found" }, { status: 400 });
      }
      if (new Date(record.expires_at) < new Date()) {
        return NextResponse.json({ error: "OTP has expired" }, { status: 400 });
      }
      if (record.attempts >= 5) {
        return NextResponse.json({ error: "Max retry attempts exceeded" }, { status: 429 });
      }

      if (record.otp_hash !== hashOtp(otp.trim())) {
        await supabase
          .from("password_reset_otps")
          .update({ attempts: record.attempts + 1 })
          .eq("id", record.id);
        return NextResponse.json({ error: "Invalid OTP" }, { status: 400 });
      }

      await supabase
        .from("password_reset_otps")
        .update({ used_at: new Date().toISOString() })
        .eq("id", record.id);

      await supabase
        .from("profiles")
        .update({ token_version: (profile.token_version || 1) + 1 })
        .eq("id", profile.id);

      await supabase.from("audit_logs").insert({
        actor_id: profile.id,
        action: "PASSWORD_RESET_OTP_VERIFIED",
        entity_type: "profiles",
        entity_id: profile.id,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
