export class AiJsonParseError extends Error {
  statusCode: number;

  constructor(messageBn: string, statusCode = 502) {
    super(messageBn);
    this.name = "AiJsonParseError";
    this.statusCode = statusCode;
  }
}

// LaTeX commands starting with f, t, b, r, n that collide with JSON escapes (\f, \t, \b, \r, \n)
const LATEX_AMBIGUOUS_COMMAND_REGEX =
  /^(?:frac|forall|flat|theta|Theta|times|text|textbf|textit|textrm|mathrm|to|tan|tanh|tau|tilde|triangle|top|beta|binom|begin|bar|bmod|big|Big|bigg|Bigg|bot|bullet|right|Rightarrow|rightarrow|rho|rangle|rceil|rfloor|neq|ne|nabla|nu|not|notin|natural|neg)(?![A-Za-z])/;

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    const inner = fenceMatch[1].trim();
    if (inner.startsWith("{") || inner.startsWith("[")) {
      return inner;
    }
  }
  return trimmed;
}

function extractBalancedJson(raw: string): string | null {
  const startObj = raw.indexOf("{");
  const startArr = raw.indexOf("[");

  let start = -1;
  let openChar = "{";
  let closeChar = "}";

  if (startObj !== -1 && (startArr === -1 || startObj < startArr)) {
    start = startObj;
    openChar = "{";
    closeChar = "}";
  } else if (startArr !== -1) {
    start = startArr;
    openChar = "[";
    closeChar = "]";
  }

  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return raw.slice(start, i + 1);
      }
    }
  }

  return raw.slice(start);
}

function removeTrailingCommas(jsonText: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonText.length; i++) {
    const ch = jsonText[i];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ",") {
      let j = i + 1;
      while (j < jsonText.length && /\s/.test(jsonText[j])) j++;
      if (j < jsonText.length && (jsonText[j] === "}" || jsonText[j] === "]")) {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

export function repairJsonString(input: string): string {
  let out = "";
  let inString = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      inString = false;
      out += ch;
      i++;
      continue;
    }

    if (ch === "\\") {
      const next = i + 1 < input.length ? input[i + 1] : "";

      if (next === "\\" || next === '"' || next === "/") {
        out += "\\" + next;
        i += 2;
        continue;
      }

      if (
        next === "u" &&
        i + 5 < input.length &&
        /^[0-9a-fA-F]{4}$/.test(input.slice(i + 2, i + 6))
      ) {
        out += input.slice(i, i + 6);
        i += 6;
        continue;
      }

      if (
        next === "f" ||
        next === "t" ||
        next === "b" ||
        next === "r" ||
        next === "n"
      ) {
        const rest = input.slice(i + 1, i + 20);
        if (LATEX_AMBIGUOUS_COMMAND_REGEX.test(rest)) {
          out += "\\\\" + next;
          i += 2;
          continue;
        }
        out += "\\" + next;
        i += 2;
        continue;
      }

      if (next) {
        out += "\\\\" + next;
        i += 2;
        continue;
      }

      out += "\\\\";
      i++;
      continue;
    }

    const code = ch.charCodeAt(0);
    if (code < 0x20) {
      if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return removeTrailingCommas(out);
}

export function parseAiJson<T>(
  rawText: string,
  meta?: { model?: string; finishReason?: string | null }
): T {
  const unfenced = stripMarkdownFences(rawText);
  const extracted = extractBalancedJson(unfenced) ?? unfenced;
  const repaired = repairJsonString(extracted);

  let parseErrorMessage = "Unknown JSON.parse error";

  try {
    return JSON.parse(repaired) as T;
  } catch (err) {
    parseErrorMessage = err instanceof Error ? err.message : String(err);
  }

  try {
    return JSON.parse(extracted) as T;
  } catch {
    // Keep original parseErrorMessage
  }

  const head200 = rawText.slice(0, 200);
  const tail200 = rawText.length > 200 ? rawText.slice(-200) : "";

  console.error("[AI JSON Parse Error]", {
    model: meta?.model ?? "unknown",
    finish_reason: meta?.finishReason ?? "unknown",
    length: rawText.length,
    jsonError: parseErrorMessage,
    head200,
    tail200,
  });

  const baseMsg =
    "AI থেকে সঠিক JSON ফরম্যাটে উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।";
  const devDetail =
    process.env.NODE_ENV !== "production"
      ? ` [finish_reason: ${meta?.finishReason ?? "unknown"} | JSON error: ${parseErrorMessage}]`
      : "";

  throw new AiJsonParseError(`${baseMsg}${devDetail}`, 502);
}

export function unwrapJsonArray<T>(
  rawRes: unknown,
  keys: readonly string[] = ["questions", "items", "refined", "results"]
): T[] {
  if (Array.isArray(rawRes)) {
    return rawRes as T[];
  }
  if (rawRes && typeof rawRes === "object") {
    const obj = rawRes as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(obj[key])) {
        return obj[key] as T[];
      }
    }
    if ("prompt_data" in obj || "question_type" in obj) {
      return [rawRes as T];
    }
  }
  return [];
}
