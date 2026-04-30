import type {
  CrmRepository,
  TicketPriority,
  TicketStatus,
  UserPlan,
} from "./crm-repository";

const DESCRIPTION_PREVIEW_LIMIT = 500;

export type SupportContextTicket = {
  id: string;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  descriptionPreview: string;
  userId: string;
};

export type SupportContextUser = {
  id: string;
  name: string;
  email: string;
  plan: UserPlan;
  openTicketsCount: number;
};

export type SupportContext = {
  user: SupportContextUser;
  ticket?: SupportContextTicket;
};

export type LoadContextRequest = {
  ticketId?: string;
  userId?: string;
};

export class SupportContextService {
  constructor(private readonly crm: CrmRepository) {}

  loadContext(request: LoadContextRequest): SupportContext | null {
    if (request.ticketId !== undefined) {
      return this.loadByTicket(request.ticketId);
    }
    if (request.userId !== undefined) {
      return this.loadByUser(request.userId);
    }
    return null;
  }

  private loadByTicket(ticketId: string): SupportContext | null {
    const ticket = this.crm.getTicket(ticketId);
    if (!ticket) return null;

    const user = this.crm.getUser(ticket.userId);
    if (!user) return null;

    return {
      user: this.toContextUser(user.id, user.name, user.email, user.plan),
      ticket: {
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        priority: ticket.priority,
        createdAt: ticket.createdAt,
        descriptionPreview: ticket.description.slice(0, DESCRIPTION_PREVIEW_LIMIT),
        userId: ticket.userId,
      },
    };
  }

  private loadByUser(userId: string): SupportContext | null {
    const user = this.crm.getUser(userId);
    if (!user) return null;
    return {
      user: this.toContextUser(user.id, user.name, user.email, user.plan),
    };
  }

  private toContextUser(id: string, name: string, email: string, plan: UserPlan): SupportContextUser {
    const openTicketsCount = this.crm.listUserTickets(id, "open").length;
    return { id, name, email, plan, openTicketsCount };
  }
}
