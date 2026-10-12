import type { Metadata, Viewport } from "next";
import "./base.css";
import "./theme-premium.css";

const siteUrl = "https://ammosync.com";
const siteTitle = "AmmoSync | Buy Ammo Smarter. Trade It Easier.";
const siteDescription =
  "Place an order into vault or pickup. Group Buy, trade, and buyback on the same sealed boxes.";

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
        alt: "AmmoSync — buy ammunition smarter and trade it easier",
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
  return <html lang="en-US"><body>{children}</body></html>;
}
