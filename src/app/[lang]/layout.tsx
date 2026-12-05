import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { isLocale, locales } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { ViewAsBanner } from "@/components/view-as-banner";
import { getViewAs } from "@/server/auth/session";
import { exitViewAsAction } from "./admin/apercu/actions";
import "./globals.css";

// Polices auto-hébergées : aucune requête externe (RGPD, CSP font-src 'self').
const inter = localFont({
  src: "../../fonts/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  display: "swap",
});
const spaceGrotesk = localFont({
  src: "../../fonts/space-grotesk-latin-wght-normal.woff2",
  variable: "--font-space-grotesk",
  display: "swap",
});
const jetbrainsMono = localFont({
  src: "../../fonts/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return {
    title: dict.meta.title,
    description: dict.meta.description,
    alternates: { languages: { fr: "/fr", en: "/en" } },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  // Lecture des en-têtes : force le rendu dynamique, indispensable au nonce CSP.
  await headers();
  const [dict, viewAs] = await Promise.all([getDictionary(lang), getViewAs()]);

  return (
    <html
      lang={lang}
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-bg text-fg">
        {viewAs && (
          <ViewAsBanner
            lang={lang}
            dict={dict}
            targetName={viewAs.target?.name ?? null}
            readOnly={viewAs.readOnly}
            exitAction={exitViewAsAction}
          />
        )}
        {children}
      </body>
    </html>
  );
}
