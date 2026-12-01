import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Briefing — AI & SDLC",
  description: "Minimalistisches tägliches Briefing für AI, LLMs, Coding Tools & SDLC.",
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
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
