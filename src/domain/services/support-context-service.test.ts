import { describe, test, expect } from "bun:test";

import type { CrmRepository, CrmTicket, CrmUser } from "./crm-repository";
import { SupportContextService } from "./support-context-service";

function inMemoryRepo(users: CrmUser[], tickets: CrmTicket[]): CrmRepository {
  return {
    getUser: (id) => users.find((u) => u.id === id) ?? null,
    getTicket: (id) => tickets.find((t) => t.id === id) ?? null,
    listUserTickets: (userId, status) => {
      const all = tickets.filter((t) => t.userId === userId);
      return status ? all.filter((t) => t.status === status) : all;
    },
  };
}

const ANNA: CrmUser = {
  id: "17",
  name: "Анна Соколова",
  email: "anna@studio.ru",
  plan: "pro",
  createdAt: "2025-09-12T10:30:00Z",
};

const TICKET_101: CrmTicket = {
  id: "101",
  userId: "17",
  title: "Не могу войти после смены пароля",
  description: "A".repeat(700),
  status: "open",
  priority: "high",
  createdAt: "2026-04-28T09:00:00Z",
  history: [],
};

const TICKET_102: CrmTicket = {
  id: "102",
  userId: "17",
  title: "Хочу xd",
  description: "...",
  status: "closed",
  priority: "low",
  createdAt: "2026-04-15T11:30:00Z",
  history: [],
};

describe("SupportContextService", () => {
  test("ни ticketId, ни userId — возвращает null", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101]));
    expect(svc.loadContext({})).toBeNull();
  });

  test("по ticketId — загружает тикет и связанного пользователя", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101, TICKET_102]));
    const ctx = svc.loadContext({ ticketId: "101" });

    expect(ctx).not.toBeNull();
    expect(ctx!.user.id).toBe("17");
    expect(ctx!.user.name).toBe("Анна Соколова");
    expect(ctx!.user.plan).toBe("pro");
    expect(ctx!.user.openTicketsCount).toBe(1);
    expect(ctx!.ticket).toBeDefined();
    expect(ctx!.ticket!.id).toBe("101");
    expect(ctx!.ticket!.status).toBe("open");
    expect(ctx!.ticket!.priority).toBe("high");
  });

  test("descriptionPreview — первые 500 символов", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101]));
    const ctx = svc.loadContext({ ticketId: "101" });
    expect(ctx!.ticket!.descriptionPreview).toHaveLength(500);
  });

  test("по userId без тикета — возвращает только user", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101, TICKET_102]));
    const ctx = svc.loadContext({ userId: "17" });

    expect(ctx).not.toBeNull();
    expect(ctx!.user.id).toBe("17");
    expect(ctx!.user.openTicketsCount).toBe(1); // только open
    expect(ctx!.ticket).toBeUndefined();
  });

  test("несуществующий ticketId — null", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101]));
    expect(svc.loadContext({ ticketId: "9999" })).toBeNull();
  });

  test("несуществующий userId — null", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101]));
    expect(svc.loadContext({ userId: "9999" })).toBeNull();
  });

  test("ticket с битой ссылкой на user — null", () => {
    const orphanTicket: CrmTicket = { ...TICKET_101, userId: "9999" };
    const svc = new SupportContextService(inMemoryRepo([ANNA], [orphanTicket]));
    expect(svc.loadContext({ ticketId: "101" })).toBeNull();
  });

  test("если указаны и ticketId и userId — приоритет у ticketId", () => {
    const svc = new SupportContextService(inMemoryRepo([ANNA], [TICKET_101]));
    const ctx = svc.loadContext({ ticketId: "101", userId: "9999" });
    expect(ctx).not.toBeNull();
    expect(ctx!.ticket!.id).toBe("101");
    expect(ctx!.user.id).toBe("17");
  });
});
