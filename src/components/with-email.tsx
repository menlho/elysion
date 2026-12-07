/** Texte dont chaque `{email}` devient un lien mailto vers l'adresse donnée. */
export function WithEmail({ text, email }: { text: string; email: string }) {
  const parts = text.split("{email}");
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 && (
            <a href={`mailto:${email}`} className="text-accent underline underline-offset-4">
              {email}
            </a>
          )}
        </span>
      ))}
    </>
  );
}
