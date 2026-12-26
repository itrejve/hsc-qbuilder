import JSZip from "jszip";
import {
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertInchesToTwip,
} from "docx";
import {
  segmentMixedTextForBijoy,
  splitRunsIntoBlocks,
  type MixedBijoyRun,
  type SegmentMixedOptions,
} from "./mixed-bijoy-segmenter";
import { classifyFontFamily } from "./rich-font-parser";

export type EnglishFontChoice = "Times New Roman" | "Calibri" | "Arial";

export interface DocxConvertOptions extends SegmentMixedOptions {
  englishFont?: EnglishFontChoice;
  fontSizePt?: number;
}

export interface DocxConversionReport {
  convertedBengaliRuns: number;
  preservedEnglishRuns: number;
  alreadyBijoyRuns: number;
  unsupportedAnsiRuns: number;
  unsupportedFonts: string[];
}

export const MAX_DOCX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function unescapeXmlText(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractFontFromRPr(rPrXml: string): string {
  const m = rPrXml.match(/<w:rFonts\b([^/>]*)\/?\s*>/);
  if (!m) return "";
  const attrs = m[1];
  const cs = attrs.match(/w:cs="([^"]+)"/)?.[1];
  const ascii = attrs.match(/w:ascii="([^"]+)"/)?.[1];
  const hAnsi = attrs.match(/w:hAnsi="([^"]+)"/)?.[1];
  return cs || ascii || hAnsi || "";
}

function parseStylesFontMap(stylesXml: string): {
  defaultFont: string;
  styleFonts: Map<string, string>;
} {
  const styleFonts = new Map<string, string>();
  let defaultFont = "";

  const docDefaultsMatch = stylesXml.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/);
  if (docDefaultsMatch) {
    defaultFont = extractFontFromRPr(docDefaultsMatch[0]);
  }

  const styleRegex = /<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g;
  let m: RegExpExecArray | null;
  while ((m = styleRegex.exec(stylesXml)) !== null) {
    const styleId = m[1];
    const body = m[2];
    const font = extractFontFromRPr(body);
    if (font) {
      styleFonts.set(styleId, font);
    }
  }

  return { defaultFont, styleFonts };
}

function buildFourSlotRFonts(fontName: string): string {
  const safe = fontName.replace(/"/g, "");
  return `<w:rFonts w:ascii="${safe}" w:hAnsi="${safe}" w:cs="${safe}" w:eastAsia="${safe}"/>`;
}

function rewriteRPrXml(
  originalRPr: string,
  targetFont: string,
  opts?: { sub?: boolean; sup?: boolean; addNoProof?: boolean }
): string {
  let inner = originalRPr
    .replace(/^<w:rPr>/, "")
    .replace(/<\/w:rPr>$/, "");

  // Replace or insert <w:rFonts .../>
  const newRFonts = buildFourSlotRFonts(targetFont);
  if (/<w:rFonts\b[^>]*\/?>/.test(inner)) {
    inner = inner.replace(/<w:rFonts\b[^>]*\/?>/, newRFonts);
  } else {
    inner = newRFonts + inner;
  }

  // Ensure <w:noProof/>
  if (opts?.addNoProof !== false && !/<w:noProof\b/.test(inner)) {
    inner += "<w:noProof/>";
  }

  // Apply subscript / superscript vertAlign if requested
  if (opts?.sub || opts?.sup) {
    const alignVal = opts.sub ? "subscript" : "superscript";
    const alignTag = `<w:vertAlign w:val="${alignVal}"/>`;
    if (/<w:vertAlign\b[^>]*\/?>/.test(inner)) {
      inner = inner.replace(/<w:vertAlign\b[^>]*\/?>/, alignTag);
    } else {
      inner += alignTag;
    }
  }

  return `<w:rPr>${inner}</w:rPr>`;
}

function rewriteParagraphRuns(
  paragraphXml: string,
  defaultFont: string,
  styleFonts: Map<string, string>,
  options: DocxConvertOptions,
  report: DocxConversionReport,
  unsupportedSet: Set<string>
): string {
  const pStyleId =
    paragraphXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/)?.[1] ?? "";
  const pInheritedFont = (pStyleId && styleFonts.get(pStyleId)) || defaultFont;
  const fallbackEnglishFont = options.englishFont ?? "Times New Roman";

  return paragraphXml.replace(
    /<w:r(?:\s+[^>]*)?>([\s\S]*?)<\/w:r>/g,
    (fullRun, runInner: string) => {
      // Skip non-text runs (images, drawings, field chars, tabs-only)
      const textMatch = runInner.match(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/);
      if (!textMatch) return fullRun;

      const rPrMatch = runInner.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
      const originalRPr = rPrMatch ? rPrMatch[0] : "<w:rPr></w:rPr>";
      const rStyleId =
        originalRPr.match(/<w:rStyle\b[^>]*w:val="([^"]+)"/)?.[1] ?? "";
      const explicitFont = extractFontFromRPr(originalRPr);
      const effectiveFont =
        explicitFont || (rStyleId && styleFonts.get(rStyleId)) || pInheritedFont;

      const rawText = unescapeXmlText(textMatch[1]);
      if (!rawText) return fullRun;

      const fontClass = classifyFontFamily(effectiveFont);

      // 1. Already Bijoy (SutonnyMJ) -> DO NOT double-convert! Just ensure 4-slot font + <w:noProof/>
      if (fontClass === "bijoy_ansi") {
        report.alreadyBijoyRuns++;
        const nextRPr = rewriteRPrXml(originalRPr, "SutonnyMJ", {
          addNoProof: true,
        });
        return `<w:r>${nextRPr}<w:t xml:space="preserve">${escapeXmlText(rawText)}</w:t></w:r>`;
      }

      // 2. Unsupported legacy ANSI font -> leave untouched & report
      if (fontClass === "unsupported_ansi") {
        report.unsupportedAnsiRuns++;
        if (effectiveFont) unsupportedSet.add(effectiveFont);
        return fullRun;
      }

      // 3. Pure English / ASCII run without Bengali or LaTeX -> preserve original English font cleanly
      const hasBengali = /[\u0980-\u09FF\u0964\u0965]/.test(rawText);
      const hasLatex =
        options.convertMathLatex !== false &&
        (/\$[^$\n]+\$/.test(rawText) || /\\[a-zA-Z]+/.test(rawText));

      if (!hasBengali && !hasLatex && options.sourceMode !== "already_bijoy") {
        if (/[A-Za-z0-9]/.test(rawText)) {
          report.preservedEnglishRuns++;
        }
        return fullRun;
      }

      // 4. Segment mixed Bengali + English + Math + Code run into typed runs
      const segments = segmentMixedTextForBijoy(rawText, options);
      if (segments.length === 0) return fullRun;

      const preservedLatinFont =
        fontClass === "neutral" && explicitFont
          ? explicitFont
          : fallbackEnglishFont;

      return segments
        .map((seg) => {
          if (seg.kind === "newline") {
            return `<w:r>${originalRPr}<w:br/></w:r>`;
          }

          let targetFont = preservedLatinFont;
          if (seg.kind === "bijoy") {
            targetFont = "SutonnyMJ";
            if (seg.alreadyBijoy) report.alreadyBijoyRuns++;
            else report.convertedBengaliRuns++;
          } else if (seg.kind === "math") {
            targetFont = "Cambria Math";
          } else if (seg.kind === "code") {
            targetFont = "Consolas";
          } else if (seg.kind === "latin" && /[A-Za-z0-9]/.test(seg.text)) {
            report.preservedEnglishRuns++;
          }

          const nextRPr = rewriteRPrXml(originalRPr, targetFont, {
            sub: seg.sub,
            sup: seg.sup,
            addNoProof: true,
          });
          return `<w:r>${nextRPr}<w:t xml:space="preserve">${escapeXmlText(seg.text)}</w:t></w:r>`;
        })
        .join("");
    }
  );
}

function ensureSettingsHideSpelling(settingsXml: string | null): string {
  if (!settingsXml) {
    return [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
      "  <w:hideSpellingErrors/>",
      "  <w:hideGrammaticalErrors/>",
      "</w:settings>",
    ].join("\n");
  }

  let updated = settingsXml;
  if (!/<w:hideSpellingErrors\b/.test(updated)) {
    updated = updated.replace(
      "</w:settings>",
      "<w:hideSpellingErrors/></w:settings>"
    );
  }
  if (!/<w:hideGrammaticalErrors\b/.test(updated)) {
    updated = updated.replace(
      "</w:settings>",
      "<w:hideGrammaticalErrors/></w:settings>"
    );
  }
  return updated;
}

/**
 * Client-side (and Node-compatible) `.docx` file converter:
 * Preserves paragraphs, headings, tables, bold/italic, sizes & colors while converting
 * Unicode Bengali to 4-slot `SutonnyMJ` + `<w:noProof/>`, keeping English untouched,
 * avoiding double-conversion of existing `SutonnyMJ` runs, and adding `<w:hideSpellingErrors/>`.
 */
export async function convertDocxBufferToBijoy(
  input: ArrayBuffer | Uint8Array,
  options: DocxConvertOptions = {}
): Promise<{
  uint8Array: Uint8Array;
  report: DocxConversionReport;
}> {
  const zip = await JSZip.loadAsync(input);
  const documentEntry = zip.file("word/document.xml");
  if (!documentEntry) {
    throw new Error("বৈধ Word (.docx) ফাইল নয় (word/document.xml পাওয়া যায়নি)।");
  }

  const stylesEntry = zip.file("word/styles.xml");
  const stylesXml = stylesEntry ? await stylesEntry.async("string") : "";
  const { defaultFont, styleFonts } = parseStylesFontMap(stylesXml);

  const report: DocxConversionReport = {
    convertedBengaliRuns: 0,
    preservedEnglishRuns: 0,
    alreadyBijoyRuns: 0,
    unsupportedAnsiRuns: 0,
    unsupportedFonts: [],
  };
  const unsupportedSet = new Set<string>();

  const docXml = await documentEntry.async("string");
  const rewrittenDocXml = docXml.replace(
    /<w:p(?:\s+[^>]*)?>[\s\S]*?<\/w:p>/g,
    (pXml) =>
      rewriteParagraphRuns(
        pXml,
        defaultFont,
        styleFonts,
        options,
        report,
        unsupportedSet
      )
  );
  zip.file("word/document.xml", rewrittenDocXml);

  // Update word/settings.xml to suppress MS Word red/blue spellcheck underlines
  const settingsEntry = zip.file("word/settings.xml");
  const settingsXml = settingsEntry ? await settingsEntry.async("string") : null;
  zip.file("word/settings.xml", ensureSettingsHideSpelling(settingsXml));

  report.unsupportedFonts = Array.from(unsupportedSet);

  const uint8Array = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });

  return { uint8Array, report };
}

/**
 * Builds a clean `.docx` file from converted `MixedBijoyRun[]` (Text Paste mode)
 * with 4-slot `SutonnyMJ`, chosen English font, `Cambria Math`, `Consolas`,
 * real `subScript`/`superScript`, and `noProof: true` on every run!
 */
export async function buildConvertedTextDocx(
  runs: readonly MixedBijoyRun[],
  options?: {
    englishFont?: EnglishFontChoice;
    fontSizePt?: number;
  }
): Promise<Uint8Array> {
  const englishFont = options?.englishFont ?? "Times New Roman";
  const fontSizePt = options?.fontSizePt ?? 12;
  const halfPt = fontSizePt * 2;

  const makeFontObj = (name: string) => ({
    name,
    ascii: name,
    hAnsi: name,
    cs: name,
    eastAsia: name,
  });

  const bijoyFont = makeFontObj("SutonnyMJ");
  const latinFont = makeFontObj(englishFont);
  const mathFont = makeFontObj("Cambria Math");
  const codeFont = makeFontObj("Consolas");

  // Build paragraphs and real bordered Word tables from blocks (TSV-aware)
  const blocks = splitRunsIntoBlocks(runs);

  const buildTextRun = (r: MixedBijoyRun, forceBold = false) => {
    const font =
      r.kind === "bijoy"
        ? bijoyFont
        : r.kind === "math"
          ? mathFont
          : r.kind === "code"
            ? codeFont
            : latinFont;
    const size =
      r.kind === "bijoy"
        ? halfPt + 2
        : r.kind === "code"
          ? Math.max(16, halfPt - 2)
          : halfPt;

    return new TextRun({
      text: r.text,
      font,
      size,
      bold: Boolean(r.bold || forceBold),
      italics: r.italic,
      subScript: r.sub,
      superScript: r.sup,
      noProof: true,
    });
  };

  const cellBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: "333333",
  };

  const docChildren: Array<Paragraph | Table> = blocks.map((block) => {
    if (block.type === "paragraph") {
      return new Paragraph({
        spacing: { after: 100, line: 300 },
        children: block.runs.map((r) => buildTextRun(r)),
      });
    }

    const tableRows = block.rows.map(
      (row, rIdx) =>
        new TableRow({
          tableHeader: rIdx === 0,
          children: row.map(
            (cellRuns) =>
              new TableCell({
                shading:
                  rIdx === 0
                    ? {
                        type: ShadingType.CLEAR,
                        color: "auto",
                        fill: "F3F4F6",
                      }
                    : undefined,
                margins: {
                  top: 60,
                  bottom: 60,
                  left: 90,
                  right: 90,
                },
                borders: {
                  top: cellBorder,
                  bottom: cellBorder,
                  left: cellBorder,
                  right: cellBorder,
                },
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 0, line: 260 },
                    children: cellRuns.map((r) => buildTextRun(r, rIdx === 0)),
                  }),
                ],
              })
          ),
        })
    );

    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: cellBorder,
        bottom: cellBorder,
        left: cellBorder,
        right: cellBorder,
        insideHorizontal: cellBorder,
        insideVertical: cellBorder,
      },
      rows: tableRows,
    });
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            noProof: true,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: {
              top: convertInchesToTwip(0.8),
              bottom: convertInchesToTwip(0.8),
              left: convertInchesToTwip(0.85),
              right: convertInchesToTwip(0.85),
            },
          },
        },
        children: docChildren,
      },
    ],
  });

  const rawData: ArrayBuffer | Uint8Array =
    typeof window !== "undefined"
      ? await (await Packer.toBlob(doc)).arrayBuffer()
      : await Packer.toBuffer(doc);
  // Also inject <w:hideSpellingErrors/> & <w:hideGrammaticalErrors/> into word/settings.xml
  const zip = await JSZip.loadAsync(rawData);
  const settingsEntry = zip.file("word/settings.xml");
  const settingsXml = settingsEntry ? await settingsEntry.async("string") : null;
  zip.file("word/settings.xml", ensureSettingsHideSpelling(settingsXml));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
