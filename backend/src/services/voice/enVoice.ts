import type { VoiceLineCatalog } from "./voiceTypes";

export const enVoiceLines: VoiceLineCatalog = {
  welcome_player_count:
    "Hi everyone! Welcome to Song Quiz! Before the game starts, tell me how many players will play.",
  ask_decade: "Which decade would you like the songs to be from?",
  ask_genre: "Which genre should the songs be from?",
  explain_rules:
    "The game is simple: I will play each player a short part of a song. When the song ends, say the artist and the song title. If neither is correct, you get 0 points. If one is correct, you get 10 points. If both are correct, you get 20 points. If it is a perfect answer, you get 25 points. Are you ready? Let's start!",
  game_starting_soon: "The game will start shortly.",
  round_started: ({ roundNumber, playerId }) =>
    `Round ${roundNumber}, Player ${playerId}, listen carefully and guess the song!`,
  next_player: ({ roundNumber, playerId }) =>
    `Round ${roundNumber}, Player ${playerId}, you're up. Listen carefully and guess the song!`,
  answer_none_correct: ({ correctArtist, correctTitle }) =>
    `Unfortunately, neither answer was correct. The correct answer was: ${correctArtist}: ${correctTitle}.`,
  answer_artist_correct: ({ correctTitle, points }) =>
    `Congratulations, you guessed the artist. The correct song title was ${correctTitle}. You scored ${points} points.`,
  answer_title_correct: ({ correctArtist, points }) =>
    `Congratulations, you guessed the song title. The correct artist was ${correctArtist}. You scored ${points} points.`,
  answer_both_correct: ({ correctArtist, correctTitle, points }) =>
    `Congratulations, your answer is correct. You get ${points} points. The perfect answer would have been ${correctArtist}: ${correctTitle}.`,
  answer_perfect: ({ points }) =>
    `Congratulations! Perfect answer! You get ${points} points!`,
  answer_skipped: ({ correctArtist, correctTitle, points }) =>
    `The correct answer was ${correctArtist}: ${correctTitle}. ${points} points.`,
  game_summary: ({ playerScores, winnerId, winnerIds }) => {
    const scoresText = playerScores
      ?.map((player) => `Player ${player.playerId} scored ${player.score}`)
      .join(", ");
    const winners = winnerIds?.length ? winnerIds : winnerId ? [winnerId] : [];
    const winnerText =
      winners.length > 1
        ? `It's a tie! The winners are ${winners
            .map((id) => `Player ${id}`)
            .join(", ")}`
        : `Player ${winners[0]} wins! Hooray!`;

    return `The game is over, ${scoresText}. ${winnerText}`;
  },
  ask_play_again: "Would you like to start a new game?",
  game_paused:
    "The game is paused. To continue, just tell me that we should continue.",
  game_stopped: "The game has been stopped. To start a new game, just tell me.",
  game_resumed: ({ roundNumber, playerId }) =>
    `The game continues. Round ${roundNumber}, Player ${playerId} is next.`,
  restart_ask_decade:
    "A new game is starting. Which decade would you like the songs to be from?",
  pass_hint: "If you do not know the answer, just say pass or skip.",
  setup_retry: "I didn't understand. Could you repeat that?",
  microphone_retry: "I can't hear the microphone. Please say your answer again.",
  recording_retry: "The recording failed. Please say your answer again.",
  ask_artist: "Which artist's songs would you like to hear?",
  restart_ask_artist:
    "A new game is starting. Which artist's songs would you like to hear?",
  artist_not_found:
    "I could not find that artist. Say the name again, or choose another artist.",
  artist_confirm: ({ artist }) => `I understood: ${artist}. Shall we start?`,
  explain_rules_artist:
    "The game is simple: every player hears a part of a song by the chosen artist. When the song ends, say only the song title. A correct title is worth 10 points, a wrong one 0. Ready? Let's start!",
  answer_title_hit: ({ points }) =>
    `Congratulations, your answer is correct. You get ${points} points.`,
  answer_title_miss: ({ correctTitle }) =>
    `Not quite. The correct title is ${correctTitle}.`,
};
