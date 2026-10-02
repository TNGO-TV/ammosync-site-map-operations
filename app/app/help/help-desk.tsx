"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

type Ticket = {
  id: string;
  subject: string;
  status: string;
  orderId: string | null;
};

type Message = {
  id: string;
  authorRole: string;
  body: string;
};

export function HelpDesk({ email }: { email: string }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [orderId, setOrderId] = useState("");
  const [reply, setReply] = useState("");
  const [notice, setNotice] = useState("Loading help tickets…");
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    const payload = await readJson("/api/help/tickets") as { tickets?: Ticket[] };
    setTickets(payload.tickets ?? []);
  }, []);

  const loadThread = useCallback(async (ticketId: string) => {
    const payload = await readJson(`/api/help/tickets/${ticketId}`) as { messages?: Message[]; ticket?: Ticket };
    setSelectedId(ticketId);
    setMessages(payload.messages ?? []);
    return payload.ticket;
  }, []);

  useEffect(() => {
    let cancelled = false;
    readJson("/api/help/tickets").then((payload) => {
      if (cancelled) return;
      const body = payload as { tickets?: Ticket[] };
      setTickets(body.tickets ?? []);
      setNotice("Help desk is ready. Open a ticket or reply on an existing one.");
    }).catch((error: unknown) => {
      if (cancelled) return;
      setNotice(error instanceof Error ? error.message : "Help desk could not load.");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function openTicket() {
    if (busy) return;
    setBusy(true);
    try {
      const thread = await readJson("/api/help/tickets", {
        method: "POST",
        body: JSON.stringify({
          clientRequestId: crypto.randomUUID(),
          subject,
          body,
          ...(orderId.trim() ? { orderId: orderId.trim() } : {}),
        }),
      }) as { ticket?: Ticket; messages?: Message[]; mail?: { status?: string } };
      await loadList();
      if (thread.ticket) {
        setSelectedId(thread.ticket.id);
        setMessages(thread.messages ?? []);
      }
      setSubject("");
      setBody("");
      setOrderId("");
      setNotice(`Ticket opened. Automation replied. Mail ${thread.mail?.status ?? "not recorded"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Ticket could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (busy || !selectedId) return;
    setBusy(true);
    try {
      const thread = await readJson(`/api/help/tickets/${selectedId}/replies`, {
        method: "POST",
        body: JSON.stringify({
          clientRequestId: crypto.randomUUID(),
          body: reply,
        }),
      }) as { messages?: Message[]; ticket?: Ticket; mail?: { status?: string } };
      setMessages(thread.messages ?? []);
      setReply("");
      await loadList();
      setNotice(`Reply stored. Ticket ${thread.ticket?.status ?? "updated"}. Mail ${thread.mail?.status ?? "not recorded"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Reply failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Help" email={email}>
      <h1>Help desk</h1>
      <p className={styles.lede}>
        Open a ticket about an order. The desk writes the ticket, posts an automated reply, and keeps the thread on this account.
      </p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        <article className={styles.card}>
          <small>New ticket</small>
          <div className={styles.row}>
            <label>
              Subject
              <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={120} />
            </label>
            <label>
              Order id
              <input value={orderId} onChange={(event) => setOrderId(event.target.value)} placeholder="Optional" />
            </label>
          </div>
          <div className={styles.row}>
            <label>
              Message
              <input value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} />
            </label>
            <button type="button" disabled={busy} onClick={() => void openTicket()}>
              {busy ? "Working…" : "Open ticket"}
            </button>
          </div>
        </article>
        <article className={styles.card}>
          <small>Your tickets</small>
          {tickets.length === 0 ? <p className={styles.empty}>No tickets yet.</p> : null}
          <ul>
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <button type="button" className={styles.secondary} onClick={() => void loadThread(ticket.id).catch((error) => setNotice(error instanceof Error ? error.message : "Could not open the ticket."))}>
                  {ticket.subject} · {ticket.status}
                </button>
              </li>
            ))}
          </ul>
        </article>
      </section>
      {selectedId ? (
        <section className={styles.layout}>
          <article className={styles.card}>
            <small>Thread</small>
            {messages.map((message) => (
              <p key={message.id}><strong>{message.authorRole}</strong> {message.body}</p>
            ))}
            <div className={styles.row}>
              <label>
                Reply
                <input value={reply} onChange={(event) => setReply(event.target.value)} maxLength={2000} />
              </label>
              <button type="button" disabled={busy} onClick={() => void sendReply()}>
                Send reply
              </button>
            </div>
            <p>Reply resolved to close the ticket.</p>
          </article>
        </section>
      ) : null}
    </PathChrome>
  );
}
