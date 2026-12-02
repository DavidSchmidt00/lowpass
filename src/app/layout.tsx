import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lowpass — AI & SDLC Briefing",
  description: "Cut the high-frequency hype. Keep the signal. Minimalistisches tägliches Briefing für AI, LLMs, Coding Tools & SDLC.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Lowpass",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#111110" },
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
  ],
};

const themeInitScript = `try{var v=localStorage.getItem("color-scheme");document.querySelector('meta[name="color-scheme"]').content=v||"dark";}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="dark" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
