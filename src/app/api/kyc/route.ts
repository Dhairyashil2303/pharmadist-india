import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { encryptSensitive, maskAccountNumber } from "@/lib/crypto";

export async function POST(req: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const encryptedBank = body.bank_account_number
      ? encryptSensitive(body.bank_account_number)
      : undefined;
    const maskedBank = body.bank_account_number
      ? maskAccountNumber(body.bank_account_number)
      : undefined;

    const payload = {
      user_id: user.id,
      business_name: body.business_name || null,
      pan_number: body.pan_number,
      gstin: body.gstin || null,
      drug_licence_20b: body.drug_licence_20b || null,
      drug_licence_21b: body.drug_licence_21b || null,
      drug_licence_expiry: body.drug_licence_expiry || null,
      qualification: body.qualification || null,
      emergency_contact_name: body.emergency_contact_name || null,
      emergency_contact_mobile: body.emergency_contact_mobile || null,
      bank_name: body.bank_name || null,
      bank_ifsc: body.bank_ifsc || null,
      ...(encryptedBank ? { bank_account_encrypted: encryptedBank } : {}),
      ...(maskedBank ? { bank_account_masked: maskedBank } : {}),
      status: "Pending Verification",
      submitted_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("kyc_submissions").upsert(payload, {
      onConflict: "user_id",
    });
    if (error) throw error;

    await supabase
      .from("profiles")
      .update({ kyc_status: "Pending Verification" })
      .eq("id", user.id);

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit KYC" },
      { status: 500 }
    );
  }
}
