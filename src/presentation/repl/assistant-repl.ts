import readline from "node:readline";
import pc from "picocolors";

import { parseAssistantCommand, type AssistantCommand } from "./assistant-slash-parser";

export type ReplHandlers = {
  onAsk: (question: string) => Promise<void>;
  onTicket: (ticketId: string) => Promise<void>;
  onUser: (userId: string) => Promise<void>;
  onReindex: () => Promise<void>;
  onTools: () => Promise<void>;
  onClear: () => Promise<void>;
  onQuit: () => Promise<void>;
};

export type ReplOptions = {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  handlers: ReplHandlers;
};

export async function runAssistantRepl(options: ReplOptions): Promise<void> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;

  const rl = readline.createInterface({
    input,
    output,
    prompt: pc.bold(pc.cyan("support> ")),
    terminal: process.stdout.isTTY,
  });

  let quitRequested = false;

  rl.on("SIGINT", () => {
    output.write("\n");
    quitRequested = true;
    rl.close();
  });

  output.write(
    pc.dim(
      "Ассистент поддержки PixelDesk. Команды: /ticket <id>, /user <id>, /clear, /reindex, /tools, /quit. Любая строка без / — вопрос.\n",
    ),
  );
  rl.prompt();

  for await (const line of rl) {
    const command = parseAssistantCommand(line);
    if (command) {
      try {
        await dispatchCommand(command, options.handlers, output);
      } catch (err) {
        output.write(pc.red(`Ошибка: ${err instanceof Error ? err.message : String(err)}\n`));
      }
      if (command.kind === "quit") {
        quitRequested = true;
        rl.close();
        return;
      }
    }
    rl.prompt();
  }

  if (!quitRequested) {
    await options.handlers.onQuit();
  }
}

async function dispatchCommand(
  command: AssistantCommand,
  handlers: ReplHandlers,
  output: NodeJS.WritableStream,
): Promise<void> {
  switch (command.kind) {
    case "ask":
      await handlers.onAsk(command.question);
      return;
    case "ticket":
      await handlers.onTicket(command.ticketId);
      return;
    case "user":
      await handlers.onUser(command.userId);
      return;
    case "reindex":
      await handlers.onReindex();
      return;
    case "tools":
      await handlers.onTools();
      return;
    case "clear":
      await handlers.onClear();
      return;
    case "quit":
      await handlers.onQuit();
      return;
    case "error":
      output.write(pc.yellow(`${command.message}\n`));
      return;
  }
}
