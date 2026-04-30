# Интеграции и API

## Каталог интеграций

| Сервис    | Тариф       | Что делает                                              |
|-----------|-------------|---------------------------------------------------------|
| Slack     | Все         | Уведомления о комментариях, упоминаниях, экспорте       |
| Linear    | Pro / Team  | Связывание артбордов с тикетами Linear                  |
| Jira      | Pro / Team  | Связывание артбордов с задачами Jira                    |
| Notion    | Pro / Team  | Embed-блоки PixelDesk в Notion-страницах                |
| Zapier    | Pro / Team  | Триггеры → 5000+ сервисов                               |
| Webhooks  | Team        | Отправка JSON-payload на ваш URL                        |
| REST API  | Team        | Программное управление workspace, проектами, экспортом  |

## OAuth-подключение

Все интеграции, требующие OAuth (Slack, Linear, Jira, Notion), подключаются через **Настройки → Интеграции** → «Подключить». Откроется окно провайдера для авторизации. После согласия PixelDesk получает refresh-token, scope ограничен только нужными правами.

Отозвать подключение можно в любой момент в том же разделе или на стороне провайдера.

## Webhooks

### События

- `project.created`
- `project.archived`
- `project.deleted`
- `artboard.exported`
- `comment.added`
- `comment.resolved`
- `member.invited`
- `member.removed`
- `subscription.changed`

### Формат payload

```json
{
  "event": "comment.added",
  "workspace_id": "ws_a1b2c3d4",
  "actor": { "id": "user_42", "email": "anna@studio.ru" },
  "timestamp": "2026-04-28T10:15:30Z",
  "payload": {
    "project_id": "prj_xyz",
    "artboard_id": "art_abc",
    "comment_id": "cm_123",
    "text": "..."
  }
}
```

### Подпись

Заголовок `X-Pixeldesk-Signature: sha256=<hex>`. Подпись = `HMAC-SHA256(secret, body)`. Секрет генерируется при создании webhook и виден только один раз.

### Повторные попытки

При 5xx или таймауте webhook повторяется с экспоненциальным backoff: 1, 5, 25, 125, 625 секунд (5 попыток). После — событие dropped, в логе webhook появляется запись «exhausted retries».

## REST API

Документация — `https://api.pixeldesk.io/v1/`. Аутентификация — Bearer-token, генерируется в **Настройки → Разработка → API Keys**. Rate limit: 600 запросов в минуту на токен.

Основные эндпоинты:

- `GET /workspaces/{id}` — данные workspace.
- `GET /projects` — список проектов.
- `POST /projects/{id}/exports` — запустить экспорт, ответ — task_id для polling статуса.
- `GET /audit-log` — аудит-лог (только team).

## Лимиты и квоты

- 100 одновременно активных webhooks на workspace.
- 1000 правил Zapier на workspace.
- Размер payload вебхука — до 1 МБ; больше — урезается с пометкой `truncated: true`.
