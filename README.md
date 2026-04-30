# pi-support-assistant

Учебный проект Дня 33 AI-Advent Challenge. AI-ассистент поддержки SaaS «PixelDesk» (вымышленный таск-трекер для дизайнеров).

> **Статус:** Фаза 1 — `Forked & talks`. Только RAG по FAQ/docs, без MCP и тикет-контекста (они подключаются в Фазах 2–3 плана `.ai/plans/support-assistant.md`).

## Стек

- Bun + TypeScript
- Ollama (эмбеддинги, REST API) — `nomic-embed-text` или совместимая модель
- OpenAI-совместимый LLM-эндпоинт (OpenAI / OpenRouter / Ollama-OpenAI / локальный)
- sqlite-vec — векторный индекс
- MCP (Фаза 3) — стандартный протокол поверх `@modelcontextprotocol/sdk`

Стек унаследован из `ai_advent_challenge.master` (см. `.ai/prd/support-assistant.md`).

## Prerequisites

1. **Bun** ≥ 1.3 — `https://bun.sh`
2. **Ollama** локально, с поднятой моделью эмбеддингов:
   ```bash
   ollama pull nomic-embed-text
   ```
3. **OpenAI-совместимый LLM** — либо локально через Ollama в режиме совместимости, либо облачный сервис (OpenAI/OpenRouter).

## Запуск

```bash
cp .env.example .env
# Отредактируйте .env — хотя бы ASSISTANT_LLM_*
bun install
bun run assistant
```

При первом запуске на пустой БД ассистент автоматически проиндексирует `data/faq/*.md` + `data/docs/*.md`.

## REPL команды

- (любой текст без `/`) — задать вопрос ассистенту.
- `/ticket <id>` — выставить контекст тикета (Фаза 2).
- `/user <id>` — выставить контекст пользователя (Фаза 2).
- `/clear` — сбросить историю и контекст.
- `/reindex` — пересобрать векторный индекс.
- `/tools` — показать доступные MCP-тулы (Фаза 3).
- `/quit` или `/exit` — выйти.

## Тесты

```bash
bun test
```

## Документация

- PRD: `.ai/prd/support-assistant.md`
- План реализации: `.ai/plans/support-assistant.md`
