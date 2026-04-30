import {
  loadAssistantConfig,
  type AssistantConfig,
  type EnvReader,
} from "./assistant-config";

export type SupportConfig = AssistantConfig & {
  faqRoot: string;
  docsRoot: string;
  crmDataPath: string;
  refusalDistanceThreshold: number;
  embeddingDimension: number;
  embeddingBatchSize: number;
};

const DEFAULT_FAQ_ROOT = "data/faq";
const DEFAULT_DOCS_ROOT = "data/docs";
const DEFAULT_CRM_DATA_PATH = "data/crm.json";
const DEFAULT_REFUSAL_DISTANCE_THRESHOLD = 0.7;
const DEFAULT_EMBEDDING_DIMENSION = 768;
const DEFAULT_EMBEDDING_BATCH_SIZE = 1;

export function loadSupportConfig(env: EnvReader, fail: (message: string) => never): SupportConfig {
  const base = loadAssistantConfig(env, fail);
  const rawThreshold = readOptional(env, "SUPPORT_REFUSAL_DISTANCE_THRESHOLD");
  let refusalDistanceThreshold = DEFAULT_REFUSAL_DISTANCE_THRESHOLD;
  if (rawThreshold !== undefined) {
    const parsed = Number(rawThreshold);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2) {
      fail(`Invalid SUPPORT_REFUSAL_DISTANCE_THRESHOLD value: ${rawThreshold}. Must be a number in (0, 2].`);
    }
    refusalDistanceThreshold = parsed;
  }
  const rawDim = readOptional(env, "ASSISTANT_EMBEDDING_DIMENSION");
  let embeddingDimension = DEFAULT_EMBEDDING_DIMENSION;
  if (rawDim !== undefined) {
    const parsed = Number(rawDim);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 8192) {
      fail(`Invalid ASSISTANT_EMBEDDING_DIMENSION value: ${rawDim}. Must be a positive integer <= 8192.`);
    }
    embeddingDimension = parsed;
  }

  const rawBatch = readOptional(env, "ASSISTANT_EMBEDDING_BATCH_SIZE");
  let embeddingBatchSize = DEFAULT_EMBEDDING_BATCH_SIZE;
  if (rawBatch !== undefined) {
    const parsed = Number(rawBatch);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 256) {
      fail(`Invalid ASSISTANT_EMBEDDING_BATCH_SIZE value: ${rawBatch}. Must be an integer in 1..256.`);
    }
    embeddingBatchSize = parsed;
  }

  return {
    ...base,
    faqRoot: readOptional(env, "SUPPORT_FAQ_ROOT") ?? DEFAULT_FAQ_ROOT,
    docsRoot: readOptional(env, "SUPPORT_DOCS_ROOT") ?? DEFAULT_DOCS_ROOT,
    crmDataPath: readOptional(env, "SUPPORT_CRM_DATA_PATH") ?? DEFAULT_CRM_DATA_PATH,
    refusalDistanceThreshold,
    embeddingDimension,
    embeddingBatchSize,
  };
}

function readOptional(env: EnvReader, name: string): string | undefined {
  const raw = env(name);
  if (raw === undefined || raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
