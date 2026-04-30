import { describe, test, expect } from "bun:test";

import { formatSupportSystemPromptHeader } from "./support-system-prompt";
import type { SupportContext } from "./support-context-service";

describe("formatSupportSystemPromptHeader", () => {
  test("без контекста — только базовая инструкция, без блока [CONTEXT]", () => {
    const result = formatSupportSystemPromptHeader(null);
    expect(result).toContain("ассистент поддержки SaaS PixelDesk");
    expect(result).not.toContain("[CONTEXT]");
    expect(result).not.toContain("Тикет #");
  });

  test("снапшот: пустой контекст", () => {
    expect(formatSupportSystemPromptHeader(null)).toMatchSnapshot();
  });

  test("только user (без тикета) — карточка пользователя", () => {
    const ctx: SupportContext = {
      user: {
        id: "17",
        name: "Анна Соколова",
        email: "anna@studio.ru",
        plan: "pro",
        openTicketsCount: 2,
      },
    };
    const result = formatSupportSystemPromptHeader(ctx);
    expect(result).toContain("[CONTEXT]");
    expect(result).toContain("Анна Соколова");
    expect(result).toContain("План: pro");
    expect(result).toContain("Открытых тикетов: 2");
    expect(result).not.toContain("Тикет #");
  });

  test("снапшот: только user", () => {
    const ctx: SupportContext = {
      user: {
        id: "17",
        name: "Анна Соколова",
        email: "anna@studio.ru",
        plan: "pro",
        openTicketsCount: 2,
      },
    };
    expect(formatSupportSystemPromptHeader(ctx)).toMatchSnapshot();
  });

  test("user + ticket — карточка тикета и пользователя", () => {
    const ctx: SupportContext = {
      user: {
        id: "17",
        name: "Анна Соколова",
        email: "anna@studio.ru",
        plan: "pro",
        openTicketsCount: 1,
      },
      ticket: {
        id: "101",
        title: "Не могу войти после смены пароля",
        status: "open",
        priority: "high",
        createdAt: "2026-04-28T09:00:00Z",
        descriptionPreview: "Поменяла пароль через «Забыли пароль?»...",
        userId: "17",
      },
    };
    const result = formatSupportSystemPromptHeader(ctx);
    expect(result).toContain("[CONTEXT]");
    expect(result).toContain("Тикет #101");
    expect(result).toContain("статус: open");
    expect(result).toContain("приоритет: high");
    expect(result).toContain("Не могу войти после смены пароля");
    expect(result).toContain("Анна Соколова");
  });

  test("снапшот: user + ticket", () => {
    const ctx: SupportContext = {
      user: {
        id: "17",
        name: "Анна Соколова",
        email: "anna@studio.ru",
        plan: "pro",
        openTicketsCount: 1,
      },
      ticket: {
        id: "101",
        title: "Не могу войти после смены пароля",
        status: "open",
        priority: "high",
        createdAt: "2026-04-28T09:00:00Z",
        descriptionPreview: "Поменяла пароль через «Забыли пароль?»...",
        userId: "17",
      },
    };
    expect(formatSupportSystemPromptHeader(ctx)).toMatchSnapshot();
  });
});
