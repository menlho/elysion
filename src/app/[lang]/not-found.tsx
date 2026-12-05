import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-6 px-6">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="font-display text-3xl uppercase tracking-[0.2em]">
        Page introuvable · Not found
      </h1>
      <Link href="/" className="border border-line px-4 py-2 text-sm hover:border-accent">
        Accueil · Home
      </Link>
    </main>
  );
}
