import type { ReactNode } from "react";

import type { GameLanguage } from "../../types/language";

type AdminSectionProps = {
  children: ReactNode;
  errorMessage: string | null;
  isLoading: boolean;
  language: GameLanguage;
  note: string;
  title: string;
};

export function AdminSection({
  children,
  errorMessage,
  isLoading,
  language,
  note,
  title,
}: AdminSectionProps) {
  return (
    <section>
      <h2 className="text-lg font-black">{title}</h2>
      <p className="mt-2 text-xs leading-relaxed text-neutral-400">{note}</p>

      {errorMessage && (
        <p className="mt-4 text-sm font-semibold text-danger" role="alert">
          {errorMessage}
        </p>
      )}

      {isLoading && !errorMessage && (
        <p className="mt-4 text-sm text-neutral-300">
          {language === "hu" ? "Betöltés..." : "Loading..."}
        </p>
      )}

      {children}
    </section>
  );
}
