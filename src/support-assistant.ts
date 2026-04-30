import OpenAI from "openai";
import pc from "picocolors";

import { initDb, getDb } from "./db";
import { OllamaEmbedder } from "./api/ollama/ollama-embedder";
import { OpenAIAssistantLLMClient } from "./api/openai/openai-assistant-llm";
import { SqliteVectorIndex } from "./storage/sqlite/sqlite-vector-index";
import { loadSupportConfig } from "./domain/services/support-config";
import {
  AssistantOrchestrator,
  type AssistantHistoryEntry,
} from "./domain/services/assistant-orchestrator";
import { runAssistantRepl } from "./presentation/repl/assistant-repl";
import { buildSupportDocsIndexer, runReindex } from "./presentation/repl/assistant-reindex";

function fail(message: string): never {
  console.error(pc.red(message));
  process.exit(1);
}

const SYSTEM_PROMPT_HEADER = [
  "Ты — AI-ассистент поддержки SaaS PixelDesk (таск-трекер для дизайнеров).",
  "Отвечай по-русски, кратко и по делу. Опирайся на контекст из FAQ и документации, который тебе дан ниже.",
  "Если ответа в контексте нет — честно скажи, что не знаешь, не выдумывай.",
].join(" ");

const EMBEDDING_DIMENSION = 768;

const config = loadSupportConfig((name) => process.env[name], fail);

initDb(config.dbPath);

console.log(pc.dim(`[support] llm: ${config.llmModel} via ${config.llmBaseUrl}`));
console.log(pc.dim(`[support] db: ${config.dbPath}, top_k=${config.topK}, tool_loop_max=${config.toolLoopMax}`));

const indexer = buildSupportDocsIndexer(config);

const indexEmpty = isIndexEmpty();
if (indexEmpty) {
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
  dimension: EMBEDDING_DIMENSION,
});
const vectorIndex = new SqliteVectorIndex();

const orchestrator = new AssistantOrchestrator({
  llmClient,
  embedder,
  vectorIndex,
  model: config.llmModel,
  topK: config.topK,
  systemPromptHeader: SYSTEM_PROMPT_HEADER,
  toolLoopMax: config.toolLoopMax,
});

const history: AssistantHistoryEntry[] = [];

const handlers = {
  async onAsk(question: string): Promise<void> {
    let answer = "";
    let hasOutput = false;
    for await (const event of orchestrator.ask(question, history)) {
      if (event.kind === "retrieval") {
        process.stdout.write(pc.dim(`[retrieval] ${event.hits.length} chunks\n`));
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
  async onTicket(_ticketId: string): Promise<void> {
    console.log(pc.yellow("[ticket] контекст тикета будет реализован в Фазе 2"));
  },
  async onUser(_userId: string): Promise<void> {
    console.log(pc.yellow("[user] контекст пользователя будет реализован в Фазе 2"));
  },
  async onReindex(): Promise<void> {
    await runReindex(indexer, process.stdout);
  },
  async onTools(): Promise<void> {
    console.log(pc.yellow("[tools] MCP не подключён (будет в Фазе 3)"));
  },
  async onClear(): Promise<void> {
    history.length = 0;
    console.log(pc.dim("[clear] история сброшена"));
  },
  async onQuit(): Promise<void> {
    console.log(pc.dim("[support] до встречи."));
  },
};

await runAssistantRepl({ handlers });

function isIndexEmpty(): boolean {
  const db = getDb();
  const row = db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM chunks").get();
  return (row?.c ?? 0) === 0;
}
