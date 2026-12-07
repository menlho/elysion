import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";

export type FooterLabels = { credit: string; privacy: string; legal: string };

/** Pied de page commun : crédit et liens vers la confidentialité et les mentions légales. */
export function SiteFooter({ lang, labels }: { lang: Locale; labels: FooterLabels }) {
  const link = "transition-colors duration-200 hover:text-accent";
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 font-mono text-xs text-muted sm:px-6">
        <p>{labels.credit}</p>
        <nav aria-label={labels.legal} className="flex gap-4">
          <Link href={`/${lang}/confidentialite`} className={link}>
            {labels.privacy}
          </Link>
          <Link href={`/${lang}/confidentialite#mentions`} className={link}>
            {labels.legal}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
