import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { Packer } from "docx";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  BOARD_LAYOUT_CONFIG,
  formatCqBoardBanner,
  formatMcqBoardBanner,
} from "@/lib/config/board-layout";
import { buildMcqFlatA4Docx } from "@/lib/export/docx-export";
import {
  paginateMcqBoard2Page,
  parsePolynomialQuestion,
  renumberSharedGroupLabel,
  shouldUse2x2OptionGrid,
} from "@/lib/export/mcq-board-layout";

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

const chemBoardMeta: ViewerQuestionSetMeta = {
  id: "hsc-mcq-board-25",
  title: "HSC মডেল টেস্ট ২০২৬",
  institute_name: "আদর্শ কলেজ, ঢাকা",
  paper_subject: "রসায়ন ১ম পত্র",
  chapter_topic: "অধ্যায় ২–৫",
  duration_minutes: 25,
  total_marks: 25,
};

function makeMcq(
  pos: number,
  question: string,
  options: [string, string, string, string],
  extra?: {
    stimulus_text?: string | null;
    stimulus_meta?: Record<string, unknown>;
    correct_key?: "ক" | "খ" | "গ" | "ঘ";
  }
): ViewerQuestionItem {
  return {
    id: `board-mcq-${pos}`,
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
    },
    answer_data: {
      correct_key: extra?.correct_key ?? "ক",
      explanation: "ব্যাখ্যা সংরক্ষিত।",
    },
    verification_status: "ai_verified",
    verification_notes: null,
  };
}

// Realistic 25-MCQ HSC Board Fixture:
// - Subject Code 176 & Set 'ক'
// - Shared stem with Periodic Table (Q7–Q8)
// - Shared stem with Text (Q13–Q14 & Q23–Q24)
// - 3 Polynomial (i, ii, iii) MCQs (Q5, Q15, Q21)
// - Fractions (M/RT, +1/2), Equilibrium (⇌), Orbitals (d_{z^2}, d_{x^2-y^2}), Ksp, pH, pKa, 10⁻⁵
const realistic25Mcqs: ViewerQuestionItem[] = [
  makeMcq(1, "কোন অরবিটালটির শক্তি সবচেয়ে বেশি?", ["3d", "4s", "4p", "d_{z^2}"]),
  makeMcq(2, "একটি ইলেকট্রনের স্পিন কোয়ান্টাম সংখ্যা s-এর মান কোনটি?", ["+1/2", "-1/2", "0", "1"]),
  makeMcq(3, "আদর্শ গ্যাসের ঘনত্ব d = P × M/RT সমীকরণে কোন রাশিটি মোলার ভর নির্দেশ করে?", ["M", "R", "T", "P"]),
  makeMcq(4, "কোন অরবিটালের লোবগুলো অক্ষ বরাবর অবস্থিত?", ["d_{xy}", "d_{yz}", "d_{x^2-y^2}", "d_{xz}"]),
  makeMcq(
    5,
    "H₂SO₄ ও Na₂O সম্পর্কে নিচের তথ্যগুলো লক্ষ কর:\ni. Na₂O একটি ক্ষারীয় অক্সাইড\nii. SO₄²⁻ আয়নে S-এর জারণ মান +6\niii. Ca²⁺ আয়নে ১৮টি ইলেকট্রন থাকে\nনিচের কোনটি সঠিক?",
    ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"]
  ),
  makeMcq(6, "K₄[Fe(CN)₆] যৌগে কেন্দ্রীয় পরমাণু Fe-এর জারণ সংখ্যা কত?", ["+2", "+3", "+4", "+6"]),
  // Q7–Q8 Shared Stem with Periodic/Group Table
  makeMcq(
    7,
    "উদ্দীপকের A ও B মৌলের মধ্যে কোনটির আয়নীকরণ শক্তি বেশি?",
    ["A", "B", "C", "সমান"],
    {
      stimulus_text: "পর্যায় সারণির খণ্ডিত অংশ:",
      stimulus_meta: {
        shared_group_id: "shared-table-7-8",
        group_label: "উদ্দীপকটি লক্ষ কর এবং ৭ ও ৮নং প্রশ্নের উত্তর দাও :",
        diagram: {
          type: "data_table",
          title: "পর্যায় ও গ্রুপ সারণি",
          headers: ["পর্যায় / গ্রুপ", "গ্রুপ-১", "গ্রুপ-১৬", "গ্রুপ-১৭"],
          rows: [
            ["পর্যায়-২", "Li", "A", "F"],
            ["পর্যায়-৩", "Na", "B", "C"],
          ],
        },
      },
    }
  ),
  makeMcq(
    8,
    "উদ্দীপকের কোন মৌলটির তড়িৎ ঋণাত্মকতা সবচেয়ে কম?",
    ["A", "B", "C", "F"],
    {
      stimulus_meta: { shared_group_id: "shared-table-7-8" },
    }
  ),
  makeMcq(9, "25°C তাপমাত্রায় বিশুদ্ধ পানির pH মান কত?", ["6", "7", "8", "14"]),
  makeMcq(10, "দ্রাব্যতা গুণফল Ksp-এর একক mol²L⁻² হলে লবণটি কোন ধরনের?", ["AB", "AB₂", "A₂B", "AB₃"]),
  makeMcq(11, "কোন এসিডটির pKa মান সবচেয়ে কম হলে সেটি সবচেয়ে শক্তিশালী হবে?", ["pKa < 2", "pKa > 5", "pKa = 7", "pKa = 9"]),
  makeMcq(12, "N₂(g) + 3H₂(g) ⇌ 2NH₃(g); ΔH = -92 kJ mol⁻¹ বিক্রিয়ায় চাপ বাড়ালে সাম্যাবস্থা কোন দিকে সরে?", ["ডান দিকে", "বাম দিকে", "অপরিবর্তিত", "শূন্য"]),
  // Q13–Q14 Shared Text Stem
  makeMcq(
    13,
    "উদ্দীপকের দ্রবণটির pH মান কত?",
    ["3", "4", "5", "9"],
    {
      stimulus_text: "25°C তাপমাত্রায় একটি দুর্বল এসিডের বিয়োজন ধ্রুবক Ka = 1.0 × 10⁻⁵ এবং [H⁺] = 10⁻⁴ M।",
      stimulus_meta: {
        shared_group_id: "shared-text-13-14",
        group_label: "নিচের উদ্দীপকের আলোকে ১৩ ও ১৪নং প্রশ্নের উত্তর দাও :",
      },
    }
  ),
  makeMcq(
    14,
    "উদ্দীপকের এসিডটির pKa মান কত?",
    ["3", "4", "5", "6"],
    {
      stimulus_meta: { shared_group_id: "shared-text-13-14" },
    }
  ),
  makeMcq(
    15,
    "রাসায়নিক সাম্যাবস্থার বৈশিষ্ট্য হলো:\ni. সম্মুখ ও পশ্চাৎ বিক্রিয়ার বেগ সমান\nii. এটি একটি গতিশীল অবস্থা\niii. প্রভাবক সাম্যধ্রুবকের মান পরিবর্তন করে\nনিচের কোনটি সঠিক?",
    ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"]
  ),
  // Q16–Q17 Shared Text Stem with STALE chunk-local "7 ও 8 নং" label -> MUST auto-renumber to "১৬ ও ১৭ নং"!
  makeMcq(
    16,
    "Zn|Zn2+ || Cu2+ | Cu কোষটির E°Zn²⁺/Zn = -0.76 V ও E°Cu²⁺/Cu = +0.34 V হলে E°cell কত?",
    ["+1.10 V", "-1.10 V", "+0.42 V", "-0.42 V"],
    {
      stimulus_text: "27°C তাপমাত্রায় E°Mg²⁺/Mg = -2.37 V, E°Ag⁺/Ag = +0.80 V এবং E°Ni²⁺/Ni = -0.25 V।",
      stimulus_meta: {
        shared_group_id: "shared-stale-16-17",
        group_label: "নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:",
      },
    }
  ),
  makeMcq(
    17,
    "একক K-1 mol-1 এবং H2C2O4·2H2O → CO2 বিক্রিয়ায় কোনটি জারক?",
    ["KMnO₄", "H₂C₂O₄", "H₂O", "CO₂"],
    {
      stimulus_meta: { shared_group_id: "shared-stale-16-17" },
    }
  ),
  makeMcq(18, "Na₂CO₃ ও KMnO₄-এর মধ্যে কোনটি প্রাইমারি স্ট্যান্ডার্ড পদার্থ?", ["Na₂CO₃", "KMnO₄", "NaOH", "HCl"]),
  makeMcq(19, "CH₃ মূলকে কার্বনের সংকরায়ন এবং গ্যাসের RMS বেগ কোনটি?", ["sp³ ও √(3RT/M)", "sp² ও √(2RT/M)", "sp ও √(RT/M)", "sp³d ও M/RT"]),
  makeMcq(
    20,
    "এক লাইনে বহুপদী: i. প্রথম তথ্য ii. দ্বিতীয় তথ্য iii. তৃতীয় তথ্য নিচের কোনটি সঠিক?",
    ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"]
  ),
  makeMcq(
    21,
    "অরবিটাল সংকরায়ন সম্পর্কে:\ni. ইথাইনে sp সংকরায়ন ঘটে\nii. ইথিনে বন্ধন কোণ 120°\niii. পানিতে অক্সিজেন sp³ সংকরিত\nনিচের কোনটি সঠিক?",
    ["i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"]
  ),
  makeMcq(22, "কোনটি সবচেয়ে তীব্র ক্ষার?", ["NaOH", "NH₄OH", "Mg(OH)₂", "Al(OH)₃"]),
  makeMcq(23, "খাদ্য সংরক্ষক হিসেবে ভিনেগারে কোন এসিড ব্যবহৃত হয়?", ["CH₃COOH", "HCOOH", "HCl", "HNO₃"]),
  // Q24–Q25 Shared Text Stem with STALE chunk-local "7 ও 8 নং" label -> MUST auto-renumber to "২৪ ও ২৫ নং"!
  makeMcq(
    24,
    "উদ্দীপকের লবণটির দ্রাব্যতা S হলে Ksp-এর রাশিমালা কোনটি?",
    ["S²", "4S³", "27S⁴", "108S⁵"],
    {
      stimulus_text: "25°C তাপমাত্রায় AgCl লবণের সম্পৃক্ত দ্রবণে AgCl(s) ⇌ Ag⁺(aq) + Cl⁻(aq) সাম্যাবস্থা প্রতিষ্ঠিত হয়।",
      stimulus_meta: {
        shared_group_id: "shared-stale-24-25",
        group_label: "নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:",
      },
    }
  ),
  makeMcq(
    25,
    "উদ্দীপকের দ্রবণে সামান্য NaCl যোগ করলে AgCl-এর দ্রাব্যতার কী ঘটবে?",
    ["হ্রাস পাবে", "বৃদ্ধি পাবে", "অপরিবর্তিত থাকবে", "অসীম হবে"],
    {
      stimulus_meta: { shared_group_id: "shared-stale-24-25" },
    }
  ),
];

async function runMcqBoardVerification() {
  console.log("=== HSC Board 25-MCQ 1-Sheet Double-Sided A4 Portrait Verification ===");

  // 1. Single Source of Truth banner & unit checks
  assert.equal(BOARD_LAYOUT_CONFIG.mcq.defaultPagesFor25, 2);
  assert.equal(BOARD_LAYOUT_CONFIG.cq.defaultSheetsFor8, 1);
  assert.equal(BOARD_LAYOUT_CONFIG.flags.showNextPageNote, false);
  assert.equal(
    formatMcqBoardBanner(25, 2),
    "মোট ২৫টি MCQ — ২ পৃষ্ঠা (১টি A4 কাগজ, এপাশ-ওপাশ, কোনো ভাঁজ নেই)"
  );
  assert.ok(
    formatCqBoardBanner("বোর্ড বুকলেট (A4 ভাঁজ)", 4, 1, 2, "a4_fold").includes(
      "মোট ৪ পৃষ্ঠা (১টি A4 কাগজ, এপাশ-ওপাশ ২ পিঠ — ভাঁজ বুকলেট)"
    )
  );

  // 1b. Verify global renumbering of stale chunk-local "7 ও 8 নং" shared labels AND inline polynomial parsing
  assert.ok(
    renumberSharedGroupLabel("নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:", 16, 17).includes("১৬ ও ১৭"),
    "Stale 7 ও 8 at Q16–17 must renumber to ১৬ ও ১৭"
  );
  assert.ok(
    renumberSharedGroupLabel("নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:", 24, 25).includes("২৪ ও ২৫"),
    "Stale 7 ও 8 at Q24–25 must renumber to ২৪ ও ২৫"
  );
  const inlinePoly = parsePolynomialQuestion(realistic25Mcqs[19].prompt_data?.question);
  assert.ok(inlinePoly && inlinePoly.statements.length === 3, "Inline i./ii./iii. MCQ must split into 3 statements");

  // Unit checks for polynomial parser & smart option grid
  const poly5 = parsePolynomialQuestion(realistic25Mcqs[4].prompt_data?.question);
  assert.ok(poly5 && poly5.statements.length === 3 && poly5.closing.includes("নিচের কোনটি সঠিক"));
  assert.equal(shouldUse2x2OptionGrid(realistic25Mcqs[4].prompt_data!.options!), true);
  assert.equal(
    shouldUse2x2OptionGrid([
      { key: "ক", text: "এটি একটি অনেক দীর্ঘ বাক্য যা ২×২ গ্রিডে বসবে না" },
      { key: "খ", text: "দ্বিতীয় অপশন" },
      { key: "গ", text: "তৃতীয় অপশন" },
      { key: "ঘ", text: "চতুর্থ অপশন" },
    ]),
    false
  );

  // 2. Pagination check: EXACTLY 2 pages, 0 Page 3, shared groups intact
  const { pages } = paginateMcqBoard2Page(realistic25Mcqs, {
    includeAnswers: false,
    isEnglish: false,
  });
  assert.equal(pages.length, 2, `Expected EXACTLY 2 A4 Portrait pages for 25 MCQs, got ${pages.length}`);
  assert.equal(
    pages[0].totalQuestions + pages[1].totalQuestions,
    25,
    "All 25 MCQs must be accounted for across Page 1 and Page 2"
  );
  assert.ok(
    pages[0].totalQuestions >= 10 && pages[0].totalQuestions <= 13,
    `Page 1 must hold 10–13 balanced MCQs (never 7!), got ${pages[0].totalQuestions}`
  );
  assert.ok(
    pages[1].totalQuestions >= 12 && pages[1].totalQuestions <= 15,
    `Page 2 must hold 12–15 balanced MCQs (never 18!), got ${pages[1].totalQuestions}`
  );
  for (const p of pages) {
    const leftCount = p.leftColumn.reduce(
      (s, b) => s + (b.kind === "shared_group" ? b.items.length : 1),
      0
    );
    const rightCount = p.rightColumn.reduce(
      (s, b) => s + (b.kind === "shared_group" ? b.items.length : 1),
      0
    );
    console.log(
      `  Page ${p.pageNumber}: Q${p.firstQuestionNumber}–Q${p.lastQuestionNumber} (${p.totalQuestions} MCQs: Left ${leftCount} / Right ${rightCount}) | Left Fill: ${p.leftFillPercent}% | Right Fill: ${p.rightFillPercent}%`
    );
  }

  // 2b. Heavy LaTeX 25-MCQ fixture (with raw $\text{mol L}^{-1}$ options & shared group at Q8–Q9):
  // Proves Page 1 still holds 11–13 MCQs (NEVER 7/18 split!) and 2x2 grid is preserved for short LaTeX formulas
  const heavyLatex25 = realistic25Mcqs.map((q, idx) =>
    idx === 17
      ? {
          ...q,
          prompt_data: {
            ...q.prompt_data,
            question: "25°C তাপমাত্রায় $0.1\\,\\text{mol L}^{-1}$ এবং $1\\,\\text{atm}$ চাপে গ্যাসের বেগ $\\text{m/s}$ এককে কত?",
            options: [
              { key: "ক" as const, text: "$4.2 \\times 10^{-3}\\,\\text{mol L}^{-1}$" },
              { key: "খ" as const, text: "$2.1 \\times 10^{-3}\\,\\text{mol L}^{-1}$" },
              { key: "গ" as const, text: "$1.0 \\times 10^{-3}\\,\\text{mol L}^{-1}$" },
              { key: "ঘ" as const, text: "$8.4 \\times 10^{-3}\\,\\text{mol L}^{-1}$" },
            ],
          },
        }
      : q
  );
  assert.equal(
    shouldUse2x2OptionGrid(heavyLatex25[17].prompt_data.options!),
    true,
    "Short rendered LaTeX formula options must stay in 2x2 grid"
  );
  const heavyRes = paginateMcqBoard2Page(heavyLatex25, { includeAnswers: false });
  assert.equal(heavyRes.pages.length, 2);
  assert.ok(
    heavyRes.pages[0].totalQuestions >= 10 && heavyRes.pages[0].totalQuestions <= 13,
    `Heavy LaTeX 25-MCQ Page 1 must hold 10–13 MCQs, got ${heavyRes.pages[0].totalQuestions}`
  );

  // 3. Build Bijoy & Unicode 25-MCQ Board .docx and audit XML
  for (const fontMode of ["bijoy", "unicode"] as const) {
    const doc = await buildMcqFlatA4Docx(chemBoardMeta, realistic25Mcqs, {
      fontMode,
      copyMode: "student",
      columns: 2,
      mcqFlatA4: true,
      subjectCode: "১৭৬",
      setCode: "ক",
    });

    const buf = await Packer.toBuffer(doc);
    assert.equal(buf.readUInt32LE(0), 0x04034b50, `${fontMode} MCQ .docx is not a valid ZIP`);
    const xml = readZipEntryUtf8(buf, "word/document.xml") ?? "";
    const stylesXml = readZipEntryUtf8(buf, "word/styles.xml") ?? "";

    // Exact 2 Word A4 Portrait pages (0 Page 3, 0 Landscape)
    const pgSz = xml.match(/<w:pgSz[^>]+>/g) ?? [];
    assert.equal(pgSz.length, 2, `Expected EXACTLY 2 Word A4 Portrait pages (${fontMode}), found ${pgSz.length}`);
    assert.equal(xml.includes('w:orient="landscape"'), false, "MCQ must NEVER be landscape");
    for (const tag of pgSz) {
      assert.ok(tag.includes('w:w="11906"') && tag.includes('w:h="16838"'), `Must be A4 Portrait: ${tag}`);
    }

    // Subject code & set boxes via <w:tcBorders>, ZERO <w:pBdr>, ZERO <w:u>, <w:noProof/> intact
    assert.equal((xml.match(/<w:u[\s/>]/g) ?? []).length, 0, `Expected 0 <w:u> (${fontMode})`);
    assert.equal((xml.match(/<w:pBdr[\s/>]/g) ?? []).length, 0, `Expected 0 <w:pBdr> (${fontMode})`);
    assert.ok(xml.includes("<w:tcBorders>"), `Expected <w:tcBorders> for subject code & set boxes (${fontMode})`);
    assert.ok((xml.match(/<w:noProof[\s/>]/g) ?? []).length > 50, `Expected <w:noProof/> runs (${fontMode})`);
    assert.ok(stylesXml.includes("<w:noProof"), "Expected <w:noProof/> in word/styles.xml");

    // docDefaults MUST NEVER be SutonnyMJ (must be Unicode Times New Roman / Calibri)
    const docDefaultsXml = stylesXml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/)?.[0] ?? "";
    assert.equal(docDefaultsXml.includes("SutonnyMJ"), false, "word/styles.xml docDefaults must NEVER use SutonnyMJ");
    assert.ok(docDefaultsXml.includes("Times New Roman"), "word/styles.xml docDefaults must specify Times New Roman");

    // Raw ASCII K-1 and Zn2+ MUST be converted to native Word superscript (never raw K-1 or Zn2+)
    assert.equal(xml.includes("K-1"), false, `Raw K-1 leaked in ${fontMode} MCQ .docx`);
    assert.equal(xml.includes("Zn2+"), false, `Raw Zn2+ leaked in ${fontMode} MCQ .docx`);

    // Native Word OMML stacked fractions (<m:oMath><m:f>) for M/RT and +1/2
    assert.ok(xml.includes("<m:oMath>") && xml.includes("<m:f>"), `Expected native OMML <m:oMath><m:f> fractions (${fontMode})`);

    // Native Word subscript & superscript tags for Na2O, SO4^2-, 10^-5, Ksp, d_{z^2}
    assert.ok(xml.includes('w:val="subscript"'), `Expected native Word subscript (${fontMode})`);
    assert.ok(xml.includes('w:val="superscript"'), `Expected native Word superscript (${fontMode})`);

    // Zero "পর পৃষ্ঠা দ্রষ্টব্য" / "অ. পৃ. দ্র.", zero student answer leaks
    assert.equal(xml.includes("পর পৃষ্ঠা দ্রষ্টব্য"), false, 'No "পর পৃষ্ঠা দ্রষ্টব্য" allowed');
    assert.equal(xml.includes("অ. পৃ. দ্র."), false, 'No "অ. পৃ. দ্র." allowed');
    assert.equal(xml.includes("ব্যাখ্যা সংরক্ষিত"), false, "Student copy must NEVER leak answers/explanations");

    if (fontMode === "unicode") {
      // Header appears ONLY on Page 1 (NOT on Page 2 after first </w:sectPr>)
      const partsBySection = xml.split("</w:sectPr>");
      const page1Xml = partsBySection[0] ?? "";
      const page2Xml = partsBySection.slice(1).join("</w:sectPr>");
      assert.ok(page1Xml.includes("বহুনির্বাচনি অভীক্ষা"), "Page 1 must have board header");
      assert.equal(page2Xml.includes("বহুনির্বাচনি অভীক্ষা"), false, "Page 2 must NOT have board header");
      assert.equal(page2Xml.includes("বিষয় কোড"), false, "Page 2 must NOT have subject code box");
      assert.ok(page1Xml.includes("প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেয়া যাবে না।"));
      assert.ok(page1Xml.includes("বিষয় কোড :"));
      assert.ok(page1Xml.includes("সেট :"));
      // Verify Q16–17 and Q24–25 shared stems were renumbered to ১৬ ও ১৭ and ২৪ ও ২৫ (zero stale 7 ও 8!)
      assert.equal(xml.includes("7 ও 8"), false, "Stale chunk-local '7 ও 8' must be renumbered globally");
      assert.ok(xml.includes("১৬ ও ১৭"), "Expected global '১৬ ও ১৭' on Q16–17 shared stem");
      assert.ok(xml.includes("২৪ ও ২৫"), "Expected global '২৪ ও ২৫' on Q24–25 shared stem");
    } else {
      // Zero leaked Unicode Bengali in Bijoy mode
      const leakedBn = xml.match(/[\u0980-\u09FF]+/g);
      assert.equal(
        leakedBn,
        null,
        `Leaked Unicode Bengali in Bijoy MCQ .docx: ${JSON.stringify(leakedBn?.slice(0, 5))}`
      );
      // Verify Roman numerals (i., ii., iii.) & symbols (², ⁺, °, →, ·, —, <, >, ⇌, ||) NEVER land inside SutonnyMJ runs!
      const sutonnyRuns =
        xml.match(
          /<w:r>(?:(?!<\/w:r>)[\s\S])*?SutonnyMJ(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g
        ) ?? [];
      for (const run of sutonnyRuns) {
        const textMatch = run.match(/<w:t[^>]*>([^<]*)<\/w:t>/);
        const runText = textMatch?.[1] ?? "";
        assert.equal(
          /[⁰⁺⁻→—⇌]|&lt;|&gt;|\|\||(?:^|\s)(?:iii|ii|i)\./.test(runText),
          false,
          `Non-Bijoy symbol or Roman numeral leaked into SutonnyMJ run: "${runText}"`
        );
      }
      // Verify Roman numerals i., ii., iii. ARE rendered in italic Times New Roman runs
      assert.ok(
        /<w:r>(?:(?!<\/w:r>)[\s\S])*?Times New Roman(?:(?!<\/w:r>)[\s\S])*?<w:i\/>(?:(?!<\/w:r>)[\s\S])*?ii\./.test(
          xml
        ),
        "Expected italic Times New Roman run for polynomial Roman numeral ii."
      );
    }

    console.log(
      `  PASS 25-MCQ Board (${fontMode}): 2 A4 Portrait pages, OMML <m:f> fractions OK, 0 <w:u>, 0 <w:pBdr>, <w:tcBorders> code/set boxes OK${fontMode === "bijoy" ? ", 0 Unicode leaks, 0 Roman/symbol leaks in SutonnyMJ" : ", Page 2 headerless OK"}`
    );
  }

  // 4. Small set (10 MCQs) fits cleanly on 1 A4 Portrait page
  const small10 = paginateMcqBoard2Page(realistic25Mcqs.slice(0, 10), {
    includeAnswers: false,
    isEnglish: false,
  });
  assert.equal(small10.pages.length, 1, `10 MCQs should fit cleanly on 1 A4 Portrait page, got ${small10.pages.length}`);
  console.log(
    `  PASS 10-MCQ Small Set: fits cleanly on 1 A4 Portrait page (Left ${small10.pages[0].leftFillPercent}% | Right ${small10.pages[0].rightFillPercent}%)`
  );

  // 5. English MCQ paper bypasses Bijoy completely (0 SutonnyMJ, uses 1. and (a)–(d))
  const engMeta: ViewerQuestionSetMeta = {
    ...chemBoardMeta,
    id: "eng-mcq-10",
    paper_subject: "English 1st Paper",
  };
  const engMcqs: ViewerQuestionItem[] = Array.from({ length: 10 }, (_, idx) =>
    makeMcq(idx + 1, `What is the synonym of 'Eloquent' (${idx + 1})?`, [
      "Fluent",
      "Silent",
      "Weak",
      "Dull",
    ])
  );
  const engDoc = await buildMcqFlatA4Docx(engMeta, engMcqs, {
    fontMode: "bijoy", // Even if Bijoy requested, English paper MUST bypass Bijoy!
    copyMode: "student",
    columns: 2,
    mcqFlatA4: true,
    subjectCode: "107",
    setCode: "ক",
  });
  const engXml = readZipEntryUtf8(await Packer.toBuffer(engDoc), "word/document.xml") ?? "";
  assert.equal(engXml.includes("SutonnyMJ"), false, "English MCQ paper must NEVER use SutonnyMJ");
  assert.ok(engXml.includes("Multiple Choice Questions") && engXml.includes("(a) "));
  console.log("  PASS English MCQ Bypass: 0 SutonnyMJ, clean Unicode + (a)–(d) OK");

  console.log("\nALL 25-MCQ HSC BOARD 1-SHEET CHECKS PASSED!");
}

runMcqBoardVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
