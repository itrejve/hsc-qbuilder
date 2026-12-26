import assert from "node:assert/strict";
import {
  detectForbiddenScripts,
  formatChemAndSubscripts,
  normalizeMathAndChem,
  normalizeQuestionContent,
  repairCodeStringLiterals,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
  toPlainReadableFormula,
  unescapeLiteralNewlines,
  validateKatexExpressions,
} from "@/lib/content/normalize";
import { callAiJson } from "@/lib/ai/client";
import { parseAiJson, unwrapJsonArray } from "@/lib/ai/json-repair";
import {
  checkQuestionIntegrity,
  detectAnswerLeakInStimulus,
} from "@/lib/ai/pipeline";
import {
  getDefaultAllowTables,
  parseUserIntentOverrides,
} from "@/lib/types/question";
import {
  buildBalancedChapterSlots,
  getHscPaperPattern,
  parseChapterDistributionPlan,
  parseChapterRange,
  resolveTargetChapters,
} from "@/lib/config/hsc-pattern";
import {
  parseDiagramWithError,
  validateLogicCircuit,
} from "@/lib/types/diagram";
import { splitForBijoyRuns } from "@/lib/export/unicode-to-bijoy";

let passed = 0;

function runTest(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS [${passed}]: ${name}`);
}

// 1. Script Guard
runTest("1. Script Guard (Cyrillic, Arabic, Bengali conjunct, C code)", () => {
  assert.equal(sanitizeText("চলк"), "চলক");
  assert.equal(sanitizeText("মান اسائن করা হয়েছে"), "মান অ্যাসাইন করা হয়েছে");
  assert.equal(sanitizeText("ব্র্যাকেটের"), "ব্র্যাকেটের");
  const cCode = 'int main() { printf("Hi\\n"); return 0; }';
  assert.equal(sanitizeText(cCode), cCode);
  assert.equal(detectForbiddenScripts("চলক ও ব্র্যাকেটের").hasForbidden, false);
  assert.equal(detectForbiddenScripts("এখানে سلام আছে").hasForbidden, true);
});

// 2. Escaped & raw LaTeX/Chemistry + currency + idempotency
runTest("2. Escaped/raw LaTeX, currency preservation & idempotency", () => {
  const pairs: Array<[string, string]> = [
    [String.raw`\$2\text{ L}\$`, String.raw`$2\text{ L}$`],
    ["`$2\\text{ L}$`", "$2\\text{ L}$"],
    ["`$\\ce{C3H6}$`", "$\\ce{C3H6}$"],
    ["তাপমাত্রা (^\\circ\\text{C})", "তাপমাত্রা (${}^\\circ\\text{C}$)"],
    [String.raw`\$\ce{C3H6}\$`, String.raw`$\ce{C3H6}$`],
    [String.raw`\$A\$`, String.raw`$A$`],
    [String.raw`\$450\text{ m s}^{-1}\$`, String.raw`$450\text{ m s}^{-1}$`],
    [String.raw`\ce{H2}`, String.raw`$\ce{H2}$`],
    [String.raw`(\ce{CuSO4})`, String.raw`($\ce{CuSO4}$)`],
    [String.raw`25^\circ\text{C}`, String.raw`$25^\circ\text{C}$`],
    [String.raw`50\%\text{}`, String.raw`$50\%$`],
    [String.raw`E^\circ_{\text{cell}}`, String.raw`$E^\circ_{\text{cell}}$`],
    [String.raw`দাম $50 টাকা`, String.raw`দাম $50 টাকা`],
    [String.raw`সময় 30\text{ মিনিট}`, String.raw`সময় 30 মিনিট`],
  ];

  for (const [inp, expected] of pairs) {
    const once = normalizeMathAndChem(inp);
    assert.equal(once, expected, `Failed on input: ${inp}`);
    // Strictly idempotent
    const twice = normalizeMathAndChem(once);
    assert.equal(twice, once, `Not idempotent on: ${inp}`);
  }

  const alreadyWrapped = String.raw`আগে থেকেই $\ce{H2SO4}$ এবং $25^\circ\text{C}$ আছে`;
  assert.equal(normalizeMathAndChem(alreadyWrapped), alreadyWrapped);
});

// 3. Literal newlines & tabs vs LaTeX commands
runTest("3. Literal \\n\\n and \\n- unescape preserving \\neq, \\text, \\theta, \\to", () => {
  const raw = String.raw`দেওয়া হলো:\n\n- বিক্রিয়া ১: $x \neq 0, \theta \to 30^\circ$\n- বিক্রিয়া ২: $\text{mol}$`;
  const out = unescapeLiteralNewlines(raw);
  assert.ok(out.includes("দেওয়া হলো:\n\n- বিক্রিয়া ১:"));
  assert.ok(out.includes("\\neq"));
  assert.ok(out.includes("\\theta"));
  assert.ok(out.includes("\\to"));
  assert.ok(out.includes("\\text{mol}"));
});

// 4. Duplicate code, duplicate Markdown table, and non-greedy placeholder isolation
runTest("4. Duplicate code/table stripping & non-greedy placeholder", () => {
  const dupCode = stripDuplicateFencedCode(
    "উদ্দীপক:\n```c\nint main() { return 0; }\n```",
    ["int main() {\n  return 0;\n}"]
  );
  assert.equal(dupCode, "উদ্দীপক:");

  const mdTable = "তথ্য:\n| পাত্র | মান |\n|---|---|\n| A | 10 |\nশেষ।";
  const stripped = stripMarkdownTables(mdTable);
  assert.equal(stripped.includes("|"), false);
  assert.ok(stripped.includes("তথ্য:"));
  assert.ok(stripped.includes("শেষ।"));

  const withPlaceholder = normalizeQuestionContent(
    "তাপমাত্রা 25^\\circ\\text{C}। [চিত্র যুক্ত করুন: কোষ] পরের বাক্য।"
  );
  assert.ok(withPlaceholder.includes("$25^\\circ\\text{C}$"));
  assert.ok(withPlaceholder.includes("[চিত্র যুক্ত করুন: কোষ]"));
});

// 5. Table & plain-text chemical/variable formatting
runTest("5. Table subscripts & plain readable formula", () => {
  const formatted = formatChemAndSubscripts(
    "P_3, V_1, mol L^-1, CH3COOH, Mg(OH)2, H2SO4, CO2"
  );
  assert.ok(formatted.includes("P₃"));
  assert.ok(formatted.includes("V₁"));
  assert.ok(formatted.includes("mol L⁻¹"));
  assert.ok(formatted.includes("CH₃COOH"));
  assert.ok(formatted.includes("Mg(OH)₂"));
  assert.ok(formatted.includes("H₂SO₄"));
  assert.ok(formatted.includes("CO₂"));

  const readable = toPlainReadableFormula(String.raw`\ce{Zn/Zn^{2+}} ও 25^\circ\text{C}`);
  assert.equal(readable.includes("\\ce"), false);
  assert.ok(readable.includes("Zn/Zn²⁺"));
  assert.ok(readable.includes("25°C"));
});

// 6. parseAiJson (LaTeX, C code, trailing comma, markdown fence, wrapper unwrap)
runTest("6. parseAiJson & unwrapJsonArray", () => {
  const fenced = `উত্তর:\n\`\`\`json\n{\n  "questions": [\n    {\n      "q": "$\\frac{1}{2} \\sin\\theta \\left(x\\right)$",\n      "code": "printf(\\"A\\\\n\\");",\n    },\n  ]\n}\n\`\`\``;
  const parsed = parseAiJson<{ questions: Array<{ q: string; code: string }> }>(fenced);
  const arr = unwrapJsonArray<{ q: string; code: string }>(parsed);
  assert.equal(arr.length, 1);
  assert.ok(arr[0].q.includes("\\frac{1}{2}"));
  assert.ok(arr[0].q.includes("\\theta"));
  assert.ok(arr[0].q.includes("\\right)"));
  assert.ok(arr[0].code.includes('printf("A\\n");'));
});

// 7. parseChapterRange & HSC chapter maps
runTest("7. parseChapterRange & Chemistry/Higher Math maps", () => {
  const chem2 = resolveTargetChapters("রসায়ন ২য় পত্র", "chapter 1 theke chapter 4");
  assert.equal(chem2.length, 4);
  assert.ok(chem2[0].name.includes("পরিবেশ রসায়ন"));
  assert.ok(chem2[3].name.includes("তড়িৎ রসায়ন"));

  const chem1 = resolveTargetChapters("রসায়ন ১ম পত্র", "অধ্যায় ১-৪");
  assert.equal(chem1.length, 4);

  const listCh = parseChapterRange(
    "1, 3, 5",
    getHscPaperPattern("উচ্চতর গণিত ১ম পত্র").chapters ?? []
  );
  assert.deepEqual(
    listCh.map((c) => c.number),
    [1, 3, 5]
  );
  assert.equal(listCh[0].section, "ক-বিভাগ");

  const math2 = getHscPaperPattern("উচ্চতর গণিত ২য় পত্র");
  assert.equal(math2.default_cq_structure, "3_parts");
  assert.equal(math2.chapters?.find((c) => c.number === 10)?.section, "খ-বিভাগ");
});

// 8. Diagram validators + cycle rejection + missing diagram + cross-reference ('ঘ')
runTest("8. Diagram validators, cycle rejection, missing diagram & cross-ref", () => {
  assert.ok(
    parseDiagramWithError({
      type: "galvanic_cell",
      anode_metal: "Zn",
      anode_solution: "ZnSO4",
      cathode_metal: "Cu",
      cathode_solution: "CuSO4",
    }).diagram
  );
  assert.ok(
    parseDiagramWithError({
      type: "titration_setup",
      burette_solution: "HCl",
      flask_solution: "Na2CO3",
    }).diagram
  );
  assert.ok(
    parseDiagramWithError({
      type: "gas_container",
      connected_stopcock: true,
      containers: [
        { id: "A", gas_name: "N2", volume: "2 L", pressure: "1.5 atm" },
        { id: "B", gas_name: "O2", volume: "3 L", pressure: "2.0 atm" },
      ],
    }).diagram
  );
  assert.ok(
    parseDiagramWithError({
      type: "chemical_reaction",
      equations: [{ ce: "N2 + 3H2 <=> 2NH3" }],
    }).diagram
  );
  const org = parseDiagramWithError({
    type: "organic_reaction",
    steps: [
      {
        reactants: [{ smiles: "CCBr", label: "ইথাইল ব্রোমাইড" }],
        arrow_top: "জলীয় NaOH",
        products: [{ smiles: "CCO", label: "ইথানল" }],
      },
      {
        reactants: [{ smiles: "CCBr", label: "ইথাইল ব্রোমাইড" }],
        arrow_top: "অ্যালকোহলীয় KOH",
        products: [{ smiles: "C=C", label: "ইথিন" }],
      },
    ],
  });
  assert.ok(org.diagram && org.diagram.type === "organic_reaction" && org.diagram.steps.length === 2);

  // Valid logic circuit Y = (A'B + AB')'
  const validCircuit = validateLogicCircuit({
    type: "logic_circuit",
    inputs: ["A", "B"],
    gates: [
      { id: "nA", gate: "NOT", inputs: ["A"] },
      { id: "nB", gate: "NOT", inputs: ["B"] },
      { id: "a1", gate: "AND", inputs: ["nA", "B"] },
      { id: "a2", gate: "AND", inputs: ["A", "nB"] },
      { id: "out", gate: "NOR", inputs: ["a1", "a2"] },
    ],
    output_from: "out",
  });
  assert.equal(validCircuit.valid, true);

  // Cyclic logic circuit MUST be rejected
  const cyclicCircuit = validateLogicCircuit({
    type: "logic_circuit",
    inputs: ["A"],
    gates: [
      { id: "g1", gate: "AND", inputs: ["A", "g2"] },
      { id: "g2", gate: "NOT", inputs: ["g1"] },
    ],
    output_from: "g2",
  });
  assert.equal(cyclicCircuit.valid, false);

  // Missing diagram detector + Cross-reference ('ঘ') detector
  const missingAndCrossRefIssues = checkQuestionIntegrity({
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    sub_difficulty_json: null,
    programming_lang: "none",
    stimulus_text: "উদ্দীপকের যৌগ 'A' এর বিক্রিয়া নিচে দেওয়া হলো:",
    stimulus_meta: {},
    prompt_data: {
      sub_questions: [
        { label: "গ", marks: 3, text: "যৌগ 'ঘ' কীভাবে তৈরি করবে?" },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified",
    verification_notes: null,
  });
  assert.ok(
    missingAndCrossRefIssues.some((msg) => msg.includes("stimulus_meta.diagram খালি"))
  );
  assert.ok(
    missingAndCrossRefIssues.some((msg) => msg.includes("'ঘ'"))
  );
});

// 9. All HSC subjects pattern checks & Bijoy tokenizer
runTest("9. All HSC subjects patterns & Bijoy tokenizer", () => {
  assert.equal(getHscPaperPattern("বাংলা ২য় পত্র").has_omr_mcq, false);
  assert.equal(getHscPaperPattern("ইংরেজি ১ম পত্র").has_omr_mcq, false);
  assert.equal(getHscPaperPattern("ইংরেজি ২য় পত্র").has_cq, false);
  assert.equal(getHscPaperPattern("বাংলা ১ম পত্র").board_mcq_count, 30);
  assert.equal(getHscPaperPattern("পদার্থবিজ্ঞান ১ম পত্র").board_cq_count, 8);
  assert.equal(getHscPaperPattern("জীববিজ্ঞান ২য় পত্র (প্রাণিবিজ্ঞান)").chapters?.length, 12);

  const runs = splitForBijoyRuns("বাংলাদেশ ও int main() { return 0; } এবং $F = ma$");
  assert.ok(runs.some((r) => r.isBijoy === true));
  assert.ok(runs.some((r) => r.isBijoy === false && r.text.includes("int main()")));
});

// 10. KaTeX dry-run validator (with mhchem)
runTest("10. validateKatexExpressions (valid + invalid detection)", () => {
  const ok = validateKatexExpressions(
    String.raw`সমীকরণ $\ce{N2(g) + 3H2(g) <=> 2NH3(g)}$, $E^\circ_{\text{cell}} = 1.10\text{ V}$, ও $$\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$$`
  );
  assert.equal(ok.valid, true, `Unexpected KaTeX errors: ${ok.errors.join(", ")}`);

  const bad = validateKatexExpressions(String.raw`ভাঙা সূত্র $\frac{1}{2$`);
  assert.equal(bad.valid, false);
});

// 11. CODE₀ token leak regression + legacy DB cleanup + raw g mol^-1 units
runTest("11. No CODE₀ token leak, legacy cleanup & raw g mol^-1 units", () => {
  const inlineCodeSample =
    "পাত্রের ঘনত্ব `1.84` এবং আয়তন `25 mL` ও ঘনমাত্রা `0.15 M` এবং `30 mL` নেওয়া হলো।";
  const norm = normalizeQuestionContent(inlineCodeSample);
  assert.equal(norm.includes("CODE"), false);
  assert.equal(norm.includes("\uE100"), false);
  assert.ok(norm.includes("1.84"));
  assert.ok(norm.includes("25 mL"));
  assert.ok(norm.includes("0.15 M"));
  assert.ok(norm.includes("30 mL"));

  const plain = toPlainReadableFormula(inlineCodeSample);
  assert.equal(plain.includes("CODE"), false);
  assert.equal(plain.includes("\uE100"), false);
  assert.ok(plain.includes("1.84"));
  assert.ok(plain.includes("25 mL"));
  assert.ok(plain.includes("0.15 M"));
  assert.ok(plain.includes("30 mL"));

  // Legacy DB-saved CODE₀ fallback cleanup
  const legacyCleaned = normalizeQuestionContent(
    "CODE₀1.84CODE₁25 mLCODE₂0.15 MCODE₃30 mL"
  );
  assert.equal(legacyCleaned.includes("CODE"), false);
  assert.ok(legacyCleaned.includes("1.84"));
  assert.ok(legacyCleaned.includes("25 mL"));

  // Q21 raw g mol^-1 & \, spacing units
  const rawUnits = String.raw`মোলার ভর 71\,\text{g mol}^{-1} এবং 28\,\text{g mol}^{-1}।`;
  const normUnits = normalizeQuestionContent(rawUnits);
  assert.ok(normUnits.includes(String.raw`$71\,\text{g mol}^{-1}$`));
  assert.ok(normUnits.includes(String.raw`$28\,\text{g mol}^{-1}$`));
  assert.equal(validateKatexExpressions(normUnits).valid, true);

  const plainUnits = toPlainReadableFormula(rawUnits);
  assert.equal(plainUnits.includes("\\text"), false);
  assert.equal(plainUnits.includes("\\,"), false);
  assert.ok(plainUnits.includes("71 g mol⁻¹"));
  assert.ok(plainUnits.includes("28 g mol⁻¹"));
});

// 12. Indic & Kannada script guard ('রক্ষিত' vs 'রক্\u0CBF\u0CA4')
runTest("12. Kannada & Indic script guard", () => {
  assert.equal(detectForbiddenScripts("রক্ষিত").hasForbidden, false);
  const kannadaLeak = detectForbiddenScripts("রক্\u0CBF\u0CA4");
  assert.equal(kannadaLeak.hasForbidden, true);
  assert.ok(kannadaLeak.scripts.includes("Kannada"));
});

// 13. Banglish/Bengali user intent overrides & MCQ diagram_mode='none' hard guard
runTest("13. parseUserIntentOverrides & MCQ diagram hard-guard", () => {
  const overrides = parseUserIntentOverrides(
    "",
    "citro jukto mcq debar dorkar nai... 2 uddipoker mcq..."
  );
  assert.equal(overrides.diagram_mode, "none");
  assert.equal(overrides.board_mcq_pattern, true);

  const mcqWithDiagramIssues = checkQuestionIntegrity(
    {
      question_type: "MCQ",
      difficulty_tier: "medium",
      style_tag: "standard",
      sub_difficulty_json: null,
      programming_lang: "none",
      stimulus_text: "নিচের কোষ ডায়াগ্রাম লক্ষ্য করো:",
      stimulus_meta: {
        diagram: {
          type: "galvanic_cell",
          anode_metal: "Zn",
          anode_solution: "ZnSO4",
          cathode_metal: "Cu",
          cathode_solution: "CuSO4",
        },
      },
      prompt_data: {
        question: "কোষটির EMF কত?",
        options: [
          { key: "ক", text: "1.10 V" },
          { key: "খ", text: "0.76 V" },
          { key: "গ", text: "0.34 V" },
          { key: "ঘ", text: "0.42 V" },
        ],
      },
      answer_data: { correct_key: "ক" },
      verification_status: "ai_verified",
      verification_notes: null,
    },
    { allowDiagram: false }
  );
  assert.ok(mcqWithDiagramIssues.length > 0);
  assert.ok(
    mcqWithDiagramIssues.some((msg) => msg.includes("চিত্র/ডায়াগ্রাম নিষিদ্ধ"))
  );
});

// 14. parseChapterDistributionPlan (Banglish + typos) & balanced 8-CQ across 6 ICT chapters
runTest("14. parseChapterDistributionPlan & balanced ICT 8-CQ distribution", () => {
  const promptText =
    "chapter 1 theke 1 ti cq, chapter 2 theke 1 ta cq, chapter 3 theke 2 ta cq, chapter 4 theke 2 ta cq, chapter 5 theke 1 ta cq kintu chapte 5 theke cq ta hobe kothin o ogatanugotik, chapter 6 theke 1 ta cq ja hobe kothin o ogatanugotik";
  const plan = parseChapterDistributionPlan(promptText, "", 6);
  assert.equal(plan.length, 6);
  assert.deepEqual(
    plan.map((p) => [p.chapterNumber, p.count]),
    [
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 2],
      [5, 1],
      [6, 1],
    ]
  );
  assert.equal(
    plan.reduce((acc, p) => acc + p.count, 0),
    8
  );
  assert.equal(plan[4].difficulty_tier, "hard_unconventional");
  assert.equal(plan[4].style_tag, "unconventional");
  assert.equal(plan[5].difficulty_tier, "hard_unconventional");
  assert.equal(plan[5].style_tag, "unconventional");

  // Default balanced distribution for 8 CQs across ICT chapters 1..6: max 2 per chapter
  const ictChapters = getHscPaperPattern("তথ্য ও যোগাযোগ প্রযুক্তি (ICT)").chapters ?? [];
  const balanced = buildBalancedChapterSlots(ictChapters, 8, true);
  assert.equal(balanced.length, 8);
  const countMap = new Map<number, number>();
  for (const ch of balanced) {
    countMap.set(ch.number, (countMap.get(ch.number) ?? 0) + 1);
  }
  for (let c = 1; c <= 6; c++) {
    const n = countMap.get(c) ?? 0;
    assert.ok(n >= 1 && n <= 2, `Chapter ${c} got ${n} CQs (expected 1..2)`);
  }
});

// 15. Boolean overbar (\bar{A}) & number base subscripts (1011_2, -73_(10), P_1)
runTest("15. Boolean overbar & base/panel subscripts (KaTeX + plain Word)", () => {
  const boolRaw = String.raw`সরলীকরণ করো: F = \bar{A}BC + AB\bar{C} + ABC এবং P_1 ও P_2 প্যানেলে 1011_2 ও -73_(10) দেওয়া আছে।`;
  const norm = normalizeQuestionContent(boolRaw);
  assert.ok(norm.includes(String.raw`$F = \bar{A}BC + AB\bar{C} + ABC$`));
  assert.ok(norm.includes("$P_1$"));
  assert.ok(norm.includes("$P_2$"));
  assert.ok(norm.includes("$1011_2$"));
  assert.ok(norm.includes("$(-73)_{10}$"));
  assert.equal(validateKatexExpressions(norm).valid, true);

  const plain = toPlainReadableFormula(boolRaw);
  assert.equal(plain.includes("\\bar"), false);
  assert.equal(plain.includes("_"), false);
  assert.ok(plain.includes("A\u0305"));
  assert.ok(plain.includes("1011₂"));
  assert.ok(plain.includes("(-73)₁₀"));
  assert.ok(plain.includes("P₁"));
});

// 16. repairCodeStringLiterals: broken 2-line C printf("\n") -> valid 1-line C
runTest("16. repairCodeStringLiterals fixes broken printf newline literal", () => {
  const brokenC = 'int main() {\n  printf("Result: %d\n", result);\n  return 0;\n}';
  const fixedC = repairCodeStringLiterals(brokenC);
  assert.ok(fixedC.includes('printf("Result: %d\\n", result);'));
  assert.equal(fixedC.includes('printf("Result: %d\n'), false);
});

// 17. SQL Answer-Leak Detector
runTest("17. SQL Answer-Leak Detector flags leaked SELECT query in stimulus", () => {
  const leakedSqlQuestion = {
    question_type: "CQ" as const,
    difficulty_tier: "hard_unconventional" as const,
    style_tag: "unconventional" as const,
    sub_difficulty_json: null,
    programming_lang: "none" as const,
    stimulus_text: "নিচে Orders টেবিলের তথ্য ও কুয়েরি দেওয়া হলো:",
    stimulus_meta: {
      code: "SELECT CustomerID, SUM(Amount) FROM Orders GROUP BY CustomerID HAVING SUM(Amount) > 5000;",
    },
    prompt_data: {
      sub_questions: [
        {
          label: "গ" as const,
          marks: 3,
          text: "যাদের মোট অর্ডার ৫০০০ টাকার বেশি তাদের তালিকা দেখানোর SQL কুয়েরি লেখো।",
        },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified" as const,
    verification_notes: null,
  };
  const leakMsg = detectAnswerLeakInStimulus(leakedSqlQuestion);
  assert.ok(leakMsg && leakMsg.includes("SQL SELECT"));
  const gateIssues = checkQuestionIntegrity(leakedSqlQuestion, { allowDiagram: true });
  assert.ok(gateIssues.some((m) => m.includes("SQL SELECT")));
});

// 19. Sectioned Banglish Higher Math Plan + allow_tables=false intent
runTest("19. Sectioned Banglish plan (ka/kha bivag + typos + no table)", () => {
  const banglish =
    "chapter 1 1 theke 5 ebong chapter 7 theke total 4 ta cq hobe ja ka bivage thakbe r chapter 6 theke 2 ta cq ebong chapter 8 theke 1 ta cq ebong chater 10 theke 1 ta cq ei total 4 ta cq kha bivage thakbe ebong cq gulote kono table data hobe na";

  const plan = parseChapterDistributionPlan(banglish, "", 10);
  const ka = plan.filter((e) => e.section === "ক-বিভাগ");
  const kha = plan.filter((e) => e.section === "খ-বিভাগ");

  assert.equal(
    ka.reduce((a, b) => a + b.count, 0),
    4,
    `Expected 4 CQs in ক-বিভাগ, got ${JSON.stringify(ka)}`
  );
  assert.ok(
    ka.every((e) => [1, 2, 3, 4, 5, 7].includes(e.chapterNumber)),
    `ক-বিভাগ chapters must come from pool {1..5, 7}, got ${JSON.stringify(ka)}`
  );
  assert.ok(
    ka.some((e) => e.chapterNumber === 7),
    "Expected chapter 7 to be included in ক-বিভাগ pool"
  );

  assert.deepEqual(
    kha.map((e) => [e.chapterNumber, e.count]),
    [
      [6, 2],
      [8, 1],
      [10, 1],
    ]
  );

  const intents = parseUserIntentOverrides(banglish, "");
  assert.equal(intents.allow_tables, false);
  assert.equal(getDefaultAllowTables("উচ্চতর গণিত ২য় পত্র"), false);
  assert.equal(getDefaultAllowTables("রসায়ন ২য় পত্র"), true);
});

// 20. Web viewer raw LaTeX & power auto-wrapping (Q5, Q6, Q7) + idempotency + KaTeX
runTest("20. Raw Higher Math LaTeX & power wrapping + KaTeX + plain Word", () => {
  const rawSamples = [
    String.raw`সমীকরণ 2\cos^2 \theta + 3\sin \theta = 3 যেখানে 0 \leq \theta \leq 2\pi।`,
    String.raw`যদি f(x) = \tan^{-1} x + \tan^{-1} y এবং \sin^{-1} x = \theta হয়।`,
    String.raw`দ্বিপদী রাশি f(x) = (ax^2 + 1/(bx))^n এবং (1+x)^n এর বিস্তৃতিতে x^4 ও x^1 এর সহগ নির্ণয় করো।`,
    String.raw`কনিকটির সমীকরণ x^2 - 4y^2 + 4x + 8y - 4 = 0।`,
  ];

  for (const raw of rawSamples) {
    const once = normalizeMathAndChem(raw);
    const twice = normalizeMathAndChem(once);
    assert.equal(twice, once, `Not idempotent on: ${raw}`);
    assert.ok(once.includes("$"), `Expected $...$ wrapping for: ${raw}`);
    const katexRes = validateKatexExpressions(once);
    assert.equal(
      katexRes.valid,
      true,
      `KaTeX error on "${once}": ${katexRes.errors.join(", ")}`
    );
    const plain = toPlainReadableFormula(raw);
    assert.equal(
      /\\[a-zA-Z]+/.test(plain),
      false,
      `Raw LaTeX command leaked in plain formula: ${plain}`
    );
  }
});

// 21. data_table answer-leak detector (e.g. 'সমাধান সেট' column)
runTest("21. data_table answer-leak detector flags সমাধান সেট leak", () => {
  const leakMsg = detectAnswerLeakInStimulus({
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    sub_difficulty_json: null,
    programming_lang: "none",
    stimulus_text: "অসমতা |2x - 5| < 3 দেওয়া আছে।",
    stimulus_meta: {
      diagram: {
        type: "data_table",
        headers: ["অসমতা", "সমাধান সেট"],
        rows: [["|2x - 5| < 3", "(1, 4)"]],
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "খ", marks: 4, text: "অসমতাটির সমাধান সেট নির্ণয় করো।" },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified",
    verification_notes: null,
  });
  assert.ok(leakMsg && leakMsg.includes("সমাধান সেট"));
});

// 18. AI Client 503 retry backoff + automatic fallback model switch (mocked fetch)
async function runAsyncTests() {
  const origFetch = globalThis.fetch;
  const origEnv = {
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL_CHEAP: process.env.AI_MODEL_CHEAP,
    AI_MODEL_VERIFY: process.env.AI_MODEL_VERIFY,
    AI_MODEL_FALLBACK: process.env.AI_MODEL_FALLBACK,
    AI_FALLBACK_BASE_URL: process.env.AI_FALLBACK_BASE_URL,
    AI_FALLBACK_API_KEY: process.env.AI_FALLBACK_API_KEY,
  };

  try {
    process.env.AI_BASE_URL = "https://mock-ai.local/v1";
    process.env.AI_API_KEY = "mock-key-for-unit-test";
    process.env.AI_MODEL_CHEAP = "gemini-3.5-flash-lite";
    process.env.AI_MODEL_VERIFY = "gemini-2.5-flash";
    process.env.AI_MODEL_FALLBACK = "gemini-2.5-flash-lite";
    delete process.env.AI_FALLBACK_BASE_URL;
    delete process.env.AI_FALLBACK_API_KEY;

    const calledModels: string[] = [];
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
        model?: string;
      };
      const reqModel = parsedBody.model ?? "unknown";
      calledModels.push(reqModel);

      if (reqModel === "gemini-3.5-flash-lite") {
        return new Response(
          JSON.stringify({
            error: { message: "This model is currently experiencing high demand." },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: { content: JSON.stringify({ ok: true, usedModel: reqModel }) },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const result = await callAiJson<{ ok: boolean; usedModel: string }>({
      modelTier: "cheap",
      messages: [{ role: "user", content: "test" }],
      retryDelaysMs: [5, 10, 15],
    });

    assert.equal(result.ok, true);
    assert.equal(result.usedModel, "gemini-2.5-flash-lite");
    // 1 initial + 3 retries on primary model (4 calls), then 1 call on fallback
    assert.equal(
      calledModels.filter((m) => m === "gemini-3.5-flash-lite").length,
      4
    );
    assert.equal(
      calledModels.filter((m) => m === "gemini-2.5-flash-lite").length,
      1
    );

    // Also test fallback to AI_MODEL_VERIFY when AI_MODEL_FALLBACK is unset
    delete process.env.AI_MODEL_FALLBACK;
    calledModels.length = 0;

    const result2 = await callAiJson<{ ok: boolean; usedModel: string }>({
      modelTier: "cheap",
      messages: [{ role: "user", content: "test2" }],
      retryDelaysMs: [5, 10],
    });
    assert.equal(result2.ok, true);
    assert.equal(result2.usedModel, "gemini-2.5-flash");
    assert.equal(
      calledModels.filter((m) => m === "gemini-3.5-flash-lite").length,
      3
    );
    assert.equal(
      calledModels.filter((m) => m === "gemini-2.5-flash").length,
      1
    );

    passed++;
    console.log(
      `PASS [${passed}]: 18. AI Client 503 retry backoff & fallback model switch`
    );
  } finally {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  console.log(`\nALL ${passed}/21 REGRESSION TEST SUITES PASSED!`);
}

runAsyncTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
