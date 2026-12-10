import type { Metadata, Viewport } from "next";
import "./base.css";
import "./theme-premium.css";
import "./terminal.css";

const siteUrl = "https://ammosync.co.za";
const siteTitle = "AmmoSync | Institutional Ammunition Exchange & Vault Custody";
const siteDescription =
  "Live SKU trading sorted by True Landed CPR, segregated 6-hub vault custody, verified FFL wholesale desk, operations control, and Market Lab forecasts.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: "AmmoSync",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/favicon.svg",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: siteTitle,
    description: siteDescription,
    siteName: "AmmoSync",
  },
  twitter: {
    card: "summary",
    title: siteTitle,
    description: siteDescription,
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#080a0d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US">
      <body>{children}</body>
    </html>
  );
}
