import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = "https://ammosync.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "AmmoSync | Buy Ammo Smarter. Trade It Easier.",
  description: "Preview AmmoSync, a platform being built for fair ammunition pricing, verified supply, Community Buys, and private eligible trade.",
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
  themeColor: "#080b0d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
