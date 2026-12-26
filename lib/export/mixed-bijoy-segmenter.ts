import { toPlainReadableFormula } from "@/lib/content/normalize";
import { convertBengaliToBijoy } from "./unicode-to-bijoy";

export type MixedRunKind =
  | "bijoy"
  | "latin"
  | "math"
  | "code"
  | "space"
  | "newline";

export interface MixedBijoyRun {
  kind: MixedRunKind;
  text: string;
  /** Original Unicode Bengali text (when converted from Unicode) for readable fallback preview. */
  unicodeText?: string;
  sub?: boolean;
  sup?: boolean;
  bold?: boolean;
  italic?: boolean;
  alreadyBijoy?: boolean;
}

export type ConverterPreviewMode = "sutonny" | "unicode" | "raw";

export interface PreviewRunPresentation {
  fontFamily: string;
  fontSizePx: number;
  letterSpacing?: string;
  fontKerning?: "none" | "auto";
  lineHeight?: number;
  displayText: string;
}

export function getPreviewRunPresentation(
  run: MixedBijoyRun,
  mode: ConverterPreviewMode,
  options: { englishFont?: string; fontSizePt?: number } = {}
): PreviewRunPresentation {
  const englishFont = options.englishFont ?? "Times New Roman";
  const fontSizePt = options.fontSizePt ?? 12;
  const basePx = Math.max(14, Math.round(fontSizePt * 1.333));
  const latinFallback =
    englishFont === "Times New Roman" ? "serif" : "sans-serif";

  if (run.kind === "bijoy") {
    if (mode === "sutonny") {
      return {
        fontFamily: '"SutonnyMJ", "LocalSutonnyMJ", "Times New Roman", serif',
        fontSizePx: basePx + 2,
        letterSpacing: "0",
        fontKerning: "none",
        lineHeight: 1.55,
        displayText: run.text,
      };
    }
    if (mode === "unicode") {
      return {
        fontFamily:
          'var(--font-hind-siliguri), "Hind Siliguri", "Kalpurush", sans-serif',
        fontSizePx: basePx,
        lineHeight: 1.6,
        displayText: run.unicodeText ?? run.text,
      };
    }
    return {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSizePx: Math.max(13, basePx - 1),
      lineHeight: 1.55,
      displayText: run.text,
    };
  }

  if (run.kind === "math") {
    return {
      fontFamily: '"Cambria Math", "Times New Roman", serif',
      fontSizePx: basePx,
      displayText: run.text,
    };
  }

  if (run.kind === "code") {
    return {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSizePx: Math.max(12, basePx - 2),
      displayText: run.text,
    };
  }

  return {
    fontFamily: `"${englishFont}", ${latinFallback}`,
    fontSizePx: basePx,
    displayText: run.text,
  };
}

export interface SegmentMixedOptions {
  convertEnglishDigitsToBangla?: boolean;
  lockDoubleBrackets?: boolean;
  convertMathLatex?: boolean;
  sourceMode?: "auto" | "unicode" | "already_bijoy";
}

export interface MixedSegmentStats {
  bijoyRuns: number;
  latinRuns: number;
  mathRuns: number;
  codeRuns: number;
  alreadyBijoyRuns: number;
}

const MATH_GLYPH_REGEX =
  /[∈∉⊂⊆⊃⊇∪∩∅∀∃∴∵ℝℕℤℚℂα-ωΑ-Ω∞≤≥≠≈≡∝±∓×÷·→←⇒⇐⇔⇌°∂∇∑∏∫√−—–]/;

const BOX_DRAWING_REGEX = /[├└│─┬┴┼┌┐┘┤]/;

const HTML_TAG_LINE_REGEX =
  /^\s*(?:<!DOCTYPE\b|<\/?(?:html|head|body|title|meta|link|style|script|div|span|p|h[1-6]|a|img|ul|ol|li|form|input|label|button|select|option|textarea|table|thead|tbody|tr|th|td|br|hr|nav|header|footer|section|article)\b)/i;

const INLINE_HTML_TAG_REGEX =
  /^<(?:!DOCTYPE\b[^>\n]*|\/?(?:html|head|body|title|meta|link|form|input|label|button|select|option|textarea|table|thead|tbody|tr|th|td|img|a|br|hr|div|span|ul|ol|li|h[1-6])\b[^>\n]*)>/i;

const SQL_CLAUSE_LINE_REGEX =
  /^\s*(?:SELECT|FROM|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|(?:INNER|LEFT|RIGHT|FULL|OUTER|CROSS)?\s*JOIN|ON|AND|OR|VALUES|SET|LIMIT|OFFSET|UNION|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|\)|[A-Za-z_][A-Za-z0-9_]*\s+(?:INT|INTEGER|VARCHAR|CHAR|TEXT|DATE|DECIMAL|FLOAT|BOOLEAN|PRIMARY\s+KEY|FOREIGN\s+KEY))\b/i;

const PYTHON_START_LINE_REGEX =
  /^\s*(?:def\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)\s*:|class\s+[A-Za-z_][A-Za-z0-9_]*\s*(?:\([^)]*\))?\s*:|import\s+[A-Za-z_][A-Za-z0-9_.,\s]+|from\s+[A-Za-z_][A-Za-z0-9_.]*\s+import\s+[A-Za-z0-9_.,\s*]+|elif\s+.+:|for\s+.+\s+in\s+.+:|print\s*\()/;

const PYTHON_CONT_LINE_REGEX =
  /^\s*(?:def\s+|class\s+|import\s+|from\s+\S+\s+import\s+|if\s+.+:|elif\s+.+:|else\s*:|for\s+.+\s+in\s+.+:|while\s+.+:|try\s*:|except\b.*:|finally\s*:|return\b|print\s*\(|pass\b|break\b|continue\b|[A-Za-z_][A-Za-z0-9_]*\s*(?:\[[^\]]+\])?\s*[+\-*/%]?=\s*)/;

/**
 * Detects an unfenced C / SQL / HTML / Python code block or folder tree line
 * starting at the current line so code operators (`=`, `<`, `>`, `+`, `%`, `;`, `|`)
 * stay in Consolas (`code`) and never leak into SutonnyMJ.
 */
function matchUnfencedCodeBlock(rest: string, atLineStart: boolean): string | null {
  if (!atLineStart) return null;

  const lines = rest.split("\n");
  const firstLine = lines[0] ?? "";

  // 1. C program starting with `#include <...>`
  if (/^#include\s*[<"][^>"]+[>"]/.test(firstLine)) {
    let braceDepth = 0;
    let sawOpenBrace = false;
    const collected: string[] = [];

    for (const line of lines) {
      collected.push(line);
      for (const ch of line) {
        if (ch === "{") {
          braceDepth++;
          sawOpenBrace = true;
        } else if (ch === "}") {
          braceDepth--;
        }
      }
      if (sawOpenBrace && braceDepth <= 0) {
        break;
      }
      // Stop if we hit a Bengali question line outside braces
      if (!sawOpenBrace && /[\u0980-\u09FF]/.test(line)) {
        collected.pop();
        break;
      }
    }
    if (collected.length >= 2) {
      return collected.join("\n");
    }
  }

  // 2. Folder tree line containing box-drawing characters (e.g. `├── pages/`, `└── index.html`)
  if (BOX_DRAWING_REGEX.test(firstLine) && !/[\u0980-\u09FF]/.test(firstLine)) {
    return firstLine;
  }

  // Skip remaining code detectors if the starting line contains Bengali prose
  if (/[\u0980-\u09FF]/.test(firstLine)) {
    return null;
  }

  // 3. Unfenced SQL query / DDL block
  const isSqlStart =
    /^\s*(?:INSERT\s+INTO|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(
      firstLine
    ) ||
    (/^\s*SELECT\b/i.test(firstLine) &&
      (/\bFROM\b/i.test(firstLine) ||
        /\b(?:COUNT|SUM|AVG|MIN|MAX|DISTINCT)\b|\*/i.test(firstLine) ||
        lines.slice(1, 4).some((l) => /^\s*FROM\b/i.test(l)))) ||
    (/^\s*UPDATE\b\s+[A-Za-z_"`\[]/i.test(firstLine) &&
      (/\bSET\b/i.test(firstLine) ||
        lines.slice(1, 3).some((l) => /^\s*SET\b/i.test(l))));

  if (isSqlStart) {
    const collected: string[] = [firstLine];
    let endedWithSemi = /;\s*$/.test(firstLine);
    for (let idx = 1; !endedWithSemi && idx < lines.length; idx++) {
      const next = lines[idx];
      if (!next.trim() || /[\u0980-\u09FF]/.test(next)) break;
      if (SQL_CLAUSE_LINE_REGEX.test(next) || /^\s+/.test(next)) {
        collected.push(next);
        if (/;\s*$/.test(next)) {
          endedWithSemi = true;
        }
      } else {
        break;
      }
    }
    return collected.join("\n");
  }

  // 4. Unfenced HTML block or tag line (`<!DOCTYPE`, `<html>`, `<form>`, `<input>`, `<table>`, etc.)
  if (HTML_TAG_LINE_REGEX.test(firstLine)) {
    const collected: string[] = [firstLine];
    for (let idx = 1; idx < lines.length; idx++) {
      const next = lines[idx];
      if (!next.trim() || /[\u0980-\u09FF]/.test(next)) break;
      if (HTML_TAG_LINE_REGEX.test(next) || /^\s*</.test(next)) {
        collected.push(next);
      } else {
        break;
      }
    }
    return collected.join("\n");
  }

  // 5. Unfenced Python block (`def `, `import `, `from ... import`, `elif `, `print(`, `for ... in ...:`)
  if (PYTHON_START_LINE_REGEX.test(firstLine)) {
    const collected: string[] = [firstLine];
    for (let idx = 1; idx < lines.length; idx++) {
      const next = lines[idx];
      if (!next.trim() || /[\u0980-\u09FF]/.test(next)) break;
      if (/^\s+\S/.test(next) || PYTHON_CONT_LINE_REGEX.test(next)) {
        collected.push(next);
      } else {
        break;
      }
    }
    return collected.join("\n");
  }

  return null;
}

const SUBSCRIPT_TO_ASCII: Readonly<Record<string, string>> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
};

const SUPERSCRIPT_TO_ASCII: Readonly<Record<string, string>> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁺": "+",
  "⁻": "-",
};

function expandMathAndScripts(
  expr: string,
  defaultKind: "math" | "latin" = "math"
): MixedBijoyRun[] {
  const runs: MixedBijoyRun[] = [];
  let buf = "";
  let bufKind: "math" | "latin" = defaultKind;

  const flush = () => {
    if (buf) {
      runs.push({ kind: bufKind, text: buf });
      buf = "";
    }
  };

  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];

    // Unicode subscript digits (e.g. Na₂CO₃ -> sub: true "2")
    if (ch in SUBSCRIPT_TO_ASCII) {
      flush();
      let subTxt = "";
      while (i < expr.length && expr[i] in SUBSCRIPT_TO_ASCII) {
        subTxt += SUBSCRIPT_TO_ASCII[expr[i]];
        i++;
      }
      runs.push({ kind: "latin", text: subTxt, sub: true });
      continue;
    }

    // Unicode superscript chars (e.g. Zn²⁺, tan⁻¹ -> sup: true "2+", "-1")
    if (ch in SUPERSCRIPT_TO_ASCII) {
      flush();
      let supTxt = "";
      while (i < expr.length && expr[i] in SUPERSCRIPT_TO_ASCII) {
        supTxt += SUPERSCRIPT_TO_ASCII[expr[i]];
        i++;
      }
      runs.push({ kind: "latin", text: supTxt, sup: true });
      continue;
    }

    // Symbolic ^n / ^{...}
    if (ch === "^" && i + 1 < expr.length) {
      if (expr[i + 1] === "{") {
        const end = expr.indexOf("}", i + 2);
        if (end !== -1) {
          flush();
          runs.push({ kind: "latin", text: expr.slice(i + 2, end), sup: true });
          i = end + 1;
          continue;
        }
      } else {
        const m = expr.slice(i + 1).match(/^[A-Za-z0-9+-]+/);
        if (m) {
          flush();
          runs.push({ kind: "latin", text: m[0], sup: true });
          i += 1 + m[0].length;
          continue;
        }
      }
    }

    // Symbolic _{...} or _sub (only when preceded by letter/degree)
    if (ch === "_" && i > 0 && /[A-Za-z°]/.test(expr[i - 1]) && i + 1 < expr.length) {
      if (expr[i + 1] === "{") {
        const end = expr.indexOf("}", i + 2);
        if (end !== -1) {
          flush();
          runs.push({ kind: "latin", text: expr.slice(i + 2, end), sub: true });
          i = end + 1;
          continue;
        }
      } else {
        const m = expr.slice(i + 1).match(/^[A-Za-z0-9+-]+/);
        if (m) {
          flush();
          runs.push({ kind: "latin", text: m[0], sub: true });
          i += 1 + m[0].length;
          continue;
        }
      }
    }

    const charKind: "math" | "latin" = MATH_GLYPH_REGEX.test(ch)
      ? "math"
      : defaultKind;
    if (buf && charKind !== bufKind) {
      flush();
    }
    bufKind = charKind;
    buf += ch;
    i++;
  }

  flush();
  return runs;
}

/**
 * Smart Mixed Bengali + English + Math + Code segmenter for Bijoy (SutonnyMJ).
 * Reuses `convertBengaliToBijoy` and `toPlainReadableFormula` — zero duplicate converters.
 */
export function segmentMixedTextForBijoy(
  input: string,
  options: SegmentMixedOptions = {}
): MixedBijoyRun[] {
  if (!input) return [];

  const convertDigits = Boolean(options.convertEnglishDigitsToBangla);
  const lockDoubleBrackets = options.lockDoubleBrackets !== false;
  const convertMathLatex = options.convertMathLatex !== false;
  const sourceMode = options.sourceMode ?? "auto";

  // If user explicitly marked input as already Bijoy ANSI, keep as alreadyBijoy runs
  // while still isolating newlines, spaces, URLs, emails, and code blocks.
  if (sourceMode === "already_bijoy") {
    const runs: MixedBijoyRun[] = [];
    const lines = input.replace(/\r\n/g, "\n").split("\n");
    lines.forEach((line, idx) => {
      if (idx > 0) runs.push({ kind: "newline", text: "\n" });
      if (!line) return;
      const parts = line.split(
        /(https?:\/\/[^\s]+|www\.[^\s]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|`[^`\n]+`)/g
      );
      for (const p of parts) {
        if (!p) continue;
        if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
          runs.push({ kind: "code", text: p.slice(1, -1) });
        } else if (
          /^(?:https?:\/\/|www\.|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/.test(
            p
          )
        ) {
          runs.push({ kind: "latin", text: p });
        } else {
          runs.push({ kind: "bijoy", text: p, alreadyBijoy: true });
        }
      }
    });
    return runs;
  }

  const normalized = input.replace(/\r\n/g, "\n");
  const runs: MixedBijoyRun[] = [];
  let i = 0;

  while (i < normalized.length) {
    const rest = normalized.slice(i);

    // 1. Newline
    if (normalized[i] === "\n") {
      runs.push({ kind: "newline", text: "\n" });
      i++;
      continue;
    }

    // 2. Horizontal whitespace
    const spaceMatch = rest.match(/^[ \t]+/);
    if (spaceMatch) {
      runs.push({ kind: "space", text: spaceMatch[0] });
      i += spaceMatch[0].length;
      continue;
    }

    // 3. Fenced code block ```...```
    const fencedMatch = rest.match(/^```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/);
    if (fencedMatch) {
      runs.push({ kind: "code", text: fencedMatch[1].replace(/\n$/, "") });
      i += fencedMatch[0].length;
      continue;
    }

    // 3b. Unfenced C/Python/HTML/SQL code block or folder-tree line (`├── pages/`)
    const atLineStart = i === 0 || normalized[i - 1] === "\n";
    const unfencedCode = matchUnfencedCodeBlock(rest, atLineStart);
    if (unfencedCode) {
      runs.push({ kind: "code", text: unfencedCode });
      i += unfencedCode.length;
      continue;
    }

    // 3c. Inline box-drawing characters (`├`, `└`, `│`, `─`) -> keep in Consolas (`code`)
    if (BOX_DRAWING_REGEX.test(rest[0])) {
      let end = 1;
      while (end < rest.length && BOX_DRAWING_REGEX.test(rest[end])) end++;
      runs.push({ kind: "code", text: rest.slice(0, end) });
      i += end;
      continue;
    }

    // 4. Inline code `...`
    const inlineCodeMatch = rest.match(/^`([^`\n]+)`/);
    if (inlineCodeMatch) {
      runs.push({ kind: "code", text: inlineCodeMatch[1] });
      i += inlineCodeMatch[0].length;
      continue;
    }

    // 4b. Inline HTML tag (e.g. `<input type="text">`, `<img src="a.jpg">`) -> keep in Consolas (`code`)
    const inlineHtmlMatch = rest.match(INLINE_HTML_TAG_REGEX);
    if (inlineHtmlMatch) {
      runs.push({ kind: "code", text: inlineHtmlMatch[0] });
      i += inlineHtmlMatch[0].length;
      continue;
    }

    // 5. Manual lock [[...]]
    if (lockDoubleBrackets) {
      const lockMatch = rest.match(/^\[\[([^\]\n]+)\]\]/);
      if (lockMatch) {
        runs.push({ kind: "latin", text: lockMatch[1] });
        i += lockMatch[0].length;
        continue;
      }
    }

    // 6. Display / Inline LaTeX math ($$...$$ or $...$)
    const mathMatch = rest.match(/^(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/);
    if (mathMatch) {
      if (convertMathLatex) {
        const readable = toPlainReadableFormula(mathMatch[0]);
        runs.push(...expandMathAndScripts(readable, "math"));
      } else {
        runs.push({ kind: "latin", text: mathMatch[0] });
      }
      i += mathMatch[0].length;
      continue;
    }

    // 7. URLs & Emails (keep trailing Bengali danda `।` outside URL!)
    const urlOrEmailMatch = rest.match(
      /^(?:https?:\/\/[^\s\u0980-\u09FF]+|www\.[^\s\u0980-\u09FF]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/
    );
    if (urlOrEmailMatch) {
      let token = urlOrEmailMatch[0];
      // Trim trailing sentence punctuation like `,`, `.`, `;` if not part of URL path
      while (/[.,;:!?]$/.test(token)) {
        token = token.slice(0, -1);
      }
      if (token.length > 0) {
        runs.push({ kind: "latin", text: token });
        i += token.length;
        continue;
      }
    }

    // 8. Chemical formulas with Unicode subscripts/superscripts (e.g. Na₂CO₃, H₂SO₄, Zn²⁺, E°cell, CO₂)
    const chemMatch = rest.match(
      /^(?:[A-Z][a-z]?(?:[₀-₉]+|\([A-Za-z₀-₉]+\)[₀-₉]*)|E°[A-Za-z0-9/⁺⁻²³¹⁰+-]*)(?:[A-Za-z0-9₀-₉⁰-⁹⁺⁻()]*[₀-₉⁰-⁹⁺⁻°][A-Za-z0-9₀-₉⁰-⁹⁺⁻()]*)/
    );
    if (chemMatch) {
      runs.push(...expandMathAndScripts(chemMatch[0], "latin"));
      i += chemMatch[0].length;
      continue;
    }

    // 9. Raw unwrapped LaTeX command (e.g. \cos, \theta, \in, \mathbb{R}) when convertMathLatex is on
    if (convertMathLatex && rest[0] === "\\") {
      const rawLatexMatch = rest.match(
        /^\\(?:mathbb\{[A-Z]\}|frac\{[^{}]+\}\{[^{}]+\}|sqrt\{[^{}]+\}|[a-zA-Z]+(?:\^\{?[-+]?[A-Za-z0-9+-]+\}?)?)/
      );
      if (rawLatexMatch) {
        const readable = toPlainReadableFormula(`$${rawLatexMatch[0]}$`);
        runs.push(...expandMathAndScripts(readable, "math"));
        i += rawLatexMatch[0].length;
        continue;
      }
    }

    // 10. Bengali Unicode run (letters, conjuncts, Bengali digits ০-৯, and Bengali danda । \u0964)
    const bengaliMatch = rest.match(/^[\u0980-\u09FF\u0964\u0965\u200C\u200D]+/);
    if (bengaliMatch) {
      const converted = convertBengaliToBijoy(bengaliMatch[0]);
      if (converted) {
        runs.push({
          kind: "bijoy",
          text: converted,
          unicodeText: bengaliMatch[0],
        });
      }
      i += bengaliMatch[0].length;
      continue;
    }

    // 10b. Signed number (e.g. −12, -12, +19) or number with apostrophe suffix (e.g. 2’s, 1's) -> intact `latin`
    const signedOrPossessiveNum = rest.match(
      /^(?:[−+-]\d+(?:\.\d+)?(?:\s*(?:mL|L|M|mg|kg|g|atm|mol|cm|mm|km|Hz|V|A|W|J|K|°C|%)\b)?|\d+[’'][A-Za-z]+)/
    );
    if (signedOrPossessiveNum) {
      runs.push({ kind: "latin", text: signedOrPossessiveNum[0] });
      i += signedOrPossessiveNum[0].length;
      continue;
    }

    // 11. Special math/typographic symbols (never put in SutonnyMJ)
    if (MATH_GLYPH_REGEX.test(rest[0])) {
      let end = 1;
      while (end < rest.length && MATH_GLYPH_REGEX.test(rest[end])) end++;
      runs.push({ kind: "math", text: rest.slice(0, end) });
      i += end;
      continue;
    }

    // 12. Number + unit or standalone ASCII number
    const numUnitMatch = rest.match(
      /^\d+(?:\.\d+)?(?:\s*(?:mL|L|M|mg|kg|g|atm|mol|cm|mm|km|Hz|V|A|W|J|K|°C|%)\b)?/
    );
    if (numUnitMatch && numUnitMatch[0].length > 0) {
      const hasUnit = /[A-Za-z%°]/.test(numUnitMatch[0]);
      if (convertDigits && !hasUnit) {
        runs.push({ kind: "bijoy", text: numUnitMatch[0] });
      } else {
        runs.push(...expandMathAndScripts(numUnitMatch[0], "latin"));
      }
      i += numUnitMatch[0].length;
      continue;
    }

    // 13. Technical tokens & English words (C++, C#, HTML5, ORD-101, v2.0, index.html, Word, Python)
    // Stop before `-` if immediately followed by Bengali suffix (e.g. Word-এর, C++-এর)!
    const latinTokenMatch = rest.match(
      /^(?:C\+\+|C#|[A-Za-z][A-Za-z0-9._#+-]*[A-Za-z0-9+#]|[A-Za-z])/
    );
    if (latinTokenMatch) {
      let tok = latinTokenMatch[0];
      // If token ends with `-` right before Bengali (e.g. `Word-এর`), keep `-` separate
      if (tok.endsWith("-") && /[\u0980-\u09FF]/.test(rest[tok.length] ?? "")) {
        tok = tok.slice(0, -1);
      }
      runs.push({ kind: "latin", text: tok });
      i += tok.length;
      continue;
    }

    // 14. Remaining ASCII punctuation (including `-`, `|`, `<`, `>`, `(`, `)`, `,`, `:`, etc.)
    // Note: ASCII `|` (like `|x - 5| < 3` or `a || b`) ALWAYS stays `latin`, NEVER `bijoy`!
    runs.push({ kind: "latin", text: normalized[i] });
    i++;
  }

  return mergeAdjacentRuns(runs);
}

function mergeAdjacentRuns(runs: MixedBijoyRun[]): MixedBijoyRun[] {
  const merged: MixedBijoyRun[] = [];
  for (let idx = 0; idx < runs.length; idx++) {
    const run = runs[idx];
    if (!run.text) continue;
    const prev = merged[merged.length - 1];

    // Bridge plain horizontal spaces (no tabs!) between two matching `latin` runs
    // so phrases like `2’s complement` and `A = 01110110` stay intact as one `latin` run.
    if (
      run.kind === "space" &&
      !run.text.includes("\t") &&
      prev &&
      prev.kind === "latin" &&
      !prev.sub &&
      !prev.sup &&
      idx + 1 < runs.length &&
      runs[idx + 1].kind === "latin" &&
      !runs[idx + 1].sub &&
      !runs[idx + 1].sup &&
      Boolean(prev.bold) === Boolean(runs[idx + 1].bold) &&
      Boolean(prev.italic) === Boolean(runs[idx + 1].italic)
    ) {
      prev.text += run.text;
      continue;
    }

    if (
      prev &&
      prev.kind === run.kind &&
      prev.kind !== "newline" &&
      Boolean(prev.sub) === Boolean(run.sub) &&
      Boolean(prev.sup) === Boolean(run.sup) &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.alreadyBijoy) === Boolean(run.alreadyBijoy)
    ) {
      prev.text += run.text;
      if (prev.unicodeText !== undefined || run.unicodeText !== undefined) {
        prev.unicodeText =
          (prev.unicodeText ?? prev.text.slice(0, prev.text.length - run.text.length)) +
          (run.unicodeText ?? run.text);
      }
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

export function computeMixedSegmentStats(
  runs: readonly MixedBijoyRun[]
): MixedSegmentStats {
  let bijoyRuns = 0;
  let latinRuns = 0;
  let mathRuns = 0;
  let codeRuns = 0;
  let alreadyBijoyRuns = 0;

  for (const r of runs) {
    if (r.kind === "bijoy") {
      if (r.alreadyBijoy) alreadyBijoyRuns++;
      else bijoyRuns++;
    } else if (r.kind === "latin" && /[A-Za-z0-9]/.test(r.text)) {
      latinRuns++;
    } else if (r.kind === "math") {
      mathRuns++;
    } else if (r.kind === "code") {
      codeRuns++;
    }
  }

  return { bijoyRuns, latinRuns, mathRuns, codeRuns, alreadyBijoyRuns };
}

export function runsToPlainBijoyText(runs: readonly MixedBijoyRun[]): string {
  return runs.map((r) => r.text).join("");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type MixedBijoyBlock =
  | { type: "paragraph"; runs: MixedBijoyRun[] }
  | { type: "table"; rows: MixedBijoyRun[][][] };

function trimCellRuns(cell: MixedBijoyRun[]): MixedBijoyRun[] {
  let start = 0;
  let end = cell.length;
  while (start < end && cell[start].kind === "space" && !cell[start].text.trim()) {
    start++;
  }
  while (end > start && cell[end - 1].kind === "space" && !cell[end - 1].text.trim()) {
    end--;
  }
  return cell.slice(start, end);
}

/**
 * Splits a single line of runs by `\t` into TSV cells, returning `null` if
 * the line is not a valid multi-column TSV row (e.g. code block or < 2 non-empty cells).
 */
function parseTsvLineRuns(lineRuns: readonly MixedBijoyRun[]): MixedBijoyRun[][] | null {
  if (lineRuns.length === 0) return null;
  if (lineRuns.some((r) => r.kind === "code")) return null;

  let tabCount = 0;
  const cells: MixedBijoyRun[][] = [[]];

  for (const run of lineRuns) {
    if (!run.text.includes("\t")) {
      cells[cells.length - 1].push(run);
      continue;
    }
    const parts = run.text.split("\t");
    tabCount += parts.length - 1;
    parts.forEach((part, idx) => {
      if (idx > 0) {
        cells.push([]);
      }
      if (part) {
        cells[cells.length - 1].push({ ...run, text: part });
      }
    });
  }

  if (tabCount < 1 || cells.length < 2) return null;

  const trimmedCells = cells.map(trimCellRuns);
  const nonEmptyCount = trimmedCells.filter((c) => c.length > 0).length;
  // Require at least 2 non-empty cells so leading-tab indentation is never treated as a table
  if (nonEmptyCount < 2) return null;

  return trimmedCells;
}

/**
 * Groups `MixedBijoyRun[]` into paragraphs and tab-separated data tables (TSV).
 * Any run of 2+ consecutive multi-column `\t`-separated lines becomes a `{ type: "table", rows }` block.
 */
export function splitRunsIntoBlocks(
  runs: readonly MixedBijoyRun[]
): MixedBijoyBlock[] {
  if (runs.length === 0) return [];

  // 1. Split flat runs into lines by `newline`
  const lines: MixedBijoyRun[][] = [[]];
  for (const r of runs) {
    if (r.kind === "newline") {
      lines.push([]);
    } else {
      lines[lines.length - 1].push(r);
    }
  }

  // 2. Scan lines and group consecutive 2+ TSV rows into table blocks
  const blocks: MixedBijoyBlock[] = [];
  let idx = 0;
  while (idx < lines.length) {
    const parsedFirst = parseTsvLineRuns(lines[idx]);
    if (parsedFirst) {
      const tableRows: MixedBijoyRun[][][] = [parsedFirst];
      let nextIdx = idx + 1;
      while (nextIdx < lines.length) {
        const parsedNext = parseTsvLineRuns(lines[nextIdx]);
        if (!parsedNext) break;
        tableRows.push(parsedNext);
        nextIdx++;
      }

      if (tableRows.length >= 2) {
        const maxCols = Math.max(...tableRows.map((r) => r.length));
        const normalizedRows = tableRows.map((row) => {
          if (row.length >= maxCols) return row;
          const padded = [...row];
          while (padded.length < maxCols) padded.push([]);
          return padded;
        });
        blocks.push({ type: "table", rows: normalizedRows });
        idx = nextIdx;
        continue;
      }
    }

    blocks.push({ type: "paragraph", runs: lines[idx] });
    idx++;
  }

  return blocks;
}

function renderRunToWordHtmlSpan(
  r: MixedBijoyRun,
  englishFont: string,
  fontSizePt: number,
  forceBold = false
): string {
  if (r.kind === "newline") return "<br/>";

  let fontFamily = englishFont;
  let sizePt = fontSizePt;
  if (r.kind === "bijoy") {
    fontFamily = "SutonnyMJ";
    sizePt = fontSizePt + 1;
  } else if (r.kind === "math") {
    fontFamily = "Cambria Math";
  } else if (r.kind === "code") {
    fontFamily = "Consolas, 'Courier New', monospace";
    sizePt = Math.max(9, fontSizePt - 1);
  }

  const styles = [
    `font-family:'${fontFamily}'`,
    `font-size:${sizePt}pt`,
    r.bold || forceBold ? "font-weight:bold" : "",
    r.italic ? "font-style:italic" : "",
  ]
    .filter(Boolean)
    .join(";");

  const escaped = escapeHtml(r.text).replace(/\n/g, "<br/>");
  const wrapped = r.sub
    ? `<sub>${escaped}</sub>`
    : r.sup
      ? `<sup>${escaped}</sup>`
      : escaped;

  return `<span style="${styles}">${wrapped}</span>`;
}

/**
 * Generates MS-Word-friendly inline HTML for rich ClipboardItem copy (`text/html`).
 * Every run carries explicit inline `font-family` (`SutonnyMJ`, `Times New Roman`,
 * `Cambria Math`, `Consolas`) and `<sub>`/`<sup>` tags so Ctrl+V in Word preserves
 * English text untouched while Bengali renders in SutonnyMJ, and TSV data tables
 * paste as real bordered Word tables!
 */
export function runsToWordRichHtml(
  runs: readonly MixedBijoyRun[],
  options?: { englishFont?: string; fontSizePt?: number }
): string {
  const englishFont = options?.englishFont ?? "Times New Roman";
  const fontSizePt = options?.fontSizePt ?? 12;
  const blocks = splitRunsIntoBlocks(runs);
  const hasTable = blocks.some((b) => b.type === "table");

  if (!hasTable) {
    const htmlParts = runs.map((r) =>
      renderRunToWordHtmlSpan(r, englishFont, fontSizePt)
    );
    return `<div style="line-height:1.5;">${htmlParts.join("")}</div>`;
  }

  const blockHtml = blocks.map((block) => {
    if (block.type === "paragraph") {
      if (block.runs.length === 0) {
        return `<p style="margin:0 0 4pt 0;line-height:1.5;">&nbsp;</p>`;
      }
      const inner = block.runs
        .map((r) => renderRunToWordHtmlSpan(r, englishFont, fontSizePt))
        .join("");
      return `<p style="margin:0 0 6pt 0;line-height:1.5;">${inner}</p>`;
    }

    const rowHtml = block.rows
      .map((row, rIdx) => {
        const isHeader = rIdx === 0;
        const cellTag = isHeader ? "th" : "td";
        const cellBg = isHeader ? "background-color:#f3f4f6;" : "";
        const cells = row
          .map((cellRuns) => {
            const inner =
              cellRuns.length > 0
                ? cellRuns
                    .map((r) =>
                      renderRunToWordHtmlSpan(r, englishFont, fontSizePt, isHeader)
                    )
                    .join("")
                : "&nbsp;";
            return `<${cellTag} style="border:1px solid #333333;padding:4pt 6pt;text-align:left;vertical-align:top;${cellBg}">${inner}</${cellTag}>`;
          })
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");

    return `<table style="border-collapse:collapse;width:100%;margin:6pt 0;border:1px solid #333333;"><tbody>${rowHtml}</tbody></table>`;
  });

  return `<div style="line-height:1.5;">${blockHtml.join("")}</div>`;
}
