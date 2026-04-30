import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { writeFileSync, mkdtempSync } from "node:fs";

import { McpClientService, type McpConnection } from "../domain/services/mcp-client-service";

const FIXTURE = {
  users: [
    {
      id: "u1",
      name: "Test User",
      email: "u1@test.local",
      plan: "pro",
      createdAt: "2026-01-01T00:00:00Z",
    },
  ],
  tickets: [
    {
      id: "t1",
      userId: "u1",
      title: "First ticket",
      description: "...",
      status: "open",
      priority: "high",
      createdAt: "2026-01-02T00:00:00Z",
      history: [],
    },
    {
      id: "t2",
      userId: "u1",
      title: "Second ticket",
      description: "...",
      status: "closed",
      priority: "low",
      createdAt: "2026-01-03T00:00:00Z",
      history: [],
    },
  ],
};

const SERVER_PATH = resolve(__dirname, "support-crm-server.ts");
const PROJECT_ROOT = resolve(__dirname, "../..");

let fixturePath: string;
const mcp = new McpClientService();
let conn: McpConnection;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "mcp-crm-"));
  fixturePath = join(dir, "crm.json");
  writeFileSync(fixturePath, JSON.stringify(FIXTURE), "utf8");

  conn = await mcp.connect({
    name: "support-crm-server-test",
    command: "bun",
    args: ["run", SERVER_PATH, fixturePath],
    cwd: PROJECT_ROOT,
  });
}, 30_000);

afterAll(async () => {
  if (conn) await mcp.disconnect(conn);
});

describe("SupportCrmMcpServer (integration)", () => {
  test("листает три ожидаемых тула", async () => {
    const tools = await mcp.listToolsFromConnection(conn);
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(["get_ticket", "get_user", "list_user_tickets"]);
  });

  test("get_user возвращает профиль", async () => {
    const result = await mcp.callTool(conn, "get_user", { user_id: "u1" });
    expect(result.isError).toBe(false);
    const parsed = JSON.parse(result.content);
    expect(parsed.id).toBe("u1");
    expect(parsed.name).toBe("Test User");
    expect(parsed.plan).toBe("pro");
  });

  test("get_user для несуществующего id возвращает isError=true", async () => {
    const result = await mcp.callTool(conn, "get_user", { user_id: "nope" });
    expect(result.isError).toBe(true);
    expect(result.content).toContain("не найден");
  });

  test("get_ticket возвращает тикет", async () => {
    const result = await mcp.callTool(conn, "get_ticket", { ticket_id: "t1" });
    expect(result.isError).toBe(false);
    const parsed = JSON.parse(result.content);
    expect(parsed.id).toBe("t1");
    expect(parsed.userId).toBe("u1");
    expect(parsed.status).toBe("open");
  });

  test("list_user_tickets без фильтра возвращает оба тикета", async () => {
    const result = await mcp.callTool(conn, "list_user_tickets", { user_id: "u1" });
    expect(result.isError).toBe(false);
    const parsed = JSON.parse(result.content);
    expect(parsed).toHaveLength(2);
  });

  test("list_user_tickets с фильтром по статусу", async () => {
    const result = await mcp.callTool(conn, "list_user_tickets", { user_id: "u1", status: "open" });
    expect(result.isError).toBe(false);
    const parsed = JSON.parse(result.content);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("t1");
  });

  test("list_user_tickets с невалидным статусом — isError", async () => {
    const result = await mcp.callTool(conn, "list_user_tickets", { user_id: "u1", status: "weird" });
    expect(result.isError).toBe(true);
  });
});
