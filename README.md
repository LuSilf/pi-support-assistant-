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

Эти сценарии демонстрируют ключевые свойства ассистента и реально проходят на стенде с **Ollama + `nomic-embed-text` (embed) + `qwen3:4b-instruct-2507-q8_0` (LLM)**. Дистанции в выводе зависят от эмбеддера; формулировки вопросов подобраны под `nomic-embed-text` — для другого эмбеддера может потребоваться скорректировать `SUPPORT_REFUSAL_DISTANCE_THRESHOLD` или сами вопросы.

### 1. RAG-only ответ из FAQ

```
Не могу войти после смены пароля. Что делать?
```

Ожидание: top distance ≈ 0.50, ответ из `data/faq/login-and-password.md` со списком шагов (очистить cookie, проверить Caps Lock, использовать SSO если включён). Внизу — блок «Источники:» со ссылкой на конкретный `.md`-файл и диапазон строк.

### 2. Tickets+RAG (гибрид)

```
/ticket 101
Почему я не могу зайти?
```

Ожидание: подтверждение контекста `Анна Соколова, pro, 2 open` + тикет #101. Ответ учитывает, что у Анны **pro**-план без SSO, и предлагает шаги из FAQ login-страницы. Цитирует `data/faq/login-and-password.md`. Top distance ≈ 0.69.

### 3. MCP в действии

```
/ticket 101
А какие у меня ещё открыты тикеты?
```

Ожидание: в REPL виден вызов `→ list_user_tickets({"user_id":"17"})` через MCP, в ответе — оба открытых тикета пользователя (#101 «Не могу войти», #102 «Хочу экспорт в Adobe XD»). LLM сам решает позвать тулу — в системном промпте есть подсказка про доступность `list_user_tickets`.

### 4. Refusal на off-topic

```
Сколько весит средний кит?
```

Ожидание: top distance ≈ 0.71 (выше порога 0.7), ассистент **не** вызывает LLM, печатает: «К сожалению, в базе знаний нет уверенного ответа на этот вопрос…». Экономит токены и предотвращает галлюцинацию.

> Refusal-механика — это distance threshold, она **не зависит от LLM**. Чем меньше `SUPPORT_REFUSAL_DISTANCE_THRESHOLD`, тем строже отказ. Подбирайте под свой эмбеддер: для `nomic-embed-text` на русском контенте 0.7 — уравновешенное значение; для `bge-m3` или `mxbai-embed-large` (другая размерность, потребует правки `db.ts`) — нужно перенастраивать.

### Известное ограничение

`nomic-embed-text` (768d) — английский по природе. На русском с английскими аббревиатурами (типа «SSO») retrieval работает посредственно: запрос «Как настроить SSO?» не находит `data/faq/sso.md` и попадает в refusal или общий ответ. Поэтому в acceptance-сценарии 1 используется чисто-русская формулировка. Для production следовало бы переключиться на multilingual-эмбеддер (например, `bge-m3` 1024d или `intfloat/multilingual-e5-large`).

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
