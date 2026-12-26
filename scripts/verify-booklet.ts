import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { Packer } from "docx";
import { Molecule } from "openchemlib";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  buildBookletSpreads,
  detectQuestionSetKind,
  getDefaultLayoutForKind,
  toBanglaDigits,
} from "@/lib/export/booklet-imposition";
import { buildBookletPagesEstimated } from "@/lib/export/booklet-paginator";
import {
  formatReagentLabel,
  renderApparatusSvgString,
  repairOrganicSmiles,
  sanitizeOrganicCaption,
} from "@/lib/export/chemistry-apparatus-svg-string";
import {
  buildBookletDocx,
  buildMcqFlatA4Docx,
} from "@/lib/export/docx-export";
import {
  expandMultiIsomerProducts,
  fixTollensProducts,
  getMaskedMoleculeBoxLabel,
  inferDiagramFromText,
  normalizeMeasurementPunctuation,
  sanitizeDiagramForAntiLeak,
  toMonochromeOpenChemSvg,
} from "@/lib/export/text-to-diagram-parser";

function readZipEntryUtf8(zipBuffer: Buffer, targetFileName: string): string | null {
  let offset = 0;
  while (offset + 30 <= zipBuffer.length) {
    if (zipBuffer.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(offset + 8);
    const compressedSize = zipBuffer.readUInt16LE(offset + 18)
      ? zipBuffer.readUInt32LE(offset + 18)
      : zipBuffer.readUInt32LE(offset + 18);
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

console.log("=== 1. Saddle-Stitch Booklet Imposition Math ===");
const impositionCases: Array<{
  input: number;
  expectedTotal: number;
  expectedPairs: Array<[number, number]>;
}> = [
  {
    input: 3,
    expectedTotal: 4,
    expectedPairs: [
      [4, 1],
      [2, 3],
    ],
  },
  {
    input: 4,
    expectedTotal: 4,
    expectedPairs: [
      [4, 1],
      [2, 3],
    ],
  },
  {
    input: 5,
    expectedTotal: 8,
    expectedPairs: [
      [8, 1],
      [2, 7],
      [6, 3],
      [4, 5],
    ],
  },
  {
    input: 8,
    expectedTotal: 8,
    expectedPairs: [
      [8, 1],
      [2, 7],
      [6, 3],
      [4, 5],
    ],
  },
  {
    input: 9,
    expectedTotal: 12,
    expectedPairs: [
      [12, 1],
      [2, 11],
      [10, 3],
      [4, 9],
      [8, 5],
      [6, 7],
    ],
  },
];

for (const tc of impositionCases) {
  const res = buildBookletSpreads(tc.input);
  assert.equal(res.totalPages, tc.expectedTotal);
  assert.deepEqual(
    res.spreads.map((s) => [s.leftPage, s.rightPage]),
    tc.expectedPairs,
    `Mismatch for ${tc.input} pages`
  );
  assert.equal(res.getAllFronts().length, res.sheetCount);
  assert.equal(res.getAllBacks().length, res.sheetCount);
  console.log(
    `  PASS: ${tc.input} pages -> M=${res.totalPages}, spreads=${JSON.stringify(tc.expectedPairs)}`
  );
}

assert.equal(toBanglaDigits(275), "২৭৫");

console.log("\n=== 2. 6-Page Booklet Unicode & Bijoy (.docx) Landscape Verification ===");

const dummyMeta: ViewerQuestionSetMeta = {
  id: "booklet-verify-set",
  title: "HSC বোর্ড বুকলেট মডেল টেস্ট ২০২৬",
  institute_name: "ঢাকা কলেজ",
  paper_subject: "রসায়ন ২য় পত্র",
  chapter_topic: "অধ্যায় ১–৪ (পূর্ণাঙ্গ বোর্ড মান)",
  duration_minutes: 155,
  total_marks: 50,
};

// Construct 8 rich CQ questions so a4_fold packs cleanly into 6–8 content pages (2 sheets = 4 landscape spreads)
const dummyCqQuestions: ViewerQuestionItem[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `bq-${idx + 1}`,
  position: idx + 1,
  question_type: "CQ",
  difficulty_tier: idx % 3 === 0 ? "easy" : idx % 3 === 1 ? "medium" : "hard_unconventional",
  style_tag: "standard",
  stimulus_text: `উদ্দীপক ${idx + 1}: পরীক্ষাগারে 25°C তাপমাত্রায় 100 mL 0.1 M Na₂CO₃ দ্রবণ এবং 0.2 M HCl দ্রবণ নিয়ে টাইট্রেশন ও গ্যালভানিক কোষ (Zn/Zn²⁺ || Cu²⁺/Cu) বিশ্লেষণ করা হলো। এখানে প্রারম্ভিক ও সমন্বিত তত্ত্ব অনুযায়ী বিক্রিয়ার হার এবং প্রমাণ কোষ বিভব E°_cell = +1.10 V নির্ণয় করা যায়।`,
  stimulus_meta:
    idx % 4 === 0
      ? {
          diagram: {
            type: "data_table",
            title: `পরীক্ষণ সারণি ${idx + 1}`,
            headers: ["পাত্র", "আয়তন", "ঘনমাত্রা"],
            rows: [
              ["A", "25 mL", "0.1 M Na₂CO₃"],
              ["B", "30 mL", "0.2 M HCl"],
            ],
          },
        }
      : {},
  prompt_data: {
    sub_questions: [
      { label: "ক", marks: 1, text: "প্রাইমারি স্ট্যান্ডার্ড পদার্থ কাকে বলে?" },
      { label: "খ", marks: 2, text: "লবণ সেতুর ভূমিকা ও S_N1 বিক্রিয়ার ধাপ ব্যাখ্যা করো।" },
      { label: "গ", marks: 3, text: "উদ্দীপকের মিশ্রণের প্রকৃতি ও অবশিষ্ট দ্রবণের ঘনমাত্রা নির্ণয় করো।" },
      { label: "ঘ", marks: 4, text: "উদ্দীপকের কোষটিতে স্বতঃস্ফূর্ত বিক্রিয়া ঘটবে কি না গাণিতিকভাবে বিশ্লেষণ করো।" },
    ],
  },
  answer_data: {
    answers: [
      { label: "ক", text: "যে পদার্থ বিশুদ্ধ অবস্থায় পাওয়া যায়।" },
      { label: "খ", text: "S_N1 দুই ধাপে ঘটে এবং লবণ সেতু তড়িৎ নিরপেক্ষতা রক্ষা করে।" },
    ],
  },
  verification_status: "ai_verified",
  verification_notes: null,
}));

// Construct 25 HSC Board MCQs (including a shared-stem group)
const dummyMcqQuestions: ViewerQuestionItem[] = Array.from({ length: 25 }, (_, idx) => {
  const isShared = idx === 21 || idx === 22;
  return {
    id: `bmcq-${idx + 1}`,
    position: idx + 1,
    question_type: "MCQ",
    difficulty_tier: idx % 3 === 0 ? "easy" : idx % 3 === 1 ? "medium" : "hard_unconventional",
    style_tag: "standard",
    stimulus_text: isShared
      ? "পরীক্ষাগারে 25°C তাপমাত্রায় 0.1 M Na₂CO₃ ও 0.2 M HCl দ্রবণ মিশ্রিত করা হলো।"
      : null,
    stimulus_meta: isShared
      ? {
          shared_group_id: "shared_mcq_group_1",
          group_label: "নিচের উদ্দীপকের আলোকে ২২ ও ২৩ নং প্রশ্নের উত্তর দাও:",
        }
      : {},
    prompt_data: {
      question: `প্রশ্ন ${idx + 1}: 25°C তাপমাত্রায় Na₂CO₃ ও HCl-এর বিক্রিয়ায় উৎপন্ন গ্যাস কোনটি?`,
      options: [
        { key: "ক", text: "CO₂" },
        { key: "খ", text: "O₂" },
        { key: "গ", text: "N₂" },
        { key: "ঘ", text: "H₂" },
      ],
    },
    answer_data: {
      correct_key: "ক",
      explanation: "কার্বনেট লবণ এসিডের সাথে বিক্রিয়া করে CO₂ উৎপন্ন করে।",
    },
    verification_status: "ai_verified",
    verification_notes: null,
  };
});

async function runDocxBookletVerification() {
  // Verify format-aware defaults
  assert.equal(detectQuestionSetKind(dummyMcqQuestions), "MCQ");
  assert.equal(getDefaultLayoutForKind("MCQ"), "mcq_flat_a4");
  assert.equal(detectQuestionSetKind(dummyCqQuestions), "CQ");
  assert.equal(getDefaultLayoutForKind("CQ"), "a4_fold");
  assert.equal(getDefaultLayoutForKind("GRAMMAR"), "1col");
  assert.equal(
    detectQuestionSetKind([...dummyMcqQuestions.slice(0, 2), ...dummyCqQuestions.slice(0, 1)]),
    "MIXED"
  );

  // A. 8-CQ Folded Booklet (Landscape, width > height)
  const est = buildBookletPagesEstimated(dummyMeta, dummyCqQuestions, "a4_fold", {
    includeAnswers: false,
    subjectCode: "১৭৭",
    safetyBufferRatio: 0.1,
  });

  console.log(
    `  Estimated CQ content pages (a4_fold): ${est.contentPages.length} -> padded: ${est.paddedPages.length}`
  );
  assert.ok(
    est.paddedPages.length >= 4 && est.paddedPages.length % 4 === 0,
    `Expected padded pages multiple of 4, got ${est.paddedPages.length}`
  );
  const expectedSpreads = est.paddedPages.length / 2;

  for (const fontMode of ["unicode", "bijoy"] as const) {
    const doc = await buildBookletDocx(dummyMeta, dummyCqQuestions, {
      fontMode,
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
      subjectCode: "১৭৭",
    });

    const buffer = await Packer.toBuffer(doc);
    assert.equal(buffer.readUInt32LE(0), 0x04034b50, `${fontMode} CQ booklet .docx is not a valid ZIP`);

    const xml = readZipEntryUtf8(buffer, "word/document.xml");
    assert.ok(xml, `word/document.xml missing in ${fontMode} booklet .docx`);

    const pgSzTags = xml.match(/<w:pgSz[^>]+>/g) ?? [];
    assert.equal(
      pgSzTags.length,
      expectedSpreads,
      `Expected ${expectedSpreads} landscape spreads in ${fontMode} CQ booklet, found ${pgSzTags.length}`
    );

    for (const tag of pgSzTags) {
      const wMatch = tag.match(/w:w="(\d+)"/);
      const hMatch = tag.match(/w:h="(\d+)"/);
      assert.ok(wMatch && hMatch, `Missing w:w / w:h in ${tag}`);
      const w = Number(wMatch[1]);
      const h = Number(hMatch[1]);
      assert.ok(
        w > h,
        `CQ Booklet page must be Landscape (width > height), got w=${w}, h=${h} in ${tag}`
      );
      assert.ok(
        tag.includes('w:orient="landscape"'),
        `Expected w:orient="landscape" in ${tag}`
      );
    }

    if (fontMode === "bijoy") {
      const leakedBn = xml.match(/[\u0980-\u09FF]+/g);
      assert.equal(
        leakedBn,
        null,
        `Leaked Unicode Bengali in Bijoy CQ booklet .docx: ${JSON.stringify(leakedBn?.slice(0, 5))}`
      );
      assert.ok(
        xml.includes('w:ascii="SutonnyMJ"') &&
          xml.includes('w:hAnsi="SutonnyMJ"') &&
          xml.includes('w:cs="SutonnyMJ"') &&
          xml.includes('w:eastAsia="SutonnyMJ"'),
        "Expected 4-slot SutonnyMJ font in Bijoy CQ booklet .docx"
      );
    }

    console.log(
      `  PASS CQ Booklet (${fontMode}): ${pgSzTags.length} true Landscape spreads (w > h)${fontMode === "bijoy" ? ", 0 leaked Unicode Bengali, 4-slot SutonnyMJ OK" : ""}`
    );
  }

  // B. 25-MCQ Flat A4 Portrait 2-Column (height > width, continuous 2-col, NO folding)
  console.log("\n=== 3. 25-MCQ Flat A4 Portrait 2-Col (.docx) Unicode & Bijoy Verification ===");
  for (const fontMode of ["unicode", "bijoy"] as const) {
    const doc = await buildMcqFlatA4Docx(dummyMeta, dummyMcqQuestions, {
      fontMode,
      copyMode: "student",
      columns: 2,
      mcqFlatA4: true,
      subjectCode: "১৭৭",
      setCode: "ক",
    });

    const buffer = await Packer.toBuffer(doc);
    assert.equal(buffer.readUInt32LE(0), 0x04034b50, `${fontMode} MCQ .docx is not a valid ZIP`);

    const xml = readZipEntryUtf8(buffer, "word/document.xml");
    assert.ok(xml, `word/document.xml missing in ${fontMode} MCQ .docx`);

    // Must NEVER contain landscape orientation
    assert.equal(
      xml.includes('w:orient="landscape"'),
      false,
      `MCQ Flat A4 must NEVER be landscape (${fontMode})`
    );

    const pgSzTags = xml.match(/<w:pgSz[^>]+>/g) ?? [];
    assert.equal(pgSzTags.length, 2, `Expected EXACTLY 2 A4 Portrait pages (Page 1 Front + Page 2 Back), got ${pgSzTags.length}`);
    for (const tag of pgSzTags) {
      const wMatch = tag.match(/w:w="(\d+)"/);
      const hMatch = tag.match(/w:h="(\d+)"/);
      assert.ok(wMatch && hMatch, `Missing w:w / w:h in ${tag}`);
      const w = Number(wMatch[1]);
      const h = Number(hMatch[1]);
      assert.ok(
        h > w && w === 11906 && h === 16838,
        `MCQ page must be A4 Portrait (11906x16838, height > width), got w=${w}, h=${h}`
      );
    }

    assert.equal((xml.match(/<w:u[\s/>]/g) ?? []).length, 0, `Expected 0 <w:u> in ${fontMode} MCQ .docx`);
    assert.equal((xml.match(/<w:pBdr[\s/>]/g) ?? []).length, 0, `Expected 0 <w:pBdr> in ${fontMode} MCQ .docx`);
    assert.ok(xml.includes("<w:tcBorders>"), `Expected <w:tcBorders> for subject code & set boxes in ${fontMode} MCQ .docx`);

    if (fontMode === "bijoy") {
      const leakedDoc = xml.match(/[\u0980-\u09FF]+/g);
      assert.equal(
        leakedDoc,
        null,
        `Leaked Unicode Bengali in Bijoy MCQ document.xml: ${JSON.stringify(leakedDoc?.slice(0, 5))}`
      );
      assert.ok(
        xml.includes('w:ascii="SutonnyMJ"') &&
          xml.includes('w:hAnsi="SutonnyMJ"') &&
          xml.includes('w:cs="SutonnyMJ"') &&
          xml.includes('w:eastAsia="SutonnyMJ"'),
        "Expected 4-slot SutonnyMJ font in Bijoy MCQ .docx"
      );
    }

    console.log(
      `  PASS 25-MCQ Flat A4 (${fontMode}): EXACTLY 2 A4 Portrait pages (11906x16838, h > w), 2-col board layout, 0 <w:u>, 0 <w:pBdr>${fontMode === "bijoy" ? ", 0 leaked Unicode Bengali" : ""}`
    );
  }

  // C. Higher Math 2nd Paper 8-CQ Realistic Packing + Fill% + ^n Superscript XML Verification
  console.log("\n=== 4. Higher Math 2nd Paper 8-CQ Packing, Fill% & ^n Superscript Verification ===");
  const hmMeta: ViewerQuestionSetMeta = {
    id: "hm2-pack-verify",
    title: "HSC মডেল টেস্ট প্রশ্নপত্র",
    institute_name: "ঢাকা কলেজ",
    paper_subject: "উচ্চতর গণিত ২য় পত্র",
    chapter_topic: "অধ্যায় ১–১০",
    duration_minutes: 155,
    total_marks: 50,
    allow_tables: false,
  };

  const hmCqs: ViewerQuestionItem[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `hm-pack-q-${idx + 1}`,
    position: idx + 1,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text:
      idx === 4
        ? String.raw`দ্বিপদী রাশি $f(x) = (ax^2 + \frac{1}{bx})^n$ এবং $(1+x)^n$ দেওয়া আছে। এখানে $x, y \in \mathbb{R}$ এবং $n \in \mathbb{N}$।`
        : String.raw`উদ্দীপক ${idx + 1}: দেওয়া আছে $x, y \in \mathbb{R}$, $\alpha^2 + \beta^2 + \gamma^2 = 14$ এবং $2\cos^2 \theta + 3\sin \theta = 3$, যেখানে $0 \leq \theta \leq 2\pi$।`,
    // Include hidden data_table on Q1 & Q2 (just like old saved Higher Math sets!) to prove ZERO ghost height
    stimulus_meta:
      idx === 0 || idx === 1
        ? {
            diagram: {
              type: "data_table",
              title: "অপ্রয়োজনীয় ডেটা টেবিল",
              headers: ["অসমতা", "শর্ত"],
              rows: [
                ["|2x - 5| < 3", "x ∈ ℝ"],
                ["x² - 4x + 3 > 0", "x ∈ ℝ"],
              ],
            },
          }
        : {},
    prompt_data: {
      section: idx < 4 ? "ক-বিভাগ" : "খ-বিভাগ",
      sub_questions: [
        { label: "ক", marks: 2, text: String.raw`$|2x - 5| < 3$ অসমতাটির সমাধান সেট নির্ণয় করো।` },
        {
          label: "খ",
          marks: 4,
          text:
            idx === 4
              ? String.raw`$(ax^2 + \frac{1}{bx})^n$ এবং $(1+x)^n$ এর বিস্তৃতিতে $x$-বর্জিত পদ নির্ণয় করো।`
              : String.raw`উদ্দীপকের আলোকে $f(x) = \tan^{-1} x + \tan^{-1} y$ প্রমাণ করো।`,
        },
        {
          label: "গ",
          marks: 4,
          text: String.raw`$2\cos^2 \theta + 3\sin \theta = 3$ ($0 \leq \theta \leq 2\pi$) এর সাধারণ সমাধান নির্ণয় করো।`,
        },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified",
    verification_notes: null,
  }));

  const hmPack = buildBookletPagesEstimated(hmMeta, hmCqs, "a4_fold", {
    includeAnswers: false,
    density: "compact",
    allowTables: false,
    safetyBufferRatio: 0.04,
  });

  const pageSummaries = hmPack.paddedPages.map((p) => {
    const qNums = p.blocks
      .filter((b) => b.kind === "question")
      .map((b) => `Q${b.displayNumber}`);
    return `Page ${p.pageNumber} (${p.fillPercent ?? 0}%): ${qNums.length > 0 ? qNums.join(", ") : "Blank/Rough"}`;
  });
  for (const line of pageSummaries) {
    console.log(`  ${line}`);
  }

  const page1Questions = hmPack.paddedPages[0].blocks.filter(
    (b) => b.kind === "question"
  );
  assert.equal(
    page1Questions.length,
    2,
    `Expected 2 CQs per panel on a4_fold Option 3 (Page 1: Header + CQ 1 + CQ 2), got ${page1Questions.length}`
  );
  assert.equal(
    hmPack.paddedPages.length,
    4,
    `Expected 8 CQs on a4_fold Option 3 to pack into exactly 4 panels (2 Word A4 Landscape pages: 4|1, 2|3), got ${hmPack.paddedPages.length}`
  );
  assert.equal(
    hmPack.paddedPages.filter((p) => p.isBlankFiller).length,
    0,
    "Expected 0 blank filler pages in 8-CQ a4_fold Option 3 booklet"
  );

  const hmDoc = await buildBookletDocx(hmMeta, hmCqs, {
    fontMode: "bijoy",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
    bookletDensity: "compact",
  });
  const hmBuf = await Packer.toBuffer(hmDoc);
  const hmXml = readZipEntryUtf8(hmBuf, "word/document.xml");
  assert.ok(hmXml, "word/document.xml missing in Higher Math Bijoy booklet");

  // Verify real Word superscript XML for ^n in (ax² + 1/(bx))^n and (1+x)^n
  assert.equal(hmXml.includes("^n"), false, "Raw ^n leaked in Higher Math .docx");
  const superMatches = hmXml.match(/<w:vertAlign w:val="superscript"\/>/g) ?? [];
  assert.ok(
    superMatches.length >= 4,
    `Expected >= 4 Word superscript tags for ^n in Q5, found ${superMatches.length}`
  );
  assert.equal(
    hmXml.match(/[\u0980-\u09FF]+/g),
    null,
    "Leaked Unicode Bengali in Higher Math Bijoy booklet"
  );
  assert.equal(
    hmXml.match(/\\[a-zA-Z]+/g),
    null,
    "Leaked raw LaTeX command in Higher Math Bijoy booklet"
  );
  // Verify ZERO underlines (<w:u), ZERO stray paragraph borders (<w:pBdr), and <w:noProof/> present!
  const uTags = hmXml.match(/<w:u[\s/>]/g) ?? [];
  const pBdrTags = hmXml.match(/<w:pBdr[\s/>]/g) ?? [];
  const noProofTags = hmXml.match(/<w:noProof[\s/>]/g) ?? [];
  const stylesXml = readZipEntryUtf8(hmBuf, "word/styles.xml") ?? "";
  assert.equal(uTags.length, 0, `Expected 0 <w:u> underline tags, found ${uTags.length}`);
  assert.equal(pBdrTags.length, 0, `Expected 0 unnecessary <w:pBdr> tags, found ${pBdrTags.length}`);
  assert.ok(noProofTags.length > 20, `Expected <w:noProof/> on Bijoy runs, found ${noProofTags.length}`);
  assert.ok(stylesXml.includes("<w:noProof"), "Expected <w:noProof/> in word/styles.xml defaults");
  // Verify ZERO "রাফ কাজের জন্য" and ZERO "অ. পৃ. দ্র." / "A. c…."
  assert.equal(hmXml.includes("রাফ কাজের জন্য"), false, 'No "রাফ কাজের জন্য" allowed');
  assert.equal(hmXml.includes("অ. পৃ. দ্র."), false, 'No "অ. পৃ. দ্র." allowed');
  assert.equal(hmXml.includes("A. c"), false, 'No Bijoy "অ. পৃ. দ্র." allowed');

  console.log(
    `  PASS Higher Math 8-CQ: Option 3 (4 panels = 2 Word A4 Landscape pages: 4|1 & 2|3, 0 blank), ${superMatches.length} Word superscripts OK, 0 <w:u>, 0 <w:pBdr>, ${noProofTags.length} <w:noProof/> runs OK!`
  );

  // D. Real-world `cccccc.docx` Plain-Text Input Pipeline Test (NO mock diagram_spec for CQ 1, 5, 7, 8!)
  console.log("\n=== 5. Real `cccccc.docx` Plain-Text Inputs -> Option 3 (2-Page), >=7 PNGs, Anti-Leak & Multi-Isomer ===");
  const ccccccCqs: ViewerQuestionItem[] = [
    {
      ...dummyCqQuestions[0],
      id: "ccc-q1",
      position: 1,
      stimulus_text:
        "দুটি কাঁচপাত্র একটি স্টপকক দ্বারা যুক্ত আছে:\nপাত্র A: N2 (1.5 atm, 2 L, 27°C) | পাত্র B: O2 (2.0 atm, 3 L, 27°C)",
      stimulus_meta: {}, // NO mock diagram_spec -> Layer B deterministic parser MUST infer gas_container!
    },
    {
      ...dummyCqQuestions[1],
      id: "ccc-q2",
      position: 2,
      stimulus_text:
        "দ্রাব্যতা গুণফল 4.2×10⁻³ M, একক mol⁴L⁻⁴ এবং বিক্রিয়ার এনথালপি -92 kJ mol⁻¹।",
      stimulus_meta: {},
    },
    {
      ...dummyCqQuestions[2],
      id: "ccc-q3",
      position: 3,
      stimulus_text: "নিচের জৈব বিক্রিয়া দুটি লক্ষ্য করো:",
      stimulus_meta: {
        diagram: {
          type: "organic_reaction",
          title: "বেনজিন ও ক্লোরোবেনজিনের বিক্রিয়া",
          steps: [
            {
              reactants: [{ smiles: "CCCBr", formula: "CH3CH2CH2Br", label: "১-ব্রোমোপ্রোপেন" }],
              arrow_top: "alc. KOH, Δ",
              products: [{ smiles: "CCC", formula: "CH3-CH=CH2", label: "প্রোপিন" }],
            },
            {
              reactants: [{ smiles: "Clc1ccccc1", formula: "C6H5Cl", label: "ক্লোরোবেনজিন" }],
              arrow_top: "গাঢ় HNO_3 + H_2SO_4",
              products: [
                {
                  smiles: "O=[N+]([O-])c1ccc(Cl)cc1",
                  formula: "C6H4ClNO2",
                  label: "অর্থো ও প্যারা-ক্লোরোনাইট্রোবেনজিন",
                },
              ],
            },
          ],
        },
      },
    },
    {
      ...dummyCqQuestions[3],
      id: "ccc-q4",
      position: 4,
      stimulus_text: "একটি অ্যালকাইল হ্যালাইডকে জলীয় KOH সহ উত্তপ্ত করলে যৌগ X উৎপন্ন হয়।",
      stimulus_meta: {
        diagram: {
          type: "organic_reaction",
          title: "যৌগ X প্রস্তুতি",
          steps: [
            {
              reactants: [{ smiles: "CCBr", formula: "CH3CH2Br", label: "ইথাইল ব্রোমাইড" }],
              arrow_top: "জলীয় KOH",
              products: [{ smiles: "CCO", formula: "C2H5OH", label: "যৌগ X" }],
            },
          ],
        },
      },
      prompt_data: {
        sub_questions: [
          { label: "ক", marks: 1, text: "কার্যকরী মূলক কাকে বলে?" },
          { label: "খ", marks: 2, text: "SN1 ও SN2 বিক্রিয়ার পার্থক্য লেখো।" },
          { label: "গ", marks: 3, text: "উদ্দীপকের যৌগ X এর গাঠনিক সংকেত ও নাম লেখো।" },
          { label: "ঘ", marks: 4, text: "যৌগ X থেকে ইথিন প্রস্তুতি ব্যাখ্যা করো।" },
        ],
      },
    },
    {
      ...dummyCqQuestions[4],
      id: "ccc-q5",
      position: 5,
      stimulus_text:
        "একটি শক্তিশালী অম্ল দ্রবণ দিয়ে ক্ষারীয় দ্রবণের টাইট্রেশন করা হলো।\nটাইট্রেশন: ব্যুরেট HCl (0.1 M 20 mL), ফ্লাস্ক Na2CO3 ( 25 mL)",
      stimulus_meta: {}, // NO mock diagram_spec -> Layer B MUST infer titration_setup AND mask HCl!
    },
    { ...dummyCqQuestions[5], id: "ccc-q6", position: 6, stimulus_meta: {} },
    {
      ...dummyCqQuestions[6],
      id: "ccc-q7",
      position: 7,
      stimulus_text:
        "তড়িৎ বিশ্লেষণ কোষ: অ্যানোড গ্রাফাইট (+), ক্যাথোড গ্রাফাইট (-), তড়িৎ বিশ্লেষ্য: গলিত Al2O3",
      stimulus_meta: {}, // NO mock diagram_spec -> Layer B MUST infer electrolysis_cell!
    },
    {
      ...dummyCqQuestions[7],
      id: "ccc-q8",
      position: 8,
      stimulus_text:
        "গ্যালভানিক কোষ: অ্যানোড Zn (ZnSO4 1 M), ক্যাথোড Cu (CuSO4 1 M), লবণ সেতু: KCl",
      stimulus_meta: {}, // NO mock diagram_spec -> Layer B MUST infer galvanic_cell!
    },
  ];

  // 5a. Verify Layer B deterministic parser + Anti-Leak + Multi-isomer + valid SVG XML (zero broken quotes!)
  const q1Inf = inferDiagramFromText(ccccccCqs[0].stimulus_text);
  assert.ok(q1Inf && q1Inf.diagram.type === "gas_container", "CQ 1 must infer gas_container");
  const q5Inf = inferDiagramFromText(ccccccCqs[4].stimulus_text);
  assert.ok(q5Inf && q5Inf.diagram.type === "titration_setup", "CQ 5 must infer titration_setup");
  const q5Masked = sanitizeDiagramForAntiLeak(q5Inf.diagram, q5Inf.strippedStimulus, "");
  assert.ok(q5Masked.type === "titration_setup" && !q5Masked.burette_solution.includes("HCl"), `CQ 5 must mask HCl, got: ${q5Masked.type === "titration_setup" ? q5Masked.burette_solution : ""}`);
  assert.equal(normalizeMeasurementPunctuation("(0.1 M 20 mL)"), "(0.1 M, 20 mL)");
  assert.equal(normalizeMeasurementPunctuation("( 25 mL)"), "(25 mL)");

  const q7Inf = inferDiagramFromText(ccccccCqs[6].stimulus_text);
  assert.ok(q7Inf && q7Inf.diagram.type === "electrolysis_cell", "CQ 7 must infer electrolysis_cell");
  const q8Inf = inferDiagramFromText(ccccccCqs[7].stimulus_text);
  assert.ok(q8Inf && q8Inf.diagram.type === "galvanic_cell", "CQ 8 must infer galvanic_cell");

  for (const d of [q1Inf.diagram, q5Masked, q7Inf.diagram, q8Inf.diagram]) {
    const svgOut = renderApparatusSvgString(d);
    assert.ok(svgOut && svgOut.svg.includes("<svg"), `Expected valid SVG for ${d.type}`);
    assert.equal(
      /style="[^"]*"[^">]*"/.test(svgOut.svg),
      false,
      `Broken unescaped double-quote inside style attribute in ${d.type} SVG`
    );
    // Pure monochrome board line-art check (zero emerald/blue/amber/yellow fills)
    assert.equal(
      /#065F46|#0284C7|#D97706|#E0F2FE|#FEF3C7|#FEF9C3/i.test(svgOut.svg),
      false,
      `Non-monochrome color found in ${d.type} board line-art SVG`
    );
  }

  // Verify CQ 3 multi-isomer expansion (ortho + para = 2 products): MUST keep Cl and NEVER draw erroneous OH!
  const expandedIso = expandMultiIsomerProducts(
    [
      {
        smiles: "O=[N+]([O-])c1ccc(Cl)cc1",
        formula: "C6H4ClNO2",
        label: "অর্থো ও প্যারা-ক্লোরোনাইট্রোবেনজিন",
      },
    ],
    [{ smiles: "Clc1ccccc1", formula: "C6H5Cl", label: "যৌগ B (ক্লোরোবেনজিন)" }],
    "গাঢ় HNO_3 + H_2SO_4"
  );
  assert.equal(expandedIso.length, 2, "Expected ortho + para expanded to 2 structures");
  assert.ok(expandedIso[0].label?.includes("অর্থো") && expandedIso[1].label?.includes("প্যারা"));
  for (const iso of expandedIso) {
    assert.ok(iso.smiles.includes("Cl"), `CQ 3 ortho/para SMILES must contain Cl, got: ${iso.smiles}`);
    const isoSvg = Molecule.fromSmiles(iso.smiles).toSVG(140, 100);
    assert.ok(isoSvg.includes(">Cl<") || isoSvg.includes("Cl"), `CQ 3 SVG must render Cl for ${iso.label}`);
    assert.equal(
      />OH<|>HO</.test(isoSvg),
      false,
      `CQ 3 chloronitrobenzene SVG must NEVER contain erroneous OH! SMILES=${iso.smiles}`
    );
  }
  // Verify phenol nitration still properly preserves OH, and toluene preserves CH3
  const phenolIso = expandMultiIsomerProducts(
    [{ smiles: "O=[N+]([O-])c1ccc(O)cc1", label: "অর্থো ও প্যারা-নাইট্রোফেনল" }],
    [{ smiles: "Oc1ccccc1", label: "ফেনল" }],
    "HNO3"
  );
  assert.ok(phenolIso[0].smiles.endsWith("O") && phenolIso[1].smiles.includes("(O)"));

  // Verify CQ 4 Anti-Leak for REACTANT `যৌগ X` (ozonolysis: যৌগ X --(O3, Zn/H2O)--> প্রোপানোন + ইথানাল)
  const q4ReactantMask = getMaskedMoleculeBoxLabel(
    { smiles: "CC(C)=CC", formula: "C5H10", label: "যৌগ X" },
    {
      stimulusText: "একটি অ্যালকিন যৌগ X-কে ওজোনোলাইসিস করলে প্রোপানোন ও ইথানাল উৎপন্ন হয়।",
      subQuestionsText: "(খ) যৌগ X এর গাঠনিক সংকেত ও নাম লেখো।",
    },
    false
  );
  assert.equal(
    q4ReactantMask,
    "যৌগ X",
    "CQ 4 reactant যৌগ X MUST be masked as [ যৌগ X ] when (খ) asks for its structural formula"
  );
  const q4ProdNotMasked = getMaskedMoleculeBoxLabel(
    { smiles: "CC(=O)C", formula: "CH3COCH3", label: "প্রোপানোন" },
    {
      stimulusText: "একটি অ্যালকিন যৌগ X-কে ওজোনোলাইসিস করলে প্রোপানোন ও ইথানাল উৎপন্ন হয়।",
      subQuestionsText: "(খ) যৌগ X এর গাঠনিক সংকেত ও নাম লেখো।",
    },
    true
  );
  assert.equal(q4ProdNotMasked, null, "Known ozonolysis product প্রোপানোন must NOT be masked");

  // Verify CQ 5 titration SVG stopcock arrow is close to stopcock (x="184")
  const q5SvgOut = renderApparatusSvgString(q5Masked);
  assert.ok(q5SvgOut && q5SvgOut.svg.includes('x="184" y="136"'), "CQ 5 stopcock arrow must be close to stopcock (x=184)");

  // Verify Unicode booklet header explicitly contains `[দ্রষ্টব্য :`
  const chemUnicodeDoc = await buildBookletDocx(dummyMeta, ccccccCqs, {
    fontMode: "unicode",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
    subjectCode: "১৭৭",
  });
  const chemUnicodeXml = readZipEntryUtf8(await Packer.toBuffer(chemUnicodeDoc), "word/document.xml") ?? "";
  assert.ok(
    chemUnicodeXml.includes("[দ্রষ্টব্য :"),
    "Page 1 board header must contain `[দ্রষ্টব্য :`"
  );

  // 5b. Full Option 3 Bijoy Booklet DOCX Build & ZIP inspection
  const cccPack = buildBookletPagesEstimated(dummyMeta, ccccccCqs, "a4_fold", {
    includeAnswers: false,
    density: "compact",
  });
  assert.equal(cccPack.paddedPages.length, 4, "Option 3 must produce exactly 4 panels (2 Word A4 Landscape pages)");
  const fillReport = cccPack.paddedPages
    .map((p) => `Panel ${p.pageNumber}: ${p.fillPercent ?? 0}%`)
    .join(" | ");
  console.log(`  Option 3 Half-Page Fill%: ${fillReport}`);

  const chemDoc = await buildBookletDocx(dummyMeta, ccccccCqs, {
    fontMode: "bijoy",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
    subjectCode: "১৭৭",
  });
  const chemBuf = await Packer.toBuffer(chemDoc);
  const chemXml = readZipEntryUtf8(chemBuf, "word/document.xml") ?? "";
  const chemPgSz = chemXml.match(/<w:pgSz[^>]+>/g) ?? [];
  assert.equal(chemPgSz.length, 2, `Expected EXACTLY 2 Word A4 Landscape pages (4|1 and 2|3), got ${chemPgSz.length}`);
  const blipCount = (chemXml.match(/<a:blip\b/g) ?? []).length;
  assert.ok(
    blipCount >= 7,
    `Expected >= 7 embedded PNGs in word/media/ (CQ 1, 3x2, 4, 5, 7, 8), found ${blipCount}`
  );
  assert.equal((chemXml.match(/<w:u[\s/>]/g) ?? []).length, 0, "Expected 0 <w:u> underline tags");
  assert.equal((chemXml.match(/<w:pBdr[\s/>]/g) ?? []).length, 0, "Expected 0 <w:pBdr> tags");
  assert.ok((chemXml.match(/<w:noProof[\s/>]/g) ?? []).length > 20, "Expected <w:noProof/> tags");
  assert.ok(chemXml.includes("<w:tcBorders>"), "Expected <w:tcBorders> for subject code boxes");
  assert.equal(chemXml.includes("রাফ কাজের জন্য"), false, 'No "রাফ কাজের জন্য" allowed');
  assert.equal(chemXml.includes("অ. পৃ. দ্র."), false, 'No "অ. পৃ. দ্র." allowed');
  assert.equal(chemXml.includes("পর পৃষ্ঠা দ্রষ্টব্য"), false, 'No "পর পৃষ্ঠা দ্রষ্টব্য" allowed by default');
  assert.equal(chemXml.includes("ব্যুরেট"), false, '"ব্যুরেট" must be normalized to "বুরেট"');
  // Verify 4.2×10⁻³ M, mol⁴L⁻⁴, kJ mol⁻¹ converted to native Word <w:vertAlign w:val="superscript"/>
  assert.equal(chemXml.includes("10⁻³"), false, "10⁻³ must use native Word superscript");
  assert.equal(chemXml.includes("mol⁴"), false, "mol⁴ must use native Word superscript");
  assert.ok(chemXml.includes('w:val="superscript"'), "Expected native Word superscript");

  // 5c. Organic double-bond / triple-bond / reagent checks
  const repairedPropene = repairOrganicSmiles("CCC", "CH3-CH=CH2", "প্রোপিন");
  assert.equal(repairedPropene, "CC=C");
  const propeneMol = Molecule.fromSmiles(repairedPropene);
  assert.equal(propeneMol.getBondOrder(0) === 2 || propeneMol.getBondOrder(1) === 2, true);
  const cleanReagent = formatReagentLabel("গাঢ় HNO_3 + H_2SO_4");
  assert.equal(cleanReagent.includes("_"), false);
  assert.ok(cleanReagent.includes("HNO₃") && cleanReagent.includes("H₂SO₄"));

  const safeCaption = sanitizeOrganicCaption(
    { smiles: "CCC(=O)O", formula: "CH3CH2COOH", label: "প্রোপানয়িক এসিড" },
    {
      stimulusText: "যৌগ X-কে জারিত করলে এসিড উৎপন্ন হয়।",
      subQuestionsText: "গ) যৌগ X শনাক্ত করো এবং বিক্রিয়া লেখো।",
    }
  );
  assert.equal(safeCaption.includes("প্রোপানয়িক"), false);

  // Verify Tollens reagent fix: CH3COOH must NEVER be labeled "রৌপ্য দর্পণ", and Ag↓ (রৌপ্য দর্পণ) must be separate!
  const tollensFixed = fixTollensProducts({
    reactants: [{ smiles: "CC=O", formula: "CH3CHO", label: "যৌগ X" }],
    arrow_top: "টলেন বিকারক",
    products: [{ smiles: "CC(=O)O", formula: "CH3COOH", label: "রৌপ্য দর্পণ" }],
  });
  assert.equal(tollensFixed.length, 2, "Tollens must separate organic product and Ag↓ (রৌপ্য দর্পণ)");
  assert.equal(
    tollensFixed[0].label?.includes("রৌপ্য দর্পণ"),
    false,
    `CH3COOH must NEVER be labeled রৌপ্য দর্পণ, got: ${tollensFixed[0].label}`
  );
  assert.equal(tollensFixed[1].formula, "Ag↓");
  assert.ok(tollensFixed[1].label?.includes("রৌপ্য দর্পণ"));

  // Verify monochrome OpenChemLib SVG strips colored atoms (red O, blue N, green Cl) to pure #000000
  const coloredMolSvg = Molecule.fromSmiles("O=[N+]([O-])c1ccccc1Cl").toSVG(140, 100);
  const monoMolSvg = toMonochromeOpenChemSvg(coloredMolSvg);
  assert.equal(
    /rgb\((?!0,0,0\)|255,255,255\))/i.test(monoMolSvg),
    false,
    "Monochrome OpenChemLib SVG must have zero colored atoms"
  );

  // Verify raw `(E_{cell})` in older DB records converts to native Word subscript (no raw E_{cell} leak)
  const rawEcellCqs = ccccccCqs.map((q, idx) =>
    idx === 7
      ? {
          ...q,
          stimulus_text: `${q.stimulus_text ?? ""}\nপ্রমাণ কোষ বিভব (E_{cell}) এবং E°cell নির্ণয় করো।`,
        }
      : q
  );
  const rawEcellDoc = await buildBookletDocx(dummyMeta, rawEcellCqs, {
    fontMode: "bijoy",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
    subjectCode: "১৭৭",
  });
  const rawEcellXml = readZipEntryUtf8(await Packer.toBuffer(rawEcellDoc), "word/document.xml") ?? "";
  assert.equal(rawEcellXml.includes("E_{cell}"), false, "Raw E_{cell} must never leak in DOCX");
  assert.ok(rawEcellXml.includes('w:val="subscript"'), "Expected native Word subscript for E_{cell}");

  console.log(
    `  PASS Real cccccc.docx Option 3: 2 Word A4 Landscape pages (4|1, 2|3), ${blipCount} embedded PNGs OK, Tollens Ag↓ OK, Monochrome OpenChemLib OK, E_{cell} subscript OK!`
  );

  console.log("\nALL BOOKLET & MCQ FLAT A4 CHECKS PASSED!");
}

runDocxBookletVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
