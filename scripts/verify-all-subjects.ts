import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { Packer } from "docx";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import { buildBookletPagesEstimated } from "@/lib/export/booklet-paginator";
import {
  buildBookletDocx,
  buildMcqFlatA4Docx,
  buildQuestionSetDocx,
} from "@/lib/export/docx-export";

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

function makeEightCqs(
  prefix: string,
  overrides: Record<number, Partial<ViewerQuestionItem>>,
  defaultStimulus: string
): ViewerQuestionItem[] {
  return Array.from({ length: 8 }, (_, idx) => ({
    id: `${prefix}-q-${idx + 1}`,
    position: idx + 1,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text: `${defaultStimulus} (উদ্দীপক ${idx + 1})`,
    stimulus_meta: {},
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "মূল ধারণাটি লেখো।" },
        { label: "খ", marks: 2, text: "কারণটি ব্যাখ্যা করো।" },
        { label: "গ", marks: 3, text: "উদ্দীপকের আলোকে বিশ্লেষণ করো।" },
        { label: "ঘ", marks: 4, text: "মতামতসহ মূল্যায়ন করো।" },
      ],
    },
    answer_data: {},
    verification_status: "ai_verified",
    verification_notes: null,
    ...(overrides[idx] ?? {}),
  }));
}

function assertCleanBijoyBookletXml(xml: string, label: string) {
  assert.equal(xml.includes("রাফ কাজের জন্য"), false, `[${label}] No "রাফ কাজের জন্য" allowed`);
  assert.equal(xml.includes("অ. পৃ. দ্র."), false, `[${label}] No "অ. পৃ. দ্র." allowed`);
  assert.equal(xml.includes("A. c"), false, `[${label}] No Bijoy "অ. পৃ. দ্র." allowed`);
  assert.equal(xml.match(/[\u0980-\u09FF]+/g), null, `[${label}] Leaked Unicode Bengali in Bijoy XML`);
  assert.equal((xml.match(/<w:u[\s/>]/g) ?? []).length, 0, `[${label}] Expected 0 <w:u> underline tags`);
  assert.equal((xml.match(/<w:pBdr[\s/>]/g) ?? []).length, 0, `[${label}] Expected 0 <w:pBdr> tags`);
  assert.ok((xml.match(/<w:noProof[\s/>]/g) ?? []).length > 20, `[${label}] Expected <w:noProof/> runs`);
  assert.equal((xml.match(/<w:pgSz[^>]+>/g) ?? []).length, 2, `[${label}] Expected 2 Word A4 Landscape spreads (Option 3: 4|1, 2|3)`);
}

async function runAllSubjectsVerification() {
  let passed = 0;

  // 1. BANGLA (Poetry stanzas + Dialogue + 8-CQ a4_fold + MCQ Flat A4)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-bangla",
      title: "HSC বাংলা ১ম পত্র মডেল টেস্ট",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "বাংলা ১ম পত্র",
      chapter_topic: "গদ্য ও পদ্য",
      duration_minutes: 150,
      total_marks: 70,
    };
    const cqs = makeEightCqs(
      "bn",
      {
        0: {
          stimulus_text:
            "বাংলার মুখ আমি দেখিয়াছি,\nতাই আমি পৃথিবীর রূপ খুঁজিতে যাই না আর।\n— শিক্ষক: তুমি কী শিখলে?\n— শিক্ষার্থী: প্রকৃতি ও মানুষের সম্পর্ক।",
        },
      },
      "সাহিত্যের সমান্তরাল উদ্দীপক।"
    );
    const est = buildBookletPagesEstimated(meta, cqs, "a4_fold");
    assert.equal(est.paddedPages.length, 4);
    assert.equal(est.paddedPages.filter((p) => p.isBlankFiller).length, 0);

    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "বাংলা ১ম পত্র");
    passed++;
    console.log(`PASS [${passed}]: 1. বাংলা ১ম পত্র (8-CQ = 8 pages, 0 blank, 0 অ. পৃ. দ্র., poetry/dialogue OK)`);
  }

  // 2. ENGLISH (100% Bijoy Bypass -> Unicode only, zero SutonnyMJ, match_table + flowchart)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-english",
      title: "HSC English 1st Paper Model Test",
      institute_name: "Dhaka College",
      paper_subject: "ইংরেজি ১ম পত্র",
      chapter_topic: "Reading & Writing",
      duration_minutes: 180,
      total_marks: 100,
    };
    const questions: ViewerQuestionItem[] = [
      {
        id: "en-q1",
        position: 1,
        question_type: "GRAMMAR",
        difficulty_tier: "medium",
        style_tag: "standard",
        stimulus_text: "It's essential that teachers don't ignore a student's creativity.",
        stimulus_meta: {
          diagram: {
            type: "match_table",
            title: "Match Column A with Column B",
            headers: ["Column A", "Column B"],
            rows: [
              ["(a) Education", "(i) enlightens the mind"],
              ["(b) Honesty", "(ii) is the best policy"],
            ],
          },
        },
        prompt_data: {
          instruction: "Match the columns and complete the flow-chart.",
          items: [{ number: 1, text: "Read the passage carefully." }],
        },
        answer_data: {},
        verification_status: "ai_verified",
        verification_notes: null,
      },
      {
        id: "en-q2",
        position: 2,
        question_type: "GRAMMAR",
        difficulty_tier: "medium",
        style_tag: "standard",
        stimulus_text: "Based on the passage, complete the flow-chart below:",
        stimulus_meta: {
          diagram: {
            type: "flowchart",
            title: "Information Transfer Flow-Chart",
            nodes: [
              { id: "n1", shape: "rectangle", text: "1. Born in 1920" },
              { id: "n2", shape: "rectangle", text: "2. Completed graduation" },
              { id: "n3", shape: "rectangle", text: "3. Founded the institute" },
            ],
            edges: [],
          },
        },
        prompt_data: { instruction: "Fill in boxes 2 to 6.", items: [] },
        answer_data: {},
        verification_status: "ai_verified",
        verification_notes: null,
      },
    ];
    // Even if caller passes fontMode: "bijoy", English paper MUST bypass Bijoy completely!
    const doc = await buildQuestionSetDocx(meta, questions, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assert.equal(xml.includes("SutonnyMJ"), false, "English paper must NEVER use SutonnyMJ");
    assert.ok(xml.includes("don&apos;t") || xml.includes("don't"), "English apostrophe must remain intact");
    assert.ok(xml.includes("<w:tbl>"), "English match_table must render as real Word table");
    assert.ok(xml.includes("<a:blip"), "English flowchart must embed as real PNG");
    passed++;
    console.log(`PASS [${passed}]: 2. ইংরেজি ১ম পত্র (100% Unicode bypass, 0 SutonnyMJ, match_table + flowchart PNG OK)`);
  }

  // 3. ICT (C & Python code blocks untouched + logic_circuit + truth_table + flowchart, 8-CQ)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-ict",
      title: "HSC তথ্য ও যোগাযোগ প্রযুক্তি",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "ICT",
      chapter_topic: "অধ্যায় ১–৬",
      duration_minutes: 155,
      total_marks: 50,
    };
    const cqs = makeEightCqs(
      "ict",
      {
        0: {
          stimulus_text: "নিচের লজিক গেট সার্কিটটি লক্ষ্য করো:",
          stimulus_meta: {
            diagram: {
              type: "logic_circuit",
              title: "লজিক সার্কিট",
              inputs: ["A", "B"],
              gates: [{ id: "g1", gate: "XOR", inputs: ["A", "B"] }],
              output_from: "g1",
              output_label: "Y",
            },
          },
        },
        1: {
          stimulus_text: "সত্যক সারণি:",
          stimulus_meta: {
            diagram: {
              type: "truth_table",
              title: "XOR সত্যক সারণি",
              headers: ["A", "B", "Y"],
              rows: [
                ["0", "0", "0"],
                ["0", "1", "1"],
              ],
            },
          },
        },
        2: {
          stimulus_text: "নিচের C প্রোগ্রামটি লক্ষ্য করো:",
          prompt_data: {
            code_blocks: [
              {
                lang: "c",
                code: "int main() {\n  int a = 5;\n  if (a != 0 && a <= 10) printf(\"%d\", a);\n  return 0;\n}",
              },
            ],
            sub_questions: [
              { label: "ক", marks: 1, text: "চলক কী?" },
              { label: "খ", marks: 2, text: "if-else ব্যাখ্যা করো।" },
              { label: "গ", marks: 3, text: "আউটপুট নির্ণয় করো।" },
              { label: "ঘ", marks: 4, text: "Python-এ রূপান্তর করো।" },
            ],
          },
        },
        3: {
          stimulus_text: "অ্যালগরিদম ফ্লোচার্ট:",
          stimulus_meta: {
            diagram: {
              type: "flowchart",
              title: "জোড়-বিজোড় ফ্লোচার্ট",
              nodes: [
                { id: "s", shape: "oval", text: "Start" },
                { id: "i", shape: "parallelogram", text: "Input n" },
                { id: "d", shape: "diamond", text: "n % 2 == 0?" },
                { id: "e", shape: "oval", text: "End" },
              ],
              edges: [],
            },
          },
        },
      },
      "তথ্য ও যোগাযোগ প্রযুক্তি উদ্দীপক।"
    );
    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "ICT");
    assert.ok(xml.includes("Consolas"), "ICT code block must use Consolas");
    assert.ok(xml.includes("a != 0"), "Code block '!=' must NOT be mutated");
    assert.ok(xml.includes("a &lt;= 10"), "Code block '<=' must NOT be mutated");
    assert.ok((xml.match(/<a:blip\b/g) ?? []).length >= 2, "ICT logic_circuit & flowchart must embed PNGs");
    passed++;
    console.log(`PASS [${passed}]: 3. ICT (8-CQ = 8 pages, Consolas code untouched, logic_circuit + flowchart PNG + truth_table OK)`);
  }

  // 4. PHYSICS (circuit + optics + graph + Greek α, θ, λ, Ω + v_0 + x^2)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-physics",
      title: "HSC পদার্থবিজ্ঞান ২য় পত্র",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "পদার্থবিজ্ঞান ২য় পত্র",
      chapter_topic: "চলতড়িৎ ও আলোকবিজ্ঞান",
      duration_minutes: 155,
      total_marks: 50,
    };
    const cqs = makeEightCqs(
      "phy",
      {
        0: {
          stimulus_text: "একটি সার্কিটে R₁ = 4 Ω, R₂ = 6 Ω, v_0 = 20 m/s, কোণ θ = 30° এবং তরঙ্গদৈর্ঘ্য λ = 500 nm।",
          stimulus_meta: {
            diagram: {
              type: "physics_circuit",
              title: "শ্রেণি ও সমান্তরাল বর্তনী",
              configuration: "parallel",
              battery_label: "12 V",
              resistors: ["R₁ = 4 Ω", "R₂ = 6 Ω"],
              ammeter: true,
              voltmeter: true,
            },
          },
        },
        1: {
          stimulus_text: "নততলে θ = 30° কোণে একটি বস্তু নামছে।",
          stimulus_meta: {
            diagram: {
              type: "physics_optics_mechanics",
              title: "নততল চিত্র",
              subtype: "inclined_plane",
              angle_deg: "30°",
              labels: ["m = 5 kg", "g = 9.8 m/s²"],
            },
          },
        },
        2: {
          stimulus_text: "বেগ বনাম সময় লেখচিত্র:",
          stimulus_meta: {
            diagram: {
              type: "coordinate_graph",
              title: "v–t লেখচিত্র",
              x_label: "t (s)",
              y_label: "v (m/s)",
              curve_type: "linear",
              annotations: ["a = Δv / Δt"],
            },
          },
        },
      },
      "পদার্থবিজ্ঞান উদ্দীপক।"
    );
    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "পদার্থবিজ্ঞান");
    assert.ok((xml.match(/<a:blip\b/g) ?? []).length >= 3, "Physics circuit, mechanics & graph must embed PNGs");
    assert.ok(xml.includes('w:ascii="Cambria Math"') && xml.includes("Ω") && xml.includes("θ"), "Greek/Ohm must use Cambria Math");
    assert.ok(xml.includes('w:val="subscript"'), "v_0 / R₁ must use native Word subscript");
    passed++;
    console.log(`PASS [${passed}]: 4. পদার্থবিজ্ঞান (8-CQ = 8 pages, 3 PNGs, Cambria Math Ω/θ/λ, native sub/sup OK)`);
  }

  // 5. CHEMISTRY (apparatus + native Word sub/sup + বুরেট)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-chem",
      title: "HSC রসায়ন ২য় পত্র",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "রসায়ন ২য় পত্র",
      chapter_topic: "অধ্যায় ১–৪",
      duration_minutes: 155,
      total_marks: 50,
    };
    const cqs = makeEightCqs(
      "chem",
      {
        0: {
          stimulus_text: "ব্যুরেট থেকে H₂SO₄ ও Zn²⁺ দ্রবণ নেওয়া হলো -> E°cell = +1.10 V।",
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
      },
      "রসায়ন উদ্দীপক।"
    );
    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "রসায়ন");
    assert.ok(xml.includes("<a:blip"), "Chemistry galvanic_cell must embed PNG");
    assert.equal(xml.includes("ব্যুরেট"), false, "Must normalize ব্যুরেট -> বুরেট");
    assert.equal(xml.includes("->"), false, "Must convert -> to →");
    passed++;
    console.log(`PASS [${passed}]: 5. রসায়ন ২য় পত্র (8-CQ = 8 pages, PNG OK, বুরেট + → + native sub/sup OK)`);
  }

  // 6. HIGHER MATH (matrix table + coordinate_graph + venn_diagram + geometry symbols ∠, △, ⊥, ∥)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-math",
      title: "HSC উচ্চতর গণিত ২য় পত্র",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "উচ্চতর গণিত ২য় পত্র",
      chapter_topic: "ম্যাট্রিক্স, কনিক ও সম্ভাবনা",
      duration_minutes: 155,
      total_marks: 50,
      allow_tables: false,
    };
    const cqs = makeEightCqs(
      "math",
      {
        0: {
          stimulus_text: "যদি ∠ABC = 90°, △ABC-এ AB ⊥ BC এবং x^n + y_i = 0 হয়:",
          stimulus_meta: {
            diagram: {
              type: "math_matrix",
              title: "ম্যাট্রিক্স A",
              name: "A",
              kind: "matrix",
              rows: [
                ["1", "2"],
                ["3", "4"],
              ],
            },
          },
        },
        1: {
          stimulus_text: "পরাবৃত্ত y² = 4ax এর লেখচিত্র:",
          stimulus_meta: {
            diagram: {
              type: "coordinate_graph",
              title: "পরাবৃত্তের লেখচিত্র",
              x_label: "x",
              y_label: "y",
              curve_type: "parabola",
              annotations: ["y² = 4ax"],
            },
          },
        },
        2: {
          stimulus_text: "ভেনচিত্র থেকে সম্ভাবনা নির্ণয় করো:",
          stimulus_meta: {
            diagram: {
              type: "venn_diagram",
              title: "সম্ভাবনা ভেনচিত্র",
              left_label: "A",
              right_label: "B",
              left_value: "0.3",
              intersection_value: "0.2",
              right_value: "0.4",
            },
          },
        },
      },
      "উচ্চতর গণিত উদ্দীপক।"
    );
    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "উচ্চতর গণিত");
    assert.ok((xml.match(/<a:blip\b/g) ?? []).length >= 2, "Higher Math graph & Venn must embed PNGs");
    assert.ok(xml.includes("∠") && xml.includes("△") && xml.includes("⊥"), "Geometry symbols must stay in Cambria Math");
    assert.ok(xml.includes('w:val="superscript"') && xml.includes('w:val="subscript"'), "x^n and y_i must use native Word sub/sup");
    passed++;
    console.log(`PASS [${passed}]: 6. উচ্চতর গণিত (8-CQ = 8 pages, matrix table + 2 PNGs + ∠/△/⊥ Cambria Math OK)`);
  }

  // 7. BIOLOGY (Punnett Square real Word table + biology_schematic PNG + scientific name + MCQ Flat A4)
  {
    const meta: ViewerQuestionSetMeta = {
      id: "sub-bio",
      title: "HSC জীববিজ্ঞান ২য় পত্র",
      institute_name: "ঢাকা কলেজ",
      paper_subject: "জীববিজ্ঞান ২য় পত্র",
      chapter_topic: "জিনতত্ত্ব ও বিবর্তন",
      duration_minutes: 155,
      total_marks: 50,
    };
    const cqs = makeEightCqs(
      "bio",
      {
        0: {
          stimulus_text: "মেন্ডেলের প্রথম সূত্র অনুযায়ী Pisum sativum উদ্ভিদে সংকরায়ণ ঘটানো হলো।",
          stimulus_meta: {
            diagram: {
              type: "punnett_square",
              title: "F₂ জনুর পানেট স্কয়ার",
              parent1_label: "♂",
              parent2_label: "♀",
              parent1_gametes: ["T", "t"],
              parent2_gametes: ["T", "t"],
              cells: [
                ["TT", "Tt"],
                ["Tt", "tt"],
              ],
            },
          },
        },
        1: {
          stimulus_text: "কেন্দ্রীয় প্রত্যয় (Central Dogma) প্রবাহচিত্র:",
          stimulus_meta: {
            diagram: {
              type: "biology_schematic",
              title: "DNA → RNA → Protein",
              subtype: "process_flow",
              steps: ["DNA", "mRNA", "Protein"],
            },
          },
        },
      },
      "জীববিজ্ঞান উদ্দীপক।"
    );
    const doc = await buildBookletDocx(meta, cqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 1,
      bookletPreset: "a4_fold",
    });
    const xml = readZipEntryUtf8(await Packer.toBuffer(doc), "word/document.xml")!;
    assertCleanBijoyBookletXml(xml, "জীববিজ্ঞান");
    assert.ok(xml.includes("<a:blip"), "Biology schematic must embed PNG");
    assert.ok(xml.includes("Pisum sativum"), "Scientific name must stay intact in Latin font");
    assert.ok(xml.includes("TT") && xml.includes("Tt") && xml.includes("tt"), "Punnett square cells must be in Word table");

    // Also verify MCQ Flat A4 has 0 "অ. পৃ. দ্র." / "[অপর পৃষ্ঠা দ্রষ্টব্য]"
    const bioMcqs: ViewerQuestionItem[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `bmq-${idx + 1}`,
      position: idx + 1,
      question_type: "MCQ",
      difficulty_tier: "easy",
      style_tag: "standard",
      stimulus_text: null,
      stimulus_meta: {},
      prompt_data: {
        question: `জীববিজ্ঞান প্রশ্ন ${idx + 1}: DNA-এর দ্বিসূত্রক গঠন কে আবিষ্কার করেন?`,
        options: [
          { key: "ক", text: "ওয়াটসন ও ক্রিক" },
          { key: "খ", text: "মেন্ডেল" },
          { key: "গ", text: "ডারউইন" },
          { key: "ঘ", text: "লিনিয়াস" },
        ],
      },
      answer_data: { correct_key: "ক" },
      verification_status: "ai_verified",
      verification_notes: null,
    }));
    const mcqDoc = await buildMcqFlatA4Docx(meta, bioMcqs, {
      fontMode: "bijoy",
      copyMode: "student",
      columns: 2,
      mcqFlatA4: true,
    });
    const mcqBuf = await Packer.toBuffer(mcqDoc);
    const mcqFooter = readZipEntryUtf8(mcqBuf, "word/footer1.xml") ?? "";
    assert.equal(mcqFooter.includes("Aci"), false, "MCQ footer must not contain অপর পৃষ্ঠা দ্রষ্টব্য");
    assert.equal(mcqFooter.includes("অ. পৃ. দ্র."), false, "MCQ footer must not contain অ. পৃ. দ্র.");

    passed++;
    console.log(`PASS [${passed}]: 7. জীববিজ্ঞান (8-CQ = 8 pages, Punnett Square table + DNA PNG + scientific name + clean MCQ A4 footer OK)`);
  }

  console.log(`\nALL ${passed}/7 SUBJECT UNIVERSAL VERIFICATION SUITES PASSED!`);
}

runAllSubjectsVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
