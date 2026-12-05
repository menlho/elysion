import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";

/** Retour au Panel Gestion depuis une page de gestion. */
export function BackToPanel({ lang, label }: { lang: Locale; label: string }) {
  return (
    <Link
      href={`/${lang}/admin`}
      className="inline-block font-mono text-xs uppercase tracking-widest text-accent hover:underline"
    >
      ← {label}
    </Link>
  );
}
