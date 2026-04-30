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
};

const DEFAULT_FAQ_ROOT = "data/faq";
const DEFAULT_DOCS_ROOT = "data/docs";
const DEFAULT_CRM_DATA_PATH = "data/crm.json";
const DEFAULT_REFUSAL_DISTANCE_THRESHOLD = 0.7;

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
  return {
    ...base,
    faqRoot: readOptional(env, "SUPPORT_FAQ_ROOT") ?? DEFAULT_FAQ_ROOT,
    docsRoot: readOptional(env, "SUPPORT_DOCS_ROOT") ?? DEFAULT_DOCS_ROOT,
    crmDataPath: readOptional(env, "SUPPORT_CRM_DATA_PATH") ?? DEFAULT_CRM_DATA_PATH,
    refusalDistanceThreshold,
  };
}

function readOptional(env: EnvReader, name: string): string | undefined {
  const raw = env(name);
  if (raw === undefined || raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
