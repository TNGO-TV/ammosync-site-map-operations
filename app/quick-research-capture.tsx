"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  OWNER_CAPTURE_MAX_PAYLOAD_BYTES,
  type OwnerCaptureCategory,
  type OwnerCapturePublicConfiguration,
  type OwnerCaptureQueueSnapshot,
} from "@/lib/owner-research-capture-contract";
import {
  encryptOwnerCapture,
  ownerCaptureDraftIdentity,
  type EncryptedOwnerCapture,
  type OwnerCaptureDraft,
} from "@/lib/owner-research-capture-crypto";
import { postEncryptedOwnerCapture } from "@/lib/owner-research-capture-client";
import styles from "./quick-research-capture.module.css";

type CaptureMode = "LINK" | "FILE" | "NOTE";

const captureModes: Array<{ mode: CaptureMode; label: string; hint: string }> = [
  { mode: "LINK", label: "Link", hint: "Article, report or source page" },
  { mode: "FILE", label: "File or photo", hint: "PDF, document, sheet or image" },
  { mode: "NOTE", label: "Quick note", hint: "Something worth investigating" },
];

const emptyQueue: OwnerCaptureQueueSnapshot = {
  counts: { queued: 0, reading: 0, needsYou: 0, ready: 0, issue: 0 },
  snapshotAt: "",
  oldestQueuedAt: null,
  lastActivityAt: null,
  recent: [],
};

function responseMessage(value: unknown, fallback: string): string {
  if (value && typeof value === "object" && "message" in value && typeof value.message === "string") {
    return value.message;
  }
  return fallback;
}

function recentStatus(status: string): string {
  if (status === "READING") return "Reading";
  if (status === "READY") return "Ready";
  if (status === "NEEDS_YOU") return "Needs you";
  if (status === "ISSUE") return "Issue";
  return "Saved privately";
}

function recentGuidance(status: string, safeCode: string | null): string | null {
  if (safeCode === "LANE_REVIEW_REQUIRED") return "Choose how this material should be analysed.";
  if (safeCode === "SOURCE_REVIEW_REQUIRED") return "Confirm the source and its relationship to the original.";
  if (safeCode === "RIGHTS_NOT_CURRENT") return "Confirm the current private-use rights before analysis.";
  if (safeCode === "UNSUPPORTED_CAPTURE") return "Use the original file, a supported document, or a complete HTTPS link.";
  if (safeCode === "CIPHERTEXT_INVALID") return "The encrypted evidence failed its integrity check; keep the original for review.";
  if (safeCode === "DELIVERY_TEMPORARY") return "The engine connection paused; run processing again from the owner computer.";
  if (status === "NEEDS_YOU") return "Owner review is required before this can enter an analysis lane.";
  if (status === "ISSUE") return "Check the owner engine connection, then retry processing.";
  return null;
}

function queueUpdatedLabel(snapshotAt: string): string {
  if (!snapshotAt) return "Status not loaded";
  const timestamp = new Date(snapshotAt);
  if (!Number.isFinite(timestamp.valueOf())) return "Status not loaded";
  return "Updated " + timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function QuickResearchCapture() {
  const [mode, setMode] = useState<CaptureMode>("LINK");
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<OwnerCaptureCategory>("AUTO");
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"success" | "error" | "">("");
  const [saving, setSaving] = useState(false);
  const [queue, setQueue] = useState<OwnerCaptureQueueSnapshot>(emptyQueue);
  const [refreshingQueue, setRefreshingQueue] = useState(false);
  const [queueNotice, setQueueNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingCapture = useRef<{ draftIdentity: string; sealed: EncryptedOwnerCapture } | null>(null);

  const canSave = mode === "LINK"
    ? link.trim().length > 0
    : mode === "NOTE"
      ? note.trim().length > 0
      : file !== null;

  function changeMode(next: CaptureMode) {
    setMode(next);
    setNotice("");
    setNoticeKind("");
  }

  const refreshQueue = useCallback(async () => {
    setRefreshingQueue(true);
    try {
      const response = await fetch("/api/operations/research-captures", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("queue unavailable");
      setQueue(await response.json() as OwnerCaptureQueueSnapshot);
      setQueueNotice("");
    } catch {
      setQueueNotice("Inbox status is temporarily unavailable. Your durable receipts remain intact.");
    } finally {
      setRefreshingQueue(false);
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refreshQueue(), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshQueue();
    }, 30_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshQueue();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshQueue]);

  useEffect(() => () => {
    pendingCapture.current?.sealed.ciphertext.fill(0);
    pendingCapture.current = null;
  }, []);

  async function privateConfiguration(): Promise<OwnerCapturePublicConfiguration> {
    const response = await fetch("/api/operations/research-captures/config", {
      cache: "no-store",
      credentials: "same-origin",
    });
    const value = await response.json().catch(() => null) as unknown;
    if (!response.ok) throw new Error(responseMessage(value, "The private inbox is temporarily unavailable."));
    return value as OwnerCapturePublicConfiguration;
  }

  async function draft(): Promise<OwnerCaptureDraft> {
    if (mode === "LINK") {
      const source = link.trim();
      if (source.length > 4_096) throw new Error("That URL is too long.");
      let url: URL;
      try {
        url = new URL(source);
      } catch {
        throw new Error("Enter a complete HTTPS URL.");
      }
      if (url.protocol !== "https:" || url.username || url.password) {
        throw new Error("Private link capture accepts complete HTTPS URLs without embedded credentials.");
      }
      return {
        kind: "URL",
        category,
        title,
        payload: new TextEncoder().encode(url.href),
        originalName: null,
        mediaType: "text/uri-list;charset=utf-8",
      };
    }
    if (mode === "NOTE") {
      const source = note.trim();
      if (source.length > 131_072) throw new Error("That note is too long for quick capture.");
      return {
        kind: "NOTE",
        category,
        title,
        payload: new TextEncoder().encode(source),
        originalName: "owner-note.txt",
        mediaType: "text/plain;charset=utf-8",
      };
    }
    if (!file) throw new Error("Choose a file or photo first.");
    if (file.size > OWNER_CAPTURE_MAX_PAYLOAD_BYTES) {
      throw new Error("This file is larger than the private 16 MB capture limit. Add larger files to the Drive research folder.");
    }
    return {
      kind: "FILE",
      category,
      title,
      payload: new Uint8Array(await file.arrayBuffer()),
      originalName: file.name,
      mediaType: file.type || "application/octet-stream",
    };
  }

  async function submitCapture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setNotice("");
    setNoticeKind("");
    let captureDraft: OwnerCaptureDraft | null = null;
    try {
      captureDraft = await draft();
      const draftIdentity = await ownerCaptureDraftIdentity(captureDraft);
      let pending = pendingCapture.current;
      if (pending && pending.draftIdentity !== draftIdentity) {
        pending.sealed.ciphertext.fill(0);
        pendingCapture.current = null;
        pending = null;
      }
      if (!pending) {
        const configuration = await privateConfiguration();
        pending = {
          draftIdentity,
          sealed: await encryptOwnerCapture(captureDraft, configuration),
        };
        pendingCapture.current = pending;
      }
      const sealed = pending.sealed;
      const receipt = await postEncryptedOwnerCapture(sealed);
      pendingCapture.current = null;
      sealed.ciphertext.fill(0);
      setNotice(receipt.disposition === "ALREADY_SAVED"
        ? "Already saved privately · the original receipt is intact."
        : "Saved privately · queued now.");
      setNoticeKind("success");
      setLink("");
      setNote("");
      setTitle("");
      setCategory("AUTO");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      await refreshQueue();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The encrypted capture could not be saved.");
      setNoticeKind("error");
    } finally {
      captureDraft?.payload.fill(0);
      setSaving(false);
    }
  }

  return (
    <section className={styles.console} aria-labelledby="quick-capture-title">
      <div className={styles.composer}>
        <header className={styles.heading}>
          <div>
            <p>Private owner inbox</p>
            <h2 id="quick-capture-title">Feed the engine.</h2>
          </div>
          <span><i /> Owner only</span>
        </header>

        <nav className={styles.modeTabs} aria-label="Research type">
          {captureModes.map((item) => (
            <button
              key={item.mode}
              type="button"
              aria-pressed={mode === item.mode}
              className={mode === item.mode ? styles.activeMode : ""}
              onClick={() => changeMode(item.mode)}
            >
              <strong>{item.label}</strong>
              <small>{item.hint}</small>
            </button>
          ))}
        </nav>

        <form onSubmit={submitCapture} className={styles.captureForm}>
          {mode === "LINK" && (
            <label className={styles.primaryField}>
              <span>Paste a URL</span>
              <input
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="https://…"
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            </label>
          )}

          {mode === "NOTE" && (
            <label className={styles.primaryField}>
              <span>What should the engine investigate?</span>
              <textarea
                placeholder="Capture the observation, idea or question while it is fresh…"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          )}

          {mode === "FILE" && (
            <div className={styles.fileField}>
              <input
                ref={fileInput}
                type="file"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
              <button type="button" onClick={() => fileInput.current?.click()}>
                <span aria-hidden="true">＋</span>
                <strong>{file ? file.name : "Choose a file or take a photo"}</strong>
                <small>{file ? `${Math.max(1, Math.ceil(file.size / 1024))} KB selected` : "PDF, Word, spreadsheet, image or text"}</small>
              </button>
            </div>
          )}

          <details className={styles.details}>
            <summary>Add details <span>optional</span></summary>
            <div>
              <label>
                <span>Title or source</span>
                <input
                  type="text"
                  maxLength={160}
                  placeholder="Leave blank to detect it"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label>
                <span>Research type</span>
                <select value={category} onChange={(event) => setCategory(event.target.value as OwnerCaptureCategory)}>
                  <option value="AUTO">Auto-detect</option>
                  <option value="PRICE_LISTS">Price list</option>
                  <option value="SKU_CATALOGS">SKU or catalogue</option>
                  <option value="DISTRIBUTOR_NOTICES">Distributor notice</option>
                  <option value="NEWS_REPORTS">News or report</option>
                  <option value="RIGHTS_NOTES">Rights or source note</option>
                </select>
              </label>
            </div>
          </details>

          <div className={styles.policy} aria-label="Capture policy">
            <span>Retain privately <b>Yes</b></span>
            <span>Extraction eligible <b>After local checks</b></span>
            <span>Customer publication <b>Never</b></span>
          </div>

          <button className={styles.saveButton} type="submit" disabled={!canSave || saving}>
            <span>{saving ? "Encrypting and saving…" : "Save privately"}</span><b aria-hidden="true">→</b>
          </button>

          {notice && (
            <p className={noticeKind === "success" ? styles.successNotice : styles.errorNotice} role="status">
              {notice}
            </p>
          )}
        </form>
      </div>

      <aside className={styles.inbox} aria-label="Research inbox status">
        <header>
          <div><p>Research inbox</p><strong>Fast capture</strong></div>
          <button type="button" onClick={() => void refreshQueue()} disabled={refreshingQueue}>
            {refreshingQueue ? "Checking…" : "Refresh"}
          </button>
        </header>
        <div className={styles.inboxState}>
          <span aria-hidden="true">01</span>
          <div>
            <strong>{queue.counts.reading > 0 ? "The engine is reading now" : "Save it while you are researching"}</strong>
            <p>Phone and laptop captures queue safely. Processing runs from the private owner engine and cannot affect customers or commerce.</p>
          </div>
        </div>
        <dl>
          <div><dt>Queued</dt><dd>{queue.counts.queued}</dd></div>
          <div><dt>Reading</dt><dd>{queue.counts.reading}</dd></div>
          <div><dt>Needs you</dt><dd>{queue.counts.needsYou}</dd></div>
          <div><dt>Ready</dt><dd>{queue.counts.ready}</dd></div>
          <div><dt>Issue</dt><dd>{queue.counts.issue}</dd></div>
        </dl>
        <div className={styles.queueMeta}>
          <span>{queueUpdatedLabel(queue.snapshotAt)}</span>
          <span>{queue.oldestQueuedAt ? "Waiting items are preserved" : "No waiting items"}</span>
        </div>
        {queueNotice ? <p className={styles.queueNotice} role="status">{queueNotice}</p> : null}
        {queue.recent.length > 0 ? (
          <ol className={styles.recentList} aria-label="Recent private captures">
            {queue.recent.slice(0, 5).map((item) => {
              const guidance = recentGuidance(item.status, item.safeCode);
              return (
                <li key={item.submissionId} data-status={item.status}>
                  <div>
                    <span><i /> {recentStatus(item.status)}</span>
                    {guidance ? <em>{guidance}</em> : null}
                  </div>
                  <small>{new Date(item.receivedAt).toLocaleString()} · …{item.submissionId.slice(-6)}</small>
                </li>
              );
            })}
          </ol>
        ) : (
          <footer><i /> Your recent private receipts will appear here.</footer>
        )}
      </aside>
    </section>
  );
}
