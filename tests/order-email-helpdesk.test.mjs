import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  helpAutomationBody,
  helpCloseRequested,
  listHelpTickets,
  openHelpTicket,
  replyToHelpTicket,
  getHelpThreadForMember,
} from "../lib/help-desk.ts";
import {
  buildMime,
  cloudflareEmailTransport,
  dispatchOrderConfirmation,
  httpsMailEndpoint,
  httpsMailTransport,
  ORDER_MAIL_FROM,
  resolveOrderMailTransport,
} from "../lib/outbound-mail.ts";
import { ReviewHttpError } from "../lib/review-error.ts";

const root = new URL("../", import.meta.url);
const MEMBER = "member-1";
const OTHER = "member-2";

class NodeD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new NodeD1Statement(this.database, this.sql, bindings);
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.bindings) ?? null;
  }

  async all() {
    return { results: this.database.prepare(this.sql).all(...this.bindings) };
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { success: true, meta: { changes: Number(result.changes ?? 0) } };
  }
}

function makeDb() {
  const database = new DatabaseSync(":memory:");
  database.exec(`
    CREATE TABLE team_members (id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT NOT NULL);
    CREATE TABLE commerce_orders (id TEXT PRIMARY KEY, member_id TEXT NOT NULL);
  `);
  database.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run(MEMBER, "buyer@ammosync.test", "Buyer");
  database.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run(OTHER, "other@ammosync.test", "Other");
  return { prepare(sql) { return new NodeD1Statement(database, sql); } };
}

function orderFixture(id = "11111111-1111-4111-8111-111111111111") {
  return {
    id,
    quantity: 2,
    amountCents: 2760,
    status: "ALLOCATED",
    fulfillment: "STORAGE",
    manufacturer: "Federal",
    mpn: "AE9AP",
  };
}

test("order confirmation MIME is a real message and live HTTP mail rejects unsafe endpoints", () => {
  const raw = buildMime({
    from: ORDER_MAIL_FROM,
    to: "buyer@ammosync.test",
    subject: "AmmoSync order 11111111 confirmed",
    text: "Order: 11111111-1111-4111-8111-111111111111\nBoxes: 2",
  });
  assert.match(raw, new RegExp(`From: ${ORDER_MAIL_FROM}`));
  assert.match(raw, /To: buyer@ammosync\.test/);
  assert.match(raw, /Subject: AmmoSync order 11111111 confirmed/);
  assert.match(raw, /Content-Type: text\/plain/);
  assert.match(raw, /Boxes: 2/);
  assert.equal(httpsMailEndpoint({ ORDER_CONFIRMATION_MAIL_URL: "http://mail.example", ORDER_CONFIRMATION_MAIL_TOKEN: "123456789012" }), null);
  assert.equal(httpsMailEndpoint({ ORDER_CONFIRMATION_MAIL_URL: "https://mail.example/send", ORDER_CONFIRMATION_MAIL_TOKEN: "placeholder" }), null);
  assert.equal(httpsMailEndpoint({ ORDER_CONFIRMATION_MAIL_URL: "https://user:pass@mail.example/send", ORDER_CONFIRMATION_MAIL_TOKEN: "123456789012" }), null);
  assert.equal(httpsMailEndpoint({
    ORDER_CONFIRMATION_MAIL_URL: "https://mail.example/send",
    ORDER_CONFIRMATION_MAIL_TOKEN: "real-token-value",
  })?.url, "https://mail.example/send");
});

test("order confirmation uses the Cloudflare email binding and does not send twice", async () => {
  const sent = [];
  globalThis.EmailMessage = class EmailMessage {
    constructor(from, to, raw) {
      this.from = from;
      this.to = to;
      this.raw = raw;
    }
  };
  const binding = { async send(message) { sent.push(message); } };
  const transport = resolveOrderMailTransport({}, binding);
  assert.equal(transport?.name, "cloudflare-email");
  const db = makeDb();
  const first = await dispatchOrderConfirmation({
    db,
    memberId: MEMBER,
    order: orderFixture(),
    context: { transport },
  });
  const second = await dispatchOrderConfirmation({
    db,
    memberId: MEMBER,
    order: orderFixture(),
    context: { transport },
  });
  assert.equal(first.status, "SENT");
  assert.equal(first.provider, "cloudflare-email");
  assert.equal(second.status, "SENT");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from, ORDER_MAIL_FROM);
  assert.equal(sent[0].to, "buyer@ammosync.test");
  assert.match(sent[0].raw, /Book status: ALLOCATED/);
  assert.match(sent[0].raw, /AE9AP/);

  const previous = globalThis.EmailMessage;
  delete globalThis.EmailMessage;
  try {
    const blocked = cloudflareEmailTransport({ async send() { throw new Error("should not send"); } });
    await assert.rejects(
      () => blocked.send({ from: ORDER_MAIL_FROM, to: "buyer@ammosync.test", subject: "x", text: "y" }),
      /MAIL_RUNTIME_MISSING/,
    );
  } finally {
    globalThis.EmailMessage = previous;
  }
});

test("order confirmation is blocked when no mail transport is configured", async () => {
  const db = makeDb();
  const receipt = await dispatchOrderConfirmation({
    db,
    memberId: MEMBER,
    order: orderFixture(),
    context: { environment: {} },
  });
  assert.equal(receipt.status, "BLOCKED");
  assert.equal(receipt.errorCode, "MAIL_TRANSPORT_NOT_CONFIGURED");
  assert.equal(receipt.provider, null);
});

test("HTTPS mail transport posts the confirmation and records the provider id", async () => {
  const calls = [];
  const endpoint = httpsMailEndpoint({
    ORDER_CONFIRMATION_MAIL_URL: "https://mail.example/send",
    ORDER_CONFIRMATION_MAIL_TOKEN: "real-token-value",
  });
  assert.ok(endpoint);
  const transport = httpsMailTransport(endpoint.url, endpoint.token, async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: "msg_123" }), { status: 202, headers: { "content-type": "application/json" } });
  });
  const db = makeDb();
  const receipt = await dispatchOrderConfirmation({
    db,
    memberId: MEMBER,
    order: orderFixture("22222222-2222-4222-8222-222222222222"),
    context: { transport },
  });
  assert.equal(receipt.status, "SENT");
  assert.equal(receipt.provider, "https");
  assert.equal(receipt.providerMessageId, "msg_123");
  assert.equal(calls.length, 1);
  assert.equal(String(calls[0].url), "https://mail.example/send");
  assert.match(calls[0].init.headers.authorization, /^Bearer real-token-value$/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.to, "buyer@ammosync.test");
  assert.match(body.text, /22222222-2222-4222-8222-222222222222/);
});

test("help desk opens a ticket, emails the automated reply, and loops until resolved", async () => {
  const sent = [];
  const transport = {
    name: "https",
    async send(message) {
      sent.push(message);
      return { provider: "https", providerMessageId: `help-${sent.length}` };
    },
  };
  const db = makeDb();
  const orderId = "33333333-3333-4333-8333-333333333333";
  await db.prepare("INSERT INTO commerce_orders (id, member_id) VALUES (?, ?)").bind(orderId, MEMBER).run();
  const opened = await openHelpTicket({
    db,
    memberId: MEMBER,
    clientRequestId: crypto.randomUUID(),
    subject: "Where is my order",
    body: "The vault does not show the boxes I just placed.",
    orderId,
    context: { transport },
  });
  assert.equal(opened.ticket.status, "OPEN");
  assert.equal(opened.ticket.orderId, orderId);
  assert.deepEqual(opened.messages.map((message) => message.authorRole), ["MEMBER", "AUTOMATION"]);
  assert.match(opened.messages[1].body, new RegExp(opened.ticket.id));
  assert.match(opened.messages[1].body, new RegExp(orderId));
  assert.equal(opened.mail.status, "SENT");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "buyer@ammosync.test");

  const followed = await replyToHelpTicket({
    db,
    ticketId: opened.ticket.id,
    memberId: MEMBER,
    clientRequestId: crypto.randomUUID(),
    body: "Still missing from the vault.",
    authorRole: "MEMBER",
    context: { transport },
  });
  assert.equal(followed.ticket.status, "OPEN");
  assert.equal(followed.messages.filter((message) => message.authorRole === "AUTOMATION").length, 2);
  assert.equal(sent.length, 2);

  const staff = await replyToHelpTicket({
    db,
    ticketId: opened.ticket.id,
    memberId: "ops-1",
    clientRequestId: crypto.randomUUID(),
    body: "The lot is allocated. Refresh Vault.",
    authorRole: "OPERATIONS",
    context: { transport },
  });
  assert.equal(staff.ticket.status, "WAITING_ON_MEMBER");
  assert.equal(staff.messages.at(-1).authorRole, "OPERATIONS");
  assert.equal(sent.length, 3);

  const closed = await replyToHelpTicket({
    db,
    ticketId: opened.ticket.id,
    memberId: MEMBER,
    clientRequestId: crypto.randomUUID(),
    body: "resolved",
    authorRole: "MEMBER",
    context: { transport },
  });
  assert.equal(closed.ticket.status, "RESOLVED");
  assert.match(closed.messages.at(-1).body, /closed/i);
  await assert.rejects(
    () => replyToHelpTicket({
      db,
      ticketId: opened.ticket.id,
      memberId: MEMBER,
      clientRequestId: crypto.randomUUID(),
      body: "One more thing",
      authorRole: "MEMBER",
      context: { transport },
    }),
    (error) => error instanceof ReviewHttpError && error.code === "HELP_TICKET_CLOSED",
  );
});

test("help desk hides other members' tickets and rejects an order that is not theirs", async () => {
  const db = makeDb();
  const opened = await openHelpTicket({
    db,
    memberId: MEMBER,
    clientRequestId: crypto.randomUUID(),
    subject: "Private ticket",
    body: "Only this account should see it.",
    context: { environment: {} },
  });
  await assert.rejects(
    () => getHelpThreadForMember(db, opened.ticket.id, OTHER),
    (error) => error instanceof ReviewHttpError && error.status === 404,
  );
  const visible = await listHelpTickets(db, OTHER);
  assert.equal(visible.length, 0);
  const foreignOrder = "44444444-4444-4444-8444-444444444444";
  await db.prepare("INSERT INTO commerce_orders (id, member_id) VALUES (?, ?)").bind(foreignOrder, OTHER).run();
  await assert.rejects(
    () => openHelpTicket({
      db,
      memberId: MEMBER,
      clientRequestId: crypto.randomUUID(),
      subject: "Wrong order",
      body: "This order is not mine.",
      orderId: foreignOrder,
      context: { environment: {} },
    }),
    (error) => error instanceof ReviewHttpError && error.code === "ORDER_NOT_FOUND",
  );
});

test("help automation recognizes a close reply and repeats an identical intake", async () => {
  assert.equal(helpCloseRequested("resolved"), true);
  assert.equal(helpCloseRequested("Resolved."), true);
  assert.equal(helpCloseRequested("not resolved yet"), false);
  assert.match(helpAutomationBody({ ticketId: "t1", kind: "ACK", subject: "Order", orderId: null }), /Reply resolved/);
  const db = makeDb();
  const clientRequestId = crypto.randomUUID();
  const first = await openHelpTicket({
    db,
    memberId: MEMBER,
    clientRequestId,
    subject: "Repeat",
    body: "Same request.",
    context: { environment: {} },
  });
  const second = await openHelpTicket({
    db,
    memberId: MEMBER,
    clientRequestId,
    subject: "Repeat",
    body: "Same request.",
    context: { environment: {} },
  });
  assert.equal(second.ticket.id, first.ticket.id);
  assert.equal(second.messages.length, first.messages.length);
});

test("client order path and help desk routes keep their security gates", async () => {
  const order = await readFile(new URL("lib/demo-vault-order.ts", root), "utf8");
  const authorize = await readFile(new URL("app/api/orders/authorize/route.ts", root), "utf8");
  const stripeComplete = await readFile(new URL("app/api/orders/stripe/complete/route.ts", root), "utf8");
  const stripe = await readFile(new URL("lib/stripe-sandbox.ts", root), "utf8");
  const buy = await readFile(new URL("app/app/buy/buy-desk.tsx", root), "utf8");
  const buyPage = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");
  const helpPage = await readFile(new URL("app/app/help/page.tsx", root), "utf8");
  const helpApi = await readFile(new URL("app/api/help/tickets/route.ts", root), "utf8");
  const helpReply = await readFile(new URL("app/api/help/tickets/[ticketId]/replies/route.ts", root), "utf8");
  const opsReply = await readFile(new URL("app/api/operations/help/tickets/[ticketId]/replies/route.ts", root), "utf8");
  const opsPage = await readFile(new URL("app/operations/help/page.tsx", root), "utf8");
  const wrangler = await readFile(new URL("wrangler.jsonc", root), "utf8");

  assert.match(order, /dispatchOrderConfirmation/);
  assert.match(authorize, /requireSameOriginJson/);
  assert.match(authorize, /requireActiveMember/);
  assert.match(authorize, /requirePurchasingAccount/);
  assert.match(authorize, /completeDemoVaultOrder/);
  assert.match(authorize, /AUTHORIZE_PLANE_NOT_IN_THIS_PACK/);
  assert.match(stripeComplete, /requireSameOriginJson/);
  assert.match(stripeComplete, /requireActiveMember/);
  assert.match(stripeComplete, /payment_status !== "paid"/);
  assert.match(stripe, /sk_live_/);
  assert.match(stripe, /STRIPE_LIVE_KEY_BLOCKED/);
  assert.match(buyPage, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
  assert.match(buy, /Add to cart/);
  assert.match(buy, /Release a Flare/);
  assert.match(buy, /Place order with credit/);
  assert.match(buy, /\/api\/quotes/);
  assert.match(buy, /\/api\/orders\/authorize/);
  assert.match(buy, /\/api\/orders\/stripe\/checkout/);
  assert.match(helpPage, /requireAudienceAccess\("CONSUMER", "\/app\/help"\)/);
  assert.match(helpApi, /requireSameOriginJson/);
  assert.match(helpApi, /requireActiveMember/);
  assert.match(helpReply, /authorRole: "MEMBER"/);
  assert.match(opsReply, /requireOperationsMember/);
  assert.match(opsReply, /authorRole: "OPERATIONS"/);
  assert.match(opsPage, /requireOwnerUser\("\/operations\/help"\)/);
  assert.match(wrangler, /"name": "EMAIL"/);
});
