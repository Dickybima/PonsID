import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { PrivyProviders } from "@/components/PrivyProviders";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { config, isPreview } from "@/lib/config";

const description = `Claim a .${config.suffix} name on ${config.chain.name}, own it as an NFT, and buy or sell names on the market.`;

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: `PonsID · .${config.suffix} names on ${config.chain.name}`,
  description,
  icons: { icon: [{ url: "/icon.svg?v=2", type: "image/svg+xml" }], apple: "/brand/ponsid-avatar-x.png?v=2" },
  openGraph: {
    type: "website",
    url: config.siteUrl,
    siteName: "PonsID",
    title: "PonsID · Your name on Robinhood Chain",
    description,
    images: [{ url: "/brand/ponsid-og.png?v=4", width: 1200, height: 630, alt: "PonsID" }],
  },
  twitter: {
    card: "summary_large_image",
    ...(config.x.handle ? { site: `@${config.x.handle}`, creator: `@${config.x.handle}` } : {}),
    title: "PonsID · Your name on Robinhood Chain",
    description,
    images: ["/brand/ponsid-og.png?v=4"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f0" },
    { media: "(prefers-color-scheme: dark)", color: "#110e08" },
  ],
};

// Runs before paint so the saved theme applies without a flash.
const themeScript = `try{var t=localStorage.getItem("ponsid-theme");if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans">
        <PrivyProviders>
        <StoreProvider>
          <Header />
          <main className="pt-[6.75rem] sm:pt-16">{children}</main>
          {isPreview && (
            <div className="fixed bottom-3 left-3 z-30 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-3 shadow-[var(--shadow-sm)]">
              Preview mode · nothing is sent on-chain
            </div>
          )}
          <Footer />
        </StoreProvider>
        </PrivyProviders>
      </body>
    </html>
  );
}
