import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import styles from "./marketing-chrome.module.css";

export type MarketingSurface = "home" | "offers" | "news" | "dealers" | "map" | "join";

const NAV: Array<{ href: string; label: string; surfaces: MarketingSurface[] }> = [
  { href: "/news", label: "News", surfaces: ["home", "offers", "news", "dealers", "map", "join"] },
  { href: "/app/buy", label: "Scoop yours", surfaces: ["home", "offers", "news", "dealers", "map", "join"] },
  { href: "/dealers", label: "Dealers", surfaces: ["offers", "news", "dealers", "map", "join"] },
];

export function MarketingChrome({
  surface,
  children,
  signInHref,
  navLabel = "Marketing",
}: {
  surface: MarketingSurface;
  children: React.ReactNode;
  signInHref?: string;
  navLabel?: string;
}) {
  const cta = signInHref ?? ownerSignInPath("/app");
  const links = NAV.filter((item) => item.surfaces.includes(surface));

  return (
    <div className={styles.page} data-surface={surface}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label={navLabel}>
          {surface === "home" ? <a href="#how">How it works</a> : <Link href="/">Home</Link>}
          {surface === "home" ? <a href="#market-lab">Market Lab</a> : null}
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={surfaceHref(surface) === item.href ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
          <Link href={cta} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
        <details className={styles.menu}>
          <summary>Menu</summary>
          <nav aria-label={`${navLabel} menu`}>
            {surface === "home" ? <a href="#how">How it works</a> : <Link href="/">Home</Link>}
            {surface === "home" ? <a href="#market-lab">Market Lab</a> : null}
            {links.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
            <Link href={cta} className={styles.headerCta}>
              Sign in
            </Link>
          </nav>
        </details>
      </header>
      {children}
      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          {surface === "home" ? (
            <>
              <a href="mailto:support@ammosync.com">support@ammosync.com</a>
              {" · "}
            </>
          ) : null}
          <Link href="/news">News</Link>
          {surface !== "home" ? (
            <>
              {" · "}
              <Link href="/dealers">Dealers</Link>
            </>
          ) : null}
          {" · "}
          <Link href="/app/buy">Scoop yours</Link>
        </span>
      </footer>
    </div>
  );
}

function surfaceHref(surface: MarketingSurface): string | null {
  if (surface === "home") return "/";
  if (surface === "offers") return "/offers";
  if (surface === "news") return "/news";
  if (surface === "dealers") return "/dealers";
  if (surface === "map") return "/dealer-map";
  return null;
}
