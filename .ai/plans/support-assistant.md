# Plan: Support Assistant (День 33)

> Source PRD: `.ai/prd/support-assistant.md`

## Architectural decisions

Durable decisions that apply across all phases:

- **Stack:** Bun + TypeScript. `OllamaEmbedder` (dim 768) + `OpenAIAssistantLLMClient` + sqlite-vec.
- **Project structure:** наследуется от донора (`ai_advent_challenge.master`): `src/domain/{ports,services}`, `src/api/{ollama,openai}`, `src/storage/sqlite`, `src/presentation/repl`.
- **Data layout:**
  - `data/faq/*.md` — FAQ-корпус (русский, ~12 файлов).
  - `data/docs/*.md` — пользовательская документация (русский, ~6 файлов).
  - `data/crm.json` — CRM с массивами `users` и `tickets`.
  - `data/support.db` — sqlite-vec индекс (создаётся при первой индексации).
- **MCP server contract:**
  - Отдельный stdio-процесс, запускается основным процессом через `McpClientService`.
  - 3 read-only тула: `get_user(user_id)`, `get_ticket(ticket_id)`, `list_user_tickets(user_id, status?)`.
  - Источник данных — `data/crm.json`, доступ через `CrmRepository`.
- **Config:** свой `support-config.ts` (не трогаем `assistant-config.ts` донора). Загружается из `.env`.
- **REPL slash-команды:** `/ticket <id>`, `/user <id>`, `/clear`, `/reindex`, `/tools`, `/quit`.
- **Language:** контент и системные сообщения на русском.
- **Refusal:** `RetrievalRefusalPolicy` из коробки активна по умолчанию.
- **Hybrid context model:** при выставленном `/ticket` или `/user` карточка контекста предзагружается в system prompt; MCP-тулы остаются доступны для tool-loop-доуточнения.

---

## Phase 1: Forked & talks

**User stories:** 1, 2, 3, 7, 8, 18, 20, 21, 27 (черновой README).

### What to build

Тонкий end-to-end слайс «REPL отвечает по FAQ»:

- Клонировать `ai_advent_challenge.master` в текущий репозиторий, агрессивно вычистить нерелевантные подсистемы (telegram-бот, scheduler, evaluation-сервисы, day21–31, всё про task/session/profile/memory/dual/cost/judge/chat/context).
- Заменить `assistant.ts` донора на `support-assistant.ts`: новый системный промпт «AI-ассистент поддержки PixelDesk», то же tool-loop-ядро без MCP пока.
- Заменить корпус данных донора на свой: ~12 FAQ + ~6 docs markdown-файлов про PixelDesk.
- Свой `support-config.ts` с путями к `data/faq`, `data/docs`, `data/support.db`.
- Авто-реиндекс при пустой БД на первом запуске.
- Демо: запуск, вопрос про SSO, ответ из FAQ с цитатой источника.
- Черновой README с минимальной инструкцией запуска.

### Acceptance criteria

- [ ] Репо содержит только нужный код из донора; всё remove'нутое явно перечислено в коммит-сообщении (или серии коммитов).
- [ ] `bun run assistant` запускается без ошибок, печатает баннер с конфигом.
- [ ] При первом запуске на пустой БД индексирует FAQ + docs автоматически.
- [ ] Запрос «Как настроить SSO?» возвращает осмысленный ответ + блок «Источники:» со ссылками на конкретные markdown-файлы и диапазоны строк.
- [ ] Запрос про несуществующую тему отвечает RAG-результатом, основанным на найденных чанках (refusal проверяем в Фазе 4 явно).
- [ ] Тесты донора, относящиеся к сохранённым модулям, проходят (`bun test`).
- [ ] README объясняет: prerequisites (Ollama, OpenAI-compat ключ), `.env`, команды запуска.

---

## Phase 2: Context inside

**User stories:** 4, 5, 9, 10, 11, 12, 15, 23, 24, 25.

### What to build

Тонкий end-to-end слайс «контекст тикета учитывается, MCP пока не задействован»:

- `data/crm.json` с 3 пользователями (free/pro/team) и 7 тикетами разной природы.
- `CrmRepository` — глубокий модуль доступа к данным с in-memory кэшем; интерфейс: `getUser`, `getTicket`, `listUserTickets`.
- `SupportContextService` — координирует загрузку контекста, возвращает `SupportContext | null`.
- `SupportSystemPrompt` — чистая функция-форматтер: `SupportContext | null → string`.
- Slash-команды `/ticket <id>`, `/user <id>`, `/clear` в REPL.
- Контекст инжектится в системный промпт перед каждым вопросом (пока через прямой вызов `CrmRepository`, без MCP).
- Юнит-тесты на `CrmRepository`, `SupportContextService`, снапшот-тест на `SupportSystemPrompt`.

### Acceptance criteria

- [ ] `/ticket 42` подтверждает в REPL, какой тикет и пользователь установлены.
- [ ] После `/ticket 42` вопрос «почему я не могу зайти?» получает ответ, в котором видны и план пользователя, и упоминание описания тикета, и цитаты из FAQ про вход.
- [ ] `/user 17` без тикета устанавливает только пользователя.
- [ ] `/clear` сбрасывает и контекст, и историю диалога.
- [ ] При установке несуществующего `ticketId` или `userId` REPL печатает понятную ошибку, контекст не меняется.
- [ ] Все юнит-тесты Фазы 2 проходят (`CrmRepository`: 4+ кейса, `SupportContextService`: 4 ветки, `SupportSystemPrompt`: 3 снапшота).

---

## Phase 3: MCP wired

**User stories:** 6, 14, 16, 19, 22, 26.

### What to build

Тонкий end-to-end слайс «контекст по-прежнему предзагружен, но CRM теперь ходит через настоящий MCP-сервер; LLM может сам доуточнять через tool-loop»:

- Реализовать `support-crm-server.ts`: stdio-процесс, оборачивающий `CrmRepository` в три MCP-тула с правильным JSON Schema.
- Поднять MCP-соединение из основного процесса через `McpClientService` (как в `assistant.ts` донора с git-тулами).
- Зарегистрировать tool-executor в `AssistantOrchestrator`, чтобы LLM мог звать тулы во время ответа.
- Slash-команда `/tools` показывает список доступных MCP-тулов.
- Корректное завершение MCP-процесса при `/quit` и `SIGTERM`.
- Tool-вызовы LLM логируются в REPL (`→ list_user_tickets(...)`, `← <result>`).
- Integration-тест: спавним сервер, подключаемся `McpClientService`, дёргаем 3 тула.

### Acceptance criteria

- [ ] При запуске основного процесса MCP-сервер поднимается; в логе видна строка о количестве доступных тулов.
- [ ] `/tools` печатает 3 ожидаемых тула с описаниями.
- [ ] `/ticket 42`, затем «а что у меня ещё открыто?» — в REPL виден вызов `→ list_user_tickets(...)` и ответ, основанный на полученных данных.
- [ ] `/quit` корректно завершает MCP-процесс (нет зомби).
- [ ] Если MCP-сервер не стартовал, ассистент выводит warning и продолжает работать в RAG-only режиме.
- [ ] Integration-тест на `SupportCrmMcpServer` проходит через `McpClientService` (3 тула вызываются и возвращают ожидаемые поля).

---

## Phase 4: Refusal & polish

**User stories:** 13, 17, 27 (полный README с 4 acceptance-сценариями).

### What to build

Финальная полировка и явная проверка отказа:

- Slash-команда `/reindex` для ручной переиндексации.
- Убедиться, что `RetrievalRefusalPolicy` активна с разумным порогом; наличие в FAQ намеренной «дыры» (например, нет ответа про интеграцию с Adobe) для воспроизведения отказа.
- Финальный README с разделами: о проекте, prerequisites, `.env.example`, slash-команды, 4 acceptance-сценария с ожидаемым поведением, ограничения (нет write-тулов, нет auth, нет multi-user).

### Acceptance criteria

- [ ] `/reindex` пересобирает индекс без перезапуска процесса; после правки FAQ-файла ответы меняются.
- [ ] Запрос «когда вы добавите интеграцию с Adobe?» возвращает явный отказ, а не выдуманный ответ.
- [ ] README содержит все 4 acceptance-сценария дословно с ожидаемым результатом.
- [ ] Все 4 acceptance-сценария проходят на ручном прогоне (или явно отмечено, какой блокирован отсутствием Ollama/LLM).
- [ ] Полная сборка: `bun typecheck` зелёный, `bun test` зелёный.
