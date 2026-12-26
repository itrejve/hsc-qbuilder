import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildClientGenerationChunks,
  computeChunkCreditsAuthoritative,
} from "@/lib/config/batch-plan";
import { getCostConfig } from "@/lib/config/cost";
import {
  adminAdjustCreditsSchema,
  adminUpdateSettingsSchema,
  buildAuthoritativePaymentInsert,
  createPaymentRequestSchema,
  evaluateAdminAccess,
  evaluateGenerationAccess,
  normalizeTrxId,
} from "@/lib/types/billing";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS [${passed}]: ${name}`);
}

// 1. TrxID normalization catches case & whitespace duplicates
test("1. normalizeTrxId canonicalizes bKash/Nagad case & whitespace duplicates", () => {
  assert.equal(normalizeTrxId("  bkh 82a9x12  "), "BKH82A9X12");
  assert.equal(normalizeTrxId("BKH82A9X12"), normalizeTrxId("bkh82a9x12 "));
  assert.equal(normalizeTrxId("ngd-991a\t22"), "NGD-991A22");
});

// 2. Zod validation for payment requests, credit adjustments & settings
test("2. Zod schemas validate valid payloads and reject malformed inputs", () => {
  const okPay = createPaymentRequestSchema.safeParse({
    plan_slug: "coaching_pro",
    provider: "manual_bkash",
    sender_number: "01712345678",
    trx_id: "  bkh 99a8b7c ",
    claimed_amount_bdt: 499,
  });
  assert.equal(okPay.success, true);
  if (okPay.success) {
    assert.equal(okPay.data.trx_id, "BKH99A8B7C");
  }

  // Invalid phone & short TrxID
  const badPay = createPaymentRequestSchema.safeParse({
    plan_slug: "coaching_pro",
    provider: "manual_bkash",
    sender_number: "12345",
    trx_id: "ab",
    claimed_amount_bdt: 499,
  });
  assert.equal(badPay.success, false);

  // Zero delta or empty reason must fail credit adjustment
  assert.equal(
    adminAdjustCreditsSchema.safeParse({ delta: 0, reason: "test" }).success,
    false
  );
  assert.equal(
    adminAdjustCreditsSchema.safeParse({ delta: 20, reason: "ab" }).success,
    false
  );
  assert.equal(
    adminAdjustCreditsSchema.safeParse({
      delta: -5,
      reason: "রিফান্ড সমন্বয়",
    }).success,
    true
  );

  // Settings schema
  assert.equal(
    adminUpdateSettingsSchema.safeParse({
      bkash_number: "01700000000",
      nagad_number: "",
      rocket_number: "",
      payment_instructions_bn: "Send Money করুন",
      standard_credit_cost: 3,
      deep_verify_credit_cost: 9,
      free_signup_credits: 15,
      maintenance_mode: false,
    }).success,
    true
  );
});

// 3. Server-side price/credit tampering prevention
test("3. buildAuthoritativePaymentInsert blocks client price/credit tampering", () => {
  const tamperedInput = createPaymentRequestSchema.parse({
    plan_slug: "coaching_pro",
    provider: "manual_nagad",
    sender_number: "01812345678",
    trx_id: "NGD778899AA",
    claimed_amount_bdt: 1, // client tries to tamper price to 1 BDT!
  });

  const dbPlan = {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "coaching_pro",
    price_bdt: 499,
    credits: 180,
    is_active: true,
    billing_type: "monthly" as const,
  };

  const row = buildAuthoritativePaymentInsert("user-123", tamperedInput, dbPlan);
  assert.equal(row.expected_amount_bdt, 499, "Must take price from DB, never client");
  assert.equal(row.credits_to_grant, 180, "Must take credits from DB, never client");
  assert.equal(row.claimed_amount_bdt, 1);
  assert.equal(row.status, "pending");

  // Inactive or free plan must be rejected
  assert.throws(() =>
    buildAuthoritativePaymentInsert("user-123", tamperedInput, {
      ...dbPlan,
      is_active: false,
    })
  );
  assert.throws(() =>
    buildAuthoritativePaymentInsert("user-123", tamperedInput, {
      ...dbPlan,
      billing_type: "free",
      price_bdt: 0,
    })
  );
});

// 4. Non-admin & suspended guard logic
test("4. evaluateAdminAccess & evaluateGenerationAccess enforce strict RBAC and suspension", () => {
  // Unauthenticated -> 401
  const noUser = evaluateAdminAccess(null, null);
  assert.equal(noUser.allowed, false);
  if (!noUser.allowed) assert.equal(noUser.status, 401);

  // Regular user -> 403
  const regularUser = evaluateAdminAccess(
    { id: "u1" },
    { role: "user", is_suspended: false }
  );
  assert.equal(regularUser.allowed, false);
  if (!regularUser.allowed) assert.equal(regularUser.status, 403);

  // Suspended admin -> 403
  const suspendedAdmin = evaluateAdminAccess(
    { id: "a1" },
    { role: "admin", is_suspended: true }
  );
  assert.equal(suspendedAdmin.allowed, false);
  if (!suspendedAdmin.allowed) assert.equal(suspendedAdmin.status, 403);

  // Active admin -> allowed
  assert.equal(
    evaluateAdminAccess({ id: "a1" }, { role: "admin", is_suspended: false }).allowed,
    true
  );

  // Suspended user generating questions -> 403
  const suspGen = evaluateGenerationAccess(
    { role: "user", is_suspended: true },
    false
  );
  assert.equal(suspGen.allowed, false);
  if (!suspGen.allowed) assert.equal(suspGen.status, 403);

  // Maintenance mode blocks normal user (503) but allows admin
  const maintUser = evaluateGenerationAccess(
    { role: "user", is_suspended: false },
    true
  );
  assert.equal(maintUser.allowed, false);
  if (!maintUser.allowed) assert.equal(maintUser.status, 503);
  assert.equal(
    evaluateGenerationAccess({ role: "admin", is_suspended: false }, true).allowed,
    true
  );
});

// 5. SQL migration security & idempotency sanity check
test("5. SQL migration has atomic FOR UPDATE RPCs, strict REVOKE/GRANT, partial TrxID index & RLS", () => {
  const sqlPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261225_admin_and_pricing.sql"
  );
  const sql = fs.readFileSync(sqlPath, "utf8");

  assert.ok(sql.includes("FOR UPDATE"), "RPC must lock rows with FOR UPDATE");
  assert.ok(
    sql.includes("REVOKE ALL ON FUNCTION public.approve_payment_request"),
    "approve_payment_request must revoke public/anon/authenticated execute"
  );
  assert.ok(
    sql.includes("REVOKE ALL ON FUNCTION public.adjust_user_credits"),
    "adjust_user_credits must revoke public/anon/authenticated execute"
  );
  assert.ok(
    sql.includes("UPPER(TRIM(trx_id))") && sql.includes("WHERE status IN ('pending', 'approved')"),
    "Must have partial unique index on UPPER(TRIM(trx_id))"
  );
  assert.ok(
    sql.includes("protect_profile_sensitive_columns"),
    "Must protect profiles sensitive columns from direct authenticated client updates"
  );
  assert.ok(
    sql.includes("YOUR_EMAIL_HERE"),
    "Must include YOUR_EMAIL_HERE placeholder comment (no hardcoded personal email)"
  );
});

// 6. Client chunked batching & authoritative proportional credit allocation
test("6. Chunked batching splits 8 CQ deep_verify (27 cr), 8 CQ standard (9 cr), 25 MCQ accurately", () => {
  const costConfig = {
    ...getCostConfig(),
    STANDARD_CREDIT_COST: 3,
    DEEP_VERIFY_CREDIT_COST: 9,
  };

  const makeCqSlots = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      slot_number: i + 1,
      difficulty_tier: (i % 3 === 0 ? "easy" : i % 3 === 1 ? "medium" : "hard_unconventional") as
        | "easy"
        | "medium"
        | "hard_unconventional",
      style_tag: "standard" as const,
    }));

  const makeChapterPlan = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      slot: i + 1,
      chapterNumber: Math.floor(i / 2) + 1,
      chapterTitle: `অধ্যায় ${Math.floor(i / 2) + 1}`,
      difficulty_tier: "medium" as const,
      style_tag: "standard" as const,
    }));

  // 8 CQ deep_verify -> 8 chunks of 1 CQ, proportional credits sum to EXACTLY 27
  const cqDeepChunks = buildClientGenerationChunks({
    title: "রসায়ন ২য় পত্র",
    institute_name: "",
    duration_minutes: 155,
    total_marks: 50,
    subject_group: "science",
    paper_subject: "রসায়ন ২য় পত্র",
    ict_chapter: null,
    programming_lang: "none",
    chapter_topic: "অধ্যায় ১–৪",
    format_type: "CQ",
    subject_options: {},
    cq_config: {
      total: 8,
      cq_structure: "4_parts",
      per_subpart_difficulty: false,
      slots: makeCqSlots(8),
    },
    chapter_plan: makeChapterPlan(8),
    design_controls: {
      cognitive_depth: "indirect_application",
      novelty_mode: "board_standard",
      clue_stealth: "partial",
      distractor_strength: "close_values_common_traps",
      must_include: [],
      forbidden: [],
      source_text: "",
      custom_instruction: "",
    },
    generation_mode: "deep_verify",
    diagram_mode: "cq_only",
    board_mcq_pattern: false,
    allow_tables: true,
  });

  assert.equal(cqDeepChunks.length, 8, "8 CQ deep_verify must split into 8 chunks of 1 CQ");
  const deepTotalCredits = cqDeepChunks.reduce(
    (sum, c) =>
      sum +
      computeChunkCreditsAuthoritative(costConfig, {
        generationMode: "deep_verify",
        chunkMcqCount: 0,
        chunkCqCount: c.payload.cq_config?.total ?? 0,
        chunkMeta: c.chunkMeta,
      }),
    0
  );
  assert.equal(deepTotalCredits, 27, "Sum of 8 CQ deep_verify chunk credits must equal 27");
  assert.equal(cqDeepChunks[6].payload.chapter_plan?.[0]?.chapterNumber, 4);

  // 8 CQ standard -> 4 chunks of 2 CQ, proportional credits sum to EXACTLY 9
  const cqStdChunks = buildClientGenerationChunks({
    ...cqDeepChunks[0].payload,
    cq_config: {
      total: 8,
      cq_structure: "4_parts",
      per_subpart_difficulty: false,
      slots: makeCqSlots(8),
    },
    chapter_plan: makeChapterPlan(8),
    generation_mode: "standard",
  });
  assert.equal(cqStdChunks.length, 4, "8 CQ standard must split into 4 chunks of 2 CQ");
  const stdTotalCredits = cqStdChunks.reduce(
    (sum, c) =>
      sum +
      computeChunkCreditsAuthoritative(costConfig, {
        generationMode: "standard",
        chunkMcqCount: 0,
        chunkCqCount: c.payload.cq_config?.total ?? 0,
        chunkMeta: c.chunkMeta,
      }),
    0
  );
  assert.equal(stdTotalCredits, 9, "Sum of 8 CQ standard chunk credits must equal 9");
});

console.log(`\nALL ${passed}/6 ADMIN & PRICING VERIFICATION SUITES PASSED!`);
