import type { SupportContext } from "./support-context-service";

const BASE_INSTRUCTION = [
  "Ты — AI-ассистент поддержки SaaS PixelDesk (таск-трекер для дизайнеров).",
  "Отвечай по-русски, кратко и по делу. Опирайся на контекст из FAQ и документации, который тебе дан ниже.",
  "Если ответа в контексте нет — честно скажи, что не знаешь, не выдумывай.",
].join(" ");

const CONTEXT_USAGE_HINT =
  "Если ниже есть блок [CONTEXT] — это карточка текущего тикета и пользователя. " +
  "Учитывай тариф и описание тикета при ответе. Полную переписку и список других тикетов " +
  "пользователя можно получить через MCP-тулы (get_ticket, list_user_tickets), если они доступны.";

export function formatSupportSystemPromptHeader(ctx: SupportContext | null): string {
  if (!ctx) {
    return BASE_INSTRUCTION;
  }

  const parts: string[] = [BASE_INSTRUCTION, CONTEXT_USAGE_HINT, "", "[CONTEXT]"];

  if (ctx.ticket) {
    const t = ctx.ticket;
    parts.push(
      `Тикет #${t.id} (статус: ${t.status}, приоритет: ${t.priority})`,
      `Заголовок: ${t.title}`,
      `Открыт: ${t.createdAt}`,
      "",
      "Описание тикета:",
      t.descriptionPreview,
      "",
    );
  }

  const u = ctx.user;
  parts.push(
    "Пользователь:",
    `- ID: ${u.id}`,
    `- Имя: ${u.name}`,
    `- Email: ${u.email}`,
    `- План: ${u.plan}`,
    `- Открытых тикетов: ${u.openTicketsCount}`,
  );

  return parts.join("\n");
}
