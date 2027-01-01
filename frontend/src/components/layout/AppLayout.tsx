import type { ReactNode } from "react";

import type { GameLanguage } from "../../types/language";
import { usePageLanguage } from "../../hooks/usePageLanguage";
import { AppFooter } from "./AppFooter";

type AppLayoutProps = {
  children: ReactNode;
  fitsScreen?: boolean;
  language: GameLanguage;
};

export function AppLayout({
  children,
  fitsScreen = false,
  language,
}: AppLayoutProps) {
  usePageLanguage(language);

  return (
    <div
      className={`song-app-background song-app-shell flex w-full min-w-0 flex-col ${
        fitsScreen ? "song-app-shell-fixed" : ""
      }`}
    >
      <div className="relative z-10 flex min-h-0 min-w-0 flex-1">{children}</div>
      <AppFooter language={language} />
    </div>
  );
}
