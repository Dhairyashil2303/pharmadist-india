const crypto = require("crypto");

function getEncryptionKey() {
  const secret = process.env.ENCRYPTION_SECRET || "PharmaDistIndia2026AES256GCMKey32B";
  return crypto.createHash("sha256").update(secret).digest();
}

function encryptSensitive(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

function maskAccountNumber(accountNo) {
  const clean = String(accountNo || "").trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return res.status(401).json({ error: "Missing authorization bearer token" });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://yvhijfxqapippxxkmywu.supabase.co";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl2aGlqZnhxYXBpcHB4eGtteXd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3OTAzNDUsImV4cCI6MjExMTM2NjM0NX0.D_vnQfH2xyAWY0RH6eEh4t36Dp2ZRs_LYvMSVtiI8iE";

    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` }
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: "Invalid session token" });
    }
    const user = await userRes.json();

    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    if (!body.pan_number) {
      return res.status(400).json({ error: "PAN number is required" });
    }

    const encryptedBank = body.bank_account_number ? encryptSensitive(body.bank_account_number) : undefined;
    const maskedBank = body.bank_account_number ? maskAccountNumber(body.bank_account_number) : undefined;

    const payload = {
      user_id: user.id,
      business_name: body.business_name || null,
      pan_number: String(body.pan_number).toUpperCase().trim(),
      gstin: body.gstin ? String(body.gstin).toUpperCase().trim() : null,
      drug_licence_20b: body.drug_licence_20b || null,
      drug_licence_21b: body.drug_licence_21b || null,
      drug_licence_expiry: body.drug_licence_expiry || null,
      qualification: body.qualification || null,
      emergency_contact_name: body.emergency_contact_name || null,
      emergency_contact_mobile: body.emergency_contact_mobile || null,
      bank_name: body.bank_name || null,
      bank_ifsc: body.bank_ifsc ? String(body.bank_ifsc).toUpperCase().trim() : null,
      ...(encryptedBank ? { bank_account_encrypted: encryptedBank } : {}),
      ...(maskedBank ? { bank_account_masked: maskedBank } : {}),
      status: "Pending Verification",
      reviewer_id: null,
      reviewer_remarks: null,
      reviewed_at: null,
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const upsertRes = await fetch(`${supabaseUrl}/rest/v1/kyc_submissions?on_conflict=user_id`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation"
      },
      body: JSON.stringify(payload)
    });

    if (!upsertRes.ok) {
      const errText = await upsertRes.text();
      return res.status(400).json({ error: errText });
    }

    const profRes = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${user.id}`, {
      method: "PATCH",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify({
        kyc_status: "Pending Verification",
        kyc_remarks: null,
        updated_at: new Date().toISOString()
      })
    });

    if (!profRes.ok) {
      const errText = await profRes.text();
      return res.status(400).json({ error: errText || "Failed to update KYC profile status" });
    }

    return res.status(200).json({ success: true, bank_account_masked: maskedBank || null });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
};