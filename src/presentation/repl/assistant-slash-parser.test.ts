import { describe, test, expect } from "bun:test";
import { parseAssistantCommand } from "./assistant-slash-parser";

describe("parseAssistantCommand", () => {
  test("returns null for empty input", () => {
    expect(parseAssistantCommand("")).toBeNull();
    expect(parseAssistantCommand("   ")).toBeNull();
    expect(parseAssistantCommand("\t\n")).toBeNull();
  });

  test("любая строка без / — это вопрос", () => {
    expect(parseAssistantCommand("Как настроить SSO?")).toEqual({
      kind: "ask",
      question: "Как настроить SSO?",
    });
  });

  test("вопрос без / — обрезаются пробелы", () => {
    expect(parseAssistantCommand("   привет   ")).toEqual({
      kind: "ask",
      question: "привет",
    });
  });

  test("/ticket с id", () => {
    expect(parseAssistantCommand("/ticket 42")).toEqual({
      kind: "ticket",
      ticketId: "42",
    });
  });

  test("/ticket без id — ошибка", () => {
    const result = parseAssistantCommand("/ticket");
    expect(result?.kind).toBe("error");
    if (result?.kind === "error") {
      expect(result.message).toContain("/ticket");
    }
  });

  test("/ticket с пробелами в id — обрезаются", () => {
    expect(parseAssistantCommand("/ticket   42   ")).toEqual({
      kind: "ticket",
      ticketId: "42",
    });
  });

  test("/user с id", () => {
    expect(parseAssistantCommand("/user 17")).toEqual({
      kind: "user",
      userId: "17",
    });
  });

  test("/user без id — ошибка", () => {
    const result = parseAssistantCommand("/user");
    expect(result?.kind).toBe("error");
  });

  test("/reindex", () => {
    expect(parseAssistantCommand("/reindex")).toEqual({ kind: "reindex" });
  });

  test("/tools", () => {
    expect(parseAssistantCommand("/tools")).toEqual({ kind: "tools" });
  });

  test("/clear", () => {
    expect(parseAssistantCommand("/clear")).toEqual({ kind: "clear" });
  });

  test("/quit и /exit", () => {
    expect(parseAssistantCommand("/quit")).toEqual({ kind: "quit" });
    expect(parseAssistantCommand("/exit")).toEqual({ kind: "quit" });
  });

  test("неизвестная slash-команда — ошибка с подсказкой", () => {
    const result = parseAssistantCommand("/foo");
    expect(result?.kind).toBe("error");
    if (result?.kind === "error") {
      expect(result.message).toContain("/foo");
    }
  });

  test("команды регистрозависимы (только lowercase)", () => {
    expect(parseAssistantCommand("/TICKET 1")?.kind).toBe("error");
    expect(parseAssistantCommand("/Quit")?.kind).toBe("error");
  });
});
