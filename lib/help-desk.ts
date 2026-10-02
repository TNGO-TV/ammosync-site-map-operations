import { isUuid } from "./commerce.ts";
import {
  memberMailbox,
  sendOutboundMail,
  type MailContext,
  type MailReceipt,
  type SqlDb,
} from "./outbound-mail.ts";
import { ReviewHttpError } from "./review-error.ts";

export type HelpTicketStatus = "OPEN" | "WAITING_ON_MEMBER" | "RESOLVED";
export type HelpAuthorRole = "MEMBER" | "AUTOMATION" | "OPERATIONS";

export type HelpMessage = {
  id: string;
  ticketId: string;
  authorRole: HelpAuthorRole;
  body: string;
  createdAt: string;
};

export type HelpTicket = {
  id: string;
  memberId: string;
  subject: string;
  status: HelpTicketStatus;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type HelpThread = {
  ticket: HelpTicket;
  messages: HelpMessage[];
  mail: MailReceipt | null;
};

const TICKET_SQL = `CREATE TABLE IF NOT EXISTS help_tickets (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL,
  client_request_id TEXT NOT NULL,
  audience TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  order_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

const MESSAGE_SQL = `CREATE TABLE IF NOT EXISTS help_messages (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL,
  client_request_id TEXT NOT NULL,
  author_role TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

export function helpDeskText(value: unknown, minimum: number, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < minimum || text.length > maximum) return null;
  return text;
}

export function helpCloseRequested(body: string): boolean {
  return /^(resolved|resolve|close|closed|done)([.!]|$)/i.test(body.trim());
}

export function helpAutomationBody(input: {
  ticketId: string;
  kind: "ACK" | "FOLLOW_UP" | "CLOSE";
  subject: string;
  orderId: string | null;
}): string {
  if (input.kind === "CLOSE") {
    return `Ticket ${input.ticketId} is closed. Open a new ticket if this comes back.`;
  }
  if (input.kind === "FOLLOW_UP") {
    return `Ticket ${input.ticketId} is still open. The new reply is on the thread. Reply resolved to close it.`;
  }
  const orderLine = input.orderId ? ` Order ${input.orderId} is attached.` : "";
  return `Ticket ${input.ticketId} is open for "${input.subject}".${orderLine} Reply on this ticket to add detail. Reply resolved to close it.`;
}

async function ensureHelpDesk(db: SqlDb): Promise<void> {
  await db.prepare(TICKET_SQL).run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS help_tickets_member_request_unique ON help_tickets (member_id, client_request_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS help_tickets_member_updated_idx ON help_tickets (member_id, updated_at)").run();
  await db.prepare(MESSAGE_SQL).run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS help_messages_ticket_request_unique ON help_messages (ticket_id, client_request_id)").run();
}

function asStatus(value: string): HelpTicketStatus {
  if (value === "WAITING_ON_MEMBER" || value === "RESOLVED") return value;
  return "OPEN";
}

function asRole(value: string): HelpAuthorRole {
  if (value === "AUTOMATION" || value === "OPERATIONS") return value;
  return "MEMBER";
}

async function loadThread(db: SqlDb, ticketId: string, mail: MailReceipt | null): Promise<HelpThread> {
  const ticket = await db.prepare(`
    SELECT id, member_id AS memberId, subject, status, order_id AS orderId,
      created_at AS createdAt, updated_at AS updatedAt
    FROM help_tickets WHERE id = ? LIMIT 1
  `).bind(ticketId).first<HelpTicket>();
  if (!ticket) throw new ReviewHttpError(404, "HELP_TICKET_NOT_FOUND", "That help ticket was not found.");
  const messages = await db.prepare(`
    SELECT id, ticket_id AS ticketId, author_role AS authorRole, body, created_at AS createdAt
    FROM help_messages WHERE ticket_id = ? ORDER BY rowid ASC
  `).bind(ticketId).all<HelpMessage>();
  return {
    ticket: { ...ticket, status: asStatus(ticket.status) },
    messages: (messages.results ?? []).map((message) => ({ ...message, authorRole: asRole(message.authorRole) })),
    mail,
  };
}

async function requireOwnTicket(db: SqlDb, ticketId: string, memberId: string): Promise<HelpTicket> {
  const ticket = await db.prepare(`
    SELECT id, member_id AS memberId, subject, status, order_id AS orderId,
      created_at AS createdAt, updated_at AS updatedAt
    FROM help_tickets WHERE id = ? LIMIT 1
  `).bind(ticketId).first<HelpTicket>();
  if (!ticket || ticket.memberId !== memberId) {
    throw new ReviewHttpError(404, "HELP_TICKET_NOT_FOUND", "That help ticket was not found.");
  }
  return { ...ticket, status: asStatus(ticket.status) };
}

async function mailHelpNote(db: SqlDb, input: {
  messageId: string;
  memberId: string;
  subject: string;
  body: string;
  context?: MailContext;
}): Promise<MailReceipt> {
  const to = await memberMailbox(db, input.memberId);
  return sendOutboundMail({
    db,
    dedupeKey: `help-desk:${input.messageId}`,
    kind: "HELP_DESK",
    to,
    subject: input.subject,
    text: input.body,
    context: input.context,
  });
}

export async function listHelpTickets(db: SqlDb, memberId: string): Promise<HelpTicket[]> {
  await ensureHelpDesk(db);
  const rows = await db.prepare(`
    SELECT id, member_id AS memberId, subject, status, order_id AS orderId,
      created_at AS createdAt, updated_at AS updatedAt
    FROM help_tickets WHERE member_id = ?
    ORDER BY updated_at DESC, id DESC LIMIT 30
  `).bind(memberId).all<HelpTicket>();
  return (rows.results ?? []).map((ticket) => ({ ...ticket, status: asStatus(ticket.status) }));
}

export async function listHelpQueue(db: SqlDb): Promise<HelpTicket[]> {
  await ensureHelpDesk(db);
  const rows = await db.prepare(`
    SELECT id, member_id AS memberId, subject, status, order_id AS orderId,
      created_at AS createdAt, updated_at AS updatedAt
    FROM help_tickets
    ORDER BY updated_at DESC, id DESC LIMIT 50
  `).all<HelpTicket>();
  return (rows.results ?? []).map((ticket) => ({ ...ticket, status: asStatus(ticket.status) }));
}

export async function getHelpThreadForMember(db: SqlDb, ticketId: string, memberId: string): Promise<HelpThread> {
  await ensureHelpDesk(db);
  if (!isUuid(ticketId)) throw new ReviewHttpError(400, "HELP_TICKET_NOT_FOUND", "That help ticket was not found.");
  await requireOwnTicket(db, ticketId, memberId);
  return loadThread(db, ticketId, null);
}

export async function getHelpThreadForOperations(db: SqlDb, ticketId: string): Promise<HelpThread> {
  await ensureHelpDesk(db);
  if (!isUuid(ticketId)) throw new ReviewHttpError(400, "HELP_TICKET_NOT_FOUND", "That help ticket was not found.");
  return loadThread(db, ticketId, null);
}

export async function openHelpTicket(input: {
  db: SqlDb;
  memberId: string;
  clientRequestId: string;
  subject: string;
  body: string;
  orderId?: string | null;
  context?: MailContext;
}): Promise<HelpThread> {
  await ensureHelpDesk(input.db);
  if (!isUuid(input.clientRequestId)) {
    throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  }
  const subject = helpDeskText(input.subject, 3, 120);
  const body = helpDeskText(input.body, 3, 2000);
  if (!subject || !body) {
    throw new ReviewHttpError(400, "HELP_TEXT_INVALID", "Subject and message are required.");
  }
  const existing = await input.db.prepare(`
    SELECT id FROM help_tickets WHERE member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{ id: string }>();
  if (existing) return loadThread(input.db, existing.id, null);

  let orderId: string | null = null;
  if (input.orderId) {
    if (!isUuid(input.orderId)) throw new ReviewHttpError(400, "INVALID_ORDER", "Select a valid order.");
    const owned = await input.db.prepare(`
      SELECT id FROM commerce_orders WHERE id = ? AND member_id = ? LIMIT 1
    `).bind(input.orderId, input.memberId).first<{ id: string }>();
    if (!owned) throw new ReviewHttpError(404, "ORDER_NOT_FOUND", "That order was not found on this account.");
    orderId = input.orderId;
  }

  const openCount = await input.db.prepare(`
    SELECT COUNT(*) AS n FROM help_tickets WHERE member_id = ? AND status != 'RESOLVED'
  `).bind(input.memberId).first<{ n: number }>();
  if (Number(openCount?.n ?? 0) >= 20) {
    throw new ReviewHttpError(429, "HELP_TICKET_LIMIT", "Close an open ticket before opening another.");
  }

  const ticketId = crypto.randomUUID();
  const memberMessageId = crypto.randomUUID();
  const autoMessageId = crypto.randomUUID();
  const autoBody = helpAutomationBody({ ticketId, kind: "ACK", subject, orderId });
  await input.db.prepare(`
    INSERT INTO help_tickets (
      id, member_id, client_request_id, audience, subject, status, order_id
    ) VALUES (?, ?, ?, 'CONSUMER', ?, 'OPEN', ?)
  `).bind(ticketId, input.memberId, input.clientRequestId, subject, orderId).run();
  await input.db.prepare(`
    INSERT INTO help_messages (id, ticket_id, client_request_id, author_role, body)
    VALUES (?, ?, ?, 'MEMBER', ?)
  `).bind(memberMessageId, ticketId, input.clientRequestId, body).run();
  await input.db.prepare(`
    INSERT INTO help_messages (id, ticket_id, client_request_id, author_role, body)
    VALUES (?, ?, ?, 'AUTOMATION', ?)
  `).bind(autoMessageId, ticketId, `${input.clientRequestId}:auto`, autoBody).run();
  const mail = await mailHelpNote(input.db, {
    messageId: autoMessageId,
    memberId: input.memberId,
    subject: `AmmoSync help ${ticketId.slice(0, 8)}`,
    body: autoBody,
    context: input.context,
  });
  return loadThread(input.db, ticketId, mail);
}

export async function replyToHelpTicket(input: {
  db: SqlDb;
  ticketId: string;
  memberId: string;
  clientRequestId: string;
  body: string;
  authorRole: "MEMBER" | "OPERATIONS";
  context?: MailContext;
}): Promise<HelpThread> {
  await ensureHelpDesk(input.db);
  if (!isUuid(input.ticketId) || !isUuid(input.clientRequestId)) {
    throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "A valid ticket and request ID are required.");
  }
  const body = helpDeskText(input.body, 3, 2000);
  if (!body) throw new ReviewHttpError(400, "HELP_TEXT_INVALID", "Reply text is required.");
  const ticket = input.authorRole === "OPERATIONS"
    ? await input.db.prepare(`
        SELECT id, member_id AS memberId, subject, status, order_id AS orderId,
          created_at AS createdAt, updated_at AS updatedAt
        FROM help_tickets WHERE id = ? LIMIT 1
      `).bind(input.ticketId).first<HelpTicket>()
    : await requireOwnTicket(input.db, input.ticketId, input.memberId);
  if (!ticket) throw new ReviewHttpError(404, "HELP_TICKET_NOT_FOUND", "That help ticket was not found.");
  const status = asStatus(ticket.status);
  if (input.authorRole === "MEMBER" && status === "RESOLVED") {
    throw new ReviewHttpError(409, "HELP_TICKET_CLOSED", "This ticket is closed. Open a new one.");
  }
  const duplicate = await input.db.prepare(`
    SELECT id FROM help_messages WHERE ticket_id = ? AND client_request_id = ? LIMIT 1
  `).bind(input.ticketId, input.clientRequestId).first<{ id: string }>();
  if (duplicate) return loadThread(input.db, input.ticketId, null);

  const messageId = crypto.randomUUID();
  await input.db.prepare(`
    INSERT INTO help_messages (id, ticket_id, client_request_id, author_role, body)
    VALUES (?, ?, ?, ?, ?)
  `).bind(messageId, input.ticketId, input.clientRequestId, input.authorRole, body).run();

  let mail: MailReceipt | null = null;
  if (input.authorRole === "OPERATIONS") {
    const nextStatus: HelpTicketStatus = "WAITING_ON_MEMBER";
    await input.db.prepare(`
      UPDATE help_tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).bind(nextStatus, input.ticketId).run();
    mail = await mailHelpNote(input.db, {
      messageId,
      memberId: ticket.memberId,
      subject: `AmmoSync help ${input.ticketId.slice(0, 8)} reply`,
      body: `Ticket ${input.ticketId}\n${body}`,
      context: input.context,
    });
    return loadThread(input.db, input.ticketId, mail);
  }

  const closing = helpCloseRequested(body);
  const autoBody = helpAutomationBody({
    ticketId: input.ticketId,
    kind: closing ? "CLOSE" : "FOLLOW_UP",
    subject: ticket.subject,
    orderId: ticket.orderId,
  });
  const autoId = crypto.randomUUID();
  await input.db.prepare(`
    INSERT INTO help_messages (id, ticket_id, client_request_id, author_role, body)
    VALUES (?, ?, ?, 'AUTOMATION', ?)
  `).bind(autoId, input.ticketId, `${input.clientRequestId}:auto`, autoBody).run();
  await input.db.prepare(`
    UPDATE help_tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).bind(closing ? "RESOLVED" : "OPEN", input.ticketId).run();
  mail = await mailHelpNote(input.db, {
    messageId: autoId,
    memberId: ticket.memberId,
    subject: `AmmoSync help ${input.ticketId.slice(0, 8)}`,
    body: autoBody,
    context: input.context,
  });
  return loadThread(input.db, input.ticketId, mail);
}
