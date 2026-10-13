import { requireOwnerUser } from "@/lib/owner-user";
import { listAllFeeds } from "@/lib/feeds";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Feeds · Operations · AmmoSync",
  robots: { index: false, follow: false },
};

export default async function OperationsFeedsPage() {
  const owner = await requireOwnerUser("/operations/feeds");
  let rows: Awaited<ReturnType<typeof listAllFeeds>> = [];
  try {
    rows = await listAllFeeds("NEWS");
  } catch {
    rows = [];
  }
  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: "32px 20px", color: "#ece7dc" }}>
      <p style={{ letterSpacing: "0.16em", textTransform: "uppercase", color: "#c4845a", fontSize: 11 }}>Operations · {owner.email}</p>
      <h1>Feeds</h1>
      <p>One D1 table. PUBLISHED hits /news. DRAFT and HELD do not. Tervory will insert source=TERVORY into this same store.</p>
      <p><a href="/api/feeds?channel=NEWS" style={{ color: "#c4845a" }}>GET /api/feeds</a> · POST /api/feeds is owner-only.</p>
      <ul>
        {rows.map((row) => (
          <li key={row.id}><strong>{row.status}</strong> · {row.slug} · {row.title}</li>
        ))}
      </ul>
    </main>
  );
}
