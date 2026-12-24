import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "@fontsource-variable/familjen-grotesk";
import "./globals.css";
import { config } from "@/config/project";

const futhark = localFont({ src: "./fonts/xmas-futhark.woff2", variable: "--font-futhark", display: "swap", preload: true });
const title = "XMAS: Christmas is etched in Bitcoin";
const description = "A live countdown to Bitcoin block 981,707, when the four-letter Rune name XMAS unlocks.";

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title, description,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/favicon.png", type: "image/png", sizes: "64x64" }], apple: "/apple-icon.png" },
  openGraph: { title, description, url: "/", siteName: "XMAS", type: "website", images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "The XMAS Rune stone wearing its Santa hat above lit snow" }] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.jpg"] },
};
export const viewport: Viewport = { themeColor: "#110F0D", colorScheme: "dark", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={futhark.variable}>
      <head>
        <link rel="preload" as="image" href="/art/stone.webp" type="image/webp" fetchPriority="high" />
      </head>
      <body>{children}</body>
    </html>
  );
}
