import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

/**
 * Ops Web M37: AmmoSync-branded sign-in page (200 HTML).
 * Continue with Google → /auth/sign-in/google (existing OAuth start).
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const googleHref = `/auth/sign-in/google?return_to=${encodeURIComponent(returnTo)}`;

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Sign in · AmmoSync</title>
  <style>
    :root {
      --ink: #080b0d;
      --panel: #12181c;
      --panel-2: #171e22;
      --line: #263138;
      --line-soft: #1d272d;
      --bone: #f2eee4;
      --muted: #8d999f;
      --amber: #ffb800;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background:
        radial-gradient(circle at 24% 0%, rgba(255,184,0,.055), transparent 23rem),
        var(--ink);
      color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    main {
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 2rem clamp(1rem, 3vw, 2rem);
    }
    .card {
      width: min(26rem, 100%);
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--panel);
      padding: 1.6rem 1.5rem 1.7rem;
      box-shadow: 0 26px 80px rgba(0,0,0,.3);
      display: grid;
      gap: 1rem;
      justify-items: stretch;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 0;
      color: var(--amber);
      letter-spacing: .025em;
      font-family: ui-rounded, "Arial Rounded MT Bold", "Avenir Next Rounded", "Avenir Next", sans-serif;
      font-size: 18px;
      line-height: 1;
      text-decoration: none;
    }
    .brand-mark {
      width: 38px;
      height: 38px;
      flex: 0 0 38px;
      display: block;
      background: url("/ammosync-mark.svg") center / contain no-repeat;
    }
    .brand strong {
      color: var(--bone);
      font-weight: 850;
      letter-spacing: -.015em;
      margin-left: 9px;
    }
    .brand > span:last-child { font-weight: 700; }
    .eyebrow {
      margin: 0.35rem 0 0;
      color: var(--amber);
      font-size: 0.72rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    h1 {
      margin: 0;
      font-size: 1.55rem;
      letter-spacing: -.03em;
      font-weight: 730;
    }
    .lede {
      margin: 0;
      color: #9aa6ac;
      font-size: 0.95rem;
      line-height: 1.55;
    }
    .cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.55rem;
      min-height: 48px;
      margin-top: 0.35rem;
      padding: 0 1.15rem;
      border-radius: 10px;
      border: 1px solid var(--amber);
      background: var(--amber);
      color: var(--ink);
      font-size: 0.92rem;
      font-weight: 850;
      text-decoration: none;
      cursor: pointer;
    }
    .cta:hover { background: #ffd466; border-color: #ffd466; }
    .cta svg { flex: 0 0 auto; }
    .footnote {
      margin: 0;
      color: var(--muted);
      font-size: 0.78rem;
      line-height: 1.45;
    }
    .home {
      color: var(--muted);
      font-size: 0.8rem;
      text-decoration: none;
    }
    .home:hover { color: var(--bone); }
  </style>
</head>
<body>
  <main>
    <section class="card" aria-labelledby="sign-in-title">
      <a class="brand" href="/" aria-label="AmmoSync home">
        <span class="brand-mark" aria-hidden="true"></span>
        <strong>Ammo</strong><span>Sync</span>
      </a>
      <p class="eyebrow">Secure sign-in</p>
      <h1 id="sign-in-title">Sign in to AmmoSync</h1>
      <p class="lede">
        Continue with Google to open the client, dealer, or operations portal.
        No passwords on this page. Public pages stay a seeded demo until you sign in.
      </p>
      <a class="cta" href="${escapeHtmlAttr(googleHref)}" data-testid="continue-with-google">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z"/>
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16.1 19 14 24 14c3.1 0 5.8 1.1 8 3l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.3 35.3 26.8 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-3.5 5.7-6.5 7.1l.1.1 6.2 5.2C36.8 39.2 44 34 44 24c0-1.3-.1-2.5-.4-3.5z"/>
        </svg>
        Continue with Google
      </a>
      <p class="footnote">
        After Google confirms your account, you return to where you left off.
      </p>
      <a class="home" href="/">← Back to AmmoSync</a>
    </section>
  </main>
</body>
</html>`;

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
