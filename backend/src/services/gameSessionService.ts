import type {
  GamePlayer,
  GameSong,
  GameSession,
  GameRound,
  GameEvent,
  EndGameResult,
  GameSummary,
  PrepareGameSessionResult,
  PrepareGameStage,
  GameCommand,
  HandleGameCommandResult,
  GameLeaderboardEntry,
  ReplayGameSetup,
  ReplayDecisionResult,
} from "../types/game";
import { readCurrentSongList } from "./songListStore";
import { hasPlayableYoutubeData } from "../utils/songValidation";
import type {
  CurrentSongListFile,
  PlayedSongHistoryEntry,
} from "../types/song";
import {
  saveCurrentGameSession,
  readCurrentGameSession,
  deleteCurrentGameSession,
} from "./gameSessionStore";
import { randomUUID } from "node:crypto";
import {
  enrichSongsWithYoutubeData,
  getSongListReadiness,
  type EnrichSongsResult,
} from "./songListEnricher";
import { refillCurrentSongList } from "./songListRefillService";
import {
  CLIP_DURATION_SECONDS,
  CLIP_START_END_MARGIN_SECONDS,
  LONG_VIDEO_THRESHOLD_SECONDS,
  LONG_VIDEO_MIN_START_OFFSET_SECONDS,
  SONG_REFILL_KNOWLEDGE_ATTEMPTS,
  SONG_REFILL_WEB_SEARCH_ATTEMPTS,
} from "../config/songRules";
import {
  calculateAnswerPoints,
  judgeSongAnswer,
  judgeSongAnswerFromAudio,
  mergeJudgeResults,
} from "./answerJudgeService";
import type {
  AnswerAudio,
  JudgeSongAnswerResult,
  SubmitAnswerResult,
} from "../types/answer";
import {
  selectDiverseGameSongs,
  shuffleSongs,
} from "./songDiversityService";
import { addCachedTracksToCurrentSongList } from "./songCacheFallbackService";
import { getNextRoundNumber } from "../utils/gameRound";
import { parseReplayDecision } from "./parseReplayDecision";
import {
  addSongToHistory,
  getUniqueSongs,
  partitionSongsByHistory,
  readSongHistory,
} from "./songHistoryStore";

export function createPlayers(playersCount: number): GamePlayer[] {
  const players: GamePlayer[] = [];

  for (let index = 1; index <= playersCount; index++) {
    players.push({ id: index, score: 0 });
  }
  return players;
}

export async function createGameSessionFromCurrentSongList(): Promise<GameSession> {
  const currentSongList = await readCurrentSongList();
  const songHistory = await readSongHistory();
  const session: GameSession = {
    id: randomUUID(),
    language: currentSongList.request.language ?? "hu",
    createdAt: new Date().toISOString(),
    status: "ready",
    players: createPlayers(currentSongList.request.players),
    decade: currentSongList.request.decade,
    genre: currentSongList.request.genre,
    currentPlayerIndex: 0,
    songs: selectGameSongs(currentSongList, songHistory),
    roundNumber: 0,
    currentRound: null,
    rounds: [],
    events: [],
  };

  addGameEvent(session, "game_created", "Game session created");

  await saveCurrentGameSession(session);

  return session;
}

/**
 * Moves song preparation one step forward per call, in this order:
 * 1. YouTube lookup for the generated songs not tried yet.
 * 2. New songs from Gemini's own knowledge.
 * 3. New songs from Gemini with Google Search.
 * 4. Songs from the database, last, because it is small and repeats quickly.
 * The frontend calls again while canContinue is true.
 */
export async function prepareGameSession(
  enrichmentLimit: number,
): Promise<PrepareGameSessionResult> {
  const startedAt = performance.now();
  const readiness = await getSongListReadiness();

  if (readiness.readyToStart) {
    const session = await createGameSessionFromCurrentSongList();
    console.info(
      `[timing] prepare game total=${Math.round(performance.now() - startedAt)}ms stage=none`,
    );
    return {
      ready: true,
      session,
      readiness,
    };
  }

  const songList = await readCurrentSongList();
  const untriedSongCount = songList.songs.filter(
    (song) => !hasPlayableYoutubeData(song) && !song.youtubeLookupFailed,
  ).length;
  const knowledgeRefills = songList.refills?.knowledge ?? 0;
  const webSearchRefills = songList.refills?.web_search ?? 0;
  let stage: PrepareGameStage;
  let enrichment: EnrichSongsResult | undefined;

  if (untriedSongCount > 0) {
    stage = "youtube_lookup";
    enrichment = await enrichSongsWithYoutubeData(
      Math.min(enrichmentLimit, readiness.missingPlayableSongCount),
    );

    // Without YouTube quota, new Gemini songs could not be looked up either.
    if (enrichment.youtubeQuotaExceeded) {
      stage = "database";
      await addDatabaseSongs();
    }
  } else if (knowledgeRefills < SONG_REFILL_KNOWLEDGE_ATTEMPTS) {
    stage = "gemini_knowledge";
    await refillCurrentSongList("knowledge");
  } else if (webSearchRefills < SONG_REFILL_WEB_SEARCH_ATTEMPTS) {
    stage = "gemini_web_search";
    await refillCurrentSongList("web_search");
  } else {
    stage = "database";
    await addDatabaseSongs();
  }

  const updatedReadiness = await getSongListReadiness();

  console.info(
    `[timing] prepare game total=${Math.round(performance.now() - startedAt)}ms stage=${stage} playable=${updatedReadiness.playableSongCount}/${updatedReadiness.targetSongCount}`,
  );

  if (updatedReadiness.readyToStart) {
    const session = await createGameSessionFromCurrentSongList();

    return {
      ready: true,
      session,
      readiness: updatedReadiness,
    };
  }

  return {
    ready: false,
    session: null,
    readiness: updatedReadiness,
    stage,
    canContinue: stage !== "database",
    enrichment,
  };
}

async function addDatabaseSongs(): Promise<void> {
  const cacheFallback = await addCachedTracksToCurrentSongList();

  console.log(
    `Database fallback added ${cacheFallback.added} of ${cacheFallback.missingBeforeFallback} missing songs from ${cacheFallback.matchingCachedTracks} matching cached tracks.`,
  );
}

export async function startNextRound(): Promise<GameSession> {
  const session = await readCurrentGameSession();
  if (session.status === "finished") {
    throw new Error(
      "Cannot start next round because the game is already finished.",
    );
  }

  if (session.status === "paused") {
    throw new Error("Cannot start next round while the game is paused.");
  }

  if (session.currentRound && session.currentRound.status !== "completed") {
    return session;
  }

  const currentSong = session.songs.find((song) => !song.played);
  if (!currentSong) {
    session.status = "finished";
    session.currentRound = null;

    addGameEvent(
      session,
      "game_finished",
      "Game finished because there are no songs left.",
    );

    await saveCurrentGameSession(session);
    return session;
  }

  const currentPlayer = session.players[session.currentPlayerIndex];

  if (!currentPlayer) {
    throw new Error(
      `Invalid currentPlayerIndex: ${session.currentPlayerIndex}.`,
    );
  }

  const duration = currentSong.duration;

  if (typeof duration !== "number") {
    throw new Error("Song duration is not a number.");
  }

  const calculatedStartOffset = calculateStartOffset(duration);

  const nextRoundNumber = getNextRoundNumber(session);

  const round: GameRound = {
    roundNumber: nextRoundNumber,
    currentPlayer,
    currentSong: { ...currentSong },
    startOffset: calculatedStartOffset,
    clipDuration: CLIP_DURATION_SECONDS,
    startedAt: new Date().toISOString(),
    status: "playing",
  };

  if (!session.rounds) {
    session.rounds = [];
  }

  currentSong.played = true;

  session.roundNumber = nextRoundNumber;
  session.currentRound = round;
  session.status = "in_progress";

  addGameEvent(
    session,
    "round_started",
    `Round ${nextRoundNumber} started for Player ${currentPlayer.id}.`,
  );
  await addSongToHistory(currentSong);
  await saveCurrentGameSession(session);

  return session;
}

export async function pauseGame(): Promise<GameSession> {
  const session = await readCurrentGameSession();

  if (session.status === "finished") {
    return session;
  }

  if (session.status === "paused") {
    return session;
  }

  session.status = "paused";

  addGameEvent(session, "game_paused", "Game paused.");

  await saveCurrentGameSession(session);

  return session;
}

export async function resumeGame(): Promise<GameSession> {
  const session = await readCurrentGameSession();

  if (session.status === "finished") {
    return session;
  }

  if (session.status === "in_progress") {
    return session;
  }

  session.status = "in_progress";
  addGameEvent(session, "game_resumed", "Game resumed.");

  await saveCurrentGameSession(session);

  return session;
}

export async function finishGame(): Promise<GameSession> {
  const session = await readCurrentGameSession();

  if (session.status === "finished") {
    return session;
  }
  session.status = "finished";
  if (session.currentRound) {
    session.currentRound.status = "completed";
  }
  addGameEvent(session, "game_finished", "Game finished.");
  await saveCurrentGameSession(session);
  return session;
}

export async function endGame(): Promise<EndGameResult> {
  await deleteCurrentGameSession();

  return { deleted: true };
}

export async function submitAnswer(
  answer: string,
  audio?: AnswerAudio,
): Promise<SubmitAnswerResult> {
  const session = await readCurrentGameSession();

  if (!session.currentRound) {
    throw new Error("There is no active round.");
  }

  const currentRound = session.currentRound;

  if (currentRound.status === "completed") {
    if (
      typeof currentRound.pointsAwarded !== "number" ||
      currentRound.judgeResult === undefined
    ) {
      throw new Error("The completed round does not contain an answer result.");
    }

    return {
      session,
      playerId: currentRound.currentPlayer.id,
      pointsAwarded: currentRound.pointsAwarded,
      skipped: isPassAnswer(currentRound.playerAnswer ?? ""),
      judgeResult: currentRound.judgeResult,
      correctAnswer: {
        artist: currentRound.currentSong.artist,
        title: currentRound.currentSong.title,
      },
    };
  }

  const skipped = isPassAnswer(answer);

  if (session.status === "finished") {
    throw new Error("This game is already finished.");
  }

  let judgeResult: JudgeSongAnswerResult;

  if (skipped) {
    judgeResult = {
      artistCorrect: false,
      titleCorrect: false,
      perfectMatch: false,
      reason: "Player skipped the answer.",
      source: "skip",
    };
  } else {
    judgeResult = await judgeSongAnswer({
      playerAnswer: answer,
      correctArtist: currentRound.currentSong.artist,
      correctTitle: currentRound.currentSong.title,
    });

    if (audio && !judgeResult.perfectMatch) {
      judgeResult = await addAudioJudgeOpinion(
        judgeResult,
        audio,
        currentRound.currentSong,
      );
    }
  }

  const points = calculateAnswerPoints(judgeResult);

  const player = session.players.find(
    (player) => player.id === currentRound.currentPlayer.id,
  );

  if (!player) {
    throw new Error("Current player was not found in session.");
  }

  player.score += points;
  currentRound.currentPlayer.score = player.score;
  currentRound.playerAnswer = answer;
  currentRound.pointsAwarded = points;
  currentRound.judgeResult = judgeResult;
  currentRound.completedAt = new Date().toISOString();
  currentRound.status = "completed";
  session.currentPlayerIndex =
    (session.currentPlayerIndex + 1) % session.players.length;

  if (!session.rounds) {
    session.rounds = [];
  }

  session.rounds.push({ ...currentRound });

  addGameEvent(
    session,
    "answer_submitted",
    `Player ${player.id} answered and earned ${points} points.`,
  );

  const allSongsPlayed = session.songs.every((song) => song.played);

  if (allSongsPlayed) {
    session.status = "finished";

    addGameEvent(
      session,
      "game_finished",
      "Game finished because all songs have been played.",
    );
  }

  await saveCurrentGameSession(session);

  return {
    session,
    playerId: player.id,
    pointsAwarded: points,
    skipped,
    judgeResult,
    correctAnswer: {
      artist: currentRound.currentSong.artist,
      title: currentRound.currentSong.title,
    },
  };
}

export async function getGameSummary(): Promise<GameSummary> {
  const session = await readCurrentGameSession();

  const scores = session.players.map((player) => player.score);

  const highestScore = Math.max(...scores);

  const winnerIds = session.players
    .filter((player) => player.score === highestScore)
    .map((player) => player.id);

  const leaderboard = createLeaderboard(session.players);

  return {
    status: session.status,
    players: session.players,
    winnerIds,
    roundsPlayed:
      session.rounds.length === 0
        ? 0
        : Math.ceil(session.rounds.length / session.players.length),
    totalRounds: Math.ceil(session.songs.length / session.players.length),
    events: session.events ?? [],
    leaderboard,
  };
}

export async function handleGameCommand(
  rawCommand: string,
): Promise<HandleGameCommandResult> {
  const command = normalizeGameCommand(rawCommand);

  if (command === null) {
    throw new Error(`Unknown game command: ${rawCommand}`);
  }

  switch (command) {
    case "pause": {
      const result = await pauseGame();
      return {
        command,
        result,
      };
    }
    case "resume": {
      const result = await resumeGame();
      return {
        command,
        result,
      };
    }
    case "finish": {
      const result = await finishGame();
      return {
        command,
        result,
      };
    }
    case "end": {
      const result = await endGame();
      return {
        command,
        result,
      };
    }
  }
}

export async function prepareReplay(): Promise<ReplayGameSetup> {
  const session = await readCurrentGameSession();

  if (session.status !== "finished") {
    throw new Error("Only a finished game can be replayed.");
  }

  return {
    players: session.players.length,
    language: session.language,
  };
}

export async function handleReplayDecision(
  rawAnswer: string,
): Promise<ReplayDecisionResult> {
  const decision = parseReplayDecision(rawAnswer);

  const setup = await prepareReplay();

  if (decision === "replay") {
    return { decision: "replay", setup };
  }

  if (decision === "end") {
    const result = await endGame();
    return { decision: "end", result };
  }

  throw new Error("Unknown replay decision.");
}

// HELPER FUNCTIONS

function calculateStartOffset(durationSeconds: number): number {
  const minStartOffset =
    durationSeconds > LONG_VIDEO_THRESHOLD_SECONDS
      ? LONG_VIDEO_MIN_START_OFFSET_SECONDS
      : 0;

  const maxStartOffset = durationSeconds - CLIP_START_END_MARGIN_SECONDS;

  if (maxStartOffset < minStartOffset) {
    throw new Error(
      `Cannot calculate start offset for duration ${durationSeconds}.`,
    );
  }

  return Math.floor(
    minStartOffset + Math.random() * (maxStartOffset - minStartOffset + 1),
  );
}

function addGameEvent(
  session: GameSession,
  type: GameEvent["type"],
  message: string,
) {
  const event = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    type,
    message,
  };

  if (!session.events) {
    session.events = [];
  }
  session.events.push(event);
}

function normalizeGameCommand(rawCommand: string): GameCommand | null {
  const command = normalizeSpokenWords(rawCommand).join(" ");

  if (
    command === "pause" ||
    command === "stop" ||
    command === "szünet" ||
    command === "állj" ||
    command === "megáll"
  ) {
    return "pause";
  }

  if (
    command === "resume" ||
    command === "continue" ||
    command === "folytatás" ||
    command === "folytasd" ||
    command === "mehet"
  ) {
    return "resume";
  }

  if (command === "finish") {
    return "finish";
  }

  if (
    command === "end" ||
    command === "end game" ||
    command === "quit" ||
    command === "kilépés" ||
    command === "játék vége" ||
    command === "befejezés"
  ) {
    return "end";
  }

  return null;
}

function selectGameSongs(
  currentSongList: CurrentSongListFile,
  songHistory: PlayedSongHistoryEntry[],
): GameSong[] {
  const playableSongs = getUniqueSongs(
    currentSongList.songs.filter(hasPlayableYoutubeData),
  );
  if (playableSongs.length < currentSongList.targetSongCount) {
    throw new Error(
      `Not enough playable songs. Required: ${currentSongList.targetSongCount}, available: ${playableSongs.length}.`,
    );
  }
  const gameSongs: GameSong[] = playableSongs.map((song) => ({
    ...song,
    played: false,
  }));
  const { freshSongs, recentSongs } = partitionSongsByHistory(
    gameSongs,
    songHistory,
  );
  const selectedFreshSongs = selectDiverseGameSongs(
    freshSongs,
    Math.min(currentSongList.targetSongCount, freshSongs.length),
  );
  const reusedSongs = recentSongs.slice(
    0,
    currentSongList.targetSongCount - selectedFreshSongs.length,
  );

  if (reusedSongs.length > 0) {
    console.warn(
      `Game session reused ${reusedSongs.length} recently played songs because no fresh playable songs remained.`,
    );
  }

  return shuffleSongs([...selectedFreshSongs, ...reusedSongs]);
}

/**
 * Asks the audio judge only when the transcript-based verdict did not give
 * full points. Any failure keeps the transcript-based verdict.
 */
async function addAudioJudgeOpinion(
  textResult: JudgeSongAnswerResult,
  audio: AnswerAudio,
  song: { artist: string; title: string },
): Promise<JudgeSongAnswerResult> {
  try {
    const audioResult = await judgeSongAnswerFromAudio({
      audio: audio.buffer,
      audioMimeType: audio.mimeType,
      correctArtist: song.artist,
      correctTitle: song.title,
    });

    return mergeJudgeResults(textResult, audioResult);
  } catch (error) {
    console.warn(
      `Audio answer judge failed, keeping the transcript verdict: ${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}`,
    );

    return textResult;
  }
}

function isPassAnswer(rawAnswer: string): boolean {
  const answer = normalizeSpokenWords(rawAnswer).join(" ");
  const compactAnswer = answer.replaceAll(" ", "");
  const passCommands = [
    "pass",
    "skip",
    "passz",
    "kihagyom",
    "nem tudom",
    "nemtodon",
    "fogalmam sincs",
    "ötletem sincs",
    "otletem sincs",
    "dont know",
    "don't know",
    "i dont know",
    "i don't know",
  ];

  return passCommands.some((command) => {
    const compactCommand = command.replaceAll(" ", "");

    return (
      answer === command ||
      answer.includes(command) ||
      differsByAtMostOneCharacter(compactAnswer, compactCommand)
    );
  });
}

function differsByAtMostOneCharacter(
  firstText: string,
  secondText: string,
): boolean {
  if (Math.abs(firstText.length - secondText.length) > 1) {
    return false;
  }

  if (firstText.length === secondText.length) {
    let differenceCount = 0;

    for (let index = 0; index < firstText.length; index++) {
      if (firstText[index] !== secondText[index]) {
        differenceCount++;
      }

      if (differenceCount > 1) {
        return false;
      }
    }

    return true;
  }

  const shorterText =
    firstText.length < secondText.length ? firstText : secondText;
  const longerText =
    firstText.length < secondText.length ? secondText : firstText;
  let shorterIndex = 0;
  let longerIndex = 0;
  let skippedCharacterCount = 0;

  while (shorterIndex < shorterText.length && longerIndex < longerText.length) {
    if (shorterText[shorterIndex] === longerText[longerIndex]) {
      shorterIndex++;
      longerIndex++;
      continue;
    }

    skippedCharacterCount++;
    longerIndex++;

    if (skippedCharacterCount > 1) {
      return false;
    }
  }

  return true;
}

function createLeaderboard(players: GamePlayer[]): GameLeaderboardEntry[] {
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  return sortedPlayers.map((player) => {
    const rank =
      sortedPlayers.findIndex(
        (sortedPlayer) => sortedPlayer.score === player.score,
      ) + 1;

    return {
      ...player,
      rank,
    };
  });
}

function normalizeSpokenWords(text: string): string[] {
  let normalizedText = text.trim().toLowerCase();
  const punctuationMarks = [".", ",", "!", "?"];

  for (const mark of punctuationMarks) {
    normalizedText = normalizedText.replaceAll(mark, "");
  }

  return normalizedText.split(" ").filter(Boolean);
}
