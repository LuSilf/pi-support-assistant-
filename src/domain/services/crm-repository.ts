import { readFileSync } from "node:fs";

export type UserPlan = "free" | "pro" | "team";
export type TicketStatus = "open" | "in_progress" | "closed";
export type TicketPriority = "low" | "medium" | "high";

export type CrmUser = {
  id: string;
  name: string;
  email: string;
  plan: UserPlan;
  createdAt: string;
};

export type CrmTicketHistoryEntry = {
  at: string;
  by: "user" | "agent";
  text: string;
};

export type CrmTicket = {
  id: string;
  userId: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  history: CrmTicketHistoryEntry[];
};

export interface CrmRepository {
  getUser(id: string): CrmUser | null;
  getTicket(id: string): CrmTicket | null;
  listUserTickets(userId: string, status?: TicketStatus): CrmTicket[];
}

type RawCrmDataset = {
  users: CrmUser[];
  tickets: CrmTicket[];
};

export class JsonCrmRepository implements CrmRepository {
  private cache: RawCrmDataset | null = null;

  constructor(private readonly path: string) {}

  getUser(id: string): CrmUser | null {
    return this.load().users.find((u) => u.id === id) ?? null;
  }

  getTicket(id: string): CrmTicket | null {
    return this.load().tickets.find((t) => t.id === id) ?? null;
  }

  listUserTickets(userId: string, status?: TicketStatus): CrmTicket[] {
    const all = this.load().tickets.filter((t) => t.userId === userId);
    if (status === undefined) return all;
    return all.filter((t) => t.status === status);
  }

  private load(): RawCrmDataset {
    if (this.cache) return this.cache;
    const raw = readFileSync(this.path, "utf8");
    const parsed = JSON.parse(raw) as RawCrmDataset;
    this.cache = parsed;
    return parsed;
  }
}
