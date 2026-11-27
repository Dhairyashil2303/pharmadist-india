# PharmaDist India — Hardcore Engineering & Architecture Walkthrough

**Target Audience:** Industry CTOs, Principal Engineers, Pharmaceutical ERP Architects, and Security Auditors  
**System:** PharmaDist India — Enterprise B2B Pharmaceutical Distribution ERP + Deterministic Business Intelligence  
**Deployment Topology:** Static HTML/CSS/Vanilla JS + Node.js Serverless APIs (`public/`, `api/`) on Vercel + PostgreSQL / Auth / RLS / ACID RPCs on Supabase (`ap-south-1` Mumbai)

---

## 1. How to Open the Pitch (The 60-Second Engineering Framing)

When presenting this to an industry reviewer, do **not** pitch it as a "CRUD website." Frame it as a **transactional financial and regulatory state machine** for Indian B2B pharmaceutical distribution:

> *"PharmaDist India is a strictly B2B pharmaceutical ERP and deterministic Business Intelligence engine spanning all 28 States and 8 Union Territories of India. Rather than trusting browser state or running probabilistic AI/ML guesses on financial data, all regulatory gates—DPCO price ceilings, Drug Licence expiry checks, FEFO (First-Expiry-First-Out) batch allocation with row-level locking, KYC gating, and balanced double-entry accounting—are enforced atomically inside PostgreSQL via `SECURITY DEFINER` RPCs and Row Level Security (RLS). The frontend is a zero-build, zero-TypeScript, database-driven HTML/CSS/JS client that adapts its theme, sidebar navigation, dropdown lookups, and PDF document templates directly from live PostgreSQL config tables at runtime."*

---

## 2. Architecture & Design Decisions (Why It Is Built This Way)

### 2.1 Zero-Build Static + Serverless Edge Topology
- **Client Layer (`public/`):** Pure semantic HTML5 (`index.html`, `login.html`, `register.html`, `forgot-password.html`, `activate.html`, `admin.html`, `distributor.html`, `salesperson.html`), CSS custom properties (`styles.css`), and modular IIFE Vanilla JavaScript (`js/common.js`, `js/admin.js`, `js/distributor.js`, `js/salesperson.js`).
  - **Why this matters to an engineer:** Zero bundler overhead, zero framework hydration mismatch, deterministic load times, and zero TypeScript compilation failures in CI/CD. Every `.js` module is syntax-verified directly via `node --check`.
- **Serverless Crypto Layer (`api/`):** Plain Node.js serverless endpoints configured via `vercel.json`:
  - `api/config.js`: Serves runtime public Supabase configuration from environment variables.
  - `api/kyc.js`: Handles server-side **AES-256-GCM** encryption of sensitive banking fields before persistence.
- **Database & Authority Layer (Supabase PostgreSQL, `ap-south-1`):**
  - All sensitive business transitions (order approval, FEFO batch locking, GRN posting, dispatch, sales return quarantine disposition, collection verification, user provisioning, OTP verification, and journal reversals) execute **inside ACID database transactions**, never as multi-request client loops.

### 2.2 Zero Dummy Data & Zero Probabilistic AI/ML
- **Zero Dummy Data:** Only static reference/configuration tables are seeded:
  - 36 Indian States & Union Territories (`indian_states_uts`)
  - 9 Standard Double-Entry Chart of Accounts (`chart_of_accounts`)
  - Runtime UI tables (`ui_theme_config`, `ui_navigation_config` [41 items], `system_lookups` [22 items], `document_templates` [4 templates], `event_calendar`)
  - 1 single real Head Office Admin (`admin@pharmadist.in`)
- **Zero AI/ML:** Every KPI, leaderboard, margin metric, and credit ageing bucket starts at `0` and is computed deterministically via SQL aggregations.

---

## 3. Database Architecture (40+ Tables Across 13 Migrations)

### 3.1 Database-Driven UI & Configuration Engine
Instead of hardcoding brand names, hex colors, sidebar links, or dropdown options into HTML/CSS:
1. `ui_theme_config`: Stores `company_name`, `tagline`, `primary_color` (`#079B83`), `secondary_color` (`#2785CE`), `canvas_bg` (`#F6F8FA`), `card_bg` (`#FFFFFF`), `sidebar_bg` (`#FFFFFF`), `text_primary` (`#172B3A`), `text_secondary` (`#69798B`), `border_color` (`#E6EBF0`), and `login_notice_text`. `PharmaApp.loadTheme()` injects these into `:root` CSS variables at runtime.
2. `ui_navigation_config`: Controls `portal_role` (`admin` | `distributor` | `salesperson`), `module_key`, `display_label`, `route_path`, `sort_order`, and `is_enabled`. Sidebars render dynamically from active database rows.
3. `system_lookups`: Centralizes `medicine_category`, `dosage_form`, `gst_slab`, `customer_category`, `payment_method`, `expense_category`, and `unit_of_measure`.
4. `document_templates`: Stores configurable `header_text`, `footer_text`, `terms_and_conditions`, and `bank_display_notes` for `sales_invoice`, `delivery_challan`, `kyc_summary`, and `statement` PDFs.
5. `event_calendar`: Drives festival/national greeting banners on login alongside user `date_of_birth`.

### 3.2 Pan-India Territory & Historical Assignment Schema
- **Hierarchy:** `indian_states_uts` (all 36) &rarr; `districts` &rarr; `cities` &rarr; `pin_codes` (validated with regex `^[1-9][0-9]{5}$`) &rarr; `territories` &rarr; `territory_assignments`.
- **Non-Destructive History:** `territory_assignments` uses `effective_from`, `effective_to`, and `is_active` instead of overwriting or deleting historical assignments, preserving historical attribution on past customers and orders while allowing multiple distributors in the same state/district/city.

### 3.3 Hierarchical Identity, KYC Gate & Auth Tables
- `profiles`: Linked to `auth.users(id)` (`ON DELETE CASCADE`), tracks `role`, `parent_distributor_id`, `can_act_as_salesperson`, `active_mode` (`default` | `field_sales`), `kyc_status` (`Draft` | `Pending Verification` | `Approved` | `Rejected`), `token_version`, and `is_active`.
- `user_invites`: Stores 72-hour hashed activation tokens (`token_hash`, `expires_at`, `accepted_at`).
- `password_reset_otps`: Stores SHA-256 `otp_hash`, 15-minute `expires_at`, `attempts` (`CHECK (attempts <= 5)`), and `used_at`.
- `kyc_submissions`: Stores Distributor Form 20B/21B drug licence & expiry, PAN, GSTIN, Salesperson qualification & emergency contact, `bank_account_encrypted`, and `bank_account_masked`.
- `audit_logs`: Immutable compliance trail recording `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, and `details` JSONB.

### 3.4 Pharmaceutical Inventory, Pricing, Procurement & Order-to-Cash
- `medicines`: Enforces `mrp > 0`, `base_pts > 0 AND base_pts <= mrp`, `gst_slab IN (0, 5, 12, 18, 28)`, `schedule_class`, HSN code, and optional `dpco_ceiling_price`.
- `warehouses`: Distinguishes `central_depot` vs `distributor_depot`.
- `inventory_batches`: Tracks `batch_number`, `mfg_date`, `expiry_date` (`CHECK (expiry_date > mfg_date)`), `cost_price`, and 4 distinct quantity buckets: `qty_on_hand`, `qty_reserved`, `qty_quarantined`, and `qty_damaged` (`UNIQUE (medicine_id, warehouse_id, batch_number)`).
- `distributor_price_markups`: Per-distributor selling price & markup % overrides.
- `b2b_customers`: Strictly B2B (`Medical Store`, `Chemist`, `Pharmacy`, `Hospital`, `Clinic`, `Nursing Home`, `Healthcare Institution`, `Other B2B`) with duplicate protection `UNIQUE (distributor_id, mobile)`, `drug_licence_no`, `drug_licence_expiry`, `credit_limit`, and `outstanding_balance`. Salesperson-created customers default to `pending_verification`.
- `suppliers`, `purchase_orders`, `purchase_order_items`, `grns`, `grn_items`, `purchase_returns`.
- `sales_orders`, `sales_order_items`, `delivery_challans`, `sales_returns`, `sales_return_items`, `collections`.
- `daily_call_reports`, `sales_targets`, `leave_requests`, `expense_claims`, `announcements`.

### 3.5 Double-Entry General Ledger
- `chart_of_accounts`: Asset (`1000` Cash & Bank, `1100` AR, `1200` Inventory), Liability (`2000` AP, `2100` GST Output), Equity (`3000`), Revenue (`4000`), Expense (`5000` COGS, `5100` Field Expenses).
- `journal_entries`: Enforces balanced accounting at the **database constraint level** via `CONSTRAINT chk_balanced_journal CHECK (total_debit = total_credit)` and prevents deletions via controlled reversals (`is_reversed`).
- `journal_entry_lines`: Enforces single-sided lines via `CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))`.

---

## 4. Transactional Backend & Atomic PostgreSQL RPCs

This is the strongest engineering talking point in the entire system. Every critical business workflow runs inside an atomic `PL/pgSQL` transaction with `SELECT ... FOR UPDATE` pessimistic row locking so concurrent requests cannot corrupt inventory or accounting:

| RPC Function | Atomic Guarantees & Business Rules Enforced |
| :--- | :--- |
| `approve_sales_order_fefo(p_order_id, p_actor_id)` | 1. Locks order & customer rows (`FOR UPDATE`).<br>2. Blocks if customer is not `approved` or if `drug_licence_expiry < CURRENT_DATE`.<br>3. Enforces `outstanding_balance + total_amount <= credit_limit`.<br>4. Allocates non-expired stock (`expiry_date > CURRENT_DATE`) in strict **FEFO** order (`ORDER BY expiry_date ASC`), preventing over-reservation.<br>5. Generates unique `INV-YYYYMMDD-XXXXXX` invoice number.<br>6. Increments `outstanding_balance` and posts balanced AR (`1100`) Debit / Revenue (`4000`) Credit journal.<br>7. Appends immutable `audit_logs` record; rolls back 100% on any failure. |
| `post_grn_and_stock(p_grn_id, p_actor_id)` | Verifies `expiry_date > mfg_date`, blocks `unit_cost > mrp` and `unit_cost > dpco_ceiling_price`, upserts `inventory_batches` (`qty_on_hand`, `qty_damaged`), marks PO `Received`, and posts Inventory (`1200`) Debit / AP (`2000`) Credit journal. |
| `dispatch_sales_order(...)` | Converts `qty_reserved` into actual issued deduction (`qty_on_hand = qty_on_hand - v_deduct`, `qty_reserved = qty_reserved - v_deduct`), creates `delivery_challans` (`DC-YYYYMMDD-XXXXXX`), transitions order to `Dispatched`. |
| `inspect_sales_return(...)` | Moves returned units out of `qty_quarantined` into either `qty_on_hand` (`Restockable`) or `qty_damaged` (`Damaged`) or writes off (`Rejected`), reduces customer AR, and posts balanced Sales Return Credit Note journal. |
| `verify_collection(...)` | Transitions `Pending Verification` receipts to `Verified` or `Rejected`; on `Verified`, reduces customer `outstanding_balance` and posts Cash/Bank (`1000`) Debit / AR (`1100`) Credit journal. |
| `reverse_journal_entry(...)` | Marks original entry `is_reversed = true` and creates an equal-and-opposite `REV-...` journal entry (immutable auditability). |
| `provision_user_account(...)` | Enforces caller authorization (`admin` for Distributor; `Approved` Distributor for Salesperson), creates `auth.users` + `profiles` atomically, assigns `parent_distributor_id`, and logs to `audit_logs`. |
| `request_password_reset_otp(...)` & `verify_password_reset_otp(...)` | Unauthenticated-safe (`SECURITY DEFINER`) OTP workflow: generates 6-digit OTP, stores SHA-256 digest in `password_reset_otps` (15-min TTL, max 5 attempts), updates `auth.users.encrypted_password` using `pgcrypto` `crypt(..., gen_salt('bf'))`, increments `token_version`, and logs reset. |
| `resolve_login_email(...)` & `get_login_spotlight()` | Resolves 10-digit mobile numbers to login emails safely without exposing `profiles` to anonymous `SELECT`; computes deterministic top performers while filtering `is_distributor_direct_sale = false` on salesperson metrics to prevent double-counting. |

---

## 5. Security, Cryptography & Data Isolation

1. **Zero Service-Role Key in Browser:** `SUPABASE_SERVICE_ROLE_KEY` is never shipped to client code or `public/js/*`. Client requests use the public anon key paired with the user's Supabase Auth JWT, and PostgreSQL RLS enforces tenant and ownership boundaries (`is_admin()`, `is_kyc_approved()`, `parent_distributor_id = auth.uid()`).
2. **Server-Side AES-256-GCM Encryption (`api/kyc.js`):**
   - When a Distributor or Salesperson submits KYC, `api/kyc.js` validates the caller's JWT against `${supabaseUrl}/auth/v1/user`.
   - It derives a 256-bit key (`SHA-256` of `ENCRYPTION_SECRET`), generates a fresh 12-byte random IV per write, encrypts `bank_account_number` with `aes-256-gcm`, stores `iv:authTag:ciphertext` in `bank_account_encrypted`, and stores only the last 4 digits (`****1234`) in `bank_account_masked` for UI rendering.
3. **Mandatory KYC Gate:** Both `PortalShell` (`common.js`) and database RLS policies (`is_kyc_approved()`) block non-admin users from placing orders, onboarding customers, or collecting payments until their KYC status is `Approved`.
4. **Public Registration Lock (`/register`):** Returns a `403 Forbidden` notice; accounts can only be provisioned hierarchically.
5. **XSS Protection:** All dynamic values rendered into HTML templates pass through `PharmaApp.esc()`.

---

## 6. Pharmaceutical Formulas & Deterministic Business Intelligence

- **Markup %:**
  $$\text{Markup \%} = \frac{\text{Selling Price} - \text{Cost Price}}{\text{Cost Price}} \times 100$$
- **Gross Margin %:**
  $$\text{Gross Margin \%} = \frac{\text{Selling Price} - \text{COGS}}{\text{Selling Price}} \times 100$$
- **DPCO & MRP Guardrails:** Enforced both in client validation (`admin.js` / `distributor.js`) and server-side in `post_grn_and_stock` and `medicines` table `CHECK` constraints (`base_pts <= mrp`).
- **Double-Counting Prevention:** When a Distributor has `can_act_as_salesperson = true` and switches into `field_sales` mode, direct orders are tagged `is_distributor_direct_sale = true`. Leaderboards and spotlights credit Distributor revenue without duplicating it as a separate Salesperson credit.
- **Credit Ageing Buckets:** Customer receivables are deterministically bucketed into `Current`, `1-30 Days`, `31-60 Days`, `61-90 Days`, and `90+ Days` with `.csv`, `.xlsx` (SheetJS), and `.pdf` (jsPDF + AutoTable) exports containing generation timestamps and headers.

---

## 7. Tough Reviewer Q&A (Ready-to-Use Engineering Answers)

**Q1: How do you prevent two salespersons or distributors from simultaneously approving orders against the same last 10 units of a medicine batch?**  
> *"In `approve_sales_order_fefo`, the cursor over `inventory_batches` uses `SELECT ... FOR UPDATE` sorted by `expiry_date ASC`. PostgreSQL acquires row-level exclusive locks on matching non-expired batches for the duration of the transaction, serializing concurrent allocations so `qty_reserved` can never exceed `qty_on_hand`."*

**Q2: Why do you use a `Quarantined` bucket for sales returns instead of adding returned stock directly back into `qty_on_hand`?**  
> *"In pharmaceutical distribution, returned goods cannot be resold without physical quality/cold-chain inspection. Returned items enter `qty_quarantined` on `inventory_batches`, isolating them from FEFO allocation until an authorized user executes `inspect_sales_return` to classify them as `Restockable`, `Damaged`, or `Rejected`."*

**Q3: Why not delete or edit a posted journal entry if a mistake is made?**  
> *"Financial ledgers require an immutable audit trail. `journal_entries` enforces `total_debit = total_credit` via a `CHECK` constraint, and corrections are performed via `reverse_journal_entry`, which preserves the original entry (`is_reversed = true`) and posts an equal-and-opposite `REV-` entry plus an `audit_logs` record."*

**Q4: How do you secure OTP password resets without exposing `profiles` to anonymous queries?**  
> *"Anonymous `SELECT` on `profiles` is blocked by RLS. Both `request_password_reset_otp` and `verify_password_reset_otp` are `SECURITY DEFINER` RPCs that validate the identifier internally, store only a SHA-256 hash of the 6-digit OTP with a 15-minute expiry and 5-attempt cap, update `auth.users.encrypted_password`, and increment `token_version`."*

**Q5: Why is sensitive bank data encrypted in `api/kyc.js` instead of the browser?**  
> *"Encrypting in the browser would require exposing the encryption key in client JavaScript. Instead, `api/kyc.js` runs server-side on Vercel Node.js, verifies the user's Supabase JWT, encrypts with AES-256-GCM using `ENCRYPTION_SECRET` from server environment variables, and returns only a masked string (`****1234`) to the client."*
