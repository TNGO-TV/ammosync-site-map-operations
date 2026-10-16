/**
 * Shared look for Client Portal auth pages — Figma "Sign-in v3" section 99:2
 * (file bVqvNlazATZxZRQiWl0N4f). Presentation only: no auth logic lives here.
 *
 * Tokens: background #0b0b0c, copper #b87333, faint copper glow, one centred
 * 360px column, 44px controls with 8px radius, Inter.
 */

export const SIGN_IN_COPPER = "#b87333";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Neutral placeholder logo (Figma 99:6) until the real AmmoSync logo files land. */
export const LOGO_PLACEHOLDER_HTML =
  '<div class="logo" aria-hidden="true" data-logo-slot="true"><span></span></div>';

export const MAIL_ICON_HTML = `<svg class="mail-icon" width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <rect width="48" height="48" rx="12" fill="#B87333" fill-opacity="0.12"/>
  <rect x="0.5" y="0.5" width="47" height="47" rx="11.5" stroke="#B87333" stroke-opacity="0.4"/>
  <rect x="14.75" y="17.75" width="18.5" height="12.5" rx="1.25" stroke="#E8A86B" stroke-width="1.5"/>
  <path d="M14 18L24 25L34 18" stroke="#E8A86B" stroke-width="1.5"/>
</svg>`;

export const SPINNER_HTML = `<svg class="spinner" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <circle cx="8" cy="8" r="7" stroke="white" stroke-opacity="0.3" stroke-width="2"/>
  <path d="M15 8a7 7 0 0 1-9.16 6.66" stroke="white" stroke-width="2"/>
</svg>`;

export const SIGN_IN_CSS = `
  :root {
    --bg: #0b0b0c;
    --field: #141416;
    --stroke: #3f3f46;
    --rule: #27272a;
    --text: #fafafa;
    --text-2: #e4e4e7;
    --label: #d4d4d8;
    --muted: #a1a1aa;
    --placeholder: #8b8b94;
    --footer: #71717a;
    --copper: #b87333;
    --danger: #f87171;
    --danger-text: #fecaca;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; min-height: 100%;
    background: var(--bg);
    color: var(--text);
    font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body { position: relative; overflow-x: hidden; overflow-x: clip; }
  .glow {
    position: absolute; left: 50%; top: -342px;
    width: 900px; height: 540px; margin-left: -450px;
    border-radius: 50%;
    background: rgba(184, 115, 51, 0.16);
    filter: blur(90px);
    pointer-events: none;
  }
  .stage {
    position: relative;
    min-height: 100vh;
    display: flex; align-items: center; justify-content: center;
    padding: 24px 15px 64px;
  }
  .column {
    width: 360px; max-width: 100%;
    display: flex; flex-direction: column; align-items: center;
  }
  section[data-screen] { width: 100%; }
  .logo {
    position: relative; width: 32px; height: 32px; flex: 0 0 auto;
    border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
    background: linear-gradient(135deg, #3d3d42 25%, #1f1f21 75%);
    overflow: hidden;
  }
  .logo span {
    position: absolute; left: 9px; top: 9px; width: 12px; height: 12px;
    border-radius: 3px; background: #e4e4e7;
  }
  .mail-icon { display: block; flex: 0 0 auto; }
  h1 {
    margin: 24px 0 0;
    font-size: 24px; line-height: 35px; font-weight: 600;
    letter-spacing: -0.36px; text-align: center; color: var(--text);
  }
  .sub {
    margin: 8px 0 0; width: 100%;
    font-size: 14px; line-height: 20px; color: var(--muted); text-align: center;
  }
  .body { width: 100%; margin-top: 32px; display: flex; flex-direction: column; }
  form { margin: 0; width: 100%; display: flex; flex-direction: column; }
  .field { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  .field label, .label {
    font-size: 13px; line-height: 19px; font-weight: 500; color: var(--label);
  }
  .input {
    display: flex; align-items: center; gap: 8px;
    height: 44px; padding: 0 14px;
    border-radius: 8px; border: 1px solid var(--stroke); background: var(--field);
  }
  .input input {
    flex: 1 1 auto; min-width: 0; height: 100%;
    border: 0; outline: 0; background: transparent; padding: 0;
    font: 400 15px/22px Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    color: var(--text);
  }
  .input input:read-only { color: var(--muted); }
  .input input::placeholder { color: var(--placeholder); opacity: 1; }
  .input:focus-within { border-color: var(--copper); box-shadow: 0 0 0 3px rgba(184,115,51,0.25); }
  .input.invalid { border-color: var(--danger); }
  .input .reveal {
    border: 0; background: none; padding: 0; cursor: pointer;
    font: 500 13px/19px Inter, sans-serif; color: var(--muted);
  }
  .field-error { margin: 0; font-size: 13px; line-height: 19px; color: var(--danger); }
  .btn {
    position: relative;
    display: flex; align-items: center; justify-content: center; gap: 10px;
    width: 100%; height: 44px; padding: 0 16px;
    border-radius: 8px; border: 1px solid transparent;
    font: 600 15px/22px Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    text-decoration: none; cursor: pointer; white-space: nowrap;
  }
  .btn-primary {
    background: var(--copper); color: #fff; border: 0;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.18);
  }
  .btn-primary[aria-busy="true"] { background: rgba(184,115,51,0.6); cursor: progress; }
  .btn-outline { background: var(--bg); border-color: var(--stroke); color: var(--text); }
  .btn-outline .g { color: #fff; }
  .btn[aria-disabled="true"] { opacity: 0.5; pointer-events: none; }
  .btn:focus-visible, .link:focus-visible, .reveal:focus-visible { outline: 2px solid var(--copper); outline-offset: 2px; }
  .spinner { animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .divider { display: flex; align-items: center; gap: 12px; width: 100%; margin: 24px 0; }
  .divider::before, .divider::after { content: ""; flex: 1 1 0; height: 1px; background: var(--rule); }
  .divider span { font-size: 12px; line-height: 17px; font-weight: 500; letter-spacing: 0.48px; color: var(--placeholder); }
  .foot {
    margin: 32px 0 0; display: flex; gap: 4px; justify-content: center;
    font-size: 13px; line-height: 19px; white-space: nowrap; color: var(--muted);
  }
  .link {
    color: var(--copper); font-weight: 500; text-decoration: none;
    background: none; border: 0; padding: 0; cursor: pointer; font-family: inherit; font-size: inherit; line-height: inherit;
  }
  .link-muted { color: var(--muted); }
  .alert {
    display: flex; align-items: center; gap: 10px; width: 100%;
    padding: 12px 14px; border-radius: 8px;
    border: 1px solid rgba(248,113,113,0.35); background: rgba(248,113,113,0.08);
    font-size: 13px; line-height: 19px; color: var(--danger-text);
  }
  .alert::before { content: ""; flex: 0 0 8px; height: 8px; border-radius: 50%; background: var(--danger); }
  .identity {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    width: 100%; padding: 10px 14px; border-radius: 8px;
    border: 1px solid var(--rule); background: var(--field);
    font-weight: 500; white-space: nowrap;
  }
  .identity .who { font-size: 14px; line-height: 20px; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; }
  .identity .link { font-size: 13px; line-height: 19px; }
  .row-end { display: flex; justify-content: flex-end; width: 100%; margin-top: 10px; }
  .row-end .link { color: var(--muted); font-size: 13px; line-height: 19px; }
  .footer {
    position: absolute; left: 0; right: 0; bottom: 31px;
    margin: 0; text-align: center;
    font-size: 12px; line-height: 17px; color: var(--footer);
  }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  [hidden] { display: none !important; }
  @media (max-width: 600px) {
    .glow { top: -197.6px; width: min(520px, 100vw); height: 312px; margin-left: calc(min(520px, 100vw) / -2); filter: blur(60px); }
    .stage { padding: 72px 15px 192px; align-items: safe center; }
  }
`;

/** Full auth page document in the v3 look. `inner` goes inside the centred column. */
export function signInDocument(input: { title: string; inner: string; script?: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>${escapeHtml(input.title)}</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>${SIGN_IN_CSS}</style>
</head>
<body>
  <div class="glow" aria-hidden="true"></div>
  <main class="stage">
    <div class="column">
${input.inner}
    </div>
  </main>
  <p class="footer">© 2026 AmmoSync · Privacy · Terms</p>
${input.script ?? ""}
</body>
</html>`;
}
