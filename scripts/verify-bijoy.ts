import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { Packer } from "docx";
import {
  buildBookletDocx,
  buildQuestionSetDocx,
} from "@/lib/export/docx-export";
import { buildBookletPagesEstimated } from "@/lib/export/booklet-paginator";
import { convertBengaliToBijoy } from "@/lib/export/unicode-to-bijoy";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";

/** Minimal pure-Node ZIP entry extractor (zero external deps). */
function readZipEntryUtf8(zipBuffer: Buffer, targetFileName: string): string | null {
  let offset = 0;
  while (offset + 30 <= zipBuffer.length) {
    if (zipBuffer.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(offset + 8);
    const compressedSize = zipBuffer.readUInt32LE(offset + 18);
    const nameLen = zipBuffer.readUInt16LE(offset + 26);
    const extraLen = zipBuffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const fileName = zipBuffer.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const dataStart = nameStart + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;

    if (fileName === targetFileName) {
      const slice = zipBuffer.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) return slice.toString("utf8");
      if (compressionMethod === 8) return inflateRawSync(slice).toString("utf8");
      return null;
    }
    offset = dataEnd;
  }
  return null;
}

const WORDS = [
  "টেস্ট",
  "স্টপকক",
  "স্ট্যান্ডার্ড",
  "তত্ত্ব",
  "প্রারম্ভিক",
  "সমন্বিত",
  "বিক্রিয়া",
  "উৎপন্ন",
  "অ্যালকোহলীয়",
  "মিশ্রণ",
  "বিশ্লেষণ",
  "সংযুক্ত",
  "ফ্ল্যাঙ্ক",
  "ফ্ল্যাস্ক",
  "সম্পূর্ণ",
  "পরীক্ষাগারে",
  "তড়িৎ",
  "অর্থাৎ",
  "সর্বোচ্চ",
  "সর্বোচ্চকরণ",
  "কব্জা",
] as const;

const EXACT_CHECKS: Readonly<Record<string, string>> = {
  টেস্ট: "‡U÷",
  স্টপকক: "÷cKK",
  স্ট্যান্ডার্ড: "÷¨vÛvW©",
  তত্ত্ব: "ZË¡",
  প্রারম্ভিক: "cÖviw¤¢K",
  সমন্বিত: "mgwš^Z",
  সর্বোচ্চ: "m‡ev©”P",
  সর্বোচ্চকরণ: "m‡ev©”PKiY",
  কব্জা: "Kâv",
};

console.log("=== Bijoy (SutonnyMJ) Word Conversion Audit ===");
for (const word of WORDS) {
  const out = convertBengaliToBijoy(word);
  console.log(`  ${word} => ${out}`);

  assert.equal(
    out.includes("&"),
    false,
    `Unmapped hasanta '&' found in "${word}" => "${out}"`
  );
  assert.equal(
    /[\u0980-\u09FF]/.test(out),
    false,
    `Leaked Unicode Bengali found in "${word}" => "${out}"`
  );
  assert.equal(
    out.includes("¯U"),
    false,
    `Wrong '¯U' (instead of '÷') found in "${word}" => "${out}"`
  );

  if (word in EXACT_CHECKS) {
    assert.equal(
      out,
      EXACT_CHECKS[word],
      `Exact SutonnyMJ mismatch for "${word}": expected "${EXACT_CHECKS[word]}", got "${out}"`
    );
  }
}

console.log("\n=== Bijoy .docx XML Leak & Subscript Verification ===");
const dummyMeta: ViewerQuestionSetMeta = {
  id: "bijoy-test",
  title: "HSC মডেল টেস্ট — প্রারম্ভিক ও সমন্বিত তত্ত্ব",
  institute_name: "ঢাকা কলেজ",
  paper_subject: "রসায়ন ২য় পত্র",
  chapter_topic: "তড়িৎ রসায়ন ও জৈব রসায়ন",
  duration_minutes: 40,
  total_marks: 20,
};

const dummyQuestions: ViewerQuestionItem[] = [
  {
    id: "q-bijoy-1",
    position: 1,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text:
      "স্টপকক খুলে 0.1MNa2CO3 এবং E°_cell ও E°_Zn/Zn²⁺ এবং S_N1 বিক্রিয়া বিশ্লেষণ করা হলো।",
    stimulus_meta: {
      diagram: {
        type: "organic_reaction",
        title: "যৌগ 'A' এর রাসায়নিক রূপান্তর",
        steps: [
          {
            reactants: [{ smiles: "CCBr", formula: "CH3CH2Br", label: "ইথাইল ব্রোমাইড" }],
            arrow_top: "জলীয় NaOH",
            products: [{ smiles: "CCO", formula: "CH3CH2OH", label: "ইথানল" }],
          },
        ],
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "সমন্বিত তত্ত্ব কী?" },
        { label: "খ", marks: 2, text: "$\\text{S}_\\text{N}1$, S_N1 ও E°_Ag/Ag⁺ ব্যাখ্যা করো।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "প্রারম্ভিক বিক্রিয়া সম্পন্ন হয়েছে।" },
        { label: "খ", text: "E°_cell = +1.10 V এবং S_N1 দুই ধাপে ঘটে।" },
      ],
    },
    verification_status: "ai_verified",
    verification_notes: "যাচাইকৃত।",
  },
];

async function runDocxChecks() {
  const doc = await buildQuestionSetDocx(dummyMeta, dummyQuestions, {
    fontMode: "bijoy",
    copyMode: "teacher",
    columns: 1,
    showDifficultyBadges: false,
  });

  const buffer = await Packer.toBuffer(doc);
  const xml = readZipEntryUtf8(buffer, "word/document.xml");
  assert.ok(xml, "word/document.xml missing in generated .docx");

  // 1. ZERO Unicode Bengali characters leaked anywhere in Bijoy .docx XML
  const leakedBn = xml.match(/[\u0980-\u09FF]+/g);
  assert.equal(
    leakedBn,
    null,
    `Leaked Unicode Bengali in Bijoy .docx XML: ${JSON.stringify(leakedBn)}`
  );

  // 2. ZERO raw `_`, `$`, or `\text` for E°_cell, E°_Zn/Zn²⁺, E°_Ag/Ag⁺, or $\text{S}_\text{N}1$
  assert.equal(xml.includes("E°_cell"), false, "Raw E°_cell leaked in .docx");
  assert.equal(xml.includes("S_N1"), false, "Raw S_N1 leaked in .docx");
  assert.equal(xml.includes("E°_Ag/Ag⁺"), false, "Raw E°_Ag/Ag⁺ leaked in .docx");
  assert.equal(xml.includes("\\text"), false, "Raw \\text leaked in .docx");
  assert.equal(xml.includes("$"), false, "Raw $ delimiter leaked in .docx");

  // 3. Real Word subscript XML present + 4-slot SutonnyMJ font present
  assert.ok(
    xml.includes('w:val="subscript"'),
    "Expected Word subscript <w:vertAlign w:val=\"subscript\"/> in .docx"
  );
  assert.ok(
    xml.includes('w:ascii="SutonnyMJ"') &&
      xml.includes('w:hAnsi="SutonnyMJ"') &&
      xml.includes('w:cs="SutonnyMJ"') &&
      xml.includes('w:eastAsia="SutonnyMJ"'),
    "Expected 4-slot SutonnyMJ font attributes in .docx"
  );

  console.log("  Bijoy .docx XML: 0 leaked Unicode Bengali, 0 raw '_', 4-slot SutonnyMJ OK, real Word subScript OK!");

  // 4. Higher Math 2nd Paper 8-CQ Bijoy Booklet LaTeX & Compact Packing Check
  console.log("\n=== Higher Math 8-CQ Bijoy Booklet LaTeX, ^n Superscript & 4-Page Fit Check ===");
  const mathMeta: ViewerQuestionSetMeta = {
    id: "hm2-bijoy-booklet",
    title: "উচ্চতর গণিত ২য় পত্র — বোর্ড মডেল টেস্ট",
    institute_name: "নটর ডেম কলেজ",
    paper_subject: "উচ্চতর গণিত ২য় পত্র",
    chapter_topic: "অধ্যায় ১–১০",
    duration_minutes: 155,
    total_marks: 50,
  };

  const mathCqs: ViewerQuestionItem[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `hm2-q-${idx + 1}`,
    position: idx + 1,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text:
      idx % 2 === 0
        ? String.raw`ধরি $x, y \in \mathbb{R}$, $\alpha^2 + \beta^2 + \gamma^2 = 14$, এবং $(ax^2 + \frac{1}{bx})^n$ একটি দ্বিপদী রাশি। সর্বোচ্চকরণ ও কব্জা বলের সাম্যাবস্থা বিবেচনা করো।`
        : String.raw`দেওয়া আছে $2\cos^2 \theta + 3\sin \theta = 3$, যেখানে $0 \leq \theta \leq 2\pi$, $f(x) = \tan^{-1} x + \tan^{-1} y$, এবং $\sin^{-1} x = \theta$।`,
    stimulus_meta: {},
    prompt_data: {
      section: idx < 4 ? "ক-বিভাগ" : "খ-বিভাগ",
      sub_questions: [
        { label: "ক", marks: 2, text: String.raw`$x \in \mathbb{R}$ হলে $|2x - 5| < 3$ সমাধান করো।` },
        { label: "খ", marks: 4, text: String.raw`$(ax^2 + \frac{1}{bx})^n$ বিস্তৃতিতে $x$-বর্জিত পদ নির্ণয় করো।` },
        { label: "গ", marks: 4, text: String.raw`$2\cos^2 \theta + 3\sin \theta = 3$ ($0 \leq \theta \leq 2\pi$) ও $\sin^{-1} x = \theta$ সমাধান করো।` },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified",
    verification_notes: null,
  }));

  const estMath = buildBookletPagesEstimated(mathMeta, mathCqs, "a4_fold", {
    includeAnswers: false,
    safetyBufferRatio: 0.1,
  });
  console.log(
    `  Higher Math 8-CQ a4_fold packing: ${estMath.contentPages.length} content pages -> ${estMath.paddedPages.length} booklet pages (${estMath.paddedPages.length / 2} landscape spreads)`
  );
  assert.equal(
    estMath.paddedPages.length,
    4,
    `Expected 8 Higher Math CQs on a4_fold Option 3 to pack into 4 panels (2 Word A4 Landscape pages: 4|1, 2|3), got ${estMath.paddedPages.length}`
  );

  const mathBookletDoc = await buildBookletDocx(mathMeta, mathCqs, {
    fontMode: "bijoy",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
  });
  const mathBuf = await Packer.toBuffer(mathBookletDoc);
  const mathXml = readZipEntryUtf8(mathBuf, "word/document.xml");
  assert.ok(mathXml, "word/document.xml missing in Higher Math Bijoy booklet");

  // ZERO backslash LaTeX commands remaining
  const leakedLatex = mathXml.match(/\\[a-zA-Z]+/g);
  assert.equal(
    leakedLatex,
    null,
    `Leaked raw LaTeX commands in Higher Math Bijoy .docx: ${JSON.stringify(leakedLatex?.slice(0, 8))}`
  );

  // ZERO raw ^n remaining, real Word superscript present
  assert.equal(mathXml.includes("^n"), false, "Raw ^n leaked in Higher Math .docx");
  assert.ok(
    mathXml.includes('w:val="superscript"'),
    "Expected Word superscript <w:vertAlign w:val=\"superscript\"/> for ^n"
  );

  // ZERO leaked Unicode Bengali
  const leakedMathBn = mathXml.match(/[\u0980-\u09FF]+/g);
  assert.equal(
    leakedMathBn,
    null,
    `Leaked Unicode Bengali in Higher Math Bijoy .docx: ${JSON.stringify(leakedMathBn?.slice(0, 5))}`
  );

  // Cambria Math font present for ∈, ℝ, α, β, γ, θ, π, ≤
  assert.ok(
    mathXml.includes('w:ascii="Cambria Math"') && mathXml.includes("∈") && mathXml.includes("ℝ"),
    "Expected Cambria Math font runs for Unicode math symbols"
  );

  // 2 landscape spreads (1 A4 sheet = 4 A5 panels: 4|1 and 2|3, 0 blank pages)
  const mathPgSz = mathXml.match(/<w:pgSz[^>]+>/g) ?? [];
  assert.equal(mathPgSz.length, 2, `Expected 2 landscape spreads (1 A4 sheet Option 3), got ${mathPgSz.length}`);

  console.log("  Higher Math Bijoy Booklet: 0 raw \\latex, 0 raw ^n (real superScript OK), Cambria Math OK, 0 leaked Unicode Bengali, 4 panels (2 Word A4 Landscape pages: 4|1 & 2|3, 0 blank) OK!");
  console.log("\nALL BIJOY & DOCX CHECKS PASSED!");
}

runDocxChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
