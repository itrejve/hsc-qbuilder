import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { Packer } from "docx";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import { buildMcqFlatA4Docx } from "@/lib/export/docx-export";
import { paginateMcqBoard2Page } from "@/lib/export/mcq-board-layout";
import {
  deduplicateStimulusAndQuestion,
  detectDuplicateMcqOptions,
  tokenizeRichContent,
} from "@/lib/rendering/rich-token-pipeline";

function readZipEntryUtf8(zipBuffer: Buffer, targetFileName: string): string | null {
  let offset = 0;
  while (offset + 30 <= zipBuffer.length) {
    if (zipBuffer.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(offset + 8);
    const compressedSize = zipBuffer.readUInt32LE(offset + 18);
    const nameLen = zipBuffer.readUInt16LE(offset + 26);
    const extraLen = zipBuffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const fileName = zipBuffer
      .subarray(nameStart, nameStart + nameLen)
      .toString("utf8");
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

function makeMcq(
  pos: number,
  question: string,
  options: [string, string, string, string],
  extra?: {
    stimulus_text?: string | null;
    stimulus_meta?: Record<string, unknown>;
    code_blocks?: Array<{ lang: "c" | "python" | "html" | "sql"; code: string }>;
  }
): ViewerQuestionItem {
  return {
    id: `univ-mcq-${pos}`,
    position: pos,
    question_type: "MCQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text: extra?.stimulus_text ?? null,
    stimulus_meta: extra?.stimulus_meta ?? {},
    prompt_data: {
      question,
      options: [
        { key: "ক", text: options[0] },
        { key: "খ", text: options[1] },
        { key: "গ", text: options[2] },
        { key: "ঘ", text: options[3] },
      ],
      code_blocks: extra?.code_blocks,
    },
    answer_data: { correct_key: "ক", explanation: "ব্যাখ্যা" },
    verification_status: "ai_verified",
    verification_notes: null,
  };
}

function build25ForSubject(
  subject: string,
  specialMaker: (pos: number) => ViewerQuestionItem
): ViewerQuestionItem[] {
  return Array.from({ length: 25 }, (_, i) => specialMaker(i + 1));
}

const SUBJECT_FIXTURES: Array<{
  name: string;
  meta: ViewerQuestionSetMeta;
  subjectCode: string;
  isEnglish: boolean;
  questions: ViewerQuestionItem[];
  extraXmlAssert?: (bijoyXml: string, unicodeXml: string) => void;
}> = [
  {
    name: "১. রসায়ন ২য় পত্র",
    subjectCode: "১৭৭",
    isEnglish: false,
    meta: {
      id: "univ-chem",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "রসায়ন ২য় পত্র",
      chapter_topic: "অধ্যায় ১–৪",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("রসায়ন ২য় পত্র", (pos) => {
      if (pos === 7) {
        return makeMcq(
          pos,
          "সঠিক তথ্য নির্বাচন কর: i. Na₂CO₃ প্রাইমারি স্ট্যান্ডার্ড ii. H2C2O4.2H2O অক্সালিক এসিড iii. d_{z^2} অরবিটাল অক্ষীয় নিচের কোনটি সঠিক?",
          ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"]
        );
      }
      if (pos === 16) {
        return makeMcq(
          pos,
          "Zn|Zn2+ || Cu2+ | Cu কোষটির E°Zn²⁺/Zn = -0.76 V ও E°Cu²⁺/Cu = +0.34 V হলে E°cell কত?",
          ["+1.10 V", "-1.10 V", "+0.42 V", "-0.42 V"],
          {
            stimulus_text: "27°C তাপমাত্রায় গ্যালভানিক কোষ ও গ্যাসের ঘনত্ব d = P × M/RT।",
            stimulus_meta: {
              shared_group_id: "chem-16-17",
              group_label: "নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:",
            },
          }
        );
      }
      if (pos === 17) {
        return makeMcq(
          pos,
          "বিক্রিয়ার হার ধ্রুবকের একক K-1 mol-1 এবং $\\text{mol}$ এককে ঘনমাত্রা কত?",
          ["0.1 M", "0.2 M", "0.5 M", "1.0 M"],
          { stimulus_meta: { shared_group_id: "chem-16-17" } }
        );
      }
      if (pos === 24) {
        return makeMcq(
          pos,
          "উদ্দীপকের সাম্যাবস্থায় চাপ বাড়ালে বিক্রিয়া কোন দিকে সরে?",
          ["ডান দিকে", "বাম দিকে", "অপরিবর্তিত", "শূন্য"],
          {
            stimulus_text: "N₂ + 3H₂ ⇌ 2NH₃; ΔH = -92 kJ mol⁻¹।",
            stimulus_meta: {
              shared_group_id: "chem-24-25",
              group_label: "নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:",
            },
          }
        );
      }
      if (pos === 25) {
        return makeMcq(
          pos,
          "উদ্দীপকের বিক্রিয়াটি কোন ধরনের?",
          ["তাপোৎপাদী", "তাপহারী", "অম্ল-ক্ষার", "প্রতিস্থাপন"],
          { stimulus_meta: { shared_group_id: "chem-24-25" } }
        );
      }
      return makeMcq(
        pos,
        `প্রশ্ন ${pos}: 25°C তাপমাত্রায় H₂SO₄ ও Na₂O-এর বিক্রিয়ায় উৎপন্ন যৌগ কোনটি?`,
        ["Na₂SO₄", "NaOH", "SO₂", "H₂O"]
      );
    }),
    extraXmlAssert: (bijoyXml, unicodeXml) => {
      assert.equal(unicodeXml.includes("7 ও 8"), false, "Chemistry stale 7 ও 8 leaked");
      assert.ok(unicodeXml.includes("১৬ ও ১৭") && unicodeXml.includes("২৪ ও ২৫"));
      assert.equal(bijoyXml.includes("K-1"), false, "Chemistry raw K-1 leaked");
      assert.equal(bijoyXml.includes("Zn2+"), false, "Chemistry raw Zn2+ leaked");
      assert.ok(bijoyXml.includes("<m:oMath>") && bijoyXml.includes("<m:f>"));
    },
  },
  {
    name: "২. ICT (C ও Python)",
    subjectCode: "২৭৫",
    isEnglish: false,
    meta: {
      id: "univ-ict",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "তথ্য ও যোগাযোগ প্রযুক্তি (ICT)",
      chapter_topic: "অধ্যায় ৩ ও ৫",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("ICT", (pos) => {
      if (pos === 5) {
        return makeMcq(
          pos,
          "উপরের C কোডটির আউটপুট কত হবে?",
          ["1", "0", "5", "Error"],
          {
            code_blocks: [
              {
                lang: "c",
                code: "int x_val = 5;\nif (x_val <= 10 && x_val != 0 || (x_val | 1)) printf(\"1\");",
              },
            ],
          }
        );
      }
      if (pos === 14) {
        return makeMcq(
          pos,
          "পাইথন ফাংশন `def calc(n) -> int:`-এর রিটার্ন টাইপ কী?",
          ["int", "str", "float", "bool"]
        );
      }
      return makeMcq(
        pos,
        `প্রশ্ন ${pos}: বুলিয়ান অ্যালজেব্রায় (A + B)' এর সমতুল্য কোনটি?`,
        ["A' · B'", "A' + B'", "A · B", "A + B"]
      );
    }),
    extraXmlAssert: (bijoyXml) => {
      assert.ok(bijoyXml.includes("Consolas"), "ICT code block must use Consolas");
      assert.ok(bijoyXml.includes("x_val"), "ICT underscore identifier must stay intact");
      assert.ok(bijoyXml.includes("&lt;=") && bijoyXml.includes("!="), "ICT C operators <= and != must stay intact");
    },
  },
  {
    name: "৩. পদার্থবিজ্ঞান ১ম পত্র",
    subjectCode: "১৭৪",
    isEnglish: false,
    meta: {
      id: "univ-phy",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "পদার্থবিজ্ঞান ১ম পত্র",
      chapter_topic: "অধ্যায় ২–৮",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("পদার্থবিজ্ঞান ১ম পত্র", (pos) =>
      makeMcq(
        pos,
        `প্রশ্ন ${pos}: θ = 30°, λ = 500 nm, R = 10 Ω ও Δv = 5 m s-2 হলে ত্বরণ ও কম্পাঙ্ক কত?`,
        ["9.8 m s-2", "4.9 m s-2", "19.6 m s-2", "0 m s-2"]
      )
    ),
    extraXmlAssert: (bijoyXml) => {
      assert.equal(bijoyXml.includes("s-2"), false, "Physics m s-2 must convert to native superscript");
    },
  },
  {
    name: "৪. উচ্চতর গণিত ১ম পত্র",
    subjectCode: "২৬৫",
    isEnglish: false,
    meta: {
      id: "univ-math",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "উচ্চতর গণিত ১ম পত্র",
      chapter_topic: "অধ্যায় ১–১০",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("উচ্চতর গণিত ১ম পত্র", (pos) =>
      makeMcq(
        pos,
        `প্রশ্ন ${pos}: d/dx (x^2) এবং ∫ √(1 - x^2) dx, যেখানে 0 ≤ x ≤ π ও x ≠ 0, এর মান কত?`,
        ["2x", "x^2", "±1/2", "∞"]
      )
    ),
    extraXmlAssert: (bijoyXml) => {
      assert.ok(bijoyXml.includes("<m:oMath>") && bijoyXml.includes("<m:f>"), "Higher Math d/dx & 1/2 must render OMML fraction");
    },
  },
  {
    name: "৫. জীববিজ্ঞান ১ম পত্র",
    subjectCode: "১৭৮",
    isEnglish: false,
    meta: {
      id: "univ-bio",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "জীববিজ্ঞান ১ম পত্র",
      chapter_topic: "অধ্যায় ১–৯",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("জীববিজ্ঞান ১ম পত্র", (pos) =>
      makeMcq(
        pos,
        `প্রশ্ন ${pos}: Oryza sativa ও Mangifera indica কোন গোত্রের উদ্ভিদ?`,
        ["Poaceae", "Malvaceae", "Solanaceae", "Fabaceae"]
      )
    ),
  },
  {
    name: "৬. বাংলা ১ম পত্র",
    subjectCode: "১০১",
    isEnglish: false,
    meta: {
      id: "univ-bn",
      title: "HSC মডেল টেস্ট ২০২৬",
      institute_name: "আদর্শ কলেজ",
      paper_subject: "বাংলা ১ম পত্র",
      chapter_topic: "গদ্য ও পদ্য",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("বাংলা ১ম পত্র", (pos) =>
      makeMcq(
        pos,
        `প্রশ্ন ${pos}: "অপরিচিতা" গল্পে কল্যাণীর পিতার নাম কী ছিল?`,
        ["শম্ভুনাথ সেন", "হরীশ", "বিনুদাদা", "অনুপম"]
      )
    ),
  },
  {
    name: "৭. ইংরেজি ১ম পত্র",
    subjectCode: "107",
    isEnglish: true,
    meta: {
      id: "univ-en",
      title: "HSC Model Test 2026",
      institute_name: "Ideal College",
      paper_subject: "English 1st Paper",
      chapter_topic: "Unit 1–5",
      duration_minutes: 25,
      total_marks: 25,
    },
    questions: build25ForSubject("English 1st Paper", (pos) =>
      makeMcq(
        pos,
        `Question ${pos}: What is the writer's main purpose in "The Unforgettable History"?`,
        ["Freedom", "Trade", "Travel", "Sports"]
      )
    ),
    extraXmlAssert: (bijoyXml) => {
      assert.equal(bijoyXml.includes("SutonnyMJ"), false, "English paper must have 0 SutonnyMJ runs!");
      assert.ok(bijoyXml.includes("writer's") || bijoyXml.includes("writer&apos;s"));
    },
  },
];

async function runUniversalMcqAudit() {
  console.log("=== 1. Pre-Bijoy Semantic Token Routing, Dedup & Option Duplicate Checks ===");

  // Pre-Bijoy routing check: English formulas, Roman numerals, Greek & ICT code NEVER route to `bengali`
  const chemTokens = tokenizeRichContent(
    "Zn|Zn2+ || Cu2+ | Cu কোষে E°Zn²⁺/Zn ও K-1 mol-1 এবং i. প্রথম ii. দ্বিতীয়"
  );
  const bengaliOnly = chemTokens
    .filter((t) => t.kind === "bengali")
    .map((t) => t.text)
    .join(" ");
  assert.equal(
    /[A-Za-z0-9|°²⁺→⇌]/.test(bengaliOnly),
    false,
    `English/formula leaked into pre-Bijoy bengali tokens: "${bengaliOnly}"`
  );
  assert.ok(chemTokens.some((t) => t.kind === "italic" && t.text === "i."));
  assert.ok(chemTokens.some((t) => t.kind === "sup" && t.text === "-1"));

  const ictTokens = tokenizeRichContent("```c\nint a_1 = 0; if (a_1 <= 5 && a_1 != 2) a_1 = a_1 | 1;\n```");
  assert.equal(ictTokens.length, 1);
  assert.equal(ictTokens[0].kind, "code");
  assert.ok(ictTokens[0].text.includes("a_1 <= 5 && a_1 != 2"));

  // Stem-question deduplicator check
  const dedup = deduplicateStimulusAndQuestion(
    "25°C তাপমাত্রায় 0.1 M NaOH দ্রবণ নেওয়া হলো। দ্রবণটির pH মান কত?",
    "দ্রবণটির pH মান কত?"
  );
  assert.equal(dedup.stimulus.includes("pH মান কত"), false, "Repeated question sentence must be stripped from stem");

  // Option duplicate validator check: CH3COCH2CH3 === CH3CH2COCH3 AND 0.5 === 0.50
  const dupOrg = detectDuplicateMcqOptions([
    { key: "ক", text: "CH3COCH2CH3" },
    { key: "খ", text: "CH3CH2COCH3" },
    { key: "গ", text: "CH3CHO" },
    { key: "ঘ", text: "HCOOH" },
  ]);
  assert.equal(dupOrg.hasDuplicates, true, "Must detect CH3COCH2CH3 ≡ CH3CH2COCH3");

  const dupNum = detectDuplicateMcqOptions([
    { key: "ক", text: "0.5" },
    { key: "খ", text: "0.50" },
    { key: "গ", text: "1.5" },
    { key: "ঘ", text: "2.0" },
  ]);
  assert.equal(dupNum.hasDuplicates, true, "Must detect 0.5 ≡ 0.50");

  console.log("  PASS: Pre-Bijoy semantic routing, ICT code isolation, stem dedup, and CH3COCH2CH3/0.50 duplicate detection OK!");

  console.log("\n=== 2. All 7 HSC Subjects 25-MCQ 2-Page Board XML & Fill% Audit ===");
  for (const fx of SUBJECT_FIXTURES) {
    const { pages } = paginateMcqBoard2Page(fx.questions, {
      includeAnswers: false,
      isEnglish: fx.isEnglish,
    });
    assert.equal(pages.length, 2, `${fx.name}: expected EXACTLY 2 A4 Portrait pages, got ${pages.length}`);
    assert.equal(pages[0].totalQuestions + pages[1].totalQuestions, 25);
    assert.ok(
      pages[0].totalQuestions >= 10 && pages[0].totalQuestions <= 13,
      `${fx.name}: Page 1 must have 10–13 MCQs, got ${pages[0].totalQuestions}`
    );

    const bijoyDoc = await buildMcqFlatA4Docx(fx.meta, fx.questions, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 2,
      mcqFlatA4: true,
      subjectCode: fx.subjectCode,
      setCode: "ক",
    });
    const unicodeDoc = await buildMcqFlatA4Docx(fx.meta, fx.questions, {
      fontMode: "unicode",
      copyMode: "student",
      columns: 2,
      mcqFlatA4: true,
      subjectCode: fx.subjectCode,
      setCode: "ক",
    });

    const bijoyBuf = await Packer.toBuffer(bijoyDoc);
    const unicodeBuf = await Packer.toBuffer(unicodeDoc);
    const bijoyXml = readZipEntryUtf8(bijoyBuf, "word/document.xml") ?? "";
    const unicodeXml = readZipEntryUtf8(unicodeBuf, "word/document.xml") ?? "";
    const stylesXml = readZipEntryUtf8(bijoyBuf, "word/styles.xml") ?? "";

    // 1. docDefaults NEVER SutonnyMJ
    const docDefaults = stylesXml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] ?? "";
    assert.equal(docDefaults.includes("SutonnyMJ"), false, `${fx.name}: docDefaults must not be SutonnyMJ`);

    // 2. Exact 2 Word A4 Portrait pages, 0 <w:u>, 0 <w:pBdr>, <w:noProof/> intact, 0 "পর পৃষ্ঠা দ্রষ্টব্য"
    const pgSz = bijoyXml.match(/<w:pgSz[^>]+>/g) ?? [];
    assert.equal(pgSz.length, 2, `${fx.name}: expected 2 A4 Portrait pages`);
    assert.equal(bijoyXml.includes('w:orient="landscape"'), false);
    assert.equal((bijoyXml.match(/<w:u[\s/>]/g) ?? []).length, 0, `${fx.name}: 0 <w:u>`);
    assert.equal((bijoyXml.match(/<w:pBdr[\s/>]/g) ?? []).length, 0, `${fx.name}: 0 <w:pBdr>`);
    assert.ok((bijoyXml.match(/<w:noProof[\s/>]/g) ?? []).length > 40, `${fx.name}: <w:noProof/>`);
    assert.equal(bijoyXml.includes("পর পৃষ্ঠা দ্রষ্টব্য"), false);

    // 3. SutonnyMJ runs have 0 forbidden Unicode symbols/operators
    if (!fx.isEnglish) {
      assert.equal(bijoyXml.match(/[\u0980-\u09FF]+/g), null, `${fx.name}: 0 leaked Unicode Bengali in Bijoy`);
      const sutRuns =
        bijoyXml.match(/<w:r>(?:(?!<\/w:r>)[\s\S])*?SutonnyMJ(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g) ?? [];
      for (const run of sutRuns) {
        const t = run.match(/<w:t[^>]*>([^<]*)<\/w:t>/)?.[1] ?? "";
        assert.equal(
          /[⁰⁺⁻→—⇌α-ωΑ-Ω≠≤≥≈√∫∞]|&lt;|&gt;|\|\||\\text|_\{|(?:^|\s)(?:iii|ii|i)\./.test(t),
          false,
          `${fx.name}: forbidden Unicode symbol leaked into SutonnyMJ run: "${t}"`
        );
      }
    }

    if (fx.extraXmlAssert) {
      fx.extraXmlAssert(bijoyXml, unicodeXml);
    }

    console.log(
      `  PASS ${fx.name}: 2 A4 Portrait pages | P1: Q1–Q${pages[0].lastQuestionNumber} (${pages[0].leftFillPercent}%/${pages[0].rightFillPercent}%) | P2: Q${pages[1].firstQuestionNumber}–Q25 (${pages[1].leftFillPercent}%/${pages[1].rightFillPercent}%) | XML OK`
    );
  }

  console.log("\nALL 7/7 UNIVERSAL 25-MCQ BOARD XML & LAYOUT CHECKS PASSED!");
}

runUniversalMcqAudit().catch((err) => {
  console.error(err);
  process.exit(1);
});
