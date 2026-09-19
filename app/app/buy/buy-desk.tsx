"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import styles from "./buy-desk.module.css";

const CART_KEY = "ammosync.buyCart.v1";
const DEFAULT_HUB = "FP-AZ-01";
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

type HubSite = { code: string; name: string; stateCode: string };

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
  const [hubs, setHubs] = useState<HubSite[]>([]);
  const [hubBalances, setHubBalances] = useState<Array<{ productId: string; warehouseCode: string; boxes: number }>>([]);
  const [selectedHub, setSelectedHub] = useState(DEFAULT_HUB);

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
      const [payload, network] = await Promise.all([
        readJson("/api/model?audience=CONSUMER"),
        readJson("/api/warehouses").catch(() => ({ warehouses: [], hubBalances: [] })),
      ]);
      setModel(payload as Model);
      setHubs(Array.isArray(network.warehouses) ? network.warehouses : []);
      setHubBalances(Array.isArray(network.hubBalances) ? network.hubBalances : []);
      if (!payload.purchasingAccount?.accountId) {
        setNotice("Account loaded without a purchasing book. Refresh once, then place the order.");
      } else if (!payload.purchasingAccount?.canTransact) {
        setNotice("Account loaded. This book cannot transact yet.");
      } else {
        setNotice("Offers loaded. If a hub has no stock, release a Signal. That is not a purchase.");
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load offers.");
    }
  }, []);

  useEffect(() => {
    setCart(readCart());
    const params = new URLSearchParams(window.location.search);
    if (params.get("stripe") === "cancel") {
      setNotice("Card checkout cancelled. Cart is still here.");
      window.history.replaceState({}, "", "/app/buy");
    }
    const sessionId = params.get("stripe_session");
    if (sessionId) {
      setBusy(true);
      setNotice("Confirming card payment…");
      void readJson("/api/orders/stripe/complete", {
        method: "POST",
        body: JSON.stringify({ sessionId }),
      }).then(async (body) => {
        persist([]);
        window.history.replaceState({}, "", "/app/buy");
        await load();
        const orders = Array.isArray(body.orders) ? body.orders as Array<{ status?: string; mpn?: string }> : [];
        setNotice(
          orders.length
            ? `Paid. ${orders.map((order) => `${order.mpn ?? "SKU"} · ${order.status ?? "ALLOCATED"}`).join("; ")}. Open Vault to see the lots.`
            : "Paid. Open Vault to see the lots.",
        );
      }).catch((error) => {
        setNotice(error instanceof Error ? error.message : "Stripe confirmation failed.");
      }).finally(() => setBusy(false));
      return;
    }
    void load();
  }, [load, persist]);

  const products = model?.products ?? [];
  const productMap = useMemo(() => new Map(products.map((item) => [item.id, item])), [products]);
  const boxesAtHub = useCallback((productId: string) => {
    const row = hubBalances.find((item) => item.productId === productId && item.warehouseCode === selectedHub);
    return row ? Number(row.boxes) : 0;
  }, [hubBalances, selectedHub]);
  const selectedHubName = hubs.find((site) => site.code === selectedHub)?.name ?? "Four Peaks Arizona";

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

  async function releaseSignal(product: Product) {
    if (busy) return;
    const quantity = Math.max(1, qtyDraft[product.id] ?? product.offer.minimumBoxes);
    setBusy(true);
    setNotice(`Releasing a Flare for ${product.mpn}…`);
    try {
      await readJson("/api/signals", {
        method: "POST",
        body: JSON.stringify({
          productId: product.id,
          boxes: quantity,
          warehouseCode: selectedHub,
        }),
      });
      setNotice(`Flare released for ${product.manufacturer} ${product.mpn}. Not a purchase. It is on the shop Signals board. A licensed shop can Rescue it. Nearest-shop routing is not live.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not release the Flare.");
    } finally {
      setBusy(false);
    }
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
    setNotice(paymentMethod === "AMMOSYNC_CREDIT" ? "Placing order with AmmoSync credit…" : "Starting card checkout…");
    try {
      const quotes: Array<{ id: string; clientRequestId: string; mpn: string }> = [];
      for (const row of cartRows) {
        const clientRequestId = crypto.randomUUID();
        const quoteBody = await readJson("/api/quotes", {
          method: "POST",
          body: JSON.stringify({
            accountId: model.purchasingAccount.accountId,
            offerId: row.product.offer.id,
            clientRequestId,
            productId: row.product.id,
            quantity: row.line.quantity,
            fulfillment,
          }),
        });
        const quote = quoteBody.quote as { id: string };
        if (!quote?.id) throw new Error("Quote did not return an id.");
        quotes.push({ id: quote.id, clientRequestId, mpn: row.product.mpn });
      }

      if (paymentMethod === "AMMOSYNC_CREDIT") {
        const placed: string[] = [];
        for (const quote of quotes) {
          const orderBody = await readJson("/api/orders/authorize", {
            method: "POST",
            body: JSON.stringify({
              accountId: model.purchasingAccount.accountId,
              clientRequestId: quote.clientRequestId,
              quoteId: quote.id,
              paymentMethod: "AMMOSYNC_CREDIT",
              paymentInputRef: "sim-credit-buy-desk",
            }),
          });
          const order = orderBody.order as { status?: string } | undefined;
          placed.push(`${quote.mpn} · ${order?.status ?? "submitted"}`);
        }
        persist([]);
        await load();
        setNotice(`Credit order placed: ${placed.join("; ")}. Open Account to see the remaining credit.`);
        return;
      }

      const stripe = await readJson("/api/orders/stripe/status");
      if (stripe.configured === true) {
        const checkoutBody = await readJson("/api/orders/stripe/checkout", {
          method: "POST",
          body: JSON.stringify({
            accountId: model.purchasingAccount.accountId,
            quoteIds: quotes.map((quote) => quote.id),
            clientRequestIds: quotes.map((quote) => quote.clientRequestId),
            origin: window.location.origin,
          }),
        });
        const url = (checkoutBody.checkout as { url?: string } | undefined)?.url;
        if (!url) throw new Error("Stripe Checkout did not return a URL.");
        window.location.assign(url);
        return;
      }

      const placed: string[] = [];
      for (const quote of quotes) {
        const orderBody = await readJson("/api/orders/authorize", {
          method: "POST",
          body: JSON.stringify({
            accountId: model.purchasingAccount.accountId,
            clientRequestId: quote.clientRequestId,
            quoteId: quote.id,
            paymentMethod: "PAYMENTCO",
            paymentInputRef: "sim-vault-buy-desk",
          }),
        });
        const order = orderBody.order as { status?: string } | undefined;
        placed.push(`${quote.mpn} · ${order?.status ?? "submitted"}`);
      }
      persist([]);
      await load();
      setNotice(
        fulfillment === "PICKUP"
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
          <p className={styles.role}>Client portal</p>
          <Link href="/app" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync Place order
          </Link>
        </div>
        <nav className={styles.nav}>
          <Link href="/app">Dashboard</Link>
          <Link href="/app/buy">Place order</Link>
          <Link href="/app/vault">Vault</Link>
          <Link href="/app/group-buy">Group Buy</Link>
          <Link href="/app/trade">Trade</Link>
          <Link href="/app/deliver">Deliver</Link>
          <Link href={ownerSignOutPath("/app/buy")}>Sign out</Link>
        </nav>
      </header>

      <main className={styles.main}>
        <div>
          <h1>Place order</h1>
          <p className={styles.lede}>
            Live shelf. If this hub has the boxes, add them to the cart.
            If it does not, Release a Flare. That is not a purchase. Delivery is quoted later.
            Nearest-shop routing is not live.
            Signed in as <strong>{email}</strong>
            {membershipLabel ? ` · ${membershipLabel}` : ""}
            {accessVia === "owner" ? " · owner allowlist" : ""}.
          </p>
          <p className={styles.notice}>{loadError || notice}</p>
          <label className={styles.fulfill}>
            Hub
            <select value={selectedHub} onChange={(event) => setSelectedHub(event.target.value)}>
              {(hubs.length ? hubs : [{ code: DEFAULT_HUB, name: "Four Peaks Arizona", stateCode: "AZ" }]).map((site) => (
                <option key={site.code} value={site.code}>{site.name} · {site.stateCode}</option>
              ))}
            </select>
          </label>
          <p className={styles.meta}>Showing {selectedHubName}. Place order still allocates from Four Peaks Arizona.</p>
        </div>

        <section className={styles.layout}>
          <div className={styles.shelf}>
            {products.length === 0 && !loadError ? <p className={styles.empty}>No active offers on this account yet.</p> : null}
            {products.map((product) => {
              const qty = qtyDraft[product.id] ?? product.offer.minimumBoxes;
              const unit = priceFor(product, qty);
              const hubBoxes = boxesAtHub(product.id);
              const out = hubBoxes < product.offer.minimumBoxes;
              return (
                <article key={product.id} className={styles.card}>
                  <small>{product.caliber} · {product.packSize}-rd</small>
                  <strong>{product.manufacturer} {product.productName}</strong>
                  <p>{product.specification} · {product.mpn}</p>
                  <p className={styles.price}>
                    {formatMoney(unit)} / box
                    <span>{hubBoxes} boxes at {selectedHubName}</span>
                  </p>
                  <p className={styles.meta}>{out ? "No stock at this hub. Release a Flare." : product.offer.fulfillmentSummary}</p>
                  <div className={styles.row}>
                    <label>
                      Qty
                      <input
                        type="number"
                        min={product.offer.minimumBoxes}
                        max={Math.min(product.offer.maximumBoxes, Math.max(product.inventoryBoxes, 1), 50)}
                        step={product.offer.quantityIncrementBoxes}
                        value={qty}
                        onChange={(event) => setQtyDraft({
                          ...qtyDraft,
                          [product.id]: Number(event.target.value),
                        })}
                      />
                    </label>
                    {out ? (
                      <button type="button" onClick={() => void releaseSignal(product)} disabled={busy}>
                        {busy ? "Releasing…" : "Release a Flare"}
                      </button>
                    ) : (
                      <button type="button" onClick={() => addProduct(product)} disabled={busy}>
                        Add to cart
                      </button>
                    )}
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
              {busy ? "Working…" : "Place order"}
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
