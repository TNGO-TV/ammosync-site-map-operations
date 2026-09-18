import { notFound } from "next/navigation";
import { getPublishedFeed } from "@/lib/feeds";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { NewsBrief } from "../news-brief";

export const dynamic = "force-dynamic";
export const dynamicParams = true;

async function resolveSlug(params: Promise<{ slug: string }> | { slug: string }) {
  return "then" in params ? (await params).slug : params.slug;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }> | { slug: string };
}) {
  const slug = await resolveSlug(params);
  const seed = getMarketLabBrief(slug);
  if (seed) return { title: `${seed.title} · Market Lab · AmmoSync`, description: seed.dek, robots: { index: true, follow: true } };
  try {
    const row = await getPublishedFeed(slug);
    if (row) return { title: `${row.title} · Market Lab · AmmoSync`, description: row.dek, robots: { index: true, follow: true } };
  } catch {
    /* seed already tried */
  }
  return { title: "Market Lab · AmmoSync" };
}

export default async function NewsBriefPage({
  params,
}: {
  params: Promise<{ slug: string }> | { slug: string };
}) {
  const slug = await resolveSlug(params);
  const seed = getMarketLabBrief(slug);
  if (seed) return <NewsBrief brief={seed} />;
  let row: Awaited<ReturnType<typeof getPublishedFeed>> | null = null;
  try {
    row = await getPublishedFeed(slug);
  } catch {
    row = null;
  }
  if (row) {
    return (
      <NewsBrief
        brief={{
          slug: row.slug,
          tag: (row.tag === "POWDER_WATCH" || row.tag === "CHAIN_NOTE" || row.tag === "HUB_SHORT" || row.tag === "HUB_MOVE"
            ? row.tag
            : "CHAIN_NOTE"),
          title: row.title,
          dek: row.dek,
          published: row.publishedAt,
          source: "AMMOSYNC",
          body: row.body,
        }}
      />
    );
  }
  notFound();
}
