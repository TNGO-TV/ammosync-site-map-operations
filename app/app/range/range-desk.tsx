"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";
import type { DeskModel } from "../../desk-types";

export function RangeDesk({ email }: { email: string }) {
  const [data, setData] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading RangeSync…");
  const [busy, setBusy] = useState(false);
  const [sku, setSku] = useState("federal-ae9ap");
  const [boxes, setBoxes] = useState(2);
  const [rangeDate, setRangeDate] = useState("");
  const [handoff, setHandoff] = useState<"RANGE_ISSUE" | "DELIVER">("RANGE_ISSUE");

  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/range");
      setData(body);
      setNotice("Book a range day against vault boxes. Partner range issue comes later. This records the allocation on your account.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);

  async function book() {
    if (busy) return;
    setBusy(true);
    setNotice("Booking range day…");
    try {
      await readJson("/api/range", {
        method: "POST",
        body: JSON.stringify({ productId: sku, boxes, rangeDate, handoff }),
      });
      await load();
      setNotice(handoff === "RANGE_ISSUE"
        ? "Range day booked. Allocation is on your account. Partner range issue is not live."
        : "Range day booked. Deliver the allocation from Deliver when you are ready.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not book that day.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="RangeSync" email={email}>
      <h1>RangeSync</h1>
      <p className={styles.lede}>
        Pull boxes from your vault for a range day. Partner ranges come later.
        Today this books the day and records the allocation.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>
          SKU
          <select value={sku} onChange={(event) => setSku(event.target.value)}>
            {(data?.catalog ?? []).map((row) => (
              <option key={row.id} value={row.id}>{row.manufacturer} {row.mpn}</option>
            ))}
          </select>
        </label>
        <label>
          Boxes
          <input type="number" min={1} max={50} value={boxes} onChange={(event) => setBoxes(Number(event.target.value))} />
        </label>
        <label>
          Date
          <input type="date" value={rangeDate} onChange={(event) => setRangeDate(event.target.value)} />
        </label>
        <label>
          Handoff
          <select value={handoff} onChange={(event) => setHandoff(event.target.value as "RANGE_ISSUE" | "DELIVER")}>
            <option value="RANGE_ISSUE">Hold for range (later)</option>
            <option value="DELIVER">Deliver the allocation</option>
          </select>
        </label>
        <button type="button" disabled={busy} onClick={() => void book()}>{busy ? "Booking…" : "Book range day"}</button>
      </div>
      <section className={styles.layout}>
        {(data?.days ?? []).map((day) => (
          <article key={day.id} className={styles.card}>
            <small>{day.status} · {day.handoff}</small>
            <strong>{day.rangeDate}</strong>
            <p>{day.boxes} boxes · {day.productId}</p>
          </article>
        ))}
        {(data?.days ?? []).length === 0 ? <p className={styles.empty}>No range days booked.</p> : null}
      </section>
    </PathChrome>
  );
}
