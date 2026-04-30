import pc from "picocolors";

import { DocsIndexer, type IndexerEvent } from "../../domain/services/docs-indexer";
import { StructuralMarkdownChunker } from "../../domain/services/chunkers/structural-markdown-chunker";
import { OllamaEmbedder } from "../../api/ollama/ollama-embedder";
import { SqliteVectorIndex } from "../../storage/sqlite/sqlite-vector-index";
import type { Chunker } from "../../domain/ports/chunker";
import type { SupportConfig } from "../../domain/services/support-config";

import { createBunGlobFs } from "./bun-glob-fs";

const IGNORE_PATTERNS = ["node_modules/**", ".git/**", "**/*.lock", "**/*.test.ts"];

export function buildSupportDocsIndexer(config: SupportConfig): DocsIndexer {
  const fileSystem = createBunGlobFs(config.projectRoot);
  const markdownChunker: Chunker = new StructuralMarkdownChunker({
    primaryLevel: 2,
    splitLevel: 3,
    maxSize: 2000,
  });
  const chunkerByExt = new Map<string, Chunker>();
  chunkerByExt.set(".md", markdownChunker);

  const embedder = new OllamaEmbedder({
    baseUrl: config.embeddingBaseUrl,
    model: config.embeddingModel,
    dimension: config.embeddingDimension,
    batchSize: config.embeddingBatchSize,
  });
  const vectorIndex = new SqliteVectorIndex();

  const includePatterns = [
    `${config.faqRoot}/**/*.md`,
    `${config.docsRoot}/**/*.md`,
  ];

  return new DocsIndexer({
    fileSystem,
    chunkerByExtension: chunkerByExt,
    embedder,
    vectorIndex,
    projectRoot: config.projectRoot,
    includePatterns,
    ignorePatterns: IGNORE_PATTERNS,
  });
}

export async function runReindex(indexer: DocsIndexer, output: NodeJS.WritableStream): Promise<void> {
  const started = performance.now();
  for await (const event of indexer.reindex()) {
    output.write(formatEvent(event) + "\n");
  }
  const elapsed = Math.round(performance.now() - started);
  output.write(pc.dim(`[reindex] elapsed ${elapsed}ms\n`));
}

function formatEvent(ev: IndexerEvent): string {
  switch (ev.kind) {
    case "file":
      return pc.green(`indexed ${ev.path} (${ev.chunks} chunks)`);
    case "skipped":
      return pc.dim(`skipped ${ev.path}: ${ev.reason}`);
    case "done":
      return pc.bold(pc.green(`done — ${ev.totalFiles} files, ${ev.totalChunks} chunks`));
  }
}
