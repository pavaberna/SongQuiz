import type { SetupQuestion } from "../../types/gameSetup";
import type { GameLanguage } from "../../types/language";

const questionTexts: Record<GameLanguage, Partial<Record<string, string>>> = {
  hu: {
    ask_artist: "Melyik előadó dalait szeretnétek hallani?",
    ask_decade: "Melyik évtizedből szeretnétek a zenéket?",
    ask_genre: "Milyen műfajú zenéket szeretnétek?",
    artist_not_found: "Ezt az előadót nem találtam. Mondj egy előadót!",
    restart_ask_artist: "Melyik előadó dalait szeretnétek hallani?",
    restart_ask_decade: "Melyik évtizedből szeretnétek a zenéket?",
    welcome_player_count: "Hány játékos játszik?",
  },
  en: {
    ask_artist: "Which artist's songs would you like to hear?",
    ask_decade: "Which decade should the songs come from?",
    ask_genre: "What genre would you like?",
    artist_not_found: "That artist was not found. Say an artist!",
    restart_ask_artist: "Which artist's songs would you like to hear?",
    restart_ask_decade: "Which decade should the songs come from?",
    welcome_player_count: "How many players are there?",
  },
};

export function getSetupQuestionText(
  language: GameLanguage,
  question: SetupQuestion,
): string | null {
  if (typeof question === "string") {
    return questionTexts[language][question] ?? null;
  }

  if (question.key !== "artist_confirm") {
    return null;
  }

  return language === "hu"
    ? `Azt értettem: ${question.params.artist}. Indulhat a játék?`
    : `I understood: ${question.params.artist}. Can the game start?`;
}
