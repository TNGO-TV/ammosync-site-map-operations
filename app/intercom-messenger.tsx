"use client";

import { useEffect } from "react";
import {
  INTERCOM_API_BASE,
  INTERCOM_APP_ID,
  INTERCOM_HELP_SELECTOR,
  INTERCOM_WIDGET_SRC,
  type IntercomAudience,
  type IntercomBootSettings,
} from "@/lib/intercom";

type IntercomFn = ((command: string, settings?: IntercomBootSettings) => void) & {
  q?: unknown[];
  c?: (args: unknown) => void;
};

type IntercomWindow = Window & {
  Intercom?: IntercomFn;
};

function ensureIntercom(): IntercomFn {
  const w = window as IntercomWindow;
  if (typeof w.Intercom === "function") return w.Intercom;
  const stub = ((...args: unknown[]) => {
    stub.q = stub.q ?? [];
    stub.q.push(args);
  }) as IntercomFn;
  stub.q = [];
  stub.c = (args: unknown) => {
    stub.q = stub.q ?? [];
    stub.q.push(args);
  };
  w.Intercom = stub;
  return stub;
}

export function openIntercomMessenger() {
  const current = (window as IntercomWindow).Intercom;
  if (typeof current === "function") current("show");
}

export function IntercomHelpButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      data-intercom-help="true"
      onClick={openIntercomMessenger}
    >
      Help
    </button>
  );
}

export function IntercomMessenger({
  audience,
  email,
  name,
}: {
  audience: IntercomAudience;
  email?: string;
  name?: string;
}) {
  useEffect(() => {
    if (!email) return;

    const settings: IntercomBootSettings = {
      api_base: INTERCOM_API_BASE,
      app_id: INTERCOM_APP_ID,
      email,
      user_id: email,
      name: name || email.split("@")[0],
      audience,
      hide_default_launcher: true,
      custom_launcher_selector: INTERCOM_HELP_SELECTOR,
    };

    const intercom = ensureIntercom();
    if (!document.querySelector(`script[src="${INTERCOM_WIDGET_SRC}"]`)) {
      const script = document.createElement("script");
      script.async = true;
      script.src = INTERCOM_WIDGET_SRC;
      document.body.appendChild(script);
    }
    intercom("boot", settings);

    return () => {
      const current = (window as IntercomWindow).Intercom;
      if (typeof current === "function") current("shutdown");
    };
  }, [audience, email, name]);

  if (!email) return null;
  return <span data-intercom-audience={audience} hidden />;
}
