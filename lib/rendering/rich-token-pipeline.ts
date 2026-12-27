import { toPlainReadableFormula } from "@/lib/content/normalize";

export type RichTokenKind =
  | "bengali"
  | "unicode"
  | "sub"
  | "sup"
  | "italic"
  | "fraction"
  | "code";

export interface RichToken {
  kind: RichTokenKind;
  text: string;
  num?: string;
  den?: string;
  lang?: string;
}

const FENCED_OR_INLINE_CODE_REGEX =
  /(```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```|`[^`\n]+`)/g;

const BENGALI_CHAR_REGEX = /([\u0980-\u09FF\u0964\u0965]+)/g;

const SCIENTIFIC_BINOMIAL_REGEX =
  /\b((?:Homo|Mangifera|Oryza|Escherichia|Plasmodium|Hydra|Poecilia|Labeo|Tenualosa|Panthera|Artocarpus|Nymphaea|Hibiscus|Solanum|Pisum|Drosophila|Bacillus|Vibrio|Staphylococcus|Saccharomyces|Amoeba|Paramecium|Euglena|Spirogyra|Pteris|Cycas|Pinus)\s+[a-z]{3,})\b/g;

/**
 * Normalizes composite chemical/physics/math syntax OUTSIDE code blocks:
 * - `H2C2O4.2H2O` -> `H2C2O4·2H2O`
 * - `->` -> `→`, `=>` -> `⇒`, `<=` -> `≤`, `>=` -> `≥`, `!=` -> `≠`, `<=>` -> `⇌`
 * - Raw `\text{...}`, `\mathrm{...}`, `text{mol}`, `text mol` -> clean unit text
 */
export function cleanCompositeSyntaxOutsideCode(raw: string): string {
  if (!raw) return "";
  return toPlainReadableFormula(raw)
    .replace(/\\(?:text|mathrm|ce)\{([^{}]+)\}/g, "$1")
    .replace(/\btext\s*\{\s*([A-Za-z0-9/\s°-]+?)\s*\}/g, "$1")
    .replace(/\btext\s+(mol|atm|mL|L|g|kg|Pa|kJ|m\/s|s|K|M|N)\b/g, "$1")
    .replace(/([A-Za-z0-9₀-₉])\.(\d+[A-Z])/g, "$1·$2")
    .replace(/<=>/g, "⇌")
    .replace(/->/g, "→")
    .replace(/=>/g, "⇒")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/!=/g, "≠");
}

const UNICODE_SUB_TO_ASCII: Readonly<Record<string, string>> = {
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
  "₊": "+",
  "₋": "-",
  "₌": "=",
  "₍": "(",
  "₎": ")",
  "ᵢ": "i",
  "ₐ": "a",
  "ₓ": "x",
};

const UNICODE_SUP_TO_ASCII: Readonly<Record<string, string>> = {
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
  "⁼": "=",
  "⁽": "(",
  "⁾": ")",
  "ⁿ": "n",
  "ⁱ": "i",
};

function tokenizeNonBengaliSegment(
  segment: string,
  italicizeRoman: boolean
): RichToken[] {
  const tokens: RichToken[] = [];
  if (!segment) return tokens;

  const prepped = segment
    .replace(/\bE°cell\b/g, "E°_{cell}")
    .replace(/\bE_cell\b/g, "E_{cell}")
    .replace(/\bKsp\b/g, "K_{sp}")
    .replace(/\bpKa\b/g, "pK_{a}")
    .replace(/\bKa\b/g, "K_{a}")
    .replace(/\b(mol|kg|dm|cm|atm|Pa|K|L|s|m)-([1-4])\b/g, "$1^{-$2}")
    .replace(
      /\b(Zn|Cu|Mg|Ni|Fe|Ca|Al|Ba|Pb|Hg|Cr|Mn|Ag|Na|K|H|Cl|Br|OH|NO3|SO4)([23]?\+|[23]?-)(?=[\s/,|)]|$)/g,
      "$1^{$2}"
    )
    .replace(/([A-Z][a-z]?)([2-9])(?=[A-Z·\s,)/+^-]|$)/g, "$1_{$2}");

  // Match stacked fractions, explicit _{sub}, ^{sup}, Unicode sub/sup, Roman numerals, or scientific binomials
  const masterRegex =
    /\$?\s*\\frac\{([^{}]+)\}\{([^{}]+)\}\s*\$?|(?<![A-Za-z0-9:/])(M|RT|PV|nRT|d|1|3|2|5)\/(RT|M|nT|dx|dt|2|3|4|6)(?![A-Za-z0-9/])|_\{([^}]+)\}|\^\{([^}]+)\}|([₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ᵢₐₓ]+)|([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+)|(\b(?:iii|ii|i)\.?)(?=\s|$|[),।])|((?:Homo|Mangifera|Oryza|Escherichia|Plasmodium|Hydra|Poecilia|Labeo|Tenualosa|Panthera|Artocarpus|Nymphaea|Hibiscus|Solanum|Pisum|Drosophila|Bacillus|Vibrio|Staphylococcus|Saccharomyces|Amoeba|Paramecium|Euglena|Spirogyra|Pteris|Cycas|Pinus)\s+[a-z]{3,})/g;

  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = masterRegex.exec(prepped)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: "unicode", text: prepped.slice(last, m.index) });
    }
    if ((m[1] && m[2]) || (m[3] && m[4])) {
      const num = (m[1] ?? m[3] ?? "").trim();
      const den = (m[2] ?? m[4] ?? "").trim();
      tokens.push({ kind: "fraction", text: `${num}/${den}`, num, den });
    } else if (m[5]) {
      tokens.push({ kind: "sub", text: m[5] });
    } else if (m[6]) {
      tokens.push({ kind: "sup", text: m[6] });
    } else if (m[7]) {
      const ascii = m[7]
        .split("")
        .map((c) => UNICODE_SUB_TO_ASCII[c] ?? c)
        .join("");
      tokens.push({ kind: "sub", text: ascii });
    } else if (m[8]) {
      const ascii = m[8]
        .split("")
        .map((c) => UNICODE_SUP_TO_ASCII[c] ?? c)
        .join("");
      tokens.push({ kind: "sup", text: ascii });
    } else if (m[9]) {
      tokens.push({
        kind: italicizeRoman ? "italic" : "unicode",
        text: m[9],
      });
    } else if (m[10]) {
      tokens.push({ kind: "italic", text: m[10] });
    }
    last = m.index + m[0].length;
  }

  if (last < prepped.length) {
    tokens.push({ kind: "unicode", text: prepped.slice(last) });
  }

  void SCIENTIFIC_BINOMIAL_REGEX;
  return tokens;
}

/**
 * Universal pre-Bijoy semantic tokenizer shared across all 7 HSC subjects:
 * 1. Isolates fenced & inline ICT code blocks FIRST (untouched: `->`, `<=`, `!=`, `_`, `|`, `||`).
 * 2. Bypasses Bengali/Bijoy routing completely when `isEnglish === true`.
 * 3. Strictly routes ONLY pure Bengali script (`U+0980–U+09FF`, `।`, `॥`) to `kind: "bengali"`.
 *    Every English formula, unit, Greek letter, operator (`|`, `||`, `→`, `⇌`, `°`, `·`, `—`),
 *    Roman numeral (`i.`, `ii.`, `iii.`), and scientific name stays outside `bengali`!
 */
export function tokenizeRichContent(
  raw: string,
  options?: { isEnglish?: boolean; italicizeRoman?: boolean }
): RichToken[] {
  if (!raw) return [];
  const isEnglish = Boolean(options?.isEnglish);
  const italicizeRoman = options?.italicizeRoman ?? true;
  const out: RichToken[] = [];

  let last = 0;
  let match: RegExpExecArray | null;
  FENCED_OR_INLINE_CODE_REGEX.lastIndex = 0;

  while ((match = FENCED_OR_INLINE_CODE_REGEX.exec(raw)) !== null) {
    if (match.index > last) {
      out.push(
        ...tokenizePlainChunk(
          raw.slice(last, match.index),
          isEnglish,
          italicizeRoman
        )
      );
    }

    const full = match[0];
    if (full.startsWith("```")) {
      out.push({
        kind: "code",
        lang: (match[2] || "code").trim(),
        text: (match[3] ?? "").replace(/\r?\n$/, ""),
      });
    } else {
      out.push({
        kind: "code",
        text: full.slice(1, -1),
      });
    }

    last = match.index + full.length;
  }

  if (last < raw.length) {
    out.push(
      ...tokenizePlainChunk(raw.slice(last), isEnglish, italicizeRoman)
    );
  }

  return out;
}

function tokenizePlainChunk(
  chunk: string,
  isEnglish: boolean,
  italicizeRoman: boolean
): RichToken[] {
  const cleaned = cleanCompositeSyntaxOutsideCode(chunk);
  if (isEnglish) {
    return tokenizeNonBengaliSegment(cleaned, italicizeRoman);
  }

  const out: RichToken[] = [];
  const parts = cleaned.split(BENGALI_CHAR_REGEX);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    if (i % 2 === 1) {
      out.push({ kind: "bengali", text: p });
    } else {
      out.push(...tokenizeNonBengaliSegment(p, italicizeRoman));
    }
  }
  return out;
}

/**
 * Removes verbatim repetition when the last sentence of `stimulusText` is identical
 * to `questionText` (e.g. `"দ্রবণটির মোলারিটি কত?"` repeated in both stem and prompt).
 */
export function deduplicateStimulusAndQuestion(
  stimulusText?: string | null,
  questionText?: string | null
): { stimulus: string; question: string } {
  const stim = (stimulusText ?? "").trim();
  const q = (questionText ?? "").trim();
  if (!stim || !q) return { stimulus: stim, question: q };

  const norm = (s: string) =>
    s
      .replace(/[\s।?!.,:;'"‘’“”()\-—]+/g, " ")
      .trim()
      .toLowerCase();

  const normQ = norm(q);
  if (normQ.length < 8) return { stimulus: stim, question: q };

  // If stimulus itself ends with the exact question sentence, trim it from stimulus
  const sentences = stim.split(/(?<=[।?!\n])\s+/);
  if (sentences.length >= 2) {
    const lastSent = sentences[sentences.length - 1];
    if (norm(lastSent) === normQ) {
      return {
        stimulus: sentences.slice(0, -1).join(" ").trim(),
        question: q,
      };
    }
  } else if (norm(stim) === normQ) {
    return { stimulus: "", question: q };
  }

  return { stimulus: stim, question: q };
}

/**
 * Canonicalizes an MCQ option string so equivalent options are reliably detected:
 * - Numeric equivalence: `0.5` === `0.50`, `2.00 M` === `2 M`
 * - Whitespace/case/Unicode-subscript normalization
 * - Reversed condensed organic formula equivalence: `CH3COCH2CH3` === `CH3CH2COCH3`
 */
function canonicalizeMcqOption(raw: string): string {
  const plain = toPlainReadableFormula(raw)
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => UNICODE_SUB_TO_ASCII[ch] ?? ch)
    .replace(/\s+/g, " ")
    .trim();

  // Numeric canonicalization (e.g. "0.50" -> "0.5", "0.50 M" -> "0.5 m")
  const numUnitMatch = plain.match(/^([+-]?\d+(?:\.\d+)?)\s*(.*)$/);
  if (numUnitMatch && numUnitMatch[1]) {
    const numVal = Number(numUnitMatch[1]);
    if (Number.isFinite(numVal)) {
      const unit = numUnitMatch[2].trim().toLowerCase().replace(/\s+/g, "");
      return `num:${numVal}|${unit}`;
    }
  }

  // Condensed organic formula equivalence (handles left-to-right vs right-to-left writing)
  const compact = plain.replace(/[\s-]/g, "");
  if (/^(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+$/.test(compact) && compact.length >= 4) {
    // Tokenize common condensed organic groups to compare forward vs reversed chain
    const groupRegex = /CH3|CH2|CH|COOH|CHO|CO|OH|NH2|NO2|CN|Cl|Br|C|O|H|N/g;
    const groups = compact.match(groupRegex);
    if (groups && groups.join("") === compact && groups.length >= 2) {
      const fwd = groups.join("-");
      const rev = [...groups].reverse().join("-");
      return `org:${fwd < rev ? fwd : rev}`;
    }
  }

  return `txt:${plain.toLowerCase().replace(/\s+/g, " ")}`;
}

/**
 * Detects duplicate or chemically/numerically equivalent MCQ options among (ক)-(ঘ).
 * Example catches: `0.5` vs `0.50`, `CH3COCH2CH3` vs `CH3CH2COCH3`, duplicate text.
 */
export function detectDuplicateMcqOptions(
  options: Array<{ key: string; text: string }>
): { hasDuplicates: boolean; duplicatePairs: Array<[string, string]> } {
  const seen = new Map<string, string>();
  const duplicatePairs: Array<[string, string]> = [];

  for (const opt of options) {
    const canon = canonicalizeMcqOption(opt.text ?? "");
    const existingKey = seen.get(canon);
    if (existingKey) {
      duplicatePairs.push([existingKey, opt.key]);
    } else {
      seen.set(canon, opt.key);
    }
  }

  return {
    hasDuplicates: duplicatePairs.length > 0,
    duplicatePairs,
  };
}
