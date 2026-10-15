import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

/**
 * AmmoSync product sign-in (Figma Auth · Sign-in 49:2).
 * Frames: desktop default 49:7, desktop Google-failed 49:35,
 * mobile default 49:68, mobile Google-failed 49:96.
 * Google Continue only. Copper accents. Wordmark = Inter Bold text.
 * Error banner when ?error=google (OAuth failures redirect here).
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const googleHref = `/auth/sign-in/google?return_to=${encodeURIComponent(returnTo)}`;
  const showGoogleError = url.searchParams.get("error") === "google";

  const errorBanner = showGoogleError
    ? `<div class="error" role="alert" data-testid="google-sign-in-failed">
        <span class="error-dot" aria-hidden="true"></span>
        <div class="error-copy">
          <p class="error-title">Google sign-in failed</p>
          <p class="error-body error-body-desktop">We couldn’t complete sign-in with Google. Check your connection and try again. No password is required.</p>
          <p class="error-body error-body-mobile">Couldn’t connect to Google. Try again.</p>
        </div>
      </div>`
    : "";

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Sign in · AmmoSync</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>
    :root {
      --ink: #07080a;
      --card: #1c1713;
      --card-line: #2a241f;
      --bone: #f3ebe3;
      --muted: #b5a394;
      --copper: #c4845a;
      --find-dot: #b42318;
      --error-bg: #2a1210;
      --google-stroke: #747775;
      --google-label: #1F1F1F;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background: var(--ink);
      color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    .shell {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      position: relative;
    }
    .nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 64px;
      padding: 20px 48px;
      background: var(--ink);
      flex: 0 0 auto;
    }
    .nav-wordmark {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 700;
      font-size: 18px;
      line-height: normal;
      color: var(--bone);
      text-decoration: none;
      white-space: nowrap;
    }
    .nav-path {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 500;
      font-size: 12px;
      line-height: normal;
      color: var(--muted);
      white-space: nowrap;
    }
    .main {
      flex: 1 1 auto;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 136px 24px 48px; /* Figma desktop default card top 200 − nav 64 */
    }
    .shell:has(.card[data-state="google-error"]) .main {
      padding-top: 75px; /* Figma desktop error card top 139 − nav 64 */
    }
    .card {
      width: 420px;
      max-width: 100%;
      background: var(--card);
      border: 1px solid var(--card-line);
      border-radius: 16px;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
      padding: 40px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
      overflow: hidden;
    }
    .copper-rule {
      width: 48px;
      height: 3px;
      border-radius: 2px;
      background: var(--copper);
      flex: 0 0 auto;
    }
    .card-wordmark {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 700;
      font-size: 28px;
      line-height: normal;
      color: var(--copper);
      white-space: nowrap;
    }
    .eyebrow {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 600;
      font-size: 11px;
      letter-spacing: 1.4px;
      line-height: normal;
      color: var(--copper);
      white-space: nowrap;
    }
    h1 {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 700;
      font-size: 28px;
      line-height: normal;
      color: var(--bone);
      text-align: center;
      white-space: nowrap;
    }
    .lede {
      margin: 0;
      width: 340px;
      max-width: 100%;
      font-family: Inter, sans-serif;
      font-weight: 400;
      font-size: 14px;
      line-height: normal;
      color: var(--muted);
      text-align: center;
    }
    .error {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 14px;
      border-radius: 8px;
      border: 1px solid var(--find-dot);
      background: var(--error-bg);
      overflow: hidden;
    }
    .error-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--find-dot);
      flex: 0 0 8px;
    }
    .error-copy {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .error-title {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 600;
      font-size: 13px;
      line-height: normal;
      color: var(--bone);
      white-space: nowrap;
    }
    .error-body {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 400;
      font-size: 12px;
      line-height: normal;
      color: var(--muted);
    }
    .error-body-mobile { display: none; }
    .google {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      width: 340px;
      max-width: 100%;
      height: 48px;
      padding: 0 16px 0 12px;
      border-radius: 4px;
      border: 1px solid var(--google-stroke);
      background: #fff;
      color: var(--google-label);
      font-family: Roboto, Inter, sans-serif;
      font-weight: 500;
      font-size: 14px;
      line-height: 20px;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
    }
    .google:hover { filter: brightness(0.97); }
    .google:focus-visible {
      outline: 2px solid var(--copper);
      outline-offset: 2px;
    }
    .g-pad {
      width: 24px;
      height: 24px;
      flex: 0 0 24px;
      display: grid;
      place-items: center;
      background: #fff;
      overflow: hidden;
    }
    .g-pad img {
      width: 20px;
      height: 20px;
      display: block;
    }
    .only-method {
      margin: 0;
      font-family: Inter, sans-serif;
      font-weight: 400;
      font-size: 12px;
      line-height: normal;
      color: var(--muted);
      text-align: center;
      white-space: nowrap;
    }
    .legal {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      width: 100%;
      font-size: 12px;
    }
    .legal-copy {
      margin: 0;
      width: 360px;
      max-width: 100%;
      font-family: Inter, sans-serif;
      font-weight: 400;
      font-size: 12px;
      line-height: normal;
      color: var(--muted);
      text-align: center;
    }
    .legal-copy-mobile { display: none; }
    .legal-links {
      display: flex;
      align-items: flex-start;
      justify-content: center;
      gap: 16px;
      font-family: Inter, sans-serif;
      font-weight: 600;
      font-size: 12px;
      color: var(--copper);
      white-space: nowrap;
    }
    .legal-links a {
      color: var(--copper);
      text-decoration: none;
    }
    .legal-links a:hover { text-decoration: underline; }
    .copper-hairline {
      height: 2px;
      width: 100%;
      background: var(--copper);
      flex: 0 0 auto;
    }
    @media (max-width: 640px) {
      .nav { padding: 20px; }
      .main { padding: 187px 24px 40px; } /* Figma mobile default card top 251 − nav 64 */
      .shell:has(.card[data-state="google-error"]) .main {
        padding-top: 140px; /* Figma mobile error card top 204 − nav 64 */
      }
      .card {
        width: 342px;
        padding: 16px;
        gap: 12px;
      }
      .card-wordmark { font-size: 22px; }
      h1 { font-size: 20px; }
      .lede { width: 294px; }
      .google { width: 310px; }
      .error-body-desktop { display: none; }
      .error-body-mobile { display: block; font-size: 11px; }
      .legal-copy-desktop { display: none; }
      .legal-copy-mobile { display: block; font-size: 11px; width: 300px; }
      .copper-hairline { display: none; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="nav">
      <a class="nav-wordmark" href="/" aria-label="AmmoSync home">AmmoSync</a>
      <p class="nav-path">/auth/sign-in</p>
    </header>
    <main class="main">
      <section class="card" aria-labelledby="sign-in-title"${showGoogleError ? ' data-state="google-error"' : ""}>
        <div class="copper-rule" aria-hidden="true"></div>
        <p class="card-wordmark">AmmoSync</p>
        <p class="eyebrow">SIGN IN</p>
        <h1 id="sign-in-title">Continue to AmmoSync</h1>
        <p class="lede">Use your Google account. No password on AmmoSync.</p>
        ${errorBanner}
        <a class="google" href="${escapeHtmlAttr(googleHref)}" data-testid="continue-with-google">
          <span class="g-pad" aria-hidden="true"><img src="/google-g.svg" width="20" height="20" alt=""/></span>
          Continue with Google
        </a>
        <p class="only-method">Google is the only sign-in method.</p>
        <div class="legal">
          <p class="legal-copy legal-copy-desktop">By continuing with Google, you agree to AmmoSync’s Terms of Use and Privacy Policy.</p>
          <p class="legal-copy legal-copy-mobile">By continuing you agree to Terms and Privacy.</p>
          <div class="legal-links">
            <a href="mailto:support@ammosync.com">Terms</a>
            <a href="mailto:support@ammosync.com">Privacy</a>
            <a href="mailto:support@ammosync.com">Support</a>
          </div>
        </div>
      </section>
    </main>
    <div class="copper-hairline" aria-hidden="true"></div>
  </div>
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
