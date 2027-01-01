import { useEffect } from "react";

import type { GameLanguage } from "../types/language";

export function usePageLanguage(language: GameLanguage): void {
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
}
