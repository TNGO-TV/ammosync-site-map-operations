/**
 * Real outbound mail for order confirmation and help-desk replies.
 *
 * Sends only through a configured transport:
 * - Cloudflare Email Workers binding `EMAIL` (`send_email` in wrangler.jsonc), or
 * - HTTPS POST to `ORDER_CONFIRMATION_MAIL_URL` with `ORDER_CONFIRMATION_MAIL_TOKEN`.
 *
 * If neither transport is configured the row is stored as BLOCKED. That is not a
 * successful send. Live Stripe capture is unrelated and stays rejected in
 * `stripeTestSecret()` (`sk_live_` → STRIPE_LIVE_KEY_BLOCKED).
 */

export const ORDER_MAIL_FROM = "orders@ammosync.com";

export type MailStatus = "SENT" | "BLOCKED" | "FAILED" | "PENDING";

export type MailReceipt = {
  dedupeKey: string;
  status: MailStatus;
  provider: "cloudflare-email" | "https" | null;
  providerMessageId: string | null;
  errorCode: string | null;
};

export type MailMessage = {
  from: string;
  to: string;
  subject: string;
  text: string;
};

export type MailSendResult = {
  provider: "cloudflare-email" | "https";
  providerMessageId: string | null;
};

export type MailTransport = {
  name: "cloudflare-email" | "https";
  send(message: MailMessage): Promise<MailSendResult>;
};

export type SendEmailBinding = {
  send(message: unknown): Promise<void>;
};

export type SqlStatement = {
  bind(...values: unknown[]): SqlStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
};

export type SqlDb = {
  prepare(sql: string): SqlStatement;
};

export type MailContext = {
  environment?: Record<string, unknown>;
  emailBinding?: SendEmailBinding | null;
  transport?: MailTransport | null;
};

type MailRow = {
  dedupeKey: string;
  status: string;
  provider: string | null;
  providerMessageId: string | null;
  errorCode: string | null;
};

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS outbound_mail (
  id TEXT PRIMARY KEY NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  status TEXT NOT NULL,
  provider TEXT,
  provider_message_id TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

export function headerSafe(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/[^\x20-\x7E]/g, "").trim();
}

export function buildMime(message: MailMessage): string {
  const lines = [
    `From: ${headerSafe(message.from)}`,
    `To: ${headerSafe(message.to)}`,
    `Subject: ${headerSafe(message.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    message.text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n"),
  ];
  return lines.join("\r\n");
}

export function normalizeMailbox(value: string | null | undefined): string | null {
  if (!value) return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  if (email.endsWith(".invalid") || email.endsWith("@example.com") || email.endsWith("@example.test")) return null;
  return email;
}

export function readSendEmailBinding(value: unknown): SendEmailBinding | null {
  if (!value || typeof value !== "object" || !("send" in value)) return null;
  const send = (value as { send?: unknown }).send;
  if (typeof send !== "function") return null;
  return {
    async send(message) {
      await (send as (this: unknown, message: unknown) => unknown).call(value, message);
    },
  };
}

export function cloudflareEmailTransport(binding: SendEmailBinding): MailTransport {
  return {
    name: "cloudflare-email",
    async send(message) {
      const ctor = (globalThis as { EmailMessage?: new (from: string, to: string, raw: string) => unknown }).EmailMessage;
      if (typeof ctor !== "function") {
        throw new Error("MAIL_RUNTIME_MISSING");
      }
      await binding.send(new ctor(message.from, message.to, buildMime(message)));
      return { provider: "cloudflare-email", providerMessageId: null };
    },
  };
}

export function httpsMailTransport(url: string, token: string, fetchImpl: typeof fetch = fetch): MailTransport {
  return {
    name: "https",
    async send(message) {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: message.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
        }),
      });
      if (!response.ok) throw new Error(`MAIL_HTTP_${response.status}`);
      const payload = await response.json().catch(() => null) as { id?: unknown } | null;
      const providerMessageId = payload && typeof payload.id === "string" ? payload.id.slice(0, 120) : null;
      return { provider: "https", providerMessageId };
    },
  };
}

export function httpsMailEndpoint(environment: Record<string, unknown> | undefined): { url: string; token: string } | null {
  if (!environment) return null;
  const urlValue = environment.ORDER_CONFIRMATION_MAIL_URL;
  const tokenValue = environment.ORDER_CONFIRMATION_MAIL_TOKEN;
  if (typeof urlValue !== "string" || typeof tokenValue !== "string") return null;
  const token = tokenValue.trim();
  if (token.length < 12 || /^(change-?me|placeholder|todo|example)$/i.test(token)) return null;
  let url: URL;
  try {
    url = new URL(urlValue.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return { url: url.toString(), token };
}

export function resolveOrderMailTransport(
  environment: Record<string, unknown> | undefined,
  emailBinding: SendEmailBinding | null | undefined,
): MailTransport | null {
  if (emailBinding) return cloudflareEmailTransport(emailBinding);
  const https = httpsMailEndpoint(environment);
  if (!https) return null;
  return httpsMailTransport(https.url, https.token);
}

function changesOf(result: unknown): number {
  if (!result || typeof result !== "object") return 0;
  const meta = (result as { meta?: { changes?: number } }).meta;
  if (meta && typeof meta.changes === "number") return meta.changes;
  const changes = (result as { changes?: number }).changes;
  return typeof changes === "number" ? changes : 0;
}

function receiptFrom(row: MailRow | null, fallbackKey: string): MailReceipt {
  const status = row?.status === "SENT" || row?.status === "BLOCKED" || row?.status === "FAILED" || row?.status === "PENDING"
    ? row.status
    : "FAILED";
  const provider = row?.provider === "cloudflare-email" || row?.provider === "https" ? row.provider : null;
  return {
    dedupeKey: row?.dedupeKey ?? fallbackKey,
    status,
    provider,
    providerMessageId: row?.providerMessageId ?? null,
    errorCode: row?.errorCode ?? null,
  };
}

async function ensureOutboundMail(db: SqlDb): Promise<void> {
  await db.prepare(TABLE_SQL).run();
}

async function readMail(db: SqlDb, dedupeKey: string): Promise<MailRow | null> {
  return db.prepare(`
    SELECT dedupe_key AS dedupeKey, status, provider,
      provider_message_id AS providerMessageId, error_code AS errorCode
    FROM outbound_mail WHERE dedupe_key = ? LIMIT 1
  `).bind(dedupeKey).first<MailRow>();
}

async function claimMail(db: SqlDb, input: {
  dedupeKey: string;
  kind: string;
  to: string;
  subject: string;
  text: string;
}): Promise<"claimed" | MailRow> {
  const inserted = await db.prepare(`
    INSERT INTO outbound_mail (
      id, dedupe_key, kind, to_email, subject, body_text, status
    ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
    ON CONFLICT(dedupe_key) DO NOTHING
  `).bind(crypto.randomUUID(), input.dedupeKey, input.kind, input.to, input.subject, input.text).run();
  if (changesOf(inserted) === 1) return "claimed";
  const existing = await readMail(db, input.dedupeKey);
  if (!existing) return "claimed";
  if (existing.status === "SENT") return existing;
  const claimed = await db.prepare(`
    UPDATE outbound_mail
    SET status = 'PENDING', error_code = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE dedupe_key = ? AND status IN ('FAILED', 'BLOCKED', 'PENDING')
  `).bind(input.dedupeKey).run();
  if (changesOf(claimed) === 1) return "claimed";
  return await readMail(db, input.dedupeKey) ?? existing;
}

async function storeMail(db: SqlDb, dedupeKey: string, patch: {
  status: MailStatus;
  provider: string | null;
  providerMessageId: string | null;
  errorCode: string | null;
}): Promise<void> {
  await db.prepare(`
    UPDATE outbound_mail
    SET status = ?, provider = ?, provider_message_id = ?, error_code = ?, updated_at = CURRENT_TIMESTAMP
    WHERE dedupe_key = ?
  `).bind(patch.status, patch.provider, patch.providerMessageId, patch.errorCode, dedupeKey).run();
}

export async function sendOutboundMail(input: {
  db: SqlDb;
  dedupeKey: string;
  kind: "ORDER_CONFIRMATION" | "HELP_DESK";
  to: string | null;
  subject: string;
  text: string;
  context?: MailContext;
}): Promise<MailReceipt> {
  await ensureOutboundMail(input.db);
  const to = normalizeMailbox(input.to);
  const subject = headerSafe(input.subject).slice(0, 180) || "AmmoSync notice";
  const text = input.text.slice(0, 8000);
  const claim = await claimMail(input.db, {
    dedupeKey: input.dedupeKey,
    kind: input.kind,
    to: to ?? "missing@blocked.invalid",
    subject,
    text,
  });
  if (claim !== "claimed") return receiptFrom(claim, input.dedupeKey);
  if (!to) {
    await storeMail(input.db, input.dedupeKey, {
      status: "BLOCKED",
      provider: null,
      providerMessageId: null,
      errorCode: "MAIL_RECIPIENT_MISSING",
    });
    return receiptFrom(await readMail(input.db, input.dedupeKey), input.dedupeKey);
  }
  const transport = input.context?.transport
    ?? resolveOrderMailTransport(input.context?.environment, input.context?.emailBinding);
  if (!transport) {
    await storeMail(input.db, input.dedupeKey, {
      status: "BLOCKED",
      provider: null,
      providerMessageId: null,
      errorCode: "MAIL_TRANSPORT_NOT_CONFIGURED",
    });
    return receiptFrom(await readMail(input.db, input.dedupeKey), input.dedupeKey);
  }
  try {
    const sent = await transport.send({ from: ORDER_MAIL_FROM, to, subject, text });
    await storeMail(input.db, input.dedupeKey, {
      status: "SENT",
      provider: sent.provider,
      providerMessageId: sent.providerMessageId,
      errorCode: null,
    });
  } catch (error) {
    const code = error instanceof Error && error.message.startsWith("MAIL_")
      ? error.message.slice(0, 80)
      : "MAIL_SEND_FAILED";
    await storeMail(input.db, input.dedupeKey, {
      status: "FAILED",
      provider: transport.name,
      providerMessageId: null,
      errorCode: code,
    });
  }
  return receiptFrom(await readMail(input.db, input.dedupeKey), input.dedupeKey);
}

export function orderConfirmationText(order: {
  id: string;
  quantity: number;
  amountCents: number;
  status: string;
  fulfillment: string;
  manufacturer: string;
  mpn: string;
}): { subject: string; text: string } {
  const dollars = (Number(order.amountCents) / 100).toFixed(2);
  return {
    subject: `AmmoSync order ${order.id.slice(0, 8)} confirmed`,
    text: [
      "AmmoSync order confirmation",
      `Order: ${order.id}`,
      `SKU: ${order.manufacturer} ${order.mpn}`,
      `Boxes: ${order.quantity}`,
      `Amount USD: ${dollars}`,
      `Fulfillment: ${order.fulfillment}`,
      `Book status: ${order.status}`,
      "This confirms the order recorded on your account.",
    ].join("\n"),
  };
}

export async function memberMailbox(db: SqlDb, memberId: string): Promise<string | null> {
  const row = await db.prepare("SELECT email FROM team_members WHERE id = ? LIMIT 1")
    .bind(memberId)
    .first<{ email: string | null }>()
    .catch(() => null);
  const stored = normalizeMailbox(row?.email);
  if (stored) return stored;
  if (memberId.startsWith("owner-session:")) return normalizeMailbox(memberId.slice("owner-session:".length));
  return null;
}

export async function dispatchOrderConfirmation(input: {
  db: SqlDb;
  memberId: string;
  order: {
    id: string;
    quantity: number;
    amountCents: number;
    status: string;
    fulfillment: string;
    manufacturer: string;
    mpn: string;
  };
  context?: MailContext;
}): Promise<MailReceipt> {
  const message = orderConfirmationText(input.order);
  const to = await memberMailbox(input.db, input.memberId);
  return sendOutboundMail({
    db: input.db,
    dedupeKey: `order-confirmation:${input.order.id}`,
    kind: "ORDER_CONFIRMATION",
    to,
    subject: message.subject,
    text: message.text,
    context: input.context,
  });
}
