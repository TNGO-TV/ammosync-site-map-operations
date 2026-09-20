import type { Metadata, Viewport } from "next";
import "./base.css";
import "./theme-premium.css";

const siteUrl = "https://ammosync.com";
const siteTitle = "AmmoSync | If it exists we will find it.";
const siteDescription =
  "Live U.S. ammunition prices. Vault or pickup. Group buy, trade, and buyback on the same lots.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: "AmmoSync",
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico" }], shortcut: "/favicon.svg" },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: "AmmoSync | Buy Ammo Smarter. Trade It Easier.",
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
    title: "AmmoSync | Buy Ammo Smarter. Trade It Easier.",
    description: siteDescription,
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
