-- ============================================================================
-- HSC Question Builder — Admin Panel, Dynamic Pricing & Manual Billing Migration
-- Idempotent SQL migration for Supabase PostgreSQL
-- Safe to re-run; preserves all existing profiles, question_sets & questions columns.
-- ============================================================================

-- 1. Extend existing public.profiles table safely
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_slug TEXT DEFAULT 'free';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin'));
  END IF;
END $$;

-- Protect sensitive columns on public.profiles from direct client-side updates.
-- Authenticated users may update institute_name, but NEVER role, is_suspended, plan, or credits.
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'authenticated' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.plan_slug IS DISTINCT FROM OLD.plan_slug
       OR NEW.monthly_credits_limit IS DISTINCT FROM OLD.monthly_credits_limit
       OR NEW.monthly_credits_used IS DISTINCT FROM OLD.monthly_credits_used
       OR NEW.bonus_credits IS DISTINCT FROM OLD.bonus_credits THEN
      RAISE EXCEPTION 'Direct update of protected profile columns is not allowed';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- 2. pricing_plans table
CREATE TABLE IF NOT EXISTS public.pricing_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name_bn TEXT NOT NULL,
  billing_type TEXT NOT NULL CHECK (billing_type IN ('free', 'pack', 'monthly')),
  price_bdt INTEGER NOT NULL CHECK (price_bdt >= 0),
  credits INTEGER NOT NULL CHECK (credits >= 0),
  validity_days INTEGER NULL CHECK (validity_days IS NULL OR validity_days > 0),
  features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_popular BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.pricing_plans (
  slug, name_bn, billing_type, price_bdt, credits, validity_days, features_json, is_popular, is_active, sort_order
)
VALUES
  (
    'free',
    'ফ্রি প্ল্যান',
    'free',
    0,
    15,
    NULL,
    '["শুরুতেই ১৫ ফ্রি ক্রেডিট", "সব HSC বিষয় (বাংলা, ইংরেজি, ICT, বিজ্ঞান)", "বোর্ড বুকলেট (A4/A3) ও MCQ ফ্ল্যাট A4 প্রিন্ট", "Bijoy (SutonnyMJ) কনভার্টার সম্পূর্ণ ফ্রি"]'::jsonb,
    false,
    true,
    1
  ),
  (
    'starter_pack',
    'স্টার্টার প্যাক',
    'pack',
    199,
    60,
    90,
    '["৬০ ক্রেডিট (মেয়াদ ৯০ দিন)", "স্ট্যান্ডার্ড ও ডিপ ভেরিফাই উভয় মোড", "Word (.docx) Unicode ও Bijoy এক্সপোর্ট", "ব্যর্থ/503 জেনারেশনে অটো ক্রেডিট সুরক্ষা"]'::jsonb,
    false,
    true,
    2
  ),
  (
    'coaching_pro',
    'কোচিং প্রো',
    'monthly',
    499,
    180,
    30,
    '["১৮০ ক্রেডিট (৩০ দিন মেয়াদ)", "সাপ্তাহিক ও মডেল টেস্টের জন্য সেরা", "ভেক্টর ডায়াগ্রাম, জৈব বিক্রিয়া ও লজিক গেট", "প্রায়োরিটি bKash/Nagad অনুমোদন"]'::jsonb,
    true,
    true,
    3
  ),
  (
    'institute',
    'ইনস্টিটিউট',
    'monthly',
    1299,
    550,
    30,
    '["৫৫০ ক্রেডিট (৩০ দিন মেয়াদ)", "বড় কোচিং সেন্টার ও কলেজের জন্য", "প্রতিষ্ঠানের নামসহ বোর্ড-স্টাইল বুকলেট", "সর্বোচ্চ ক্রেডিট ভ্যালু (সর্বনিম্ন প্রতি-প্রশ্ন খরচ)"]'::jsonb,
    false,
    true,
    4
  )
ON CONFLICT (slug) DO NOTHING;

-- 3. payment_requests table (manual bKash/Nagad/Rocket + gateway-ready)
CREATE TABLE IF NOT EXISTS public.payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id UUID NULL REFERENCES public.pricing_plans(id) ON DELETE SET NULL,
  plan_slug TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (
    provider IN ('manual_bkash', 'manual_nagad', 'manual_rocket', 'sslcommerz', 'aamarpay', 'shurjopay')
  ),
  sender_number TEXT NOT NULL,
  trx_id TEXT NOT NULL,
  expected_amount_bdt INTEGER NOT NULL CHECK (expected_amount_bdt >= 0),
  claimed_amount_bdt INTEGER NOT NULL CHECK (claimed_amount_bdt >= 0),
  credits_to_grant INTEGER NOT NULL CHECK (credits_to_grant > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT NULL,
  reviewed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent duplicate TrxID while pending or approved, but allow re-submission if previously rejected
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_active_trx_id_uniq
  ON public.payment_requests (UPPER(TRIM(trx_id)))
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS payment_requests_user_id_created_idx
  ON public.payment_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS payment_requests_status_created_idx
  ON public.payment_requests (status, created_at DESC);

-- 4. credit_ledger table
CREATE TABLE IF NOT EXISTS public.credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reason TEXT NOT NULL,
  note TEXT NULL,
  created_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS credit_ledger_user_id_created_idx
  ON public.credit_ledger (user_id, created_at DESC);

-- 5. app_settings table
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (key, value_json, is_public)
VALUES
  ('bkash_number', '""'::jsonb, true),
  ('nagad_number', '""'::jsonb, true),
  ('rocket_number', '""'::jsonb, true),
  (
    'payment_instructions_bn',
    '"উপরের যেকোনো নম্বরে নির্ধারিত টাকা Send Money করে নিচে আপনার সেন্ডার নম্বর ও TrxID সাবমিট করুন। যাচাই শেষে সাধারণত ১৫–৩০ মিনিটের মধ্যে ক্রেডিট যুক্ত করা হয়।"'::jsonb,
    true
  ),
  ('standard_credit_cost', '3'::jsonb, true),
  ('deep_verify_credit_cost', '9'::jsonb, true),
  ('free_signup_credits', '15'::jsonb, true),
  ('maintenance_mode', 'false'::jsonb, true)
ON CONFLICT (key) DO NOTHING;

-- 6. admin_audit_logs table (never store secrets/tokens here)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx
  ON public.admin_audit_logs (created_at DESC);

-- 7. generation_logs table (non-sensitive operational telemetry for /admin/logs)
CREATE TABLE IF NOT EXISTS public.generation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  set_id UUID NULL,
  subject_group TEXT NULL,
  paper_subject TEXT NULL,
  format_type TEXT NULL,
  model_used TEXT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  http_status INTEGER NULL,
  latency_ms INTEGER NULL,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS generation_logs_created_idx
  ON public.generation_logs (created_at DESC);

-- 8. Atomic RPC: approve_payment_request (prevents double-credit race conditions)
CREATE OR REPLACE FUNCTION public.approve_payment_request(
  p_request_id UUID,
  p_admin_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.payment_requests%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_new_bonus INTEGER;
  v_balance_after INTEGER;
BEGIN
  SELECT *
    INTO v_req
    FROM public.payment_requests
   WHERE id = p_request_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment request not found';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment request is already %', v_req.status;
  END IF;

  SELECT *
    INTO v_prof
    FROM public.profiles
   WHERE id = v_req.user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  v_new_bonus := COALESCE(v_prof.bonus_credits, 0) + v_req.credits_to_grant;
  v_balance_after :=
    COALESCE(v_prof.monthly_credits_limit, 0)
    - COALESCE(v_prof.monthly_credits_used, 0)
    + v_new_bonus;

  UPDATE public.payment_requests
     SET status = 'approved',
         admin_note = NULLIF(TRIM(COALESCE(p_note, '')), ''),
         reviewed_by = p_admin_id,
         reviewed_at = now()
   WHERE id = p_request_id;

  UPDATE public.profiles
     SET bonus_credits = v_new_bonus,
         plan_slug = v_req.plan_slug,
         plan = v_req.plan_slug
   WHERE id = v_req.user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_after, reason, note, created_by
  )
  VALUES (
    v_req.user_id,
    v_req.credits_to_grant,
    GREATEST(0, v_balance_after),
    'payment_approved',
    COALESCE(NULLIF(TRIM(COALESCE(p_note, '')), ''), 'পেমেন্ট অনুমোদিত (' || v_req.plan_slug || ')'),
    p_admin_id
  );

  INSERT INTO public.admin_audit_logs (
    admin_id, action, target_user_id, metadata_json
  )
  VALUES (
    p_admin_id,
    'payment_approved',
    v_req.user_id,
    jsonb_build_object(
      'request_id', v_req.id,
      'plan_slug', v_req.plan_slug,
      'provider', v_req.provider,
      'expected_amount_bdt', v_req.expected_amount_bdt,
      'credits_granted', v_req.credits_to_grant,
      'balance_after', GREATEST(0, v_balance_after)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'user_id', v_req.user_id,
    'credits_granted', v_req.credits_to_grant,
    'balance_after', GREATEST(0, v_balance_after)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_payment_request(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_payment_request(UUID, UUID, TEXT) TO service_role;

-- 9. Atomic RPC: adjust_user_credits (non-negative balance enforced)
CREATE OR REPLACE FUNCTION public.adjust_user_credits(
  p_target_user_id UUID,
  p_delta INTEGER,
  p_reason TEXT,
  p_admin_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prof public.profiles%ROWTYPE;
  v_current_balance INTEGER;
  v_next_balance INTEGER;
  v_new_bonus INTEGER;
  v_new_used INTEGER;
  v_to_deduct INTEGER;
  v_from_bonus INTEGER;
  v_from_monthly INTEGER;
BEGIN
  IF p_delta = 0 THEN
    RAISE EXCEPTION 'Credit delta must be non-zero';
  END IF;

  IF TRIM(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Adjustment reason is required';
  END IF;

  SELECT *
    INTO v_prof
    FROM public.profiles
   WHERE id = p_target_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  v_current_balance :=
    COALESCE(v_prof.monthly_credits_limit, 0)
    - COALESCE(v_prof.monthly_credits_used, 0)
    + COALESCE(v_prof.bonus_credits, 0);

  v_next_balance := v_current_balance + p_delta;

  IF v_next_balance < 0 THEN
    RAISE EXCEPTION 'Credit balance cannot be negative (current: %, delta: %)', v_current_balance, p_delta;
  END IF;

  v_new_bonus := COALESCE(v_prof.bonus_credits, 0);
  v_new_used := COALESCE(v_prof.monthly_credits_used, 0);

  IF p_delta > 0 THEN
    v_new_bonus := v_new_bonus + p_delta;
  ELSE
    v_to_deduct := ABS(p_delta);
    v_from_bonus := LEAST(GREATEST(0, v_new_bonus), v_to_deduct);
    v_new_bonus := v_new_bonus - v_from_bonus;
    v_from_monthly := v_to_deduct - v_from_bonus;
    v_new_used := v_new_used + v_from_monthly;
  END IF;

  UPDATE public.profiles
     SET bonus_credits = v_new_bonus,
         monthly_credits_used = v_new_used
   WHERE id = p_target_user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, balance_after, reason, note, created_by
  )
  VALUES (
    p_target_user_id,
    p_delta,
    v_next_balance,
    'admin_adjustment',
    TRIM(p_reason),
    p_admin_id
  );

  INSERT INTO public.admin_audit_logs (
    admin_id, action, target_user_id, metadata_json
  )
  VALUES (
    p_admin_id,
    'admin_credit_adjustment',
    p_target_user_id,
    jsonb_build_object(
      'delta', p_delta,
      'reason', TRIM(p_reason),
      'balance_before', v_current_balance,
      'balance_after', v_next_balance
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'user_id', p_target_user_id,
    'delta', p_delta,
    'balance_after', v_next_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_user_credits(UUID, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_user_credits(UUID, INTEGER, TEXT, UUID) TO service_role;

-- 10. Strict Row-Level Security (RLS)
ALTER TABLE public.pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_logs ENABLE ROW LEVEL SECURITY;

-- pricing_plans: public can only read active plans
DROP POLICY IF EXISTS "pricing_plans_read_active" ON public.pricing_plans;
CREATE POLICY "pricing_plans_read_active"
  ON public.pricing_plans
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- app_settings: public can only read non-sensitive public keys
DROP POLICY IF EXISTS "app_settings_read_public" ON public.app_settings;
CREATE POLICY "app_settings_read_public"
  ON public.app_settings
  FOR SELECT
  TO anon, authenticated
  USING (is_public = true);

-- payment_requests: users can read their own & insert pending requests only (never update/delete)
DROP POLICY IF EXISTS "payment_requests_select_own" ON public.payment_requests;
CREATE POLICY "payment_requests_select_own"
  ON public.payment_requests
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "payment_requests_insert_own_pending" ON public.payment_requests;
CREATE POLICY "payment_requests_insert_own_pending"
  ON public.payment_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

-- credit_ledger: users can only read their own ledger entries
DROP POLICY IF EXISTS "credit_ledger_select_own" ON public.credit_ledger;
CREATE POLICY "credit_ledger_select_own"
  ON public.credit_ledger
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- admin_audit_logs & generation_logs: no anon/authenticated policies -> service_role only

-- ============================================================================
-- প্রথম অ্যাডমিন সেট করতে Supabase SQL Editor-এ নিচের কমান্ডটি চালান (YOUR_EMAIL_HERE বদলে নিজের ইমেইল দিন):
-- UPDATE public.profiles SET role = 'admin' WHERE id = (SELECT id FROM auth.users WHERE email = 'YOUR_EMAIL_HERE' LIMIT 1);
-- ============================================================================
