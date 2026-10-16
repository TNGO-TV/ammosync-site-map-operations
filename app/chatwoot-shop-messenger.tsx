"use client";

import { useEffect } from "react";
import {
  CHATWOOT_SDK_SRC,
  CHATWOOT_SHOP_IDENTITY_PATH,
  CHATWOOT_SHOP_ROLE,
  type ChatwootShopIdentity,
} from "@/lib/chatwoot";

/**
 * Dealer Portal Help → Chatwoot Shop inbox (Thread 2). Signed-in /dealer only.
 * The SDK is injected ONLY when the server identity route reports
 * enabled:true (CHATWOOT_WIDGET_ENABLED=true after Command GO). Otherwise
 * Help stays inert and no chat.ammosync.com script loads.
 */

type ChatwootApi = {
  toggle: (state?: "open" | "close") => void;
  setUser: (identifier: string, user: Record<string, unknown>) => void;
  setCustomAttributes: (attributes: Record<string, unknown>) => void;
  reset: () => void;
};

type ChatwootWindow = Window & {
  $chatwoot?: ChatwootApi;
  chatwootSettings?: Record<string, unknown>;
  chatwootSDK?: { run: (config: { websiteToken: string; baseUrl: string }) => void };
};

export function openChatwootShop() {
  const api = (window as ChatwootWindow).$chatwoot;
  if (api) api.toggle("open");
}

/** Call on sign-out so a shared device never inherits the dealer identity. */
export function resetChatwootShop() {
  const api = (window as ChatwootWindow).$chatwoot;
  if (api) api.reset();
}

export function ChatwootShopHelpButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} data-chatwoot-help="true" onClick={openChatwootShop}>
      Help
    </button>
  );
}

export function ChatwootShopMessenger({ email }: { email?: string }) {
  useEffect(() => {
    if (!email) return;
    let cancelled = false;
    let onReady: (() => void) | null = null;

    (async () => {
      const response = await fetch(CHATWOOT_SHOP_IDENTITY_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
        credentials: "same-origin",
        cache: "no-store",
      }).catch(() => null);
      if (!response?.ok || cancelled) return;
      const cfg = (await response.json().catch(() => null)) as ChatwootShopIdentity | null;
      if (!cfg || !cfg.enabled || cancelled) return;
      if (cfg.role !== CHATWOOT_SHOP_ROLE) return;

      const w = window as ChatwootWindow;
      onReady = () => {
        w.$chatwoot?.setUser(cfg.identifier, {
          name: cfg.displayName,
          identifier_hash: cfg.identifierHash,
        });
        w.$chatwoot?.setCustomAttributes({ role: CHATWOOT_SHOP_ROLE });
      };
      window.addEventListener("chatwoot:ready", onReady);

      w.chatwootSettings = { hideMessageBubble: true, position: "right", locale: "en", type: "standard" };
      if (!document.querySelector(`script[src="${CHATWOOT_SDK_SRC}"]`)) {
        const script = document.createElement("script");
        script.async = true;
        script.src = CHATWOOT_SDK_SRC;
        script.onload = () => w.chatwootSDK?.run({ websiteToken: cfg.websiteToken, baseUrl: cfg.baseUrl });
        document.body.appendChild(script);
      }
    })();

    return () => {
      cancelled = true;
      if (onReady) window.removeEventListener("chatwoot:ready", onReady);
    };
  }, [email]);

  if (!email) return null;
  return <span data-chatwoot-role={CHATWOOT_SHOP_ROLE} hidden />;
}
