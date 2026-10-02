"use client";

import { useCallback, useEffect, useState } from "react";

type Ticket = {
  id: string;
  memberId: string;
  subject: string;
  status: string;
};

type Message = {
  id: string;
  authorRole: string;
  body: string;
};

export function HelpQueue({ email }: { email: string }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [notice, setNotice] = useState("Loading the help queue…");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/operations/help/tickets", { credentials: "same-origin", headers: { accept: "application/json" } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Queue failed.");
    setTickets(Array.isArray(body.tickets) ? body.tickets : []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/operations/help/tickets", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Queue failed.");
        if (cancelled) return;
        setTickets(Array.isArray(body.tickets) ? body.tickets : []);
        setNotice("Queue loaded.");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setNotice(error instanceof Error ? error.message : "Queue failed.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function openTicket(ticketId: string) {
    const response = await fetch(`/api/operations/help/tickets/${ticketId}`, { credentials: "same-origin", headers: { accept: "application/json" } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Ticket failed.");
    setSelectedId(ticketId);
    setMessages(Array.isArray(body.messages) ? body.messages : []);
  }

  async function sendReply() {
    if (busy || !selectedId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/operations/help/tickets/${selectedId}/replies`, {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ clientRequestId: crypto.randomUUID(), body: reply }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Reply failed.");
      setMessages(Array.isArray(body.messages) ? body.messages : []);
      setReply("");
      await load();
      setNotice(`Operations reply stored. Mail ${body.mail?.status ?? "not recorded"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Reply failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: "32px 20px", color: "#152033" }}>
      <p style={{ letterSpacing: "0.16em", textTransform: "uppercase", color: "#8a6508", fontSize: 11 }}>Operations · {email}</p>
      <h1>Help desk queue</h1>
      <p>{notice}</p>
      <button type="button" onClick={() => void load().catch((error) => setNotice(error instanceof Error ? error.message : "Queue failed."))}>Refresh queue</button>
      <ul>
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <button type="button" onClick={() => void openTicket(ticket.id).catch((error) => setNotice(error instanceof Error ? error.message : "Ticket failed."))}>
              {ticket.status} · {ticket.subject}
            </button>
          </li>
        ))}
      </ul>
      {selectedId ? (
        <section>
          {messages.map((message) => (
            <p key={message.id}><strong>{message.authorRole}</strong> {message.body}</p>
          ))}
          <label>
            Operations reply
            <input value={reply} onChange={(event) => setReply(event.target.value)} maxLength={2000} />
          </label>
          <button type="button" disabled={busy} onClick={() => void sendReply()}>Send operations reply</button>
        </section>
      ) : null}
    </main>
  );
}
