function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }

  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }

  return parsed;
}

function parseBooleanEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }

  return fallback;
}

export interface CostConfig {
  FREE_MONTHLY_CREDITS: number;
  STANDARD_CREDIT_COST: number;
  DEEP_VERIFY_CREDIT_COST: number;
  REGENERATE_CREDIT_COST: number;
  FULL_CACHE_CREDIT_COST: number;
  MAX_MCQ_PER_REQUEST: number;
  MAX_CQ_PER_REQUEST: number;
  ENABLE_SHARED_CACHE: boolean;
}

export function getCostConfig(): CostConfig {
  return {
    FREE_MONTHLY_CREDITS: parsePositiveIntEnv("FREE_MONTHLY_CREDITS", 5),
    STANDARD_CREDIT_COST: parsePositiveIntEnv("STANDARD_CREDIT_COST", 1),
    DEEP_VERIFY_CREDIT_COST: parsePositiveIntEnv("DEEP_VERIFY_CREDIT_COST", 3),
    REGENERATE_CREDIT_COST: parsePositiveIntEnv("REGENERATE_CREDIT_COST", 1),
    FULL_CACHE_CREDIT_COST: parsePositiveIntEnv("FULL_CACHE_CREDIT_COST", 0),
    MAX_MCQ_PER_REQUEST: parsePositiveIntEnv("MAX_MCQ_PER_REQUEST", 30),
    MAX_CQ_PER_REQUEST: parsePositiveIntEnv("MAX_CQ_PER_REQUEST", 11),
    ENABLE_SHARED_CACHE: parseBooleanEnv("ENABLE_SHARED_CACHE", true),
  };
}

export const COST_CONFIG: CostConfig = getCostConfig();

export interface CreditEstimateInput {
  generationMode: "standard" | "deep_verify";
  mcqCount: number;
  cqCount: number;
}

/**
 * Calculates fair credit cost scaling with batch count for large HSC papers
 * (e.g. 25 MCQ + 8 CQ), while keeping small class tests (<=10 MCQ & <=3 CQ) at 1x base cost.
 */
export function estimateGenerationCredits(
  config: CostConfig,
  input: CreditEstimateInput
): number {
  const baseUnit =
    input.generationMode === "deep_verify"
      ? config.DEEP_VERIFY_CREDIT_COST
      : config.STANDARD_CREDIT_COST;

  const mcq = Math.max(0, input.mcqCount);
  const cq = Math.max(0, input.cqCount);

  if (mcq <= 10 && cq <= 3) {
    return baseUnit;
  }

  const mcqBatches = mcq > 0 ? Math.ceil(mcq / 10) : 0;
  const cqBatches = cq > 0 ? Math.ceil(cq / 3) : 0;
  const batchUnits = Math.max(1, mcqBatches + cqBatches);

  return batchUnits * baseUnit;
}
