import {
  AiJsonParseError,
  parseAiJson,
  repairJsonString,
  unwrapJsonArray,
} from "./json-repair";

export { parseAiJson, parseAiJson as parseAiJsonSafely, repairJsonString, unwrapJsonArray };

export class AiClientError extends Error {
  statusCode: number;

  constructor(messageBn: string, statusCode = 500) {
    super(messageBn);
    this.name = "AiClientError";
    this.statusCode = statusCode;
  }
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiCompletionOptions {
  modelTier: "cheap" | "verify";
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  expectJson?: boolean;
  /** Overall request deadline timestamp (Date.now() + budgetMs) to prevent hanging */
  deadlineMs?: number;
  /** Optional override for unit testing retry delays without waiting real seconds */
  retryDelaysMs?: readonly number[];
}

interface AiCompletionResult {
  content: string;
  finishReason: string | null;
  model: string;
}

interface AiEnvConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  modelCheap: string;
  modelVerify: string;
  modelFallback: string;
  fallbackBaseUrl: string;
  fallbackApiKey: string;
}

interface AiTargetEndpoint {
  endpoint: string;
  apiKey: string;
  model: string;
}

const RETRY_DELAYS_MS = [2000] as const;
const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const FALLBACK_TRIGGER_STATUSES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_FETCH_TIMEOUT_MS = 35000;
const MAX_FETCH_TIMEOUT_MS = 45000;
const MAX_RETRY_AFTER_MS = 6000;
const MAX_TOTAL_WAIT_MS = 10000;
const MAX_PROVIDER_ERROR_CHARS = 400;
const DEFAULT_MAX_TOKENS = 8192;
const MAX_JSON_PARSE_RETRIES = 1;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function addJitter(baseMs: number): number {
  if (baseMs <= 0) return 0;
  // Add modest +/-15% jitter so concurrent requests don't collide
  const factor = 0.85 + Math.random() * 0.3;
  return Math.max(1, Math.round(baseMs * factor));
}

function getAiEnvConfig(): AiEnvConfig {
  if (typeof window !== "undefined") {
    throw new AiClientError("AI ক্লায়েন্ট শুধু সার্ভারে ব্যবহার করা যাবে।", 500);
  }

  const provider = (process.env.AI_PROVIDER ?? "openai-compatible").trim();
  const rawBaseUrl = (process.env.AI_BASE_URL ?? "").trim();
  const apiKey = (process.env.AI_API_KEY ?? "").trim();
  const modelCheap = (process.env.AI_MODEL_CHEAP ?? "").trim();
  const modelVerify = (process.env.AI_MODEL_VERIFY ?? "").trim() || modelCheap;
  const modelFallback = (process.env.AI_MODEL_FALLBACK ?? "").trim();
  const rawFallbackBaseUrl = (process.env.AI_FALLBACK_BASE_URL ?? "").trim();
  const fallbackApiKey =
    (process.env.AI_FALLBACK_API_KEY ?? "").trim() || apiKey;

  if (!rawBaseUrl || !apiKey || !modelCheap) {
    throw new AiClientError(
      "AI সার্ভিস কনফিগারেশন সম্পূর্ণ নয়। অনুগ্রহ করে সার্ভারের AI_BASE_URL, AI_API_KEY ও AI_MODEL_CHEAP যাচাই করুন।",
      503
    );
  }

  const baseUrl = rawBaseUrl.replace(/\/+$/, "");
  const fallbackBaseUrl = rawFallbackBaseUrl
    ? rawFallbackBaseUrl.replace(/\/+$/, "")
    : baseUrl;

  return {
    provider,
    baseUrl,
    apiKey,
    modelCheap,
    modelVerify,
    modelFallback,
    fallbackBaseUrl,
    fallbackApiKey,
  };
}

function resolveFallbackTarget(
  config: AiEnvConfig,
  primaryModel: string
): AiTargetEndpoint | null {
  if (config.modelFallback && config.modelFallback !== primaryModel) {
    return {
      endpoint: `${config.fallbackBaseUrl}/chat/completions`,
      apiKey: config.fallbackApiKey,
      model: config.modelFallback,
    };
  }
  if (config.fallbackBaseUrl !== config.baseUrl) {
    return {
      endpoint: `${config.fallbackBaseUrl}/chat/completions`,
      apiKey: config.fallbackApiKey,
      model: config.modelFallback || primaryModel,
    };
  }
  if (config.modelVerify && config.modelVerify !== primaryModel) {
    return {
      endpoint: `${config.baseUrl}/chat/completions`,
      apiKey: config.apiKey,
      model: config.modelVerify,
    };
  }
  return null;
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.round(seconds * 1000), MAX_RETRY_AFTER_MS);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) return Math.min(delta, MAX_RETRY_AFTER_MS);
  }

  return null;
}

function extractShortProviderError(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "খালি এরর রেসপন্স";

  try {
    const parsed = JSON.parse(trimmed) as {
      error?:
        | { message?: string; status?: string; code?: string | number }
        | string;
      message?: string;
    };

    if (typeof parsed.error === "string" && parsed.error.trim()) {
      return parsed.error.trim().slice(0, MAX_PROVIDER_ERROR_CHARS);
    }
    if (parsed.error && typeof parsed.error === "object") {
      const msg = parsed.error.message?.trim();
      const code = parsed.error.code ?? parsed.error.status;
      if (msg) {
        const combined = code ? `${code}: ${msg}` : msg;
        return combined.slice(0, MAX_PROVIDER_ERROR_CHARS);
      }
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message.trim().slice(0, MAX_PROVIDER_ERROR_CHARS);
    }
  } catch {
    // Plain text response
  }

  return trimmed.replace(/\s+/g, " ").slice(0, MAX_PROVIDER_ERROR_CHARS);
}

function formatClientErrorMessage(
  baseMessageBn: string,
  status: number,
  model: string,
  providerReason: string
): string {
  if (process.env.NODE_ENV !== "production") {
    return `${baseMessageBn} [HTTP ${status} | model: ${model} | ${providerReason}]`;
  }
  return baseMessageBn;
}

async function fetchOnce(
  endpoint: string,
  apiKey: string,
  body: Record<string, unknown>,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

function getRemainingBudgetMs(deadlineMs?: number): number {
  if (!deadlineMs) return Infinity;
  return deadlineMs - Date.now();
}

function assertWithinDeadline(deadlineMs?: number): void {
  if (deadlineMs && Date.now() >= deadlineMs - 1000) {
    throw new AiClientError(
      "প্রশ্নপত্র তৈরির নির্ধারিত সময় (১৮০ সেকেন্ড) শেষ হয়ে গেছে। অনুগ্রহ করে প্রশ্ন সংখ্যা কমিয়ে বা কিছুক্ষণ পর আবার চেষ্টা করুন।",
      504
    );
  }
}

async function postWithRetries(
  endpoint: string,
  apiKey: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  model: string,
  retryDelaysMs: readonly number[] = RETRY_DELAYS_MS,
  deadlineMs?: number
): Promise<Response> {
  const totalAttempts = retryDelaysMs.length + 1;
  let elapsedWaitMs = 0;

  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    assertWithinDeadline(deadlineMs);
    const hasRetryLeft = attempt < retryDelaysMs.length;
    const effectiveTimeout = Math.max(
      3000,
      Math.min(
        timeoutMs,
        MAX_FETCH_TIMEOUT_MS,
        getRemainingBudgetMs(deadlineMs) - 500
      )
    );

    const callStart = Date.now();
    try {
      const response = await fetchOnce(endpoint, apiKey, body, effectiveTimeout);
      const elapsedMs = Date.now() - callStart;

      if (RETRYABLE_HTTP_STATUSES.has(response.status) && hasRetryLeft) {
        const retryAfterMs = parseRetryAfterMs(
          response.headers.get("retry-after")
        );
        const rawDelay = retryAfterMs ?? addJitter(retryDelaysMs[attempt]);
        const remainingBudget = Math.min(
          MAX_TOTAL_WAIT_MS - elapsedWaitMs,
          getRemainingBudgetMs(deadlineMs) - 2000
        );
        if (remainingBudget <= 0) {
          return response;
        }
        const delayMs = Math.min(rawDelay, remainingBudget);
        console.warn(
          `[AI Client Retry] HTTP ${response.status} on model "${model}" (${elapsedMs}ms, attempt ${attempt + 1}/${totalAttempts}). Retrying in ${delayMs}ms...`
        );
        await response.text().catch(() => "");
        await sleep(delayMs);
        elapsedWaitMs += delayMs;
        continue;
      }

      return response;
    } catch (err) {
      const elapsedMs = Date.now() - callStart;
      const isTimeout = err instanceof Error && err.name === "AbortError";

      if (hasRetryLeft) {
        const rawDelay = addJitter(retryDelaysMs[attempt]);
        const remainingBudget = Math.min(
          MAX_TOTAL_WAIT_MS - elapsedWaitMs,
          getRemainingBudgetMs(deadlineMs) - 2000
        );
        if (remainingBudget > 0) {
          const delayMs = Math.min(rawDelay, remainingBudget);
          console.warn(
            `[AI Client Retry] ${isTimeout ? "Timeout" : "Network error"} on model "${model}" (${elapsedMs}ms, attempt ${attempt + 1}/${totalAttempts}). Retrying in ${delayMs}ms...`
          );
          await sleep(delayMs);
          elapsedWaitMs += delayMs;
          continue;
        }
      }

      if (isTimeout) {
        throw new AiClientError(
          `AI সার্ভার (${model}) থেকে উত্তর আসতে বেশি সময় লাগছে (টাইমআউট)। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।`,
          504
        );
      }

      const rawErrMsg =
        err instanceof Error
          ? err.message.slice(0, MAX_PROVIDER_ERROR_CHARS)
          : "Network error";
      console.error("[AI Client Network Error]", { model, message: rawErrMsg });

      const baseMsg =
        "AI সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।";
      throw new AiClientError(
        process.env.NODE_ENV !== "production"
          ? `${baseMsg} [model: ${model} | ${rawErrMsg}]`
          : baseMsg,
        502
      );
    }
  }

  throw new AiClientError(
    "AI সার্ভিস এই মুহূর্তে ব্যস্ত রয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।",
    503
  );
}

async function callTargetEndpoint(
  target: AiTargetEndpoint,
  options: AiCompletionOptions
): Promise<{ response: Response; model: string }> {
  const timeoutMs = Math.min(
    options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS,
    MAX_FETCH_TIMEOUT_MS
  );
  const retryDelays = options.retryDelaysMs ?? RETRY_DELAYS_MS;

  const baseBody: Record<string, unknown> = {
    model: target.model,
    messages: options.messages,
    temperature: options.temperature ?? 0.25,
    max_tokens: Math.max(
      DEFAULT_MAX_TOKENS,
      options.maxTokens ?? DEFAULT_MAX_TOKENS
    ),
  };

  const requestBody: Record<string, unknown> =
    options.expectJson !== false
      ? { ...baseBody, response_format: { type: "json_object" } }
      : baseBody;

  let response = await postWithRetries(
    target.endpoint,
    target.apiKey,
    requestBody,
    timeoutMs,
    target.model,
    retryDelays,
    options.deadlineMs
  );

  if (response.status === 400 && options.expectJson !== false) {
    const errText = await response.text().catch(() => "");
    if (errText.toLowerCase().includes("response_format")) {
      response = await postWithRetries(
        target.endpoint,
        target.apiKey,
        baseBody,
        timeoutMs,
        target.model,
        retryDelays,
        options.deadlineMs
      );
    } else {
      const shortReason = extractShortProviderError(errText);
      console.error("[AI Client HTTP Error]", {
        status: response.status,
        model: target.model,
        error: shortReason,
      });
      throw new AiClientError(
        formatClientErrorMessage(
          "AI রিকোয়েস্ট ফরম্যাটে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
          response.status,
          target.model,
          shortReason
        ),
        502
      );
    }
  }

  return { response, model: target.model };
}

async function callAiChatCompletionWithMeta(
  options: AiCompletionOptions
): Promise<AiCompletionResult> {
  assertWithinDeadline(options.deadlineMs);
  const config = getAiEnvConfig();
  const primaryModel =
    options.modelTier === "verify" ? config.modelVerify : config.modelCheap;
  const primaryTarget: AiTargetEndpoint = {
    endpoint: `${config.baseUrl}/chat/completions`,
    apiKey: config.apiKey,
    model: primaryModel,
  };

  const fallbackTarget = resolveFallbackTarget(config, primaryModel);
  let response: Response | null = null;
  let model = primaryModel;
  let primaryError: unknown = null;

  try {
    const primaryRes = await callTargetEndpoint(primaryTarget, options);
    response = primaryRes.response;
    model = primaryRes.model;
  } catch (err) {
    primaryError = err;
    const isRetryableFailure =
      err instanceof AiClientError &&
      (err.statusCode === 504 || err.statusCode === 503 || err.statusCode === 502);
    if (!isRetryableFailure || !fallbackTarget) {
      throw err;
    }
    assertWithinDeadline(options.deadlineMs);
    console.warn(
      `[AI Client Fallback] Primary model "${primaryModel}" timed out/failed (${err.statusCode}). Switching to fallback model "${fallbackTarget.model}".`
    );
    const fallbackRes = await callTargetEndpoint(fallbackTarget, options);
    response = fallbackRes.response;
    model = fallbackRes.model;
    primaryError = null;
  }

  if (primaryError) {
    throw primaryError;
  }

  // Automatic fallback model switch on persistent 503 / 429 / 5xx after primary retry
  if (response && FALLBACK_TRIGGER_STATUSES.has(response.status) && fallbackTarget && model === primaryModel) {
    assertWithinDeadline(options.deadlineMs);
    await response.text().catch(() => "");
    console.warn(
      `[AI Client Fallback] Primary model "${primaryModel}" failed with HTTP ${response.status}. Switching to fallback model "${fallbackTarget.model}".`
    );
    const fallbackRes = await callTargetEndpoint(fallbackTarget, options);
    response = fallbackRes.response;
    model = fallbackRes.model;
  }

  if (!response) {
    throw new AiClientError(
      "AI সার্ভার থেকে কোনো রেসপন্স পাওয়া যায়নি।",
      502
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const shortReason = extractShortProviderError(errText);

    console.error("[AI Client HTTP Error]", {
      status: response.status,
      model,
      error: shortReason,
    });

    if (response.status === 429) {
      throw new AiClientError(
        formatClientErrorMessage(
          "AI সার্ভারে এই মুহূর্তে অতিরিক্ত চাপ বা রেট-লিমিট চলছে। ৩০ সেকেন্ড পর আবার চেষ্টা করুন।",
          response.status,
          model,
          shortReason
        ),
        429
      );
    }

    if (response.status === 503) {
      throw new AiClientError(
        formatClientErrorMessage(
          "AI সার্ভিসটি সাময়িকভাবে ওভারলোডেড (503)। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।",
          response.status,
          model,
          shortReason
        ),
        503
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new AiClientError(
        formatClientErrorMessage(
          "AI প্রোভাইডার অথেন্টিকেশন ব্যর্থ হয়েছে। অনুগ্রহ করে সার্ভারের API কী ও মডেল নাম যাচাই করুন।",
          response.status,
          model,
          shortReason
        ),
        502
      );
    }

    throw new AiClientError(
      formatClientErrorMessage(
        `AI সার্ভিস থেকে ত্রুটি (${response.status}) পাওয়া গেছে। অনুগ্রহ করে একটু পর আবার চেষ্টা করুন।`,
        response.status,
        model,
        shortReason
      ),
      502
    );
  }

  const data = (await response.json().catch(() => null)) as {
    choices?: Array<{
      finish_reason?: string | null;
      message?: { content?: string | null };
    }>;
  } | null;

  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  const finishReason = choice?.finish_reason ?? null;

  if (!content || typeof content !== "string") {
    throw new AiClientError(
      "AI সার্ভার খালি উত্তর পাঠিয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
      502
    );
  }

  return { content, finishReason, model };
}

export async function callAiChatCompletion(
  options: AiCompletionOptions
): Promise<string> {
  const res = await callAiChatCompletionWithMeta(options);
  return res.content;
}

const JSON_RETRY_REMINDER =
  'আগের উত্তরটি বৈধ JSON ছিল না বা অসম্পূর্ণ ছিল। শুধুই বিশুদ্ধ JSON দাও, অতিরিক্ত লেখা বা মার্কডাউন ফেন্স নয়, এবং সব LaTeX/কোড ব্যাকস্ল্যাশ `\\\\` ও ডাবল কোট `\\"` সঠিকভাবে এস্কেপ করো।';

export async function callAiJson<T>(options: AiCompletionOptions): Promise<T> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= MAX_JSON_PARSE_RETRIES; attempt++) {
    const messages: ChatMessage[] =
      attempt === 0
        ? options.messages
        : [...options.messages, { role: "user", content: JSON_RETRY_REMINDER }];

    const res = await callAiChatCompletionWithMeta({
      ...options,
      messages,
      expectJson: true,
      temperature: attempt === 0 ? options.temperature : 0.1,
      maxTokens: Math.max(
        DEFAULT_MAX_TOKENS,
        options.maxTokens ?? DEFAULT_MAX_TOKENS
      ),
    });

    try {
      const parsed = parseAiJson<T>(res.content, {
        model: res.model,
        finishReason: res.finishReason,
      });

      if (res.finishReason === "length" && attempt < MAX_JSON_PARSE_RETRIES) {
        console.warn(
          `[AI JSON Retry] Response hit finish_reason="length" on attempt ${attempt + 1}. Retrying...`
        );
        continue;
      }

      return parsed;
    } catch (err) {
      lastError =
        err instanceof AiJsonParseError
          ? new AiClientError(err.message, err.statusCode)
          : err;
      if (attempt < MAX_JSON_PARSE_RETRIES) {
        console.warn(
          `[AI JSON Retry] Attempt ${attempt + 1}/${MAX_JSON_PARSE_RETRIES} failed (finish_reason: ${res.finishReason ?? "unknown"}). Retrying with strict JSON reminder...`
        );
        continue;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AiClientError(
        "AI থেকে সঠিক JSON ফরম্যাটে উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
        502
      );
}
