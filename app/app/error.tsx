"use client";

import Link from "next/link";

export default function ConsumerAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1.25rem", color: "#e8eef2" }}>
      <p style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 12 }}>Consumer app</p>
      <h1 style={{ fontSize: "1.75rem", margin: "0.5rem 0 1rem" }}>The consumer app hit a snag</h1>
      <p>{error.message || "The page failed while loading."}</p>
      <p style={{ display: "flex", gap: "1rem" }}>
        <button type="button" onClick={() => reset()}>
          Try again
        </button>
        <Link href="/app">Back to /app</Link>
      </p>
    </main>
  );
}
