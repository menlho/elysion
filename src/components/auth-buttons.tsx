"use client";
import { useState, useTransition } from "react";
import { authClient } from "@/lib/auth-client";

const base =
  "inline-flex items-center justify-center gap-2 border px-4 py-2 text-sm uppercase tracking-widest transition-colors disabled:opacity-50";

export function DiscordSignInButton({
  label,
  callbackURL,
}: {
  label: string;
  callbackURL: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={`${base} border-accent text-accent hover:bg-accent hover:text-bg`}
      onClick={() =>
        start(async () => {
          await authClient.signIn.social({
            provider: "discord",
            callbackURL,
            errorCallbackURL: `${callbackURL.split("/").slice(0, 2).join("/")}/connexion?error=auth`,
          });
        })
      }
    >
      {label}
    </button>
  );
}

export function LinkBattlenetButton({
  label,
  callbackURL,
}: {
  label: string;
  callbackURL: string;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      className={`${base} border-accent text-accent hover:bg-accent hover:text-bg`}
      onClick={() =>
        start(async () => {
          const result = await authClient.linkSocial({ provider: "battlenet", callbackURL });
          if (result.error) setFailed(true);
        })
      }
    >
      {label}
      {failed && <span className="sr-only">!</span>}
    </button>
  );
}

export function SignOutButton({
  label,
  redirectTo,
  className = "px-3 py-2 text-sm text-muted hover:text-fg",
}: {
  label: string;
  redirectTo: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() =>
        start(async () => {
          await authClient.signOut();
          window.location.assign(redirectTo);
        })
      }
    >
      {label}
    </button>
  );
}
