/** D1 tables for email+password credentials and single-use magic / reset tokens. */

export type AuthPurpose = "magic_link" | "password_reset";

export async function ensureAuthTables(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_credentials (
        email TEXT PRIMARY KEY NOT NULL,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_magic_tokens (
        id TEXT PRIMARY KEY NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        purpose TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS auth_magic_tokens_email_idx
      ON auth_magic_tokens (email, purpose, created_at)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY NOT NULL,
        window_started_at INTEGER NOT NULL,
        hit_count INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_local_session_epochs (
        email TEXT PRIMARY KEY NOT NULL,
        epoch INTEGER NOT NULL
      )
    `),
  ]);
}

export type CredentialRow = {
  email: string;
  password_hash: string;
  display_name: string;
};

export async function getCredential(
  db: D1Database,
  email: string,
): Promise<CredentialRow | null> {
  return (
    (await db
      .prepare(
        `SELECT email, password_hash, display_name FROM auth_credentials WHERE email = ? LIMIT 1`,
      )
      .bind(email)
      .first<CredentialRow>()) ?? null
  );
}

export async function upsertCredential(
  db: D1Database,
  input: { email: string; passwordHash: string; displayName?: string },
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO auth_credentials (email, password_hash, display_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         password_hash = excluded.password_hash,
         display_name = CASE WHEN excluded.display_name = '' THEN auth_credentials.display_name ELSE excluded.display_name END,
         updated_at = excluded.updated_at`,
    )
    .bind(input.email, input.passwordHash, input.displayName ?? "", now, now)
    .run();
}

export type MagicTokenRow = {
  id: string;
  email: string;
  token_hash: string;
  purpose: string;
  expires_at: number;
  used_at: number | null;
  created_at: number;
};

export async function insertMagicToken(
  db: D1Database,
  input: {
    id: string;
    email: string;
    tokenHash: string;
    purpose: AuthPurpose;
    expiresAt: number;
  },
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO auth_magic_tokens (id, email, token_hash, purpose, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    )
    .bind(input.id, input.email, input.tokenHash, input.purpose, input.expiresAt, now)
    .run();
}

export async function findMagicTokenByHash(
  db: D1Database,
  tokenHash: string,
): Promise<MagicTokenRow | null> {
  return (
    (await db
      .prepare(
        `SELECT id, email, token_hash, purpose, expires_at, used_at, created_at
         FROM auth_magic_tokens WHERE token_hash = ? LIMIT 1`,
      )
      .bind(tokenHash)
      .first<MagicTokenRow>()) ?? null
  );
}

export async function markMagicTokenUsed(
  db: D1Database,
  id: string,
  usedAt: number,
  purpose?: AuthPurpose,
): Promise<boolean> {
  if (purpose) {
    const result = await db
      .prepare(
        `UPDATE auth_magic_tokens SET used_at = ?
         WHERE id = ? AND used_at IS NULL AND purpose = ?`,
      )
      .bind(usedAt, id, purpose)
      .run();
    return (result.meta?.changes ?? 0) > 0;
  }
  const result = await db
    .prepare(
      `UPDATE auth_magic_tokens SET used_at = ?
       WHERE id = ? AND used_at IS NULL`,
    )
    .bind(usedAt, id)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function getLocalSessionEpoch(db: D1Database, email: string): Promise<number> {
  const row = await db
    .prepare(`SELECT epoch FROM auth_local_session_epochs WHERE email = ? LIMIT 1`)
    .bind(email)
    .first<{ epoch: number }>();
  return row?.epoch ?? 0;
}

/** Bump local session epoch so previously issued non-Google cookies become invalid. */
export async function bumpLocalSessionEpoch(db: D1Database, email: string): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO auth_local_session_epochs (email, epoch)
       VALUES (?, ?)
       ON CONFLICT(email) DO UPDATE SET epoch = auth_local_session_epochs.epoch + 1`,
    )
    .bind(email, now)
    .run();
  return getLocalSessionEpoch(db, email);
}
