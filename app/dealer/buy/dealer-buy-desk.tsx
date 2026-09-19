"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function DealerBuyDesk({ email }: { email: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading dealer offers…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(4);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=DEALER"));
      setNotice("Dealer shelf. Four Peaks Arizona locker pickup today. Not pay-the-shop. On-hand is network shelf, not your counter. There is no dealer Deliver page.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function buy(product: any, paymentMethod: "PAYMENTCO" | "AMMOSYNC_CREDIT" = "PAYMENTCO") {
    const accountId = model?.purchasingAccount?.accountId;
    if (!accountId) return;
    setBusy(true);
    const clientRequestId = crypto.randomUUID();
    try {
      const quoteBody = await readJson("/api/quotes", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          offerId: product.offer.id,
          clientRequestId,
          productId: product.id,
          quantity: qty,
          fulfillment: "PICKUP",
        }),
      });
      await readJson("/api/orders/authorize", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId,
          quoteId: quoteBody.quote.id,
          paymentMethod,
          paymentInputRef: paymentMethod === "AMMOSYNC_CREDIT" ? "sim-credit-dealer-buy" : "sim-vault-dealer-buy",
        }),
      });
      await load();
      setNotice(
        paymentMethod === "AMMOSYNC_CREDIT"
          ? `Credit pickup order placed for ${product.mpn}. Pickup is Four Peaks warehouse. There is no dealer Deliver page.`
          : `Pickup order placed for ${product.mpn}. Pickup is Four Peaks warehouse. There is no dealer Deliver page.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Order failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DealerChrome title="Dealer Buy" email={email}>
      <h1>Dealer Buy</h1>
      <p className={styles.lede}>
        Wholesale pickup from the Four Peaks Arizona locker for this dealer account.
        Locker pickup is Four Peaks Arizona today. Choosing a hub on this desk is not live.
        Boxes shown as on hand are network shelf, not your shop counter.
        This is not List stock for shops and not pay-the-shop. Money here does not pay the shop.
        Customer never sees this desk. There is no dealer Deliver page. Client Deliver is a customer rail.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {(model?.products ?? []).map((product: any) => (
          <article key={product.id} className={styles.card}>
            <small>{product.caliber}</small>
            <strong>{product.manufacturer} {product.mpn}</strong>
            <p>{money.format((product.offerPriceCents ?? 0) / 100)} / box · {product.inventoryBoxes} on network shelf</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void buy(product)}>Place pickup order</button>
              <button type="button" disabled={busy} onClick={() => void buy(product, "AMMOSYNC_CREDIT")}>Place pickup with credit</button>
            </div>
          </article>
        ))}
      </section>
    </DealerChrome>
  );
}
