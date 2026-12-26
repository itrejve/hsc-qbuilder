import type { GeneratedQuestionItem } from "./prompts";
import {
  detectForbiddenScripts,
  formatChemAndSubscripts,
  formatChemicalSubscripts,
  normalizeCodeForCompare,
  normalizeMathAndChem,
  normalizeQuestionContent,
  repairCodeStringLiterals,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
  toPlainReadableFormula,
  unescapeLiteralNewlines,
  validateKatexExpressions,
  type ForbiddenScriptResult,
} from "@/lib/content/normalize";

export {
  detectForbiddenScripts,
  formatChemAndSubscripts,
  formatChemAndSubscripts as formatChemicalFormulasAndPowers,
  formatChemicalSubscripts,
  normalizeCodeForCompare,
  normalizeMathAndChem,
  normalizeQuestionContent,
  repairCodeStringLiterals,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
  toPlainReadableFormula,
  toPlainReadableFormula as latexToReadableUnicode,
  unescapeLiteralNewlines,
  validateKatexExpressions,
  type ForbiddenScriptResult,
};

function sanitizeUnknown(
  value: unknown,
  applyMathNorm: boolean,
  isCodeField: boolean = false
): unknown {
  if (typeof value === "string") {
    if (isCodeField) {
      return repairCodeStringLiterals(sanitizeText(value));
    }
    return applyMathNorm
      ? normalizeQuestionContent(value)
      : unescapeLiteralNewlines(sanitizeText(value));
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeUnknown(entry, applyMathNorm, false));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const isCode = k === "code";
      const skipMath = isCode || k === "smiles" || k === "ce";
      out[k] = sanitizeUnknown(v, applyMathNorm && !skipMath, isCode);
    }
    return out;
  }
  return value;
}

function collectStrings(value: unknown, acc: string[], skipRawCode = false): void {
  if (typeof value === "string") {
    acc.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, acc, skipRawCode);
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (skipRawCode && (k === "code" || k === "smiles" || k === "ce")) {
        continue;
      }
      collectStrings(v, acc, skipRawCode);
    }
  }
}

export function sanitizeQuestionItem(
  item: GeneratedQuestionItem
): GeneratedQuestionItem {
  return {
    ...item,
    stimulus_text:
      item.stimulus_text !== null
        ? normalizeQuestionContent(item.stimulus_text)
        : null,
    stimulus_meta: item.stimulus_meta
      ? (sanitizeUnknown(item.stimulus_meta, false) as Record<string, unknown>)
      : undefined,
    prompt_data: sanitizeUnknown(
      item.prompt_data,
      true
    ) as GeneratedQuestionItem["prompt_data"],
    answer_data: sanitizeUnknown(
      item.answer_data,
      true
    ) as GeneratedQuestionItem["answer_data"],
    verification_notes:
      item.verification_notes !== null
        ? sanitizeText(item.verification_notes)
        : null,
  };
}

export function detectForbiddenInQuestionItem(
  item: GeneratedQuestionItem
): ForbiddenScriptResult {
  const allStrings: string[] = [];
  if (item.stimulus_text) allStrings.push(item.stimulus_text);
  if (item.stimulus_meta) collectStrings(item.stimulus_meta, allStrings, false);
  collectStrings(item.prompt_data, allStrings, false);
  collectStrings(item.answer_data, allStrings, false);
  return detectForbiddenScripts(allStrings.join("\n"));
}

export function validateKatexInQuestionItem(item: GeneratedQuestionItem): {
  valid: boolean;
  errors: string[];
} {
  const allStrings: string[] = [];
  if (item.stimulus_text) allStrings.push(item.stimulus_text);
  collectStrings(item.prompt_data, allStrings, true);
  collectStrings(item.answer_data, allStrings, true);
  return validateKatexExpressions(allStrings.join("\n"));
}
