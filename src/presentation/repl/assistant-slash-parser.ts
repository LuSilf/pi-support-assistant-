export type AssistantCommand =
  | { kind: "ask"; question: string }
  | { kind: "ticket"; ticketId: string }
  | { kind: "user"; userId: string }
  | { kind: "reindex" }
  | { kind: "tools" }
  | { kind: "clear" }
  | { kind: "quit" }
  | { kind: "error"; message: string };

const HINT =
  "Доступные команды: /ticket <id>, /user <id>, /clear, /reindex, /tools, /quit. Любая строка без / — вопрос ассистенту.";

export function parseAssistantCommand(input: string): AssistantCommand | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  if (!trimmed.startsWith("/")) {
    return { kind: "ask", question: trimmed };
  }

  const spaceIdx = trimmed.indexOf(" ");
  const head = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
  const rest = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();

  switch (head) {
    case "/ticket": {
      if (rest.length === 0) {
        return { kind: "error", message: "/ticket требует id: /ticket <id>" };
      }
      return { kind: "ticket", ticketId: rest };
    }
    case "/user": {
      if (rest.length === 0) {
        return { kind: "error", message: "/user требует id: /user <id>" };
      }
      return { kind: "user", userId: rest };
    }
    case "/reindex":
      return { kind: "reindex" };
    case "/tools":
      return { kind: "tools" };
    case "/clear":
      return { kind: "clear" };
    case "/quit":
    case "/exit":
      return { kind: "quit" };
    default:
      return { kind: "error", message: `Неизвестная команда: ${head}. ${HINT}` };
  }
}
