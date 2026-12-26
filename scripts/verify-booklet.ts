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
    assert.equal(pgSzTags.length, 2, `Expected 2 sections (header + continuous 2-col), got ${pgSzTags.length}`);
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

    assert.ok(
      xml.includes('w:val="continuous"'),
      `Expected SectionType.CONTINUOUS in ${fontMode} MCQ .docx`
    );
    assert.ok(
      xml.includes('w:num="2"') && /w:sep="(?:1|true)"/.test(xml),
      `Expected 2-column layout with separator line in ${fontMode} MCQ .docx`
    );

    if (fontMode === "bijoy") {
      const leakedDoc = xml.match(/[\u0980-\u09FF]+/g);
      assert.equal(
        leakedDoc,
        null,
        `Leaked Unicode Bengali in Bijoy MCQ document.xml: ${JSON.stringify(leakedDoc?.slice(0, 5))}`
      );
      const footerXml = readZipEntryUtf8(buffer, "word/footer1.xml") ?? "";
      const leakedFooter = footerXml.match(/[\u0980-\u09FF]+/g);
      assert.equal(
        leakedFooter,
        null,
        `Leaked Unicode Bengali in Bijoy MCQ footer1.xml: ${JSON.stringify(leakedFooter?.slice(0, 5))}`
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
      `  PASS 25-MCQ Flat A4 (${fontMode}): Portrait (11906x16838, h > w), continuous 2-col + separator, NO fold${fontMode === "bijoy" ? ", 0 leaked Unicode Bengali" : ""}`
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
    1,
    `Expected 1 CQ per page on a4_fold 8-CQ booklet (Page 1: Header + CQ 1), got ${page1Questions.length}`
  );
  assert.equal(
    hmPack.paddedPages.length,
    8,
    `Expected 8 CQs on a4_fold to pack into exactly 8 booklet pages (2 A4 sheets, 0 blank pages), got ${hmPack.paddedPages.length}`
  );
  assert.equal(
    hmPack.paddedPages.filter((p) => p.isBlankFiller).length,
    0,
    "Expected 0 blank filler pages in 8-CQ a4_fold booklet"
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
    `  PASS Higher Math 8-CQ: 8 pages (2 A4 sheets, 1 CQ/page, 0 blank), ${superMatches.length} Word superscripts OK, 0 <w:u>, 0 <w:pBdr>, ${noProofTags.length} <w:noProof/> runs OK!`
  );

  // D. Chemistry 8-CQ Apparatus PNG Embedding, Organic Double Bond, Reagent Subscripts & Bijoy Chemical Subscripts
  console.log("\n=== 5. Chemistry 8-CQ Apparatus PNGs, Organic Double Bond, Subscripts & Spelling ===");
  const chemCqs: ViewerQuestionItem[] = [
    {
      ...dummyCqQuestions[0],
      id: "chem-q1",
      position: 1,
      stimulus_text: "পাত্র A-তে N₂ এবং পাত্র B-তে O₂ গ্যাস রাখা আছে। স্টপকক খুলে দিলে মিশ্রণ হয় -> মোট চাপ নির্ণয় করো।",
      stimulus_meta: {
        diagram: {
          type: "gas_container",
          title: "দুটি গ্যাস পাত্র ও স্টপকক",
          connected_stopcock: true,
          stopcock_label: "স্টপকক",
          containers: [
            { id: "A", gas_name: "N2", pressure: "1.5 atm", volume: "2 L", temperature: "27°C" },
            { id: "B", gas_name: "O2", pressure: "2.0 atm", volume: "3 L", temperature: "27°C" },
          ],
        },
      },
    },
    ...dummyCqQuestions.slice(1, 4),
    {
      ...dummyCqQuestions[4],
      id: "chem-q5",
      position: 5,
      stimulus_text: "ব্যুরেট থেকে 0.1 M H₂SO₄ দ্রবণ কনিক্যাল ফ্লাস্কে নেওয়া হলো।",
      stimulus_meta: {
        diagram: {
          type: "titration_setup",
          title: "অম্ল-ক্ষার টাইট্রেশন",
          burette_solution: "H2SO4",
          burette_molarity: "0.1 M",
          burette_volume: "20 mL",
          flask_solution: "Na2CO3",
          flask_volume: "25 mL",
          indicator: "মিথাইল অরেঞ্জ",
        },
      },
    },
    dummyCqQuestions[5],
    {
      ...dummyCqQuestions[6],
      id: "chem-q7",
      position: 7,
      stimulus_text: "গলিত NaCl এর তড়িৎ বিশ্লেষণ করা হলো।",
      stimulus_meta: {
        diagram: {
          type: "electrolysis_cell",
          title: "তড়িৎ বিশ্লেষণ কোষ",
          anode_label: "অ্যানোড (+)",
          cathode_label: "ক্যাথোড (-)",
          electrolyte: "গলিত NaCl",
        },
      },
    },
    {
      ...dummyCqQuestions[7],
      id: "chem-q8",
      position: 8,
      stimulus_text: "Zn²⁺ এবং Cu²⁺ দ্রবণ নিয়ে ড্যানিয়েল কোষ তৈরি করা হলো। প্রমাণ বিভব E°cell = +1.10 V।",
      stimulus_meta: {
        diagram: {
          type: "galvanic_cell",
          title: "ড্যানিয়েল কোষ",
          anode_metal: "Zn",
          anode_solution: "ZnSO4",
          cathode_metal: "Cu",
          cathode_solution: "CuSO4",
          salt_bridge: "KCl",
        },
      },
    },
  ];

  // 5a. Verify pure vector SVG builder for all 4 apparatus types
  for (const idx of [0, 4, 6, 7]) {
    const diag = chemCqs[idx].stimulus_meta?.diagram as Parameters<typeof renderApparatusSvgString>[0];
    const svgRes = renderApparatusSvgString(diag);
    assert.ok(svgRes && svgRes.svg.includes("<svg"), `Expected valid SVG for CQ ${idx + 1}`);
    assert.equal(svgRes.svg.includes("ব্যুরেট"), false, 'Must use "বুরেট", never "ব্যুরেট"');
  }

  // 5b. Verify Chemistry 8-CQ Bijoy Booklet embeds real PNG images (<a:blip), native subscripts, -> to →, and বুরেট
  const chemDoc = await buildBookletDocx(dummyMeta, chemCqs, {
    fontMode: "bijoy",
    copyMode: "student",
    columns: 1,
    bookletPreset: "a4_fold",
  });
  const chemBuf = await Packer.toBuffer(chemDoc);
  const chemXml = readZipEntryUtf8(chemBuf, "word/document.xml") ?? "";
  const blipCount = (chemXml.match(/<a:blip\b/g) ?? []).length;
  assert.ok(
    blipCount >= 4,
    `Expected >= 4 embedded PNG images (<a:blip>) for CQ 1/5/7/8 apparatus, found ${blipCount}`
  );
  assert.equal(chemXml.includes("->"), false, 'Raw ASCII "->" must be converted to "→"');
  assert.equal(chemXml.includes("ব্যুরেট"), false, '"ব্যুরেট" must be normalized to "বুরেট"');
  assert.equal(chemXml.includes("N₂"), false, 'Unicode subscript "N₂" must use native Word <w:vertAlign w:val="subscript"/>');
  assert.equal(chemXml.includes("Zn²⁺"), false, 'Unicode superscript "Zn²⁺" must use native Word <w:vertAlign w:val="superscript"/>');
  assert.ok(chemXml.includes('w:val="subscript"'), "Expected native Word subscript <w:vertAlign>");
  assert.ok(chemXml.includes('w:val="superscript"'), "Expected native Word superscript <w:vertAlign>");

  // 5c. Verify Organic Reaction double bond repair (propene CC=C), reagent HNO₃ + H₂SO₄, and answer-leak guard
  const repairedPropene = repairOrganicSmiles("CCC", "CH3-CH=CH2", "প্রোপিন");
  assert.equal(repairedPropene, "CC=C", `Expected propene SMILES "CC=C", got "${repairedPropene}"`);
  const propeneMol = Molecule.fromSmiles(repairedPropene);
  assert.equal(propeneMol.getBondOrder(0) === 2 || propeneMol.getBondOrder(1) === 2, true, "Propene molecule must contain a double bond (order 2)");

  const repairedAlkyne = repairOrganicSmiles("CCC", "CH3-C≡CH", "প্রোপাইন");
  assert.equal(repairedAlkyne, "CC#C", `Expected propyne SMILES "CC#C", got "${repairedAlkyne}"`);
  const propyneMol = Molecule.fromSmiles(repairedAlkyne);
  assert.equal(propyneMol.getBondOrder(0) === 3 || propyneMol.getBondOrder(1) === 3, true, "Propyne molecule must contain a triple bond (order 3)");

  const cleanReagent = formatReagentLabel("HNO_3 + H_2SO_4, 60°C");
  assert.equal(cleanReagent.includes("_"), false, `Raw underscore leaked in reagent: ${cleanReagent}`);
  assert.ok(cleanReagent.includes("HNO₃") && cleanReagent.includes("H₂SO₄"), `Expected HNO₃ + H₂SO₄, got ${cleanReagent}`);

  const safeCaption = sanitizeOrganicCaption(
    { smiles: "CCC(=O)O", formula: "CH3CH2COOH", label: "প্রোপানয়িক এসিড" },
    {
      stimulusText: "যৌগ X-কে জারিত করলে এসিড উৎপন্ন হয়।",
      subQuestionsText: "গ) যৌগ X শনাক্ত করো এবং বিক্রিয়া লেখো।",
    }
  );
  assert.equal(safeCaption.includes("প্রোপানয়িক"), false, `Answer leaked in organic caption: ${safeCaption}`);

  console.log(
    `  PASS Chemistry 8-CQ: ${blipCount} embedded apparatus PNGs OK, native Word sub/sup OK, propene double-bond (CC=C) & propyne triple-bond (CC#C) OK, HNO₃ + H₂SO₄ OK, answer-leak guard OK!`
  );

  console.log("\nALL BOOKLET & MCQ FLAT A4 CHECKS PASSED!");
}

runDocxBookletVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
