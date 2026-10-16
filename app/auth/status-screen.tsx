"use client";

import { LOGO_PLACEHOLDER_HTML, SIGN_IN_CSS } from "@/lib/auth/sign-in-theme";

type Action =
  | { label: string; href: string; onClick?: undefined }
  | { label: string; onClick: () => void; href?: undefined };

/**
 * Same column, copper, and type as the auth HTML error pages.
 * Used by the root error boundaries and the not-found page.
 */
export function AuthStatusScreen({
  title,
  subtitle,
  alert,
  primary,
  secondary,
  testId,
}: {
  title: string;
  subtitle: string;
  alert?: string;
  primary: Action;
  secondary?: { label: string; href: string };
  testId: string;
}) {
  return (
    <>
      <link rel="stylesheet" href="/fonts/sign-in.css" />
      <style>{SIGN_IN_CSS}</style>
      <div className="glow" aria-hidden="true" />
      <main className="stage" data-testid={testId}>
        <div className="column">
          <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: LOGO_PLACEHOLDER_HTML }} />
          <h1>{title}</h1>
          <p className="sub">{subtitle}</p>
          <div className="body">
            {alert ? <div className="alert" role="alert">{alert}</div> : null}
            {alert ? <div style={{ height: 20 }} /> : null}
            {primary.href ? (
              <a className="btn btn-primary" href={primary.href} data-testid="auth-error-primary">
                {primary.label}
              </a>
            ) : (
              <button type="button" className="btn btn-primary" onClick={primary.onClick} data-testid="auth-error-primary">
                {primary.label}
              </button>
            )}
            {secondary ? <div style={{ height: 12 }} /> : null}
            {secondary ? (
              <a className="btn btn-outline" href={secondary.href} data-testid="auth-error-secondary">
                {secondary.label}
              </a>
            ) : null}
          </div>
        </div>
      </main>
      <p className="footer">© 2026 AmmoSync · Privacy · Terms</p>
    </>
  );
}
