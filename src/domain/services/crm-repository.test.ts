import { describe, test, expect, beforeAll } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileSync, mkdtempSync } from "node:fs";

import { JsonCrmRepository } from "./crm-repository";

const FIXTURE = {
  users: [
    {
      id: "17",
      name: "Анна Соколова",
      email: "anna@studio.ru",
      plan: "pro",
      createdAt: "2025-09-12T10:30:00Z",
    },
    {
      id: "42",
      name: "Дмитрий Карпов",
      email: "dmitry@figma.io",
      plan: "team",
      createdAt: "2024-11-04T08:15:00Z",
    },
  ],
  tickets: [
    {
      id: "101",
      userId: "17",
      title: "не могу войти",
      description: "...",
      status: "open",
      priority: "high",
      createdAt: "2026-04-28T09:00:00Z",
      history: [],
    },
    {
      id: "102",
      userId: "17",
      title: "экспорт в xd",
      description: "...",
      status: "closed",
      priority: "low",
      createdAt: "2026-04-15T11:30:00Z",
      history: [],
    },
    {
      id: "103",
      userId: "42",
      title: "webhook 500",
      description: "...",
      status: "in_progress",
      priority: "medium",
      createdAt: "2026-04-20T16:45:00Z",
      history: [],
    },
  ],
};

let fixturePath: string;

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "crm-test-"));
  fixturePath = join(dir, "crm.json");
  writeFileSync(fixturePath, JSON.stringify(FIXTURE), "utf8");
});

describe("JsonCrmRepository.getUser", () => {
  test("возвращает пользователя по id", () => {
    const repo = new JsonCrmRepository(fixturePath);
    const user = repo.getUser("17");
    expect(user).not.toBeNull();
    expect(user!.name).toBe("Анна Соколова");
    expect(user!.plan).toBe("pro");
  });

  test("возвращает null для несуществующего id", () => {
    const repo = new JsonCrmRepository(fixturePath);
    expect(repo.getUser("9999")).toBeNull();
  });
});

describe("JsonCrmRepository.getTicket", () => {
  test("возвращает тикет по id", () => {
    const repo = new JsonCrmRepository(fixturePath);
    const ticket = repo.getTicket("101");
    expect(ticket).not.toBeNull();
    expect(ticket!.title).toBe("не могу войти");
    expect(ticket!.userId).toBe("17");
    expect(ticket!.status).toBe("open");
  });

  test("возвращает null для несуществующего тикета", () => {
    const repo = new JsonCrmRepository(fixturePath);
    expect(repo.getTicket("9999")).toBeNull();
  });
});

describe("JsonCrmRepository.listUserTickets", () => {
  test("возвращает все тикеты пользователя без фильтра", () => {
    const repo = new JsonCrmRepository(fixturePath);
    const tickets = repo.listUserTickets("17");
    expect(tickets).toHaveLength(2);
    const ids = tickets.map((t) => t.id);
    expect(ids).toContain("101");
    expect(ids).toContain("102");
  });

  test("фильтр по статусу", () => {
    const repo = new JsonCrmRepository(fixturePath);
    const open = repo.listUserTickets("17", "open");
    expect(open).toHaveLength(1);
    expect(open[0].id).toBe("101");

    const closed = repo.listUserTickets("17", "closed");
    expect(closed).toHaveLength(1);
    expect(closed[0].id).toBe("102");
  });

  test("пользователь без тикетов — пустой список", () => {
    const repo = new JsonCrmRepository(fixturePath);
    expect(repo.listUserTickets("9999")).toEqual([]);
  });

  test("несуществующий статус — пустой список", () => {
    const repo = new JsonCrmRepository(fixturePath);
    const tickets = repo.listUserTickets("17", "in_progress");
    expect(tickets).toEqual([]);
  });
});

describe("JsonCrmRepository кэширование", () => {
  test("повторное чтение не падает (in-memory кэш)", () => {
    const repo = new JsonCrmRepository(fixturePath);
    expect(repo.getUser("17")).not.toBeNull();
    expect(repo.getUser("17")).not.toBeNull();
    expect(repo.getTicket("101")).not.toBeNull();
  });
});
