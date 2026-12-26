import {
  segmentMixedTextForBijoy,
  type MixedBijoyRun,
  type SegmentMixedOptions,
} from "./mixed-bijoy-segmenter";

export type FontClassification =
  | "bijoy_ansi"
  | "unicode_bengali"
  | "unsupported_ansi"
  | "neutral";

const BIJOY_FONT_REGEX =
  /\b(?:sutonnymj|sutonny\s*mj|bijoy|mj\s*bangla|sutonnybangla)\b/i;

const UNICODE_BENGALI_FONT_REGEX =
  /\b(?:kalpurush|nikosh|solaimanlipi|sutonnyomj|hind\s*siliguri|noto\s*sans\s*bengali|noto\s*serif\s*bengali|vrinda|nirmala\s*ui|shonar\s*bangla|siyam\s*rupali|anek\s*bangla|tiro\s*bangla)\b/i;

const UNSUPPORTED_ANSI_FONT_REGEX =
  /\b(?:boishakhi|proshika|tonnybangla|tonny\s*bangla|lekhoni|sutonnyclassic|sutonny\s*classic|adorsholipi|moina|rupali\s*ansi)\b/i;

export function classifyFontFamily(fontFamily?: string | null): FontClassification {
  if (!fontFamily) return "neutral";
  const clean = fontFamily.replace(/['"]/g, "").trim();
  if (!clean) return "neutral";
  if (BIJOY_FONT_REGEX.test(clean)) return "bijoy_ansi";
  if (UNICODE_BENGALI_FONT_REGEX.test(clean)) return "unicode_bengali";
  if (UNSUPPORTED_ANSI_FONT_REGEX.test(clean)) return "unsupported_ansi";
  return "neutral";
}

export interface RichPasteSpan {
  text: string;
  fontFamily: string;
  classification: FontClassification;
  bold?: boolean;
  italic?: boolean;
}

export interface RichClipboardParseResult {
  plainText: string;
  spans: RichPasteSpan[];
  detectedBijoySpans: number;
  unsupportedFonts: string[];
  strippedArtifacts: boolean;
  removedUiChrome: boolean;
  removedSensitiveData: boolean;
}

export interface StripArtifactsResult {
  text: string;
  stripped: boolean;
  removedUiChrome: boolean;
  removedSensitiveData: boolean;
}

const DRAGGABLE_BLOCK_REGEX =
  /To pick up a draggable item,\s*press the space bar\.[\s\S]*?or press escape to cancel\./gi;

const INLINE_SENSITIVE_PATTERNS: ReadonlyArray<RegExp> = [
  /\$RC\s*\(\s*["']B:[^"']*["']\s*,\s*["']S:[^"']*["']\s*\);?/g,
];

const STANDALONE_UI_LINE_PATTERNS: ReadonlyArray<RegExp> = [
  /^Think$/i,
  /^Thought for\s+.+$/i,
  /^Continued from your past chat$/i,
  /^Copy code$/i,
  /^ChatGPT said:?$/i,
  /^You said:?$/i,
];

const UI_CHROME_LINE_PATTERNS: ReadonlyArray<RegExp> = [
  /To pick up a draggable item,\s*press the space bar/i,
  /or press escape to cancel\./i,
];

const SENSITIVE_LINE_PATTERNS: ReadonlyArray<RegExp> = [
  /window\.__reactRouterContext/i,
  /streamController\.enqueue/i,
  /"accessToken"\s*:/i,
  /"statsigPayload"\s*:/i,
  /"refreshToken"\s*:/i,
  /__NEXT_DATA__/i,
  /\$RC\s*\(\s*["']B:[^"']*["']\s*,\s*["']S:[^"']*["']\s*\)/,
  /\$RV\s*=\s*function\b/,
  /\brequestAnimationFrame\s*\(/,
];

/**
 * Strips hidden webpage hydration scripts, auth JSON payloads, AI chat UI chrome
 * lines, and screen-reader drag-and-drop instructions from pasted/typed text
 * without ever logging their contents or persisting them to storage.
 */
export function stripWebPasteArtifacts(input: string): StripArtifactsResult {
  if (!input) {
    return {
      text: "",
      stripped: false,
      removedUiChrome: false,
      removedSensitiveData: false,
    };
  }

  let removedUiChrome = false;
  let removedSensitiveData = false;
  let working = input.replace(/\r\n/g, "\n");

  // 1. Strip multi-line screen-reader draggable block first (UI chrome)
  const withoutDraggable = working.replace(DRAGGABLE_BLOCK_REGEX, "");
  if (withoutDraggable !== working) {
    removedUiChrome = true;
    working = withoutDraggable;
  }

  // 2. Strip inline hydration markers (e.g. $RC("B:0","S:0")) (sensitive/script)
  for (const re of INLINE_SENSITIVE_PATTERNS) {
    const next = working.replace(re, "");
    if (next !== working) {
      removedSensitiveData = true;
      working = next;
    }
  }

  // 3. Filter standalone AI/web UI chrome lines and sensitive script/hydration lines
  const keptLines: string[] = [];
  for (const line of working.split("\n")) {
    const trimmed = line.trim();
    if (
      trimmed &&
      STANDALONE_UI_LINE_PATTERNS.some((re) => re.test(trimmed))
    ) {
      removedUiChrome = true;
      continue;
    }
    if (UI_CHROME_LINE_PATTERNS.some((re) => re.test(line))) {
      removedUiChrome = true;
      continue;
    }
    if (SENSITIVE_LINE_PATTERNS.some((re) => re.test(line))) {
      removedSensitiveData = true;
      continue;
    }
    keptLines.push(line);
  }

  const stripped = removedUiChrome || removedSensitiveData;
  return {
    text: keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    stripped,
    removedUiChrome,
    removedSensitiveData,
  };
}

/**
 * Checks whether raw clipboard HTML explicitly mentions SutonnyMJ/Bijoy or a legacy ANSI font.
 * If false, callers should prefer `text/plain` so hidden webpage scripts/UI chrome never leak.
 */
export function htmlHasExplicitAnsiOrBijoyFont(html: string): boolean {
  if (!html) return false;
  return (
    BIJOY_FONT_REGEX.test(html) || UNSUPPORTED_ANSI_FONT_REGEX.test(html)
  );
}

const REMOVE_SELECTORS = [
  "script",
  "style",
  "noscript",
  "template",
  "head",
  "title",
  "meta",
  "link",
  "svg",
  "iframe",
  "object",
  "embed",
  "canvas",
  "[hidden]",
  '[aria-hidden="true"]',
  ".sr-only",
  ".screen-reader-only",
].join(", ");

function isHiddenInlineStyle(styleAttr: string): boolean {
  const s = styleAttr.toLowerCase();
  return (
    /display\s*:\s*none/.test(s) ||
    /visibility\s*:\s*hidden/.test(s) ||
    /opacity\s*:\s*0(?:\.0+)?(?:\s|;|$)/.test(s)
  );
}

/**
 * Pure-string HTML sanitizer fallback (used in Node/SSR unit tests when DOMParser is absent).
 */
function sanitizeHtmlWithoutDom(html: string): {
  cleanedText: string;
  stripped: boolean;
  removedUiChrome: boolean;
  removedSensitiveData: boolean;
} {
  let s = html;
  let removedSensitiveData = false;
  let removedUiChrome = false;

  // Remove dangerous/non-content tags and their entire bodies
  const withoutScripts = s.replace(
    /<(script|style|noscript|template|head|title|svg|iframe|object|embed|canvas)\b[^>]*>[\s\S]*?<\/\1>/gi,
    (m) => {
      if (/^<script\b/i.test(m)) removedSensitiveData = true;
      return "";
    }
  );
  s = withoutScripts;
  // Remove self-closing meta/link
  s = s.replace(/<(?:meta|link)\b[^>]*\/?>/gi, "");
  // Remove hidden / aria-hidden / display:none / visibility:hidden / opacity:0 / sr-only elements
  const withoutHidden = s.replace(
    /<([a-z0-9]+)\b[^>]*(?:\bhidden\b|aria-hidden\s*=\s*["']true["']|class\s*=\s*["'][^"']*(?:sr-only|screen-reader-only)[^"']*["']|style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s|;|["']))[^"']*["'])[^>]*>[\s\S]*?<\/\1>/gi,
    () => {
      removedUiChrome = true;
      return "";
    }
  );
  s = withoutHidden;

  // Convert block breaks to newlines and strip remaining tags
  s = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&");

  const artifactCheck = stripWebPasteArtifacts(s);
  removedUiChrome = removedUiChrome || artifactCheck.removedUiChrome;
  removedSensitiveData = removedSensitiveData || artifactCheck.removedSensitiveData;
  return {
    cleanedText: artifactCheck.text,
    stripped: removedUiChrome || removedSensitiveData,
    removedUiChrome,
    removedSensitiveData,
  };
}

/**
 * Safely parses `clipboardData.getData('text/html')` using DOMParser (ZERO script
 * execution and ZERO `dangerouslySetInnerHTML`), removing all `<script>`, `<style>`,
 * hidden, `aria-hidden="true"`, and `sr-only` nodes BEFORE reading any text.
 */
export function parseRichClipboardHtml(html: string): RichClipboardParseResult {
  if (!html) {
    return {
      plainText: "",
      spans: [],
      detectedBijoySpans: 0,
      unsupportedFonts: [],
      strippedArtifacts: false,
      removedUiChrome: false,
      removedSensitiveData: false,
    };
  }

  if (typeof DOMParser === "undefined") {
    const { cleanedText, stripped, removedUiChrome, removedSensitiveData } =
      sanitizeHtmlWithoutDom(html);
    return {
      plainText: cleanedText,
      spans: cleanedText
        ? [{ text: cleanedText, fontFamily: "", classification: "neutral" }]
        : [],
      detectedBijoySpans: 0,
      unsupportedFonts: [],
      strippedArtifacts: stripped,
      removedUiChrome,
      removedSensitiveData,
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  let removedUiChrome = false;
  let removedSensitiveData = false;

  // 1. Remove all non-content, script, hidden, aria-hidden, and sr-only elements upfront
  const toRemove = doc.querySelectorAll(REMOVE_SELECTORS);
  if (toRemove.length > 0) {
    toRemove.forEach((el) => {
      if (el.tagName.toUpperCase() === "SCRIPT") {
        removedSensitiveData = true;
      } else if (
        el.hasAttribute("hidden") ||
        el.getAttribute("aria-hidden") === "true" ||
        el.classList.contains("sr-only") ||
        el.classList.contains("screen-reader-only")
      ) {
        removedUiChrome = true;
      }
      el.remove();
    });
  }

  // 2. Remove any remaining element with inline display:none / visibility:hidden / opacity:0
  const styledEls = doc.querySelectorAll("[style]");
  styledEls.forEach((el) => {
    const styleAttr = el.getAttribute("style") ?? "";
    if (isHiddenInlineStyle(styleAttr)) {
      removedUiChrome = true;
      el.remove();
    }
  });

  const spans: RichPasteSpan[] = [];
  const unsupportedSet = new Set<string>();
  let detectedBijoySpans = 0;

  const BLOCK_TAGS = new Set([
    "P",
    "DIV",
    "LI",
    "TR",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
  ]);

  function walk(
    node: Node,
    inheritedFont: string,
    bold: boolean,
    italic: boolean
  ) {
    if (node.nodeType === Node.TEXT_NODE) {
      const rawText = node.textContent ?? "";
      if (!rawText) return;
      const cleaned = stripWebPasteArtifacts(rawText);
      if (cleaned.removedUiChrome) removedUiChrome = true;
      if (cleaned.removedSensitiveData) removedSensitiveData = true;
      const text = cleaned.stripped ? cleaned.text : rawText;
      if (!text) return;

      const classification = classifyFontFamily(inheritedFont);
      if (classification === "bijoy_ansi") detectedBijoySpans++;
      if (classification === "unsupported_ansi" && inheritedFont) {
        unsupportedSet.add(inheritedFont);
      }
      spans.push({
        text,
        fontFamily: inheritedFont,
        classification,
        bold,
        italic,
      });
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === "BR") {
      spans.push({
        text: "\n",
        fontFamily: inheritedFont,
        classification: "neutral",
      });
      return;
    }

    const styleFont = el.style?.fontFamily?.trim() || el.getAttribute("face") || "";
    const nextFont = styleFont || inheritedFont;
    const nextBold =
      bold ||
      tag === "B" ||
      tag === "STRONG" ||
      el.style?.fontWeight === "bold" ||
      Number(el.style?.fontWeight) >= 600;
    const nextItalic =
      italic || tag === "I" || tag === "EM" || el.style?.fontStyle === "italic";

    for (const child of Array.from(el.childNodes)) {
      walk(child, nextFont, nextBold, nextItalic);
    }

    if (BLOCK_TAGS.has(tag) && spans.length > 0 && !spans[spans.length - 1].text.endsWith("\n")) {
      spans.push({
        text: "\n",
        fontFamily: inheritedFont,
        classification: "neutral",
      });
    }
  }

  walk(doc.body, "", false, false);

  const plainText = spans
    .map((s) => s.text)
    .join("")
    .replace(/\n+$/, "");

  return {
    plainText,
    spans,
    detectedBijoySpans,
    unsupportedFonts: Array.from(unsupportedSet),
    strippedArtifacts: removedUiChrome || removedSensitiveData,
    removedUiChrome,
    removedSensitiveData,
  };
}

/**
 * Converts parsed rich clipboard spans into `MixedBijoyRun[]`:
 * - `bijoy_ansi` spans -> kept untouched with `alreadyBijoy: true` (prevents double-conversion!)
 * - `unsupported_ansi` spans -> kept untouched as `latin` (no guessing!)
 * - Everything else -> passed through `segmentMixedTextForBijoy`
 */
export function convertRichSpansToBijoyRuns(
  spans: readonly RichPasteSpan[],
  options: SegmentMixedOptions = {}
): MixedBijoyRun[] {
  const out: MixedBijoyRun[] = [];

  for (const sp of spans) {
    if (!sp.text) continue;

    if (sp.classification === "bijoy_ansi") {
      const lines = sp.text.replace(/\r\n/g, "\n").split("\n");
      lines.forEach((line, idx) => {
        if (idx > 0) out.push({ kind: "newline", text: "\n" });
        if (line) {
          out.push({
            kind: "bijoy",
            text: line,
            bold: sp.bold,
            italic: sp.italic,
            alreadyBijoy: true,
          });
        }
      });
      continue;
    }

    if (sp.classification === "unsupported_ansi") {
      out.push({
        kind: "latin",
        text: sp.text,
        bold: sp.bold,
        italic: sp.italic,
      });
      continue;
    }

    const segmented = segmentMixedTextForBijoy(sp.text, options);
    for (const r of segmented) {
      out.push({
        ...r,
        bold: r.bold || sp.bold,
        italic: r.italic || sp.italic,
      });
    }
  }

  return out;
}
