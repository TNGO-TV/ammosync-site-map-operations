import Link from "next/link";
import styles from "./assets.module.css";

export const metadata = {
  title: "Brand assets · AmmoSync",
  description: "Public static assets currently shipped from /public for AmmoSync marketing and product surfaces.",
};

const ASSETS = [
  {
    path: "/ammosync-home-hero.png",
    name: "Home hero",
    kind: "PNG",
    notes: "Marketing / demo hero imagery",
  },
  {
    path: "/ammosync-mark.svg",
    name: "AmmoSync mark",
    kind: "SVG",
    notes: "Primary brand mark used in chrome",
  },
  {
    path: "/favicon.svg",
    name: "Favicon",
    kind: "SVG",
    notes: "Browser tab icon",
  },
  {
    path: "/og-v2.png",
    name: "Open Graph v2",
    kind: "PNG",
    notes: "Current social share image (1200×630)",
  },
  {
    path: "/og.png",
    name: "Open Graph legacy",
    kind: "PNG",
    notes: "Earlier OG asset retained for reference",
  },
  {
    path: "/file.svg",
    name: "File icon",
    kind: "SVG",
    notes: "Starter UI glyph",
  },
  {
    path: "/globe.svg",
    name: "Globe icon",
    kind: "SVG",
    notes: "Starter UI glyph",
  },
  {
    path: "/window.svg",
    name: "Window icon",
    kind: "SVG",
    notes: "Starter UI glyph",
  },
] as const;

export default function AssetsPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Public static files</p>
        <h1 className={styles.title}>AmmoSync assets</h1>
        <p className={styles.lede}>
          Files currently served from <code>public/</code>. Paths below are the live URLs.
        </p>
        <p className={styles.nav}>
          <Link href="/">Marketing home</Link>
          {" · "}
          <Link href="/dealer-map">Dealer map</Link>
        </p>
      </header>
      <ul className={styles.list}>
        {ASSETS.map((asset) => (
          <li key={asset.path} className={styles.card}>
            <div className={styles.meta}>
              <small>{asset.kind}</small>
              <strong>{asset.name}</strong>
              <p>{asset.notes}</p>
              <Link href={asset.path}>{asset.path}</Link>
            </div>
            <div className={styles.preview} aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset.path} alt="" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
