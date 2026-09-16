import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./theme-premium.css";

const siteUrl = "https://ammosync.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "AmmoSync | If it exists we will find it.",
  description: "Live U.S. ammunition prices. Vault or pickup. Group buy, trade, and buyback on the same lots.",
  applicationName: "AmmoSync",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: "AmmoSync | Buy Ammo Smarter. Trade It Easier.",
    description:
      "Preview the fair-pricing, Community Buy, and private eligible-trade experience being built for U.S. buyers.",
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
    title: "AmmoSync | Buy Ammo Smarter. Trade It Easier.",
    description: "Preview the fair-pricing, Community Buy, and private eligible-trade experience being built for U.S. buyers.",
    images: ["/og-v2.png"],
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#07080a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-US"><body>{children}</body></html>;
}
