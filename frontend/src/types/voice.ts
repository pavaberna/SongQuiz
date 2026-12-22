import type { AnswerVoiceInstruction } from "./answer";
import type { RoundVoiceInstruction } from "./game";
import type { GameSummaryVoiceInstruction } from "./gameSummary";

export type StaticVoiceLineKey =
  | "welcome_player_count"
  | "ask_decade"
  | "ask_genre"
  | "explain_rules"
  | "game_starting_soon"
  | "setup_retry"
  | "ask_play_again"
  | "restart_ask_decade"
  | "game_stopped"
  | "ask_artist"
  | "restart_ask_artist"
  | "artist_not_found"
  | "explain_rules_artist";

/** Artist mode: "I understood: <artist>. Shall we start?" */
export type ArtistConfirmVoiceInstruction = {
  key: "artist_confirm";
  params: { artist: string };
};

export type VoiceInstruction =
  | ArtistConfirmVoiceInstruction
  | AnswerVoiceInstruction
  | RoundVoiceInstruction
  | GameSummaryVoiceInstruction;
