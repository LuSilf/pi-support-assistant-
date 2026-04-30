import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import {
  JsonCrmRepository,
  type CrmRepository,
  type TicketStatus,
} from "../domain/services/crm-repository.js";

const VALID_STATUSES: ReadonlyArray<TicketStatus> = ["open", "in_progress", "closed"];

const TOOL_DEFINITIONS = [
  {
    name: "get_user",
    description:
      "Получить профиль пользователя CRM по его id. Возвращает имя, email, тариф, дату регистрации.",
    inputSchema: {
      type: "object",
      properties: {
        user_id: { type: "string", description: "ID пользователя" },
      },
      required: ["user_id"],
      additionalProperties: false,
    },
  },
  {
    name: "get_ticket",
    description:
      "Получить тикет поддержки по его id. Возвращает заголовок, описание, статус, приоритет, привязанного пользователя и историю переписки.",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "ID тикета" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
  },
  {
    name: "list_user_tickets",
    description:
      "Получить список тикетов пользователя. Опциональный фильтр по статусу (open / in_progress / closed).",
    inputSchema: {
      type: "object",
      properties: {
        user_id: { type: "string", description: "ID пользователя" },
        status: {
          type: "string",
          enum: ["open", "in_progress", "closed"],
          description: "Опциональный фильтр по статусу тикета",
        },
      },
      required: ["user_id"],
      additionalProperties: false,
    },
  },
] as const;

export function createSupportCrmServer(repo: CrmRepository): Server {
  const server = new Server(
    { name: "support-crm-server", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    try {
      switch (request.params.name) {
        case "get_user":
          return handleGetUser(repo, args);
        case "get_ticket":
          return handleGetTicket(repo, args);
        case "list_user_tickets":
          return handleListUserTickets(repo, args);
        default:
          return errorResult(`Unknown tool: ${request.params.name}`);
      }
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }
  });

  return server;
}

function handleGetUser(repo: CrmRepository, args: Record<string, unknown>) {
  const userId = requireString(args, "user_id");
  const user = repo.getUser(userId);
  if (!user) return errorResult(`Пользователь id=${userId} не найден`);
  return textResult(JSON.stringify(user, null, 2));
}

function handleGetTicket(repo: CrmRepository, args: Record<string, unknown>) {
  const ticketId = requireString(args, "ticket_id");
  const ticket = repo.getTicket(ticketId);
  if (!ticket) return errorResult(`Тикет id=${ticketId} не найден`);
  return textResult(JSON.stringify(ticket, null, 2));
}

function handleListUserTickets(repo: CrmRepository, args: Record<string, unknown>) {
  const userId = requireString(args, "user_id");
  const rawStatus = args.status;
  let status: TicketStatus | undefined;
  if (rawStatus !== undefined && rawStatus !== null) {
    if (typeof rawStatus !== "string" || !VALID_STATUSES.includes(rawStatus as TicketStatus)) {
      return errorResult(`Недопустимый status: ${String(rawStatus)}. Допустимые: ${VALID_STATUSES.join(", ")}`);
    }
    status = rawStatus as TicketStatus;
  }
  const tickets = repo.listUserTickets(userId, status);
  return textResult(JSON.stringify(tickets, null, 2));
}

function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Параметр "${key}" обязателен и должен быть непустой строкой`);
  }
  return value;
}

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

function errorResult(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

const isMain = import.meta.path === Bun.main;
if (isMain) {
  const argPath = process.argv[2];
  const path = argPath ?? process.env.SUPPORT_CRM_DATA_PATH ?? "data/crm.json";
  const repo = new JsonCrmRepository(path);
  const server = createSupportCrmServer(repo);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.on("SIGTERM", () => process.exit(0));
}
