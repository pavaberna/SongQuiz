import type { GameLanguage } from "../../types/language";

export function formatAdminDate(date: string, language: GameLanguage): string {
  return new Date(date).toLocaleString(language === "hu" ? "hu-HU" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
