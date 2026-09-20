import type { MetadataRoute } from "next";
import { listMarketLabFeed } from "@/lib/market-lab-feed";

export default function sitemap(): MetadataRoute.Sitemap {
  const briefs = listMarketLabFeed().map((row) => ({
    url: `https://ammosync.com/news/${row.slug}`,
    lastModified: row.published,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));
  return [
    { url: "https://ammosync.com/", lastModified: "2026-09-17", changeFrequency: "daily", priority: 1 },
    { url: "https://ammosync.com/offers", lastModified: "2026-09-17", changeFrequency: "daily", priority: 0.9 },
    { url: "https://ammosync.com/news", lastModified: "2026-09-17", changeFrequency: "daily", priority: 0.9 },
    { url: "https://ammosync.com/dealer-map", lastModified: "2026-09-17", changeFrequency: "weekly", priority: 0.6 },
    { url: "https://ammosync.com/dealers", lastModified: "2026-09-17", changeFrequency: "weekly", priority: 0.6 },
    ...briefs,
  ];
}
