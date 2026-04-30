# pi-support-assistant

Учебный проект Дня 33 AI-Advent Challenge. AI-ассистент поддержки SaaS «PixelDesk» (вымышленный таск-трекер для дизайнеров) с RAG по FAQ/документации, MCP-интеграцией с CRM и контекст-инъекцией тикета в system prompt.

## Что внутри

- **RAG** по FAQ (`data/faq/*.md`) и документации (`data/docs/*.md`).
- **MCP-сервер** `support-crm-server` поверх `data/crm.json` с тремя read-only тулами: `get_user`, `get_ticket`, `list_user_tickets`.
- **Гибридный контекст**: команда `/ticket <id>` загружает карточку тикета+пользователя в system prompt; LLM может доуточнять через MCP-тулы.
- **Refusal**: при низкой уверенности retrieval (cosine distance > порога) ассистент честно отказывается, не идёт в LLM, не галлюцинирует.

Стек унаследован из `ai_advent_challenge.master`: Bun + TypeScript, Ollama (эмбеддинги), sqlite-vec (вектор-индекс), OpenAI-совместимый LLM, `@modelcontextprotocol/sdk`.

## Prerequisites

1. **Bun** ≥ 1.3 — `https://bun.sh`.
2. **Ollama** локально с эмбеддинг-моделью:
   ```bash
   ollama pull nomic-embed-text
   ```
3. **OpenAI-совместимый LLM** — локальный (Ollama в OpenAI-режиме, LM Studio) или облачный (OpenAI, OpenRouter). Для tool-loop в Фазе 3 модель должна поддерживать function calling.

## Запуск

```bash
cp .env.example .env
# Отредактируйте .env — обязательны ASSISTANT_LLM_*
bun install
bun run assistant
```

При первом запуске на пустой БД ассистент автоматически проиндексирует FAQ + docs.

## REPL команды

| Команда            | Что делает                                                                |
|--------------------|---------------------------------------------------------------------------|
| (любой текст)      | Задать вопрос ассистенту.                                                 |
| `/ticket <id>`     | Установить контекст конкретного тикета (загрузит и привязанного user'а).  |
| `/user <id>`       | Установить контекст пользователя без тикета.                              |
| `/clear`           | Сбросить и контекст, и историю диалога.                                   |
| `/reindex`         | Принудительно пересобрать векторный индекс из FAQ + docs.                 |
| `/tools`           | Показать список доступных MCP-тулов.                                      |
| `/quit`, `/exit`   | Выйти, корректно остановив MCP-процесс.                                   |

## Acceptance-сценарии (ручной прогон)

Сценарии прогнаны на **`qwen3-embedding:0.6b` (embed, 1024d, multilingual) + `qwen3:4b-instruct-2507-q8_0` (LLM)** в Ollama. Дистанции зависят от эмбеддера — см. таблицу калибровки в `.env.example`.

### 1. RAG-only ответ из FAQ

```
Как настроить SSO?
```

Ожидание: top distance ≈ 0.83, ответ из `data/faq/sso.md` с шагами настройки (Settings → Безопасность → SSO, провайдеры Google Workspace / Microsoft 365, верификация домена). Внизу — блок «Источники:» с конкретными `.md`-файлами и диапазонами строк.

### 2. Tickets+RAG (гибрид)

```
/ticket 101
Почему я не могу зайти?
```

Ожидание: подтверждение контекста `Анна Соколова, pro, 2 open` + тикет #101. Ответ учитывает план **pro**, упоминает шаги из `data/faq/login-and-password.md` (очистить cookie, Caps Lock, блокировка после 5 попыток).

### 3. MCP в действии

```
/ticket 101
А какие у меня ещё открыты тикеты?
```

Ожидание: top distance ≈ 1.11 (нет хорошего FAQ-хита), но MCP подключён — refusal **не срабатывает**, LLM идёт в tool-loop. В REPL виден вызов `→ list_user_tickets({"user_id":"17"})`, в ответе оба открытых тикета пользователя (#101, #102).

### 4. Refusal на off-topic

```
Сколько весит средний кит?
```

Ожидание: top distance ≈ 1.26 (значительно выше порога 1.05), но MCP подключён — поэтому hard-refusal не срабатывает. LLM получает «нерелевантный» контекст и сам отвечает: «Не знаю. Это не относится к функционалу PixelDesk.» — soft-refusal через системный промпт.

> **Гибридный refusal.** Hard-refusal (по distance, до LLM) применяется только в чисто RAG-only режиме (без MCP-тулов). Когда MCP-тулы подключены, ассистент доверяет LLM — он либо ответит по контексту, либо позовёт тулу, либо честно откажется. Это убирает ложные отказы по сценарию 3.

### Заметка про эмбеддеры

`qwen3-embedding` — multilingual, в топе MTEB на 2026, отлично работает с русским. Альтернативы:

| Модель                | Dim  | Multilingual | Замечания                                  |
|-----------------------|-----:|:------------:|--------------------------------------------|
| `qwen3-embedding:0.6b`| 1024 | ✅            | **рекомендованная**, batchSize 1+ безопасно |
| `bge-m3`              | 1024 | ✅            | в Ollama бывает NaN на batch — try batchSize=1, всё равно может ломаться |
| `mxbai-embed-large`   | 1024 | (en-bias)    | контекст 512 токенов — нужен короткий чанк или batchSize=1 |
| `nomic-embed-text`    |  768 | (en-bias)    | плохо с русскими + английскими аббревиатурами |

Чтобы переключиться на другую модель — задайте в `.env`:
- `ASSISTANT_EMBEDDING_MODEL`
- `ASSISTANT_EMBEDDING_DIMENSION`
- `ASSISTANT_EMBEDDING_BATCH_SIZE` (1 для bge-m3 / mxbai)
- `ASSISTANT_DB_PATH` (новый путь, нельзя смешивать вектора разной размерности)
- `SUPPORT_REFUSAL_DISTANCE_THRESHOLD` (откалибруйте под distance-шкалу нового эмбеддера)

## Тесты

```bash
bun test
```

Покрытие:

- `src/db.test.ts` — smoke-тест initDb (chunks + chunk_vectors).
- `src/domain/services/crm-repository.test.ts` — методы `getUser` / `getTicket` / `listUserTickets`, edge cases.
- `src/domain/services/support-context-service.test.ts` — все ветки `loadContext` (с тикетом, только user, missing, битая ссылка).
- `src/domain/services/support-system-prompt.test.ts` — снапшоты формата карточки.
- `src/domain/services/support-config.test.ts` — дефолты, override, валидация.
- `src/mcp/support-crm-server.test.ts` — **integration**: спавним сервер, дёргаем 3 тула через `McpClientService`.
- Тесты «коробки» (chunkers, docs-indexer, sqlite-vector-index, ollama-embedder, assistant-orchestrator) — унаследованы из донора.

## Out of scope

- Web/Telegram/HTTP интерфейсы — только REPL.
- Аутентификация и проверка прав — учебный проект, доверяем введённому контексту.
- Persistence истории диалога — только in-memory.
- Write-операции в CRM через MCP (`update_ticket`, `add_comment`) — только read-only.
- Метрики, телеметрия — намеренно вычищены.

## Структура

```
.ai/
  prd/support-assistant.md         — продуктовое описание
  plans/support-assistant.md       — tracer-bullet план из 4 фаз
data/
  faq/*.md                         — корпус FAQ (русский)
  docs/*.md                        — пользовательская документация
  crm.json                         — пользователи и тикеты
src/
  api/{ollama,openai}/             — клиенты LLM/embedding (вендор)
  domain/{ports,services}/         — оркестратор, индексер, MCP-клиент,
                                     CrmRepository, SupportContextService,
                                     SupportSystemPrompt, support-config
  mcp/                             — наш support-crm-server (MCP-сервер
                                     поверх CrmRepository)
  presentation/repl/               — REPL и slash-парсер
  storage/sqlite/                  — sqlite-vec индекс
  support-assistant.ts             — entry point
```

## Документация

- PRD: `.ai/prd/support-assistant.md`
- План: `.ai/plans/support-assistant.md`
