import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from "docx";
import {
  buildConvertedTextDocx,
  convertDocxBufferToBijoy,
} from "@/lib/export/docx-file-converter";
import {
  getPreviewRunPresentation,
  runsToPlainBijoyText,
  runsToWordRichHtml,
  segmentMixedTextForBijoy,
  splitRunsIntoBlocks,
} from "@/lib/export/mixed-bijoy-segmenter";
import {
  parseRichClipboardHtml,
  stripWebPasteArtifacts,
} from "@/lib/export/rich-font-parser";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS [${passed}]: ${name}`);
}

// 1. Mixed Bengali + HSC + HTML5 + Python + 25 mL + Na₂CO₃ + email + URL + ২০২৬ + ।
test("1. Mixed sentence with HSC, HTML5, Python, 25 mL, Na₂CO₃, email, URL, ২০২৬", () => {
  const input =
    "আমি HSC পরীক্ষা ২০২৬-এর জন্য HTML5, Python এবং 25 mL Na₂CO₃ দ্রবণ নিয়ে কাজ করছি। ইমেইল: test@example.com, সাইট: https://hsc.example.com।";
  const runs = segmentMixedTextForBijoy(input);

  const hasRun = (kind: string, substr: string) =>
    runs.some((r) => r.kind === kind && r.text.includes(substr));

  assert.ok(hasRun("latin", "HSC"), "HSC must stay latin");
  assert.ok(hasRun("latin", "HTML5"), "HTML5 must stay latin");
  assert.ok(hasRun("latin", "Python"), "Python must stay latin");
  assert.ok(hasRun("latin", "25 mL"), "25 mL must stay latin");
  assert.ok(hasRun("latin", "test@example.com"), "email must stay latin");
  assert.ok(hasRun("latin", "https://hsc.example.com"), "URL must stay latin");

  // Bengali digits ২০২৬ -> bijoy "2026"
  assert.ok(hasRun("bijoy", "2026"), "২০২৬ must be bijoy '2026'");

  // Na₂CO₃ -> sub: true for 2 and 3
  assert.ok(
    runs.some((r) => r.sub === true && r.text === "2") &&
      runs.some((r) => r.sub === true && r.text === "3"),
    "Na₂CO₃ subscripts must be preserved with sub: true"
  );

  // Bengali danda । -> bijoy "|"
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && r.text.endsWith("|")),
    "Bengali danda । must map to '|' in bijoy run"
  );

  // Zero leaked Unicode Bengali in any bijoy run
  for (const r of runs) {
    if (r.kind === "bijoy") {
      assert.equal(
        /[\u0980-\u09FF]/.test(r.text),
        false,
        `Leaked Unicode Bengali in bijoy run: ${r.text}`
      );
    }
  }
});

// 2. |x - 5| < 3 vs Bengali danda । + LaTeX $2\cos^2\theta + 3\sin\theta = 3$
test("2. Math pipes |x - 5| < 3 stay latin/math, Bengali । -> bijoy |, no raw LaTeX", () => {
  const input = String.raw`যদি |x - 5| < 3 হয়, তবে $2\cos^2\theta + 3\sin\theta = 3$।`;
  const runs = segmentMixedTextForBijoy(input);
  const plain = runsToPlainBijoyText(runs);

  assert.equal(plain.includes("\\cos"), false, "No raw \\cos allowed");
  assert.equal(plain.includes("\\sin"), false, "No raw \\sin allowed");
  assert.equal(plain.includes("\\theta"), false, "No raw \\theta allowed");

  // ASCII `|` in `|x - 5| < 3` must NOT be in a bijoy run
  const pipeInLatin = runs.some(
    (r) => (r.kind === "latin" || r.kind === "math") && r.text.includes("|")
  );
  assert.ok(pipeInLatin, "ASCII | in |x - 5| < 3 must remain in latin/math run");

  // Trailing Bengali danda । MUST be in bijoy run as "|"
  const lastRun = runs[runs.length - 1];
  assert.equal(lastRun.kind, "bijoy");
  assert.equal(lastRun.text, "|");
});

// 3. Hyphenated mixed words: Word-এর and C++-এর
test("3. Hyphenated mixed words (Word-এর, C++-এর)", () => {
  const input = "Word-এর ফন্ট এবং C++-এর কোড।";
  const runs = segmentMixedTextForBijoy(input);

  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text.includes("Word")),
    "Word must stay latin"
  );
  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text.includes("C++")),
    "C++ must stay latin"
  );
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && r.text === "Gi"),
    "Bengali suffix 'এর' must convert to 'Gi' in bijoy"
  );
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && r.text.includes("‡KvW|")),
    "'কোড।' must convert to '‡KvW|' in bijoy"
  );
});

// 4. Audited HSC conjuncts (zero &, zero Unicode Bengali, zero wrong ¯U)
test("4. Audited Bijoy conjuncts (টেস্ট, স্টপকক, স্ট্যান্ডার্ড, তত্ত্ব, প্রারম্ভিক, সমন্বিত, সর্বোচ্চ, কব্জা)", () => {
  const input =
    "টেস্ট, স্টপকক, স্ট্যান্ডার্ড, তত্ত্ব, প্রারম্ভিক, সমন্বিত, সর্বোচ্চ, কব্জা";
  const runs = segmentMixedTextForBijoy(input);
  const plain = runsToPlainBijoyText(runs);

  assert.equal(plain.includes("&"), false, `Unmapped '&' in: ${plain}`);
  assert.equal(
    /[\u0980-\u09FF]/.test(plain),
    false,
    `Leaked Unicode Bengali in: ${plain}`
  );
  assert.equal(plain.includes("¯U"), false, `Wrong '¯U' in: ${plain}`);
  assert.ok(plain.includes("‡U÷"));
  assert.ok(plain.includes("÷cKK"));
  assert.ok(plain.includes("ZË¡"));
  assert.ok(plain.includes("cÖviw¤¢K"));
  assert.ok(plain.includes("mgwš^Z"));
  assert.ok(plain.includes("m‡ev©”P"));
  assert.ok(plain.includes("Kâv"));

  // Rich HTML check
  const richHtml = runsToWordRichHtml(runs);
  assert.ok(richHtml.includes("font-family:'SutonnyMJ'"));
});

// 6. Webpage paste sanitizer (strips <script>, auth JSON, display:none, sr-only)
test("6. Strips <script>, reactRouterContext, accessToken & display:none hidden text", () => {
  const dirtyHtml =
    '<p>ক. সংখ্যা পদ্ধতি কী?</p><script>window.__reactRouterContext={"auth":{"accessToken":"FAKE"}}</script><span style="display:none">hidden text</span><span class="sr-only">To pick up a draggable item</span>';
  const parsed = parseRichClipboardHtml(dirtyHtml);
  assert.equal(parsed.plainText.includes("reactRouterContext"), false);
  assert.equal(parsed.plainText.includes("accessToken"), false);
  assert.equal(parsed.plainText.includes("hidden text"), false);
  assert.equal(parsed.plainText.includes("draggable"), false);
  assert.ok(parsed.plainText.includes("ক. সংখ্যা পদ্ধতি কী?"));

  const plainDirty =
    'ক. সংখ্যা পদ্ধতি কী?\nwindow.__reactRouterContext.streamController.enqueue({"accessToken":"FAKE"})\nTo pick up a draggable item, press the space bar.';
  const cleaned = stripWebPasteArtifacts(plainDirty);
  assert.equal(cleaned.stripped, true);
  assert.equal(cleaned.text.includes("reactRouterContext"), false);
  assert.equal(cleaned.text.includes("accessToken"), false);
  assert.equal(cleaned.text, "ক. সংখ্যা পদ্ধতি কী?");
});

// 7. Unfenced C program, folder tree (├── pages/), and Unicode minus (−12 ও +19)
test("7. Unfenced C code, folder tree ├── pages/, and Unicode minus −12 ও +19", () => {
  const ictInput = [
    "নিচের C প্রোগ্রামটি লক্ষ্য করো:",
    "#include <stdio.h>",
    "int main() {",
    "  int run = 5;",
    '  printf("%d", run);',
    "  return 0;",
    "}",
    "├── pages/",
    "মান: −12 ও +19।",
  ].join("\n");

  const runs = segmentMixedTextForBijoy(ictInput);

  assert.ok(
    runs.some((r) => r.kind === "code" && r.text.includes("#include <stdio.h>") && r.text.includes('printf("%d", run);')),
    "Unfenced C program must be kept in code (Consolas) run"
  );
  assert.ok(
    runs.some((r) => r.kind === "code" && r.text.includes("├── pages/")),
    "Folder tree line must stay in code (Consolas) run"
  );
  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text.includes("−12")),
    "Unicode minus −12 must stay intact in latin run (never SutonnyMJ)"
  );
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && !/[\u0980-\u09FF]/.test(r.text)),
    "Bengali parts must convert cleanly to bijoy"
  );
});

// 8. Plain-text ChatGPT UI chrome + draggable block + $RC/$RV/requestAnimationFrame
test("8. Strips plain-text ChatGPT UI chrome (Think, Continued from..., draggable block, $RC/$RV)", () => {
  const dirtyChatGptPlain = [
    "You said:",
    "Continued from your past chat",
    "Think",
    "Thought for 12 seconds",
    "ChatGPT said:",
    "To pick up a draggable item, press the space bar.",
    "While dragging, use the arrow keys to move the item.",
    "Press space again to drop the item in its new position, or press escape to cancel.",
    '$RC("B:0","S:0")',
    "$RV=function(a){return a;}",
    "requestAnimationFrame(() => {});",
    "Copy code",
    "ক. ডেটাবেজ ম্যানেজমেন্ট সিস্টেম (DBMS) কী?",
  ].join("\n");

  const cleaned = stripWebPasteArtifacts(dirtyChatGptPlain);
  assert.equal(cleaned.stripped, true);
  assert.equal(cleaned.text, "ক. ডেটাবেজ ম্যানেজমেন্ট সিস্টেম (DBMS) কী?");

  const runs = segmentMixedTextForBijoy(cleaned.text);
  assert.ok(runs.some((r) => r.kind === "latin" && r.text.includes("DBMS")));
  assert.ok(runs.some((r) => r.kind === "bijoy" && !/[\u0980-\u09FF]/.test(r.text)));
});

// 9. Unfenced SQL, HTML, and Python code protection
test("9. Unfenced SQL, HTML, and Python code stay in code (Consolas) runs with operators intact", () => {
  const codeInput = [
    "নিচের SQL কোয়েরিটি দেখো:",
    "SELECT name, COUNT(*) FROM Donation GROUP BY name;",
    "নিচের HTML ফর্মটি দেখো:",
    '<form method="POST"><input type="text" name="student"></form>',
    "নিচের Python ফাংশনটি দেখো:",
    "def check(n):",
    "    return n % 2 == 0",
  ].join("\n");

  const runs = segmentMixedTextForBijoy(codeInput);

  assert.ok(
    runs.some(
      (r) =>
        r.kind === "code" &&
        r.text === "SELECT name, COUNT(*) FROM Donation GROUP BY name;"
    ),
    "Unfenced SQL query must stay in code (Consolas) run"
  );
  assert.ok(
    runs.some(
      (r) =>
        r.kind === "code" &&
        r.text === '<form method="POST"><input type="text" name="student"></form>'
    ),
    "Unfenced HTML form line must stay in code (Consolas) run"
  );
  assert.ok(
    runs.some(
      (r) =>
        r.kind === "code" &&
        r.text.includes("def check(n):") &&
        r.text.includes("return n % 2 == 0")
    ),
    "Unfenced Python function must stay in code (Consolas) run"
  );

  // Ensure none of =, <, >, +, %, ; ever land in a bijoy (SutonnyMJ) run
  for (const r of runs) {
    if (r.kind === "bijoy") {
      assert.equal(
        /[=<>+%;]/.test(r.text),
        false,
        `Code operator leaked into bijoy run: ${r.text}`
      );
    }
  }

  const richHtml = runsToWordRichHtml(runs);
  assert.ok(richHtml.includes("Consolas"), "Rich HTML must style code runs with Consolas");
});

// 11. 2’s complement, −12, +19 intact latin runs + ৮-বিট
test("11. 2’s complement, −12, +19 stay intact in latin runs; ও, এবং, ৮-বিট convert to bijoy", () => {
  const input = "2’s complement ও −12 এবং +19 (৮-বিট)";
  const runs = segmentMixedTextForBijoy(input);

  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text === "2’s complement"),
    `Expected intact latin run '2’s complement', got: ${JSON.stringify(runs)}`
  );
  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text === "−12"),
    `Expected intact latin run '−12', got: ${JSON.stringify(runs)}`
  );
  assert.ok(
    runs.some((r) => r.kind === "latin" && r.text.includes("+19")),
    `Expected intact latin run '+19', got: ${JSON.stringify(runs)}`
  );
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && r.text === "I"),
    "Expected 'ও' in bijoy"
  );
  assert.ok(
    runs.some((r) => r.kind === "bijoy" && r.text === "Ges"),
    "Expected 'এবং' in bijoy"
  );
  const plain = runsToPlainBijoyText(runs);
  assert.ok(plain.includes("8-weU"), `Expected '8-weU' for ৮-বিট, got: ${plain}`);
});

// 12. Separate UI chrome vs sensitive data flags & zero false positives
test("12. Distinguishes removedUiChrome vs removedSensitiveData with zero false positives", () => {
  const uiOnly = "Think\n১.\nক. সংখ্যা পদ্ধতি কী?";
  const resUi = stripWebPasteArtifacts(uiOnly);
  assert.equal(resUi.removedUiChrome, true);
  assert.equal(resUi.removedSensitiveData, false);
  assert.equal(resUi.text, "১.\nক. সংখ্যা পদ্ধতি কী?");

  const normalSentence = "একজন শিক্ষার্থী authentication ও think করে উত্তর দিল।";
  const resNormal = stripWebPasteArtifacts(normalSentence);
  assert.equal(resNormal.stripped, false);
  assert.equal(resNormal.removedUiChrome, false);
  assert.equal(resNormal.removedSensitiveData, false);
  assert.equal(resNormal.text, normalSentence);
});

// 13. SutonnyMJ preview mode fontFamily mapping & zero proprietary .ttf fonts in /public
test("13. SutonnyMJ preview uses SutonnyMJ for bijoy & English font for latin; no .ttf in /public", () => {
  const runs = segmentMixedTextForBijoy("ক. সংখ্যা পদ্ধতি ও Python কোড।");
  const bijoyRun = runs.find((r) => r.kind === "bijoy");
  const latinRun = runs.find((r) => r.kind === "latin" && r.text.includes("Python"));
  assert.ok(bijoyRun, "Expected a bijoy run");
  assert.ok(latinRun, "Expected a latin run for Python");

  const sutonnyBijoy = getPreviewRunPresentation(bijoyRun, "sutonny", {
    englishFont: "Times New Roman",
    fontSizePt: 12,
  });
  assert.ok(
    sutonnyBijoy.fontFamily.includes("SutonnyMJ"),
    `Expected SutonnyMJ fontFamily in sutonny mode, got: ${sutonnyBijoy.fontFamily}`
  );
  assert.equal(sutonnyBijoy.letterSpacing, "0");
  assert.equal(sutonnyBijoy.fontKerning, "none");
  assert.equal(sutonnyBijoy.lineHeight, 1.55);
  assert.equal(sutonnyBijoy.displayText, bijoyRun.text);

  const sutonnyLatin = getPreviewRunPresentation(latinRun, "sutonny", {
    englishFont: "Times New Roman",
    fontSizePt: 12,
  });
  assert.ok(
    sutonnyLatin.fontFamily.includes("Times New Roman") &&
      !sutonnyLatin.fontFamily.includes("SutonnyMJ"),
    `Expected Times New Roman (not SutonnyMJ) for latin run, got: ${sutonnyLatin.fontFamily}`
  );

  // Unicode fallback preview mode preserves readable Unicode text
  const unicodeBijoy = getPreviewRunPresentation(bijoyRun, "unicode", {
    englishFont: "Times New Roman",
    fontSizePt: 12,
  });
  assert.ok(
    /[\u0980-\u09FF]/.test(unicodeBijoy.displayText),
    "Unicode preview mode should display readable Unicode Bengali"
  );

  // Ensure no proprietary .ttf/.otf/.woff font files were added under /public
  const publicDir = path.join(process.cwd(), "public");
  if (fs.existsSync(publicDir)) {
    const walkFonts = (dir: string): string[] => {
      const found: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) found.push(...walkFonts(full));
        else if (/\.(?:ttf|otf|woff2?)$/i.test(entry.name)) found.push(full);
      }
      return found;
    };
    assert.deepEqual(
      walkFonts(publicDir),
      [],
      "No proprietary font files should be placed in /public"
    );
  }
});

// 5. Synthetic mixed .docx (Unicode Bengali + English Times New Roman + existing SutonnyMJ + Table)
async function runAsyncDocxTest() {
  const syntheticDoc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: "বাংলাদেশ HSC ২০২৬ এবং Python কোড।", font: "Hind Siliguri" }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "Pure English Heading", font: "Times New Roman", bold: true }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "cÖviw¤¢K ZË¡", font: "SutonnyMJ" }),
            ],
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: "টেবিল সেল ১: Test", font: "Kalpurush" })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const inputBuf = await Packer.toBuffer(syntheticDoc);
  const { uint8Array, report } = await convertDocxBufferToBijoy(inputBuf, {
    englishFont: "Times New Roman",
  });

  const outZip = await JSZip.loadAsync(uint8Array);
  const docXml = await outZip.file("word/document.xml")!.async("string");
  const settingsXml = await outZip.file("word/settings.xml")!.async("string");

  // 1. Table preserved
  assert.ok(docXml.includes("<w:tbl>"), "Table must be preserved in converted .docx");
  // 2. Pure English stayed in Times New Roman
  assert.ok(
    docXml.includes("Pure English Heading") && docXml.includes("Times New Roman"),
    "English run must stay in Times New Roman"
  );
  // 3. Existing SutonnyMJ was NOT double-converted
  assert.ok(
    docXml.includes("cÖviw¤¢K ZË¡"),
    "Existing SutonnyMJ run must not be double-converted"
  );
  assert.ok(report.alreadyBijoyRuns >= 1, "alreadyBijoyRuns should be >= 1");
  // 4. Zero Unicode Bengali leaked anywhere in document.xml
  const leakedBn = docXml.match(/[\u0980-\u09FF]+/g);
  assert.equal(
    leakedBn,
    null,
    `Leaked Unicode Bengali in converted .docx: ${JSON.stringify(leakedBn)}`
  );
  // 5. <w:noProof/> and <w:hideSpellingErrors/> present
  assert.ok(docXml.includes("<w:noProof/>"), "Expected <w:noProof/> in document.xml");
  assert.ok(
    settingsXml.includes("<w:hideSpellingErrors/>") &&
      settingsXml.includes("<w:hideGrammaticalErrors/>"),
    "Expected hideSpellingErrors & hideGrammaticalErrors in word/settings.xml"
  );

  // Also test buildConvertedTextDocx
  const textRuns = segmentMixedTextForBijoy("আমি Python ও Na₂CO₃ শিখছি।");
  const textDocBytes = await buildConvertedTextDocx(textRuns);
  const textZip = await JSZip.loadAsync(textDocBytes);
  const textXml = await textZip.file("word/document.xml")!.async("string");
  assert.equal(textXml.match(/[\u0980-\u09FF]+/g), null);
  assert.ok(textXml.includes("<w:noProof/>"));

  passed++;
  console.log(
    `PASS [${passed}]: 5. Synthetic mixed .docx & text-to-docx conversion (table OK, English OK, no double-convert, 0 leaked Unicode, noProof + hideSpellingErrors OK)`
  );

  // 10. Donation TSV table -> real bordered HTML table AND real Word <w:tbl> with separated fonts
  const tsvInput = [
    "Donation টেবিল:",
    "bag_id\tdonor_id\tname\tblood_group\tcenter_id\tcity\tdonation_date\tstatus",
    "B11\t1\tকরিম\tO+\tC1\tযশোর\t02/03/2026\t1",
  ].join("\n");

  const tsvRuns = segmentMixedTextForBijoy(tsvInput);
  const blocks = splitRunsIntoBlocks(tsvRuns);
  const tableBlocks = blocks.filter((b) => b.type === "table");
  assert.equal(tableBlocks.length, 1, "Expected exactly 1 TSV table block");
  assert.equal(tableBlocks[0].rows.length, 2, "Expected 2 rows in TSV table");
  assert.equal(tableBlocks[0].rows[0].length, 8, "Expected 8 columns in TSV table");

  const tsvHtml = runsToWordRichHtml(tsvRuns, { englishFont: "Times New Roman" });
  assert.ok(tsvHtml.includes("<table "), "Rich HTML must emit real <table>");
  assert.ok(tsvHtml.includes("<th "), "Rich HTML table must emit header <th>");
  assert.ok(tsvHtml.includes("<td "), "Rich HTML table must emit body <td>");
  assert.ok(tsvHtml.includes("font-family:'SutonnyMJ'"), "Table Bengali cells must use SutonnyMJ");
  assert.ok(
    tsvHtml.includes("font-family:'Times New Roman'") &&
      tsvHtml.includes("B11") &&
      tsvHtml.includes("O+") &&
      tsvHtml.includes("02/03/2026"),
    "Table English/code/date cells must use Times New Roman"
  );
  assert.equal(/[\u0980-\u09FF]/.test(tsvHtml), false, "No leaked Unicode Bengali in TSV HTML");

  const tsvDocxBytes = await buildConvertedTextDocx(tsvRuns, {
    englishFont: "Times New Roman",
  });
  const tsvZip = await JSZip.loadAsync(tsvDocxBytes);
  const tsvDocXml = await tsvZip.file("word/document.xml")!.async("string");
  assert.ok(tsvDocXml.includes("<w:tbl>"), "TSV .docx must contain real <w:tbl>");
  assert.ok(tsvDocXml.includes("SutonnyMJ"), "TSV .docx must have SutonnyMJ for Bengali cells");
  assert.ok(
    tsvDocXml.includes("Times New Roman") &&
      tsvDocXml.includes("B11") &&
      tsvDocXml.includes("O+") &&
      tsvDocXml.includes("02/03/2026"),
    "TSV .docx must keep B11, O+, 02/03/2026 in Times New Roman"
  );
  assert.ok(tsvDocXml.includes("<w:noProof/>"), "TSV .docx cells must include <w:noProof/>");
  assert.equal(
    tsvDocXml.match(/[\u0980-\u09FF]+/g),
    null,
    "No leaked Unicode Bengali in TSV .docx"
  );

  passed++;
  console.log(
    `PASS [${passed}]: 10. Donation TSV table -> real bordered HTML & Word <w:tbl> with separated SutonnyMJ + Times New Roman fonts`
  );
  console.log(`\nALL ${passed}/13 CONVERTER VERIFICATION SUITES PASSED!`);
}

runAsyncDocxTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
