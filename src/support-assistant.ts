import OpenAI from "openai";
import pc from "picocolors";
import { resolve } from "node:path";

import { initDb, getDb } from "./db";
import { OllamaEmbedder } from "./api/ollama/ollama-embedder";
import { OpenAIAssistantLLMClient } from "./api/openai/openai-assistant-llm";
import { SqliteVectorIndex } from "./storage/sqlite/sqlite-vector-index";
import { loadSupportConfig, type SupportConfig } from "./domain/services/support-config";
import {
  AssistantOrchestrator,
  type AssistantHistoryEntry,
} from "./domain/services/assistant-orchestrator";
import { runAssistantRepl } from "./presentation/repl/assistant-repl";
import { buildSupportDocsIndexer, runReindex } from "./presentation/repl/assistant-reindex";
import { JsonCrmRepository } from "./domain/services/crm-repository";
import {
  SupportContextService,
  type SupportContext,
} from "./domain/services/support-context-service";
import { formatSupportSystemPromptHeader } from "./domain/services/support-system-prompt";
import { McpClientService, type McpConnection } from "./domain/services/mcp-client-service";
import type {
  AssistantToolDefinition,
  AssistantToolCall,
} from "./domain/ports/assistant-llm";

function fail(message: string): never {
  console.error(pc.red(message));
  process.exit(1);
}

const config: SupportConfig = loadSupportConfig((name) => process.env[name], fail);

initDb(config.dbPath, config.embeddingDimension);

console.log(pc.dim(`[support] llm: ${config.llmModel} via ${config.llmBaseUrl}`));
console.log(pc.dim(`[support] db: ${config.dbPath}, top_k=${config.topK}, tool_loop_max=${config.toolLoopMax}`));

const indexer = buildSupportDocsIndexer(config);

if (isIndexEmpty()) {
  console.log(pc.dim("[support] индекс пуст — запускаю индексацию FAQ + docs..."));
  await runReindex(indexer, process.stdout);
}

const openai = new OpenAI({
  apiKey: config.llmApiKey,
  baseURL: config.llmBaseUrl,
  maxRetries: 0,
});
const llmClient = new OpenAIAssistantLLMClient(openai);
const embedder = new OllamaEmbedder({
  baseUrl: config.embeddingBaseUrl,
  model: config.embeddingModel,
  dimension: config.embeddingDimension,
  batchSize: config.embeddingBatchSize,
});
const vectorIndex = new SqliteVectorIndex();

const crmRepo = new JsonCrmRepository(config.crmDataPath);
const contextService = new SupportContextService(crmRepo);

// --- MCP -------------------------------------------------------------
const mcpService = new McpClientService();
let mcpConnection: McpConnection | null = null;
let mcpTools: AssistantToolDefinition[] = [];

const mcpServerPath = resolve(config.projectRoot, "src/mcp/support-crm-server.ts");
try {
  mcpConnection = await mcpService.connect({
    name: "support-crm-server",
    command: "bun",
    args: ["run", mcpServerPath, config.crmDataPath],
    cwd: config.projectRoot,
  });
  const tools = await mcpService.listToolsFromConnection(mcpConnection);
  mcpTools = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: (t.inputSchema as Record<string, unknown>) ?? { type: "object", properties: {} },
  }));
  console.log(pc.dim(`[mcp] подключён support-crm-server, ${mcpTools.length} тулов`));
} catch (err) {
  console.error(pc.yellow(`[mcp] не удалось запустить MCP-сервер: ${err instanceof Error ? err.message : String(err)}`));
  console.error(pc.yellow("[mcp] продолжаю без CRM-тулов (только RAG)"));
}

const toolExecutor = mcpConnection
  ? async (call: AssistantToolCall) => {
      let parsed: Record<string, unknown> = {};
      try {
        parsed =
          call.arguments.trim().length > 0
            ? (JSON.parse(call.arguments) as Record<string, unknown>)
            : {};
      } catch (err) {
        return {
          content: `invalid JSON in tool arguments: ${err instanceof Error ? err.message : String(err)}`,
          isError: true,
        };
      }
      return mcpService.callTool(mcpConnection!, call.name, parsed);
    }
  : undefined;

// --- State -----------------------------------------------------------
let currentContext: SupportContext | null = null;
const history: AssistantHistoryEntry[] = [];

const SUPPORT_INSTRUCTIONS = [
  "Используй контекст из FAQ и документации (раздел «## Контекст») как основу ответа.",
  "Если в контексте есть релевантные фрагменты — отвечай по ним, цитируя источник как [N] (где N — номер источника).",
  "Если есть блок [CONTEXT] с тикетом/пользователем — учитывай его (тариф, описание тикета) при формулировке ответа.",
  "Если по теме вопроса в контексте действительно ничего нет — честно скажи «не нашёл в документации».",
  "Не выдумывай факты, не упомянутые ни в контексте, ни в результатах tools.",
].join(" ");

function buildOrchestrator(): AssistantOrchestrator {
  return new AssistantOrchestrator({
    llmClient,
    embedder,
    vectorIndex,
    model: config.llmModel,
    topK: config.topK,
    systemPromptHeader: formatSupportSystemPromptHeader(currentContext),
    instructionsOverride: SUPPORT_INSTRUCTIONS,
    toolLoopMax: config.toolLoopMax,
    tools: mcpTools.length > 0 ? mcpTools : undefined,
    toolExecutor,
  });
}

function describeContext(ctx: SupportContext): string {
  const u = ctx.user;
  const userPart = `${u.name} (id=${u.id}, ${u.plan}, ${u.openTicketsCount} open)`;
  if (!ctx.ticket) return `пользователь: ${userPart}`;
  const t = ctx.ticket;
  return `тикет #${t.id} «${t.title}» (${t.status}/${t.priority}); пользователь: ${userPart}`;
}

// --- Shutdown --------------------------------------------------------
let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (mcpConnection) {
    try {
      await mcpService.disconnect(mcpConnection);
    } catch {
      // best-effort
    }
  }
}

process.on("SIGTERM", () => {
  void shutdown().then(() => process.exit(0));
});

// --- Handlers --------------------------------------------------------
const handlers = {
  async onAsk(question: string): Promise<void> {
    const orchestrator = buildOrchestrator();
    let answer = "";
    let hasOutput = false;
    let refused = false;
    for await (const event of orchestrator.ask(question, history)) {
      if (event.kind === "retrieval") {
        const topDistance = event.hits[0]?.distance;
        const tooDistant =
          event.hits.length === 0 ||
          (topDistance !== undefined && topDistance > config.refusalDistanceThreshold);
        process.stdout.write(
          pc.dim(
            `[retrieval] ${event.hits.length} chunks${
              topDistance !== undefined ? `, top distance=${topDistance.toFixed(3)}` : ""
            }\n`,
          ),
        );
        // Pre-refusal по distance — только когда у LLM нет MCP-тулов,
        // которыми он мог бы добрать ответ. Если тулы есть, доверяем
        // LLM решить: ответить по контексту, позвать тул или отказаться.
        if (tooDistant && mcpTools.length === 0) {
          process.stdout.write(
            pc.yellow(
              "К сожалению, в базе знаний нет уверенного ответа на этот вопрос. " +
                "Уточните формулировку или обратитесь в поддержку: support@pixeldesk.io.\n",
            ),
          );
          refused = true;
          break;
        }
      } else if (event.kind === "tool_call") {
        const argsPretty = event.args.length > 100 ? event.args.slice(0, 97) + "..." : event.args;
        process.stdout.write(pc.dim(`→ ${event.name}(${argsPretty})\n`));
      } else if (event.kind === "tool_result") {
        const head = event.result.replace(/\n/g, " ").slice(0, 200);
        const marker = event.isError ? pc.red("← error: ") : pc.dim("← ");
        process.stdout.write(marker + pc.dim(head) + (event.result.length > 200 ? pc.dim("...") : "") + "\n");
      } else if (event.kind === "token") {
        process.stdout.write(event.delta);
        answer += event.delta;
        hasOutput = true;
      } else if (event.kind === "final") {
        if (hasOutput) process.stdout.write("\n");
        if (event.citations.length > 0) {
          process.stdout.write(pc.dim("\nИсточники:\n"));
          for (const c of event.citations) {
            const range =
              c.lineStart !== undefined && c.lineEnd !== undefined
                ? `${c.source}:${c.lineStart}-${c.lineEnd}`
                : c.source;
            process.stdout.write(pc.dim(`  [${c.label}] ${range}\n`));
          }
        }
      } else if (event.kind === "error") {
        process.stdout.write(pc.red(`[error] ${event.message}\n`));
      }
    }
    if (answer.trim().length > 0) {
      history.push({ role: "user", content: question });
      history.push({ role: "assistant", content: answer });
    }
  },

  async onTicket(ticketId: string): Promise<void> {
    const ctx = contextService.loadContext({ ticketId });
    if (!ctx) {
      console.log(pc.yellow(`[ticket] тикет #${ticketId} не найден или связанный пользователь не существует`));
      return;
    }
    currentContext = ctx;
    console.log(pc.green(`[ticket] контекст установлен: ${describeContext(ctx)}`));
  },

  async onUser(userId: string): Promise<void> {
    const ctx = contextService.loadContext({ userId });
    if (!ctx) {
      console.log(pc.yellow(`[user] пользователь id=${userId} не найден`));
      return;
    }
    currentContext = ctx;
    console.log(pc.green(`[user] контекст установлен: ${describeContext(ctx)}`));
  },

  async onReindex(): Promise<void> {
    await runReindex(indexer, process.stdout);
  },

  async onTools(): Promise<void> {
    if (mcpTools.length === 0) {
      console.log(pc.yellow("[tools] MCP не подключён"));
      return;
    }
    console.log(pc.bold("Доступные MCP-тулы:"));
    for (const t of mcpTools) {
      console.log(`  ${pc.green(t.name)} — ${t.description}`);
    }
  },

  async onClear(): Promise<void> {
    history.length = 0;
    currentContext = null;
    console.log(pc.dim("[clear] контекст и история сброшены"));
  },

  async onQuit(): Promise<void> {
    console.log(pc.dim("[support] до встречи."));
    await shutdown();
  },
};

await runAssistantRepl({ handlers });
await shutdown();

function isIndexEmpty(): boolean {
  const db = getDb();
  const row = db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM chunks").get();
  return (row?.c ?? 0) === 0;
}
