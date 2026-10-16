import type { Metadata, Viewport } from "next";
import "./base.css";
import "./theme-premium.css";
import { RuntimeModeBanner } from "./runtime-mode-banner";

const siteUrl = "https://ammosync.com";
const siteTitle = "AmmoSync | Scoop yours. Build your Stack.";
const siteDescription =
  "Scoop yours. Build your Stack. Float it, pick it up, or sell it back.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: "AmmoSync",
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico" }], shortcut: "/favicon.svg" },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: siteTitle,
    description: siteDescription,
    siteName: "AmmoSync",
    images: [
      {
        url: "/og-v2.png",
        width: 1200,
        height: 630,
        alt: "AmmoSync — Scoop yours. Build your Stack.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/og-v2.png"],
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0c1829",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US">
      <head>
        <link
          rel="preload"
          as="image"
          href="/ammosync-home-hero.webp"
          type="image/webp"
          fetchPriority="high"
        />
      </head>
      <body><RuntimeModeBanner />{children}</body>
    </html>
  );
}
