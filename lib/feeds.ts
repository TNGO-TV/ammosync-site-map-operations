import { getD1 } from "@/db";
import { MARKET_LAB_FEED } from "./market-lab-feed";

export const FEED_CHANNELS = ["NEWS", "HOME", "SHELF_NOTE"] as const;
export type FeedChannel = (typeof FEED_CHANNELS)[number];
export const FEED_STATUSES = ["DRAFT", "PUBLISHED", "HELD"] as const;
export type FeedStatus = (typeof FEED_STATUSES)[number];
export const FEED_SOURCES = ["AMMOSYNC", "TERVORY"] as const;
export type FeedSource = (typeof FEED_SOURCES)[number];

export type FeedItem = {
  id: string;
  channel: FeedChannel;
  slug: string;
  tag: string;
  title: string;
  dek: string;
  body: string[];
  source: FeedSource;
  status: FeedStatus;
  publishedAt: string;
};

async function ensureFeeds() {
  const db = getD1();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS feeds (
      id TEXT PRIMARY KEY NOT NULL,
      channel TEXT NOT NULL,
      slug TEXT NOT NULL,
      tag TEXT NOT NULL,
      title TEXT NOT NULL,
      dek TEXT NOT NULL,
      body_json TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'AMMOSYNC',
      status TEXT NOT NULL DEFAULT 'DRAFT',
      published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS feeds_slug_unique ON feeds (slug)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS feeds_channel_status ON feeds (channel, status)`).run();

  const count = await db.prepare(`SELECT COUNT(*) AS n FROM feeds`).first<{ n: number }>();
  if ((count?.n ?? 0) > 0) return;
  for (const brief of MARKET_LAB_FEED) {
    await db.prepare(`
      INSERT INTO feeds (id, channel, slug, tag, title, dek, body_json, source, status, published_at)
      VALUES (?, 'NEWS', ?, ?, ?, ?, ?, 'AMMOSYNC', 'PUBLISHED', ?)
    `).bind(
      crypto.randomUUID(),
      brief.slug,
      brief.tag,
      brief.title,
      brief.dek,
      JSON.stringify(brief.body),
      brief.published,
    ).run();
  }
}

function rowToItem(row: {
  id: string;
  channel: string;
  slug: string;
  tag: string;
  title: string;
  dek: string;
  body_json: string;
  source: string;
  status: string;
  published_at: string;
}): FeedItem {
  let body: string[] = [];
  try {
    const parsed = JSON.parse(row.body_json);
    body = Array.isArray(parsed) ? parsed.map((part) => String(part)) : [String(parsed)];
  } catch {
    body = [row.body_json];
  }
  return {
    id: row.id,
    channel: row.channel as FeedChannel,
    slug: row.slug,
    tag: row.tag,
    title: row.title,
    dek: row.dek,
    body,
    source: row.source as FeedSource,
    status: row.status as FeedStatus,
    publishedAt: row.published_at,
  };
}

export async function listPublishedFeeds(channel: FeedChannel = "NEWS"): Promise<FeedItem[]> {
  await ensureFeeds();
  const rows = await getD1().prepare(`
    SELECT id, channel, slug, tag, title, dek, body_json, source, status, published_at
    FROM feeds
    WHERE channel = ? AND status = 'PUBLISHED'
    ORDER BY published_at DESC
    LIMIT 50
  `).bind(channel).all();
  return (rows.results ?? []).map((row) => rowToItem(row as Parameters<typeof rowToItem>[0]));
}

export async function listAllFeeds(channel?: FeedChannel): Promise<FeedItem[]> {
  await ensureFeeds();
  if (channel) {
    const rows = await getD1().prepare(`
      SELECT id, channel, slug, tag, title, dek, body_json, source, status, published_at
      FROM feeds WHERE channel = ? ORDER BY published_at DESC LIMIT 100
    `).bind(channel).all();
    return (rows.results ?? []).map((row) => rowToItem(row as Parameters<typeof rowToItem>[0]));
  }
  const rows = await getD1().prepare(`
    SELECT id, channel, slug, tag, title, dek, body_json, source, status, published_at
    FROM feeds ORDER BY published_at DESC LIMIT 100
  `).all();
  return (rows.results ?? []).map((row) => rowToItem(row as Parameters<typeof rowToItem>[0]));
}

export async function getPublishedFeed(slug: string): Promise<FeedItem | null> {
  await ensureFeeds();
  const row = await getD1().prepare(`
    SELECT id, channel, slug, tag, title, dek, body_json, source, status, published_at
    FROM feeds WHERE slug = ? AND status = 'PUBLISHED' LIMIT 1
  `).bind(slug).first();
  return row ? rowToItem(row as Parameters<typeof rowToItem>[0]) : null;
}

export async function upsertFeed(input: {
  slug: string;
  channel?: FeedChannel;
  tag: string;
  title: string;
  dek: string;
  body: string[];
  source?: FeedSource;
  status?: FeedStatus;
  publishedAt?: string;
}): Promise<FeedItem> {
  await ensureFeeds();
  const existing = await getD1().prepare(`SELECT id FROM feeds WHERE slug = ? LIMIT 1`).bind(input.slug).first<{ id: string }>();
  const id = existing?.id ?? crypto.randomUUID();
  const channel = input.channel ?? "NEWS";
  const source = input.source ?? "AMMOSYNC";
  const status = input.status ?? "DRAFT";
  const publishedAt = input.publishedAt ?? new Date().toISOString().slice(0, 10);
  const bodyJson = JSON.stringify(input.body);
  if (existing) {
    await getD1().prepare(`
      UPDATE feeds SET channel = ?, tag = ?, title = ?, dek = ?, body_json = ?, source = ?, status = ?, published_at = ?
      WHERE slug = ?
    `).bind(channel, input.tag, input.title, input.dek, bodyJson, source, status, publishedAt, input.slug).run();
  } else {
    await getD1().prepare(`
      INSERT INTO feeds (id, channel, slug, tag, title, dek, body_json, source, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(id, channel, input.slug, input.tag, input.title, input.dek, bodyJson, source, status, publishedAt).run();
  }
  return {
    id,
    channel,
    slug: input.slug,
    tag: input.tag,
    title: input.title,
    dek: input.dek,
    body: input.body,
    source,
    status,
    publishedAt,
  };
}
