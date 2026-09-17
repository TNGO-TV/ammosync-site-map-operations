const inflightGets = new Map<string, Promise<unknown>>();

export async function readJson(path: string, init?: RequestInit) {
  const method = String(init?.method ?? "GET").toUpperCase();
  const dedupeKey = method === "GET" && !init?.body ? path : null;
  if (dedupeKey) {
    const existing = inflightGets.get(dedupeKey);
    if (existing) return existing;
  }

  const pending = (async () => {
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
  })();

  if (dedupeKey) {
    inflightGets.set(dedupeKey, pending);
    try {
      return await pending;
    } finally {
      inflightGets.delete(dedupeKey);
    }
  }

  return pending;
}
