"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import styles from "./buy-desk.module.css";

const CART_KEY = "ammosync.buyCart.v1";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type OfferTier = {
  sequence: number;
  minimumBoxes: number;
  maximumBoxes: number | null;
  quantityIncrementBoxes: number;
  pricePerBoxCents: number;
};

type Product = {
  id: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  offerPriceCents: number;
  inventoryBoxes: number;
  warehouseCode: string;
  offer: {
    id: string;
    minimumBoxes: number;
    quantityIncrementBoxes: number;
    maximumBoxes: number;
    displayUnit: string;
    fulfillmentSummary: string;
    leadTimeSummary: string;
    tiers: OfferTier[];
  };
};

type Model = {
  purchasingAccount: {
    accountId: string | null;
    accountType: string;
    canTransact: boolean;
  };
  products: Product[];
  recentOrders?: Array<{
    id: string;
    productId: string;
    quantity: number;
    amountCents: number;
    status: string;
    manufacturer: string;
    mpn: string;
  }>;
  balances?: {
    storeCreditAvailableCents?: number;
    storeCreditCents?: number;
  };
};

type CartLine = {
  productId: string;
  offerId: string;
  quantity: number;
};

function formatMoney(cents: number) {
  return money.format(cents / 100);
}

function priceFor(product: Product, quantity: number) {
  const tier = [...product.offer.tiers]
    .filter((item) => quantity >= item.minimumBoxes
      && (item.maximumBoxes === null || quantity <= item.maximumBoxes))
    .sort((a, b) => b.minimumBoxes - a.minimumBoxes)[0];
  return tier?.pricePerBoxCents ?? product.offerPriceCents;
}

function clampQty(product: Product, raw: number) {
  const min = product.offer.minimumBoxes;
  const max = Math.min(product.offer.maximumBoxes, product.inventoryBoxes, 50);
  const step = product.offer.quantityIncrementBoxes || 1;
  let qty = Math.max(min, Math.min(max, raw));
  qty = min + Math.round((qty - min) / step) * step;
  return Math.max(min, Math.min(max, qty));
}

function readCart(): CartLine[] {
  try {
    const raw = sessionStorage.getItem(CART_KEY);
    if (!raw) return [];
    const value = JSON.parse(raw) as CartLine[];
    if (!Array.isArray(value)) return [];
    return value.filter((line) => line && typeof line.productId === "string" && Number.isInteger(line.quantity));
  } catch {
    return [];
  }
}

async function readJson(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.message === "string" ? body.message : `Request failed (${response.status})`);
  }
  return body;
}

export function BuyDesk({
  email,
  accessVia,
  membershipLabel,
}: {
  email: string;
  accessVia: "owner" | "membership";
  membershipLabel: string | null;
}) {
  const [model, setModel] = useState<Model | null>(null);
  const [loadError, setLoadError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [fulfillment, setFulfillment] = useState<"STORAGE" | "PICKUP">("STORAGE");
  const [notice, setNotice] = useState("Loading live offers…");
  const [busy, setBusy] = useState(false);
  const [qtyDraft, setQtyDraft] = useState<Record<string, number>>({});

  const persist = useCallback((next: CartLine[]) => {
    setCart(next);
    try {
      sessionStorage.setItem(CART_KEY, JSON.stringify(next));
    } catch {
      // Cart still works for this tab if storage is blocked.
    }
  }, []);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const payload = await readJson("/api/model?audience=CONSUMER");
      setModel(payload as Model);
      if (!payload.purchasingAccount?.accountId) {
        setNotice("Account loaded without a purchasing book. Refresh once, then place the order.");
      } else if (!payload.purchasingAccount?.canTransact) {
        setNotice("Account loaded. This book cannot transact yet.");
      } else {
        setNotice("Offers loaded. Add boxes, keep fulfillment on vault, then Place order.");
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load offers.");
    }
  }, []);

  useEffect(() => {
    setCart(readCart());
    void load();
  }, [load]);

  const products = model?.products ?? [];
  const productMap = useMemo(() => new Map(products.map((item) => [item.id, item])), [products]);

  const cartRows = cart
    .map((line) => {
      const product = productMap.get(line.productId);
      if (!product) return null;
      const unit = priceFor(product, line.quantity);
      return { line, product, unit, total: unit * line.quantity };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const cartTotal = cartRows.reduce((sum, row) => sum + row.total, 0);

  function addProduct(product: Product) {
    const quantity = clampQty(product, qtyDraft[product.id] ?? product.offer.minimumBoxes);
    const existing = cart.find((line) => line.productId === product.id);
    const nextQty = clampQty(product, (existing?.quantity ?? 0) + quantity);
    persist([
      ...cart.filter((line) => line.productId !== product.id),
      { productId: product.id, offerId: product.offer.id, quantity: nextQty },
    ]);
    setNotice(`Added ${product.manufacturer} ${product.mpn} · ${nextQty} boxes.`);
  }

  function setLineQty(productId: string, quantity: number) {
    const product = productMap.get(productId);
    if (!product) return;
    persist(cart.map((line) => (
      line.productId === productId
        ? { ...line, quantity: clampQty(product, quantity) }
        : line
    )));
  }

  function removeLine(productId: string) {
    persist(cart.filter((line) => line.productId !== productId));
  }

  async function placeOrder(paymentMethod: "PAYMENTCO" | "AMMOSYNC_CREDIT" = "PAYMENTCO") {
    if (!model?.purchasingAccount.accountId) {
      setNotice("Place order needs a purchasing account. Refresh this page once, then try again.");
      await load();
      return;
    }
    if (cartRows.length === 0) {
      setNotice("Cart is empty. Add a SKU first.");
      return;
    }
    setBusy(true);
    setNotice(paymentMethod === "AMMOSYNC_CREDIT" ? "Placing order with AmmoSync credit…" : "Placing vault order…");
    try {
      const placed: string[] = [];
      for (const row of cartRows) {
        const quoteBody = await readJson("/api/quotes", {
          method: "POST",
          body: JSON.stringify({
            accountId: model.purchasingAccount.accountId,
            offerId: row.product.offer.id,
            clientRequestId: crypto.randomUUID(),
            productId: row.product.id,
            quantity: row.line.quantity,
            fulfillment,
          }),
        });
        const quote = quoteBody.quote as { id: string };
        if (!quote?.id) throw new Error("Quote did not return an id.");
        const orderBody = await readJson("/api/orders/authorize", {
          method: "POST",
          body: JSON.stringify({
            accountId: model.purchasingAccount.accountId,
            clientRequestId: crypto.randomUUID(),
            quoteId: quote.id,
            paymentMethod,
            paymentInputRef: paymentMethod === "AMMOSYNC_CREDIT" ? "sim-credit-buy-desk" : "sim-vault-buy-desk",
          }),
        });
        const order = orderBody.order as { id?: string; status?: string } | undefined;
        placed.push(`${row.product.mpn} · ${order?.status ?? "submitted"}`);
      }
      persist([]);
      await load();
      setNotice(
        paymentMethod === "AMMOSYNC_CREDIT"
          ? `Credit order placed: ${placed.join("; ")}. Open Account to see the remaining credit.`
          : fulfillment === "PICKUP"
            ? `Order placed: ${placed.join("; ")}. Open Deliver for warehouse pickup.`
            : `Order placed: ${placed.join("; ")}. Open Vault to see the lots.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Place order failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <p className={styles.role}>Consumer app</p>
          <Link href="/app" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync Buy
          </Link>
        </div>
        <nav className={styles.nav}>
          <Link href="/app">Home</Link>
          <Link href="/app/vault">Vault</Link>
          <Link href="/app/account">Account</Link>
          <Link href={ownerSignOutPath("/app/buy")}>Sign out</Link>
        </nav>
      </header>

      <main className={styles.main}>
        <div>
          <h1>Buy</h1>
          <p className={styles.lede}>
            Live shelf for this account. Add sealed boxes to the cart, set vault or pickup,
            then place the order. Signed in as <strong>{email}</strong>
            {membershipLabel ? ` · ${membershipLabel}` : ""}
            {accessVia === "owner" ? " · owner allowlist" : ""}.
          </p>
          <p className={styles.notice}>{loadError || notice}</p>
        </div>

        <section className={styles.layout}>
          <div className={styles.shelf}>
            {products.length === 0 && !loadError ? <p className={styles.empty}>No active offers on this account yet.</p> : null}
            {products.map((product) => {
              const qty = qtyDraft[product.id] ?? product.offer.minimumBoxes;
              const unit = priceFor(product, qty);
              return (
                <article key={product.id} className={styles.card}>
                  <small>{product.caliber} · {product.packSize}-rd</small>
                  <strong>{product.manufacturer} {product.productName}</strong>
                  <p>{product.specification} · {product.mpn}</p>
                  <p className={styles.price}>
                    {formatMoney(unit)} / box
                    <span>{product.inventoryBoxes} boxes on hand · {product.warehouseCode}</span>
                  </p>
                  <p className={styles.meta}>{product.offer.fulfillmentSummary}</p>
                  <div className={styles.row}>
                    <label>
                      Qty
                      <input
                        type="number"
                        min={product.offer.minimumBoxes}
                        max={Math.min(product.offer.maximumBoxes, product.inventoryBoxes, 50)}
                        step={product.offer.quantityIncrementBoxes}
                        value={qty}
                        onChange={(event) => setQtyDraft({
                          ...qtyDraft,
                          [product.id]: Number(event.target.value),
                        })}
                      />
                    </label>
                    <button type="button" onClick={() => addProduct(product)} disabled={busy || product.inventoryBoxes < product.offer.minimumBoxes}>
                      Add to cart
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <aside className={styles.cart}>
            <h2>Cart</h2>
            {cartRows.length === 0 ? <p className={styles.empty}>Cart is empty.</p> : null}
            <ul>
              {cartRows.map((row) => (
                <li key={row.product.id}>
                  <div>
                    <strong>{row.product.manufacturer} {row.product.mpn}</strong>
                    <span>{formatMoney(row.unit)} × {row.line.quantity} = {formatMoney(row.total)}</span>
                  </div>
                  <div className={styles.row}>
                    <input
                      type="number"
                      min={row.product.offer.minimumBoxes}
                      max={Math.min(row.product.offer.maximumBoxes, row.product.inventoryBoxes, 50)}
                      step={row.product.offer.quantityIncrementBoxes}
                      value={row.line.quantity}
                      onChange={(event) => setLineQty(row.product.id, Number(event.target.value))}
                    />
                    <button type="button" onClick={() => removeLine(row.product.id)}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>
            <label className={styles.fulfill}>
              Fulfillment
              <select value={fulfillment} onChange={(event) => setFulfillment(event.target.value as "STORAGE" | "PICKUP")}>
                <option value="STORAGE">Keep in vault</option>
                <option value="PICKUP">Warehouse pickup</option>
              </select>
            </label>
            <p className={styles.total}>Total {formatMoney(cartTotal)}</p>
            <p className={styles.meta}>AmmoSync credit {formatMoney(Number(model?.balances?.storeCreditAvailableCents ?? model?.balances?.storeCreditCents ?? 0))}</p>
            <button type="button" className={styles.place} onClick={() => void placeOrder()} disabled={busy || cartRows.length === 0}>
              {busy ? "Placing order…" : "Place order"}
            </button>
            <button type="button" className={styles.place} onClick={() => void placeOrder("AMMOSYNC_CREDIT")} disabled={busy || cartRows.length === 0}>
              Place order with credit
            </button>
            {model?.recentOrders?.length ? (
              <div className={styles.orders}>
                <h3>Recent orders</h3>
                <ul>
                  {model.recentOrders.slice(0, 6).map((order) => (
                    <li key={order.id}>
                      {order.manufacturer} {order.mpn} · {order.quantity} · {formatMoney(order.amountCents)}
                      <span>{order.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>
        </section>
      </main>
    </div>
  );
}
