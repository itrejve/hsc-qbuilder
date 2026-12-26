import katex from "katex";
import "katex/contrib/mhchem";

const BENGALI_CHAR_REGEX = /[\u0980-\u09FF]/;

// 1. Known erroneous Arabic/Urdu transliterations & HSC terminology spelling standardization
const ARABIC_WORD_FIXES: ReadonlyArray<readonly [RegExp, string]> = [
  [/اسائنمنٹ/g, "অ্যাসাইনমেন্ট"],
  [/اسائمنٹ/g, "অ্যাসাইনমেন্ট"],
  [/اسائن/g, "অ্যাসাইন"],
  [/ویری\s*ایبل/g, "ভ্যারিয়েবল"],
  [/پروگرام/g, "প্রোগ্রাম"],
  [/فنکشن/g, "ফাংশন"],
  [/آؤٹ\s*پٹ/g, "আউটপুট"],
  [/ব্যুরেট/g, "বুরেট"],
  [/ক্যাথড/g, "ক্যাথোড"],
  [/অ্যানড/g, "অ্যানোড"],
  [/এমিটার/g, "অ্যামিটার"],
  [/ভোল্টমিটাৰ/g, "ভোল্টমিটার"],
];

const CYRILLIC_TO_ASCII: Readonly<Record<string, string>> = {
  а: "a",
  А: "A",
  е: "e",
  Е: "E",
  о: "o",
  О: "O",
  р: "p",
  Р: "P",
  с: "c",
  С: "C",
  х: "x",
  Х: "X",
  у: "y",
  У: "Y",
  к: "k",
  К: "K",
  т: "T",
  Т: "T",
  м: "M",
  М: "M",
  н: "H",
  Н: "H",
  в: "B",
  В: "B",
  і: "i",
  І: "I",
};

const FORBIDDEN_SCRIPT_CHECKS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: "Arabic",
    regex: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g,
  },
  { name: "Devanagari", regex: /[\u0900-\u097F]+/g },
  { name: "Gurmukhi", regex: /[\u0A00-\u0A7F]+/g },
  { name: "Gujarati", regex: /[\u0A80-\u0AFF]+/g },
  { name: "Oriya", regex: /[\u0B00-\u0B7F]+/g },
  { name: "Tamil", regex: /[\u0B80-\u0BFF]+/g },
  { name: "Telugu", regex: /[\u0C00-\u0C7F]+/g },
  { name: "Kannada", regex: /[\u0C80-\u0CFF]+/g },
  { name: "Malayalam", regex: /[\u0D00-\u0D7F]+/g },
  { name: "Sinhala", regex: /[\u0D80-\u0DFF]+/g },
  { name: "Thai", regex: /[\u0E00-\u0E7F]+/g },
  { name: "Myanmar", regex: /[\u1000-\u109F]+/g },
  { name: "Cyrillic", regex: /[\u0400-\u04FF]+/g },
  { name: "CJK", regex: /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]+/g },
];

const SUBSCRIPT_DIGITS: Readonly<Record<string, string>> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
};

const SUPERSCRIPT_CHARS: Readonly<Record<string, string>> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "+": "⁺",
  "-": "⁻",
};

function toSubscript(digits: string): string {
  return digits.replace(/[0-9]/g, (d) => SUBSCRIPT_DIGITS[d] ?? d);
}

function toSuperscript(chars: string): string {
  return chars.replace(/[0-9+-]/g, (c) => SUPERSCRIPT_CHARS[c] ?? c);
}

/**
 * Step 1: Unicode NFC normalization, Bengali precomposition, stray control/ZW cleanup,
 * Cyrillic homoglyph repair, and known Arabic/Urdu slip fixes.
 */
export function sanitizeText(input: string): string {
  if (!input) return "";

  let text = input
    .normalize("NFC")
    .replaceAll("\u09AF\u09BC", "\u09DF") // য + ় -> য়
    .replaceAll("\u09A1\u09BC", "\u09DC") // ড + ় -> ড়
    .replaceAll("\u09A2\u09BC", "\u09DD"); // ঢ + ় -> ঢ়

  // Remove illegal control chars (keep \n, \r, \t) and BOM/ZWSP
  text = text.replace(
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\uFEFF]/g,
    ""
  );

  // Preserve valid Bengali ZWJ/ZWNJ, remove stray ones elsewhere
  let cleanedZw = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\u200C" || ch === "\u200D") {
      const prev = i > 0 ? text[i - 1] : "";
      const next = i + 1 < text.length ? text[i + 1] : "";
      if (BENGALI_CHAR_REGEX.test(prev) || BENGALI_CHAR_REGEX.test(next)) {
        cleanedZw += ch;
      }
      continue;
    }
    cleanedZw += ch;
  }
  text = cleanedZw;

  for (const [pattern, replacement] of ARABIC_WORD_FIXES) {
    text = text.replace(pattern, replacement);
  }

  let result = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch in CYRILLIC_TO_ASCII) {
      const prev = i > 0 ? text[i - 1] : "";
      const next = i + 1 < text.length ? text[i + 1] : "";
      const inBengaliWord =
        BENGALI_CHAR_REGEX.test(prev) || BENGALI_CHAR_REGEX.test(next);

      if ((ch === "к" || ch === "К") && inBengaliWord) {
        result += "ক";
      } else {
        result += CYRILLIC_TO_ASCII[ch];
      }
    } else {
      result += ch;
    }
  }

  return result;
}

export interface ForbiddenScriptResult {
  hasForbidden: boolean;
  scripts: string[];
  samples: string[];
}

export function detectForbiddenScripts(text: string): ForbiddenScriptResult {
  if (!text) return { hasForbidden: false, scripts: [], samples: [] };

  const scripts: string[] = [];
  const samples: string[] = [];

  for (const check of FORBIDDEN_SCRIPT_CHECKS) {
    const matches = text.match(check.regex);
    if (matches && matches.length > 0) {
      scripts.push(check.name);
      for (const m of matches.slice(0, 3)) {
        if (!samples.includes(m)) samples.push(m);
      }
    }
  }

  return { hasForbidden: scripts.length > 0, scripts, samples };
}

// Letter-only base-26 key (no digits, no underscores) so subscript/math regexes NEVER mutate it
function indexToAlphaKey(index: number): string {
  let n = index;
  let key = "";
  do {
    key = String.fromCharCode(97 + (n % 26)) + key;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return key;
}

function alphaKeyToIndex(key: string): number {
  let idx = 0;
  for (let i = 0; i < key.length; i++) {
    idx = idx * 26 + (key.charCodeAt(i) - 97 + 1);
  }
  return idx - 1;
}

/**
 * Safety cleanup: removes any stray internal PUA protection tokens AND cleans
 * legacy DB-saved `CODE₀` / `CODE_0` / `CODE0` leaks into clean spacing.
 */
export function cleanupLeakedPlaceholders(input: string): string {
  if (!input) return "";
  return input
    .replace(/\uE100[^\uE101]*\uE101/g, "")
    .replace(/\uE102[^\uE103]*\uE103/g, "")
    .replace(/[\uE100-\uE103]/g, "")
    .replace(/(?<=\S)(?:CODE_?[₀-₉]+|CODE_[0-9]+)(?=\S)/g, " ")
    .replace(/(?:CODE_?[₀-₉]+|CODE_[0-9]+)/g, "")
    .replace(/[ \t]{2,}/g, " ");
}

// Step 2: Code Protection Tokenizer (protects fenced & inline code from all text/math rules)
function protectCodeBlocks(input: string): {
  text: string;
  restore: (s: string) => string;
} {
  const saved: string[] = [];

  const text = input.replace(
    /(```[\s\S]*?```|`[^`\n]+`)/g,
    (match) => {
      const key = indexToAlphaKey(saved.length);
      saved.push(match);
      return `\uE100PROT${key}\uE101`;
    }
  );

  return {
    text,
    restore: (s: string) =>
      s.replace(
        /\uE100PROT([a-z]+)\uE101/g,
        (_m, key: string) => saved[alphaKeyToIndex(key)] ?? ""
      ),
  };
}

/**
 * Repairs broken C/Python string literals where an actual newline was accidentally
 * inserted inside a double-quoted string (e.g. `printf("Result: %d\n", result);`
 * split across two lines). Preserves Python triple-quoted strings (`"""..."""`).
 */
export function repairCodeStringLiterals(code: string): string {
  if (!code) return "";
  let out = "";
  let inDouble = false;
  let inTripleDouble = false;
  let inTripleSingle = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];

    // Triple-quoted Python strings
    if (!inDouble && code.startsWith('"""', i)) {
      inTripleDouble = !inTripleDouble;
      out += '"""';
      i += 2;
      continue;
    }
    if (!inDouble && !inTripleDouble && code.startsWith("'''", i)) {
      inTripleSingle = !inTripleSingle;
      out += "'''";
      i += 2;
      continue;
    }
    if (inTripleDouble || inTripleSingle) {
      out += ch;
      continue;
    }

    if (inDouble) {
      if (ch === "\\" && i + 1 < code.length) {
        out += ch + code[i + 1];
        i++;
        continue;
      }
      if (ch === "\r") {
        if (code[i + 1] === "\n") i++;
        out += "\\n";
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === '"') {
        inDouble = false;
      }
      out += ch;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
    }
    out += ch;
  }

  return out;
}

/**
 * Step 3: Unescapes literal `\r\n`, `\n` (not followed by `[a-zA-Z]`), and `\t`
 * (not followed by `[a-zA-Z]`) outside math `$...$`/`$$...$$` and code blocks.
 */
export function unescapeLiteralNewlines(input: string): string {
  if (!input) return "";

  const { text, restore } = protectCodeBlocks(input);
  const mathSplitRegex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const processed = text
    .split(mathSplitRegex)
    .map((part, idx) => {
      if (!part || idx % 2 === 1) return part;
      return part
        .replace(/\\r\\n/g, "\n")
        .replace(/\\n(?![a-zA-Z])/g, "\n")
        .replace(/\\t(?![a-zA-Z])/g, "\t");
    })
    .join("");

  return restore(processed);
}

function readBalancedBraces(text: string, openIdx: number): number {
  if (openIdx >= text.length || text[openIdx] !== "{") return -1;
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Unwraps accidental Markdown backticks placed by LLMs around LaTeX/chemistry
 * math expressions (e.g. `` `$2\text{ L}$` `` -> `$2\text{ L}$`,
 * `` `\$A\$` `` -> `$A$`, `` `\ce{C3H6}` `` -> `$\ce{C3H6}$`),
 * while leaving real inline code (e.g. `` `int main()` ``, `` `XNOR` ``) untouched.
 */
function unwrapBacktickWrappedMath(input: string): string {
  if (!input) return "";

  // Protect fenced code blocks first so we never touch ```c ... ```
  const fencedSaved: string[] = [];
  const noFenced = input.replace(/```[\s\S]*?```/g, (m) => {
    const key = indexToAlphaKey(fencedSaved.length);
    fencedSaved.push(m);
    return `\uE102FENCE${key}\uE103`;
  });

  const unwrapped = noFenced.replace(/`([^`\n]+)`/g, (fullMatch, inner: string) => {
    const trimmed = inner.trim();
    // Case 1: `$ ... $` or `$$ ... $$`
    if (
      (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length > 4) ||
      (trimmed.startsWith("$") && trimmed.endsWith("$") && trimmed.length > 2)
    ) {
      return trimmed;
    }
    // Case 2: `\$ ... \$` or `\\$ ... \\$`
    if (/^\\+\$[^$\n]+\\+\$$/.test(trimmed)) {
      return trimmed;
    }
    // Case 3: raw `\ce{...}` or `^\circ\text{...}` wrapped in backticks
    if (
      (trimmed.startsWith("\\ce{") && trimmed.endsWith("}")) ||
      /^(?:[-+]?\d+(?:\.\d+)?)?\s*\^\\circ\s*\\text\{[^}]*\}$/.test(trimmed)
    ) {
      return `$${trimmed}$`;
    }
    return fullMatch;
  });

  return unwrapped.replace(
    /\uE102FENCE([a-z]+)\uE103/g,
    (_m, key: string) => fencedSaved[alphaKeyToIndex(key)] ?? ""
  );
}

/**
 * Steps 4 & 5: Unescapes paired `\$...\$` / `\\$...\\$` and auto-wraps raw unwrapped
 * LaTeX / chemistry commands (`\ce{...}`, `25^\circ\text{C}`, `E^\circ_{\text{cell}}`,
 * `\frac{...}{...}`, `\sqrt{...}`, `\begin{pmatrix}...\end{pmatrix}`, etc.) into `$...$`.
 * Strictly idempotent and preserves unpaired currency (`$50`, `\$500`).
 */
export function normalizeMathAndChem(input: string): string {
  if (!input) return "";

  const backtickFixed = unwrapBacktickWrappedMath(input);
  const { text: codeSafe, restore } = protectCodeBlocks(backtickFixed);

  // Step 4: Unescape paired `\$...\$` or `\\$...\\$` (and `\$\$...\$\$`)
  const unescapedDollars = codeSafe
    .replace(/\\+\$\\+\$([\s\S]+?)\\+\$\\+\$/g, "$$$$$1$$$$")
    .replace(/\\+\$([^$\n]+?)\\+\$/g, (_m, inner: string) => {
      const cleanedInner = inner.replace(/\\+$/, "");
      return `$${cleanedInner}$`;
    });

  // Step 5: Split around existing $$...$$ and $...$ so we NEVER double-wrap
  const mathRegex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const parts = unescapedDollars.split(mathRegex);

  const normalized = parts
    .map((part, idx) => {
      if (!part) return "";

      if (idx % 2 === 1) {
        return part
          .replace(/\\\\([a-zA-Z]+)/g, "\\$1")
          .replace(/\\text\{\s*\}/g, "");
      }

      // Unwrap Bengali-only units like `30\text{ মিনিট}` -> `30 মিনিট`
      const seg = part
        .replace(
          /\\\\(ce|text|Delta|circ|frac|sqrt|times|pm|leq|geq|neq|rightarrow|leftrightarrow|begin|end|bar|overline|vec|hat|sin|cos|tan|cot|sec|csc|theta|pi|alpha|beta|gamma|in|mathbb)/g,
          "\\$1"
        )
        .replace(/\\text\{\s*\}/g, "")
        .replace(
          /(\d+(?:\.\d+)?)\s*\\text\{\s*([\u0980-\u09FF\s]+)\s*\}/g,
          "$1 $2"
        );

      let out = "";
      let i = 0;
      let loopGuard = 0;
      const maxLoops = seg.length * 2 + 16;

      while (i < seg.length && loopGuard < maxLoops) {
        loopGuard++;
        const prevI = i;

        // (0) Raw Boolean / vector expression containing \bar{...}, \overline{...}, \vec{...}, \hat{...}
        // Fast pre-check avoids regex backtracking on normal prose without backslashes
        const lookaheadWindow = seg.slice(i, i + 140);
        if (
          lookaheadWindow.includes("\\bar{") ||
          lookaheadWindow.includes("\\overline{") ||
          lookaheadWindow.includes("\\vec{") ||
          lookaheadWindow.includes("\\hat{")
        ) {
          const boolExprMatch = lookaheadWindow.match(
            /^(?:[A-Za-z][A-Za-z0-9_']*\s*=\s*)?(?:[A-Za-z0-9()'+·\s]*\\(?:bar|overline|vec|hat)\{[^{}]+\}[A-Za-z0-9()'+·\s\\{}]*)/
          );
          if (boolExprMatch) {
            const rawExpr = boolExprMatch[0].replace(/\s+$/, "");
            if (rawExpr.length > 0) {
              out += `$${rawExpr}$`;
              i += rawExpr.length;
              continue;
            }
          }
        }

        // (0b) Signed/unsigned number base subscripts: `-73_(10)` -> `$(-73)_{10}$`, `1011_2` -> `$1011_2$`, `3F_(16)` -> `$3F_{16}$`
        const negBaseMatch = seg
          .slice(i)
          .match(/^(-\d+(?:\.\d+)?)_\((\d+)\)/);
        if (negBaseMatch) {
          out += `$(${negBaseMatch[1]})_{${negBaseMatch[2]}}$`;
          i += negBaseMatch[0].length;
          continue;
        }
        const baseNumMatch = seg
          .slice(i)
          .match(
            /^(?:\([0-9A-Fa-f.-]+\)|[0-9][0-9A-Fa-f.]*)_(?:\((\d+)\)|\{(\d+)\}|(\d+))\b/
          );
        if (baseNumMatch) {
          const baseVal = baseNumMatch[1] ?? baseNumMatch[2] ?? baseNumMatch[3];
          const numPart = baseNumMatch[0].slice(0, baseNumMatch[0].indexOf("_"));
          out += `$${numPart}_{${baseVal}}$`.replace(
            /^\$([0-9A-Fa-f.]+)_\{(\d)\}\$$/,
            "$$$1_$2$$"
          );
          i += baseNumMatch[0].length;
          continue;
        }

        // (0c) Subscripted single-letter variables like `P_1`, `P_2`, `V_1`, `T_2`
        const varSubMatch = seg
          .slice(i)
          .match(/^([A-Za-z])_(?:\{(\d+)\}|(\d+))\b/);
        if (
          varSubMatch &&
          (i === 0 || !/[A-Za-z0-9_]/.test(seg[i - 1]))
        ) {
          const digits = varSubMatch[2] ?? varSubMatch[3];
          out +=
            digits.length === 1
              ? `$${varSubMatch[1]}_${digits}$`
              : `$${varSubMatch[1]}_{${digits}}$`;
          i += varSubMatch[0].length;
          continue;
        }

        // (0d) Raw LaTeX math expression containing trig/Greek/relation/set commands outside $...$
        // e.g. `2\cos^2 \theta + 3\sin \theta = 3`, `0 \leq \theta \leq 2\pi`, `f(x) = \tan^{-1} x + \tan^{-1} y`, `\sin^{-1} x = \theta`
        if (
          (seg[i] === "\\" || /[A-Za-z0-9(]/.test(seg[i])) &&
          (i === 0 || !/[A-Za-z0-9_]/.test(seg[i - 1]))
        ) {
          const asciiSpanMatch = seg
            .slice(i, i + 180)
            .match(/^[A-Za-z0-9()+\-*/=^_{}\\\s.|<>]+/);
          if (asciiSpanMatch) {
            let candidate = asciiSpanMatch[0].replace(/[\s.]+$/, "");
            // Strip unmatched trailing ')' if opened before i
            while (
              candidate.endsWith(")") &&
              (candidate.match(/\(/g)?.length ?? 0) <
                (candidate.match(/\)/g)?.length ?? 0)
            ) {
              candidate = candidate.slice(0, -1).replace(/\s+$/, "");
            }

            const hasRawMathCmd =
              /\\(?:sin|cos|tan|cot|sec|csc|theta|pi|leq|geq|alpha|beta|gamma|delta|in|mathbb|neq|approx|pm|cdot|infty|log|ln|lim)\b/.test(
                candidate
              );
            const hasAlgebraicPower =
              /[A-Za-z)]\^\{?(?:[-+]?\d+|[a-zA-Z])\}?/.test(candidate) &&
              !/\b[a-z]{4,}\b/i.test(
                candidate.replace(
                  /\b(?:arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|log|ln|lim|exp|det)\b/g,
                  ""
                )
              );

            if (
              candidate.length > 0 &&
              (hasRawMathCmd || hasAlgebraicPower) &&
              !candidate.includes("\\ce{") &&
              !candidate.includes("\\text{") &&
              !candidate.includes("\\begin{")
            ) {
              out += `$${candidate}$`;
              i += candidate.length;
              continue;
            }
          }
        }

        // (a) Raw \begin{pmatrix|bmatrix|vmatrix|matrix|cases}...\end{...}
        if (seg.startsWith("\\begin{", i)) {
          const envEnd = readBalancedBraces(seg, i + 6);
          if (envEnd !== -1) {
            const envName = seg.slice(i + 7, envEnd - 1);
            const closeTag = `\\end{${envName}}`;
            const closeIdx = seg.indexOf(closeTag, envEnd);
            if (closeIdx !== -1) {
              const fullEnd = closeIdx + closeTag.length;
              out += `$$${seg.slice(i, fullEnd)}$$`;
              i = fullEnd;
              continue;
            }
          }
        }

        // (b) Raw \ce{...} with nested braces
        if (seg.startsWith("\\ce{", i)) {
          const end = readBalancedBraces(seg, i + 3);
          if (end !== -1) {
            out += `$${seg.slice(i, end)}$`;
            i = end;
            continue;
          }
        }

        // (c) Raw \frac{...}{...}
        if (seg.startsWith("\\frac{", i)) {
          const firstEnd = readBalancedBraces(seg, i + 5);
          if (firstEnd !== -1 && seg[firstEnd] === "{") {
            const secondEnd = readBalancedBraces(seg, firstEnd);
            if (secondEnd !== -1) {
              out += `$${seg.slice(i, secondEnd)}$`;
              i = secondEnd;
              continue;
            }
          }
        }

        // (d) Raw \sqrt{...}
        if (seg.startsWith("\\sqrt{", i)) {
          const end = readBalancedBraces(seg, i + 5);
          if (end !== -1) {
            out += `$${seg.slice(i, end)}$`;
            i = end;
            continue;
          }
        }

        // (e) Raw E^\circ_{...} or E^\circ
        if (seg.startsWith("E^\\circ", i) || seg.startsWith("E^{\\circ}", i)) {
          let end = seg.startsWith("E^\\circ", i) ? i + 7 : i + 9;
          if (seg[end] === "_") {
            if (seg[end + 1] === "{") {
              const braceEnd = readBalancedBraces(seg, end + 1);
              if (braceEnd !== -1) end = braceEnd;
            } else {
              const m = seg.slice(end + 1).match(/^[A-Za-z0-9]+/);
              if (m) end += 1 + m[0].length;
            }
          }
          out += `$${seg.slice(i, end)}$`;
          i = end;
          continue;
        }

        // (f) Number + raw LaTeX unit/degree/percent (e.g. 25^\circ\text{C}, 100\text{ mL}, 71\,\text{g mol}^{-1}, -0.76\text{ V}, 50\%)
        const numUnitMatch = seg
          .slice(i)
          .match(
            /^(?:[-+]?\d+(?:\.\d+)?)(?:\s*\\times\s*10\^\{?[-+]?\d+\}?)?(?:\s*(?:\\[,;:!]\s*)?\^\\circ(?:\s*\\text\{[^}]*\})?|\s*(?:\\[,;:!]\s*)?\\%|\s*(?:\\[,;:!]\s*)?\\text\{[^}]*\}(?:\^\{?[-+]?\d+[+-]?\}?)?)/
          );
        if (numUnitMatch) {
          out += `$${numUnitMatch[0]}$`;
          i += numUnitMatch[0].length;
          continue;
        }

        // (f2) Standalone degree + unit without leading number (e.g. `^\circ\text{C}` in table headers)
        const standaloneDegMatch = seg
          .slice(i)
          .match(/^\^\\circ\s*\\text\{[^}]*\}/);
        if (standaloneDegMatch) {
          out += `\${}${standaloneDegMatch[0]}$`;
          i += standaloneDegMatch[0].length;
          continue;
        }

        // (g) Standalone raw \text{...} (including trailing exponent like \text{g mol}^{-1})
        if (seg.startsWith("\\text{", i)) {
          const end = readBalancedBraces(seg, i + 5);
          if (end !== -1) {
            let fullEnd = end;
            const expMatch = seg.slice(end).match(/^\^\{?[-+]?\d+[+-]?\}?/);
            if (expMatch) fullEnd += expMatch[0].length;
            const inner = seg.slice(i + 6, end - 1);
            out += inner.trim() ? `$${seg.slice(i, fullEnd)}$` : "";
            i = fullEnd;
            continue;
          }
        }

        // (g2) Stray raw LaTeX spacing commands (`\,`, `\;`, `\:`) outside math mode
        if (
          seg[i] === "\\" &&
          (seg[i + 1] === "," || seg[i + 1] === ";" || seg[i + 1] === ":")
        ) {
          out += " ";
          i += 2;
          continue;
        }

        // (h) Raw \Delta H / ^\circ / K_p / K_c / K_sp
        const symMatch = seg
          .slice(i)
          .match(
            /^(?:\\Delta\s*[HGSnTpE]|\\circ|\^\\circ(?:\s*[CFK])?|K_(?:[pcwab]|sp|eq)\b)/
          );
        if (symMatch) {
          out += `$${symMatch[0]}$`;
          i += symMatch[0].length;
          continue;
        }

        out += seg[i];
        i = Math.max(prevI + 1, i + 1);
      }

      return out;
    })
    .join("");

  return restore(normalized);
}

/**
 * Step 6: Formats chemical formulas, unit exponents, and subscripted variables
 * outside `$...$` and code blocks:
 * `mol L^-1` -> `mol L⁻¹`, `CH3COOH` -> `CH₃COOH`, `Mg(OH)2` -> `Mg(OH)₂`,
 * `P_3` -> `P₃`, `V_1` -> `V₁`, `K_p` -> `$K_p$`, `E_cell` -> `$E_{\text{cell}}$`.
 */
export function formatChemicalSubscripts(text: string): string {
  if (!text) return "";
  return text.replace(/([A-Za-z)\]])(\d+)/g, (_m, lead: string, nums: string) => {
    return `${lead}${toSubscript(nums)}`;
  });
}

export function formatChemAndSubscripts(input: string): string {
  if (!input) return "";

  const { text: codeSafe, restore } = protectCodeBlocks(input);
  const mathRegex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;

  const formatted = codeSafe
    .split(mathRegex)
    .map((part, idx) => {
      if (!part || idx % 2 === 1) return part;

      // 0. Fix missing space between molarity M and chemical formula (e.g. 0.1MNa2CO3 -> 0.1 M Na2CO3)
      let s = part.replace(/(\d+(?:\.\d+)?)\s*M(?=[A-Z\u0980-\u09FF])/g, "$1 M ");

      // 1. S_N1 / S_N2 notation -> clean KaTeX
      s = s.replace(/\bS_\{?N\}?([12])\b/g, "$\\text{S}_\\text{N}$1$");

      // 2. Variable + underscore + digits (P_1 -> P₁, P_3 -> P₃, V_1 -> V₁, T_2 -> T₂)
      s = s.replace(
        /\b([A-Za-z])_\{?(\d+)\}?\b/g,
        (_m, letter: string, digits: string) => `${letter}${toSubscript(digits)}`
      );

      // 3. Named chemistry/physics subscripted variables
      s = s.replace(/\bE_\{?cell\}?\b/g, "$E_{\\text{cell}}$");
      s = s.replace(/\bK_\{?(sp|eq|p|c|a|b|w)\}?\b/g, "$$K_{$1}$$");

      // 4. Unit & ion superscripts (mol L^-1 -> mol L⁻¹, m s^-1 -> m s⁻¹, ^2+ -> ²⁺)
      s = s.replace(
        /\^\{?([-+]?\d+[+-]?|[+-])\}?/g,
        (_m, exp: string) => toSuperscript(exp)
      );

      // 5. Chemical formula subscripts (CH3COOH -> CH₃COOH, Mg(OH)2 -> Mg(OH)₂, etc.)
      s = formatChemicalSubscripts(s);
      return s;
    })
    .join("");

  return restore(formatted);
}

// Step 7: Duplicate code, duplicate Markdown table, and bracket meta-note cleaners
export function normalizeCodeForCompare(code: string): string {
  return code.replace(/\s+/g, "").trim();
}

export function stripDuplicateFencedCode(
  stimulusText: string,
  existingCodes: string[]
): string {
  if (!stimulusText || existingCodes.length === 0) return stimulusText;

  const existingNormalized = new Set(
    existingCodes.map(normalizeCodeForCompare).filter(Boolean)
  );
  if (existingNormalized.size === 0) return stimulusText;

  const fencedRegex = /```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```/g;
  const cleaned = stimulusText.replace(
    fencedRegex,
    (fullMatch, innerCode: string) => {
      const norm = normalizeCodeForCompare(innerCode);
      if (norm && existingNormalized.has(norm)) return "";
      return fullMatch;
    }
  );

  return cleaned.replace(/\n{3,}/g, "\n\n").trim();
}

export function stripMarkdownTables(input: string): string {
  if (!input) return "";

  const lines = input.split(/\r?\n/);
  const kept: string[] = [];
  let i = 0;

  const isSeparatorLine = (line: string) =>
    /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
  const isPipeRow = (line: string) =>
    line.includes("|") && line.trim().replace(/\|/g, "").trim().length > 0;

  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      isPipeRow(lines[i]) &&
      isSeparatorLine(lines[i + 1])
    ) {
      i += 2;
      while (i < lines.length && isPipeRow(lines[i])) i++;
      continue;
    }
    kept.push(lines[i]);
    i++;
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Strips stray AI bracketed meta-notes at the end of a stimulus (e.g. `[A দ্রবণের সাথে B দ্রবণ...]`)
 * while strictly preserving valid `[চিত্র যুক্ত করুন...]` placeholders.
 */
export function stripStrayBracketMetaNotes(input: string): string {
  if (!input) return "";
  return input
    .replace(
      /(?:^|\n)\[(?!চিত্র যুক্ত করুন|দ্রষ্টব্য|বিঃ\s*দ্রঃ|পর\s*পৃষ্ঠা)([^\]\n]{18,})\](?=\s*$)/g,
      ""
    )
    .trim();
}

/**
 * Unified, idempotent Single Source of Truth normalizer for all question/answer text.
 * Exact order: sanitizeText -> unescapeLiteralNewlines -> normalizeMathAndChem -> stripStrayBracketMetaNotes.
 */
export function normalizeQuestionContent(input: string): string {
  if (!input) return "";
  const step1 = sanitizeText(input);
  const step2 = unescapeLiteralNewlines(step1);
  const step3 = normalizeMathAndChem(step2);
  const step4 = stripStrayBracketMetaNotes(step3);
  return cleanupLeakedPlaceholders(step4);
}

/**
 * Step 8: KaTeX dry-run validator (`mhchem` loaded). Returns any broken `$...$`/`$$...$$` expressions.
 */
export function validateKatexExpressions(text: string): {
  valid: boolean;
  errors: string[];
} {
  if (!text) return { valid: true, errors: [] };

  const { text: codeSafe } = protectCodeBlocks(text);
  const mathRegex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const errors: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = mathRegex.exec(codeSafe)) !== null) {
    const token = match[0];
    const displayMode = token.startsWith("$$");
    const expr = (displayMode ? token.slice(2, -2) : token.slice(1, -1))
      .trim()
      .replace(/\\\\([a-zA-Z]+)/g, "\\$1");
    if (!expr) continue;

    try {
      katex.renderToString(expr, {
        displayMode,
        throwOnError: true,
        trust: false,
        strict: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "KaTeX parse error";
      errors.push(`${token.slice(0, 50)} -> ${msg}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

const LATEX_SYMBOL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  // Blackboard bold sets
  [/\\mathbb\{R\}/g, "ℝ"],
  [/\\mathbb\{N\}/g, "ℕ"],
  [/\\mathbb\{Z\}/g, "ℤ"],
  [/\\mathbb\{Q\}/g, "ℚ"],
  [/\\mathbb\{C\}/g, "ℂ"],

  // Greek letters (longest names first)
  [/\\varepsilon\b/g, "ε"],
  [/\\vartheta\b/g, "θ"],
  [/\\varphi\b/g, "φ"],
  [/\\epsilon\b/g, "ε"],
  [/\\lambda\b/g, "λ"],
  [/\\Lambda\b/g, "Λ"],
  [/\\alpha\b/g, "α"],
  [/\\gamma\b/g, "γ"],
  [/\\delta\b/g, "δ"],
  [/\\Delta\b/g, "Δ"],
  [/\\theta\b/g, "θ"],
  [/\\Theta\b/g, "Θ"],
  [/\\sigma\b/g, "σ"],
  [/\\Sigma\b/g, "Σ"],
  [/\\omega\b/g, "ω"],
  [/\\Omega\b/g, "Ω"],
  [/\\beta\b/g, "β"],
  [/\\zeta\b/g, "ζ"],
  [/\\iota\b/g, "ι"],
  [/\\kappa\b/g, "κ"],
  [/\\eta\b/g, "η"],
  [/\\rho\b/g, "ρ"],
  [/\\tau\b/g, "τ"],
  [/\\phi\b/g, "φ"],
  [/\\Phi\b/g, "Φ"],
  [/\\chi\b/g, "χ"],
  [/\\psi\b/g, "ψ"],
  [/\\Psi\b/g, "Ψ"],
  [/\\mu\b/g, "μ"],
  [/\\nu\b/g, "ν"],
  [/\\xi\b/g, "ξ"],
  [/\\pi\b/g, "π"],
  [/\\Pi\b/g, "Π"],

  // Set theory, logic & calculus symbols
  [/\\varnothing\b|\\emptyset\b/g, "∅"],
  [/\\subseteq\b/g, "⊆"],
  [/\\supseteq\b/g, "⊇"],
  [/\\subset\b/g, "⊂"],
  [/\\supset\b/g, "⊃"],
  [/\\notin\b/g, "∉"],
  [/\\in\b/g, "∈"],
  [/\\cup\b/g, "∪"],
  [/\\cap\b/g, "∩"],
  [/\\forall\b/g, "∀"],
  [/\\exists\b/g, "∃"],
  [/\\infty\b/g, "∞"],
  [/\\therefore\b/g, "∴"],
  [/\\because\b/g, "∵"],
  [/\\partial\b/g, "∂"],
  [/\\nabla\b/g, "∇"],
  [/\\sum\b/g, "∑"],
  [/\\prod\b/g, "∏"],
  [/\\int\b/g, "∫"],

  // Operators & relations
  [/\\Leftrightarrow\b|\\iff\b/g, "⇔"],
  [/\\leftrightarrow\b/g, "⇌"],
  [/\\Rightarrow\b|\\implies\b/g, "⇒"],
  [/\\Leftarrow\b/g, "⇐"],
  [/\\rightarrow\b|\\to\b/g, "→"],
  [/\\leftarrow\b/g, "←"],
  [/\\leq\b|\\le\b/g, "≤"],
  [/\\geq\b|\\ge\b/g, "≥"],
  [/\\neq\b|\\ne\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\equiv\b/g, "≡"],
  [/\\propto\b/g, "∝"],
  [/\\times\b/g, "×"],
  [/\\div\b/g, "÷"],
  [/\\cdot\b/g, "·"],
  [/\\pm\b/g, "±"],
  [/\\mp\b/g, "∓"],
  [/\^\\circ|\\circ\b|\\degree\b/g, "°"],
  [/\\%/g, "%"],

  // Standard math function names (strip leading backslash cleanly)
  [
    /\\(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|log|ln|exp|lim|det|arg|max|min|gcd|lcm)\b/g,
    "$1",
  ],

  // Sizing / layout / spacing macros
  [/\\(?:left|right|bigl|bigr|Bigl|Bigr|big|Big|bigg|Bigg|displaystyle|textstyle)\b/g, ""],
  [/\\(?:quad|qquad)\b/g, " "],
  [/\\[,;:]/g, " "],
  [/\\!/g, ""],
];

function replaceBalancedFracsAndRoots(input: string): string {
  let out = input;

  // Replace \frac{a}{b} (iteratively for nested fractions)
  for (let pass = 0; pass < 4; pass++) {
    const idx = out.indexOf("\\frac{");
    if (idx === -1) break;
    const firstEnd = readBalancedBraces(out, idx + 5);
    if (firstEnd === -1 || out[firstEnd] !== "{") break;
    const secondEnd = readBalancedBraces(out, firstEnd);
    if (secondEnd === -1) break;
    const num = out.slice(idx + 6, firstEnd - 1).trim();
    const den = out.slice(firstEnd + 1, secondEnd - 1).trim();
    const simpleNum = /^[A-Za-z0-9α-ωπ]+$/.test(num);
    const simpleDen = /^[A-Za-z0-9α-ωπ]+$/.test(den);
    const replacement =
      simpleNum && simpleDen ? `${num}/${den}` : `(${num})/(${den})`;
    out = out.slice(0, idx) + replacement + out.slice(secondEnd);
  }

  // Replace \sqrt{x} -> √(x)
  for (let pass = 0; pass < 4; pass++) {
    const idx = out.indexOf("\\sqrt{");
    if (idx === -1) break;
    const end = readBalancedBraces(out, idx + 5);
    if (end === -1) break;
    const inner = out.slice(idx + 6, end - 1).trim();
    const replacement = /^[A-Za-z0-9]$/.test(inner) ? `√${inner}` : `√(${inner})`;
    out = out.slice(0, idx) + replacement + out.slice(end);
  }

  return out;
}

function convertLatexCommandsToUnicode(raw: string): string {
  let s = raw;

  // Unwrap \text{S}_\text{N}1 / \text{S}_\text{N}2 cleanly to S_N1 / S_N2
  s = s.replace(/\\text\{S\}_\\text\{N\}([12])/g, "S_N$1");

  // Convert Boolean overbars & vector/hat decorators to Unicode combining marks
  s = s
    .replace(/\\(?:bar|overline)\{([^{}]+)\}/g, (_m, content: string) =>
      content
        .split("")
        .map((ch) => (/[A-Za-z0-9]/.test(ch) ? `${ch}\u0305` : ch))
        .join("")
    )
    .replace(/\\vec\{([^{}]+)\}/g, "$1\u20D7")
    .replace(/\\hat\{([^{}]+)\}/g, "$1\u0302");

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, \mathit{...}
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}/g, "$1");

  // Fractions & roots
  s = replaceBalancedFracsAndRoots(s);

  // All Greek, set, operator, function & spacing commands
  for (const [regex, replacement] of LATEX_SYMBOL_REPLACEMENTS) {
    s = s.replace(regex, replacement);
  }

  // Numeric/sign superscripts -> Unicode superscripts (leave symbolic ^n, ^r, ^{2n-1} for Word superScript runs!)
  s = s
    .replace(/\^\{([0-9+-]+)\}/g, (_m, sup: string) => toSuperscript(sup))
    .replace(/\^([-+]?[0-9]+[+-]?)/g, (_m, sup: string) => toSuperscript(sup))
    .replace(/_\{([0-9]+)\}/g, (_m, sub: string) => toSubscript(sub))
    .replace(/_([0-9]+)/g, (_m, sub: string) => toSubscript(sub))
    .replace(/(\d+(?:\.\d+)?)\s*M(?=[A-Z\u0980-\u09FF])/g, "$1 M ")
    .replace(/\s{2,}/g, " ");

  return s;
}

/**
 * Step 9: Converts normalized text + LaTeX into clean readable Unicode for Word/Bijoy exports.
 */
export function toPlainReadableFormula(input: string): string {
  if (!input) return "";
  const normalized = normalizeQuestionContent(input);

  const { text: codeSafe, restore } = protectCodeBlocks(normalized);
  const converted = codeSafe.replace(
    /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g,
    (match) => {
      let inner = match.startsWith("$$")
        ? match.slice(2, -2).trim()
        : match.slice(1, -1).trim();

      inner = inner.replace(
        /\\ce\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g,
        (_m, chem: string) => {
          let c = chem
            .replace(/\^\{([0-9+-]+)\}/g, (_s, sup: string) => toSuperscript(sup))
            .replace(/\^([0-9+-]+)/g, (_s, sup: string) => toSuperscript(sup))
            .replace(/_\{([0-9]+)\}/g, (_s, sub: string) => toSubscript(sub))
            .replace(/_([0-9]+)/g, (_s, sub: string) => toSubscript(sub))
            .replace(/<=>/g, " ⇌ ")
            .replace(/->/g, " → ");
          c = formatChemicalSubscripts(c);
          return c;
        }
      );

      return convertLatexCommandsToUnicode(inner).trim();
    }
  );

  // Also convert any residual unwrapped LaTeX commands outside $...$ (e.g. \alpha, \leq, \in, \mathbb{R}, \cos)
  const plainFormatted = convertLatexCommandsToUnicode(converted)
    .replace(/\btext\s*\{\s*([A-Za-z0-9/\s°-]+?)\s*\}/g, "$1")
    .replace(/\btext\s+(mol|atm|mL|L|g|kg|Pa|kJ|m\/s|s|K|M|N)\b/g, "$1")
    .replace(
      /\b([A-Za-z])_\{?(\d+)\}?\b/g,
      (_m, letter: string, digits: string) => `${letter}${toSubscript(digits)}`
    );

  return cleanupLeakedPlaceholders(
    restore(formatChemicalSubscripts(plainFormatted))
  );
}
