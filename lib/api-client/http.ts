export interface HttpResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<HttpResult<T>> {
  try {
    const response = await fetch(path, {
      method: "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal,
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      const errMsg = extractErrorMessage(parsed) ?? `HTTP ${response.status}`;
      return { ok: false, status: response.status, data: null, error: errMsg };
    }
    return { ok: true, status: response.status, data: parsed as T, error: null };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, status: 0, data: null, error: null };
    }
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "Network request failed",
    };
  }
}

export async function apiPost<TReq, TRes>(
  path: string,
  body: TReq,
): Promise<HttpResult<TRes>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      const errMsg = extractErrorMessage(parsed) ?? `HTTP ${response.status}`;
      return { ok: false, status: response.status, data: null, error: errMsg };
    }
    return { ok: true, status: response.status, data: parsed as TRes, error: null };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "Network request failed",
    };
  }
}

function extractErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim().length > 0) {
    return record.message;
  }
  if (typeof record.error === "string" && record.error.trim().length > 0) {
    return record.error;
  }
  if (record.error && typeof record.error === "object") {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === "string" && nested.message.trim().length > 0) {
      return nested.message;
    }
  }
  return null;
}

export function formatUsdFromCents(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe / 100);
}

export function formatCprFromCents(cprCents: number): string {
  const safe = Number.isFinite(cprCents) ? cprCents : 0;
  if (safe <= 0) return "$0.000";
  return `$${(safe / 100).toFixed(3)}`;
}

export function formatInteger(value: number): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  return new Intl.NumberFormat("en-US").format(safe);
}

export function formatPct(value: number, digits = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(digits)}%`;
}
