import { describe, test, expect } from "bun:test";
import { loadSupportConfig } from "./support-config";

function envFromMap(map: Record<string, string | undefined>) {
  return (name: string) => map[name];
}

const REQUIRED_BASE = {
  ASSISTANT_LLM_BASE_URL: "http://localhost:11434/v1",
  ASSISTANT_LLM_API_KEY: "test-key",
  ASSISTANT_LLM_MODEL: "test-model",
};

function failingFn(): never {
  throw new Error("FAIL_CALLED");
}

function neverFail(message: string): never {
  throw new Error(`Unexpected fail: ${message}`);
}

describe("loadSupportConfig", () => {
  test("дефолтные значения support-полей", () => {
    const cfg = loadSupportConfig(envFromMap(REQUIRED_BASE), neverFail);
    expect(cfg.faqRoot).toBe("data/faq");
    expect(cfg.docsRoot).toBe("data/docs");
    expect(cfg.crmDataPath).toBe("data/crm.json");
    expect(cfg.refusalDistanceThreshold).toBe(0.7);
  });

  test("переопределение через env", () => {
    const cfg = loadSupportConfig(
      envFromMap({
        ...REQUIRED_BASE,
        SUPPORT_FAQ_ROOT: "fixtures/faq",
        SUPPORT_DOCS_ROOT: "fixtures/docs",
        SUPPORT_CRM_DATA_PATH: "fixtures/crm.json",
        SUPPORT_REFUSAL_DISTANCE_THRESHOLD: "0.55",
      }),
      neverFail,
    );
    expect(cfg.faqRoot).toBe("fixtures/faq");
    expect(cfg.docsRoot).toBe("fixtures/docs");
    expect(cfg.crmDataPath).toBe("fixtures/crm.json");
    expect(cfg.refusalDistanceThreshold).toBe(0.55);
  });

  test("невалидный refusal threshold — вызывает fail", () => {
    expect(() =>
      loadSupportConfig(
        envFromMap({ ...REQUIRED_BASE, SUPPORT_REFUSAL_DISTANCE_THRESHOLD: "abc" }),
        failingFn,
      ),
    ).toThrow("FAIL_CALLED");

    expect(() =>
      loadSupportConfig(
        envFromMap({ ...REQUIRED_BASE, SUPPORT_REFUSAL_DISTANCE_THRESHOLD: "0" }),
        failingFn,
      ),
    ).toThrow("FAIL_CALLED");

    expect(() =>
      loadSupportConfig(
        envFromMap({ ...REQUIRED_BASE, SUPPORT_REFUSAL_DISTANCE_THRESHOLD: "3" }),
        failingFn,
      ),
    ).toThrow("FAIL_CALLED");
  });

  test("missing required base — fail", () => {
    expect(() => loadSupportConfig(envFromMap({}), failingFn)).toThrow("FAIL_CALLED");
  });
});
