import type { AnswerRecordingInfo } from "../types/gameLog";
import { AppError, type AppErrorCode } from "../utils/appError";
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
  StoredSong,
} from "../types/song";
import type { LoggedSong } from "../types/gameLog";
import { logGameEvent } from "./gameLogStore";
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
  addArtistDatabaseSongs,
  refillArtistSongList,
  shrinkArtistSongListToPlayable,
} from "./artistSongListService";
import { getArtistKey } from "./artistCatalogService";
import { addPlayedArtistTitle } from "./artistHistoryStore";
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
  calculateTitleOnlyPoints,
  judgeTitleOnlyLocally,
  toTitleOnlyResult,
  judgeSongAnswer,
  judgeSongAnswerFromAudio,
  mergeJudgeResults,
} from "./answerJudgeService";
import type {
  AnswerAudio,
  AnswerTranscription,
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
    mode: currentSongList.request.mode ?? "classic",
    ...(currentSongList.request.artist
      ? { artist: currentSongList.request.artist }
      : {}),
    currentPlayerIndex: 0,
    songs: selectGameSongs(currentSongList, songHistory),
    roundNumber: 0,
    currentRound: null,
    rounds: [],
    events: [],
  };

  addGameEvent(session, "game_created", "Game session created");

  await saveCurrentGameSession(session);

  await logGameEvent({
    kind: "game_start",
    gameId: session.id,
    request: currentSongList.request,
    players: session.players.length,
    songs: session.songs.map(toLoggedSong),
  });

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
  const playableBefore = readiness.playableSongCount;
  let refillAddedSongs: number | undefined;
  let databaseAddedSongs: StoredSong[] | undefined;
  const untriedSongCount = songList.songs.filter(
    (song) => !hasPlayableYoutubeData(song) && !song.youtubeLookupFailed,
  ).length;
  const knowledgeRefills = songList.refills?.knowledge ?? 0;
  const webSearchRefills = songList.refills?.web_search ?? 0;
  let stage: PrepareGameStage;
  let enrichment: EnrichSongsResult | undefined;
  const isArtistMode = songList.request.mode === "artist";

  if (untriedSongCount > 0) {
    stage = "youtube_lookup";
    enrichment = await enrichSongsWithYoutubeData(
      Math.min(enrichmentLimit, readiness.missingPlayableSongCount),
    );

    // Without YouTube quota, new Gemini songs could not be looked up either.
    if (enrichment.youtubeQuotaExceeded) {
      stage = "database";
      databaseAddedSongs = isArtistMode
        ? await addArtistDatabaseSongs()
        : await addDatabaseSongs();
    }
  } else if (isArtistMode) {
    // Artist mode: more songs from the artist's catalog, then the database.
    stage = "artist_catalog";
    refillAddedSongs = await refillArtistSongList();

    if (refillAddedSongs === 0) {
      stage = "database";
      databaseAddedSongs = await addArtistDatabaseSongs();
    }
  } else if (knowledgeRefills < SONG_REFILL_KNOWLEDGE_ATTEMPTS) {
    stage = "gemini_knowledge";
    refillAddedSongs = (await refillCurrentSongList("knowledge")).added;
  } else if (webSearchRefills < SONG_REFILL_WEB_SEARCH_ATTEMPTS) {
    stage = "gemini_web_search";
    refillAddedSongs = (await refillCurrentSongList("web_search")).added;
  } else {
    stage = "database";
    databaseAddedSongs = await addDatabaseSongs();
  }

  let updatedReadiness = await getSongListReadiness();
  // Why the game cannot start, if every source has been tried.
  const failureReason: AppErrorCode = enrichment?.youtubeQuotaExceeded
    ? "youtube_quota"
    : ((await readCurrentSongList()).geminiErrorCode ?? "not_enough_songs");

  // Artist mode, every source tried: share the songs found between the
  // players (throws when too few are left for a game).
  if (isArtistMode && stage === "database" && !updatedReadiness.readyToStart) {
    try {
      await shrinkArtistSongListToPlayable();
    } catch (error) {
      // Too few songs because YouTube or Gemini failed: say that instead.
      if (failureReason !== "not_enough_songs") {
        throw new AppError(
          failureReason,
          error instanceof Error ? error.message : "Too few songs.",
        );
      }

      throw error;
    }

    updatedReadiness = await getSongListReadiness();
  }

  const durationMs = Math.round(performance.now() - startedAt);
  const canContinue = !updatedReadiness.readyToStart && stage !== "database";
  const hasFailed = !updatedReadiness.readyToStart && !canContinue;

  console.info(
    `[timing] prepare game total=${durationMs}ms stage=${stage} playable=${updatedReadiness.playableSongCount}/${updatedReadiness.targetSongCount}`,
  );

  await logGameEvent({
    kind: "song_preparation",
    stage,
    playableBefore,
    playableAfter: updatedReadiness.playableSongCount,
    targetSongCount: updatedReadiness.targetSongCount,
    ...(enrichment
      ? {
          youtubeLookups: enrichment.results,
          youtubeQuotaExceeded: enrichment.youtubeQuotaExceeded,
        }
      : {}),
    ...(refillAddedSongs !== undefined ? { refillAddedSongs } : {}),
    ...(databaseAddedSongs
      ? { databaseAddedSongs: databaseAddedSongs.map(toLoggedSong) }
      : {}),
    ready: updatedReadiness.readyToStart,
    canContinue,
    ...(hasFailed ? { failureReason } : {}),
    durationMs,
  });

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
    canContinue,
    ...(hasFailed ? { failureReason } : {}),
    enrichment,
  };
}

async function addDatabaseSongs(): Promise<StoredSong[]> {
  const cacheFallback = await addCachedTracksToCurrentSongList();

  console.log(
    `Database fallback added ${cacheFallback.added} of ${cacheFallback.missingBeforeFallback} missing songs from ${cacheFallback.matchingCachedTracks} matching cached tracks.`,
  );

  return cacheFallback.addedSongs;
}

function toLoggedSong(song: StoredSong | GameSong): LoggedSong {
  return {
    artist: song.artist,
    title: song.title,
    year: song.year,
    genres: song.genres,
    popularityTier: song.popularityTier,
    originCountry: song.originCountry ?? null,
    youtubeId: song.youtubeId,
    duration: song.duration,
  };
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
    await logGameEnd(session, "no_songs_left");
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

  if (session.mode === "artist" && session.artist) {
    await addPlayedArtistTitle(getArtistKey(session.artist), currentSong.title);
  }

  await saveCurrentGameSession(session);

  await logGameEvent({
    kind: "round_start",
    gameId: session.id,
    roundNumber: nextRoundNumber,
    playerId: currentPlayer.id,
    song: toLoggedSong(currentSong),
    startOffsetSeconds: calculatedStartOffset,
    clipDurationSeconds: CLIP_DURATION_SECONDS,
  });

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
  await logGameEnd(session, "finished_by_command");
  return session;
}

export async function endGame(): Promise<EndGameResult> {
  await deleteCurrentGameSession();

  return { deleted: true };
}

export async function submitAnswer(
  answer: string,
  audio?: AnswerAudio,
  transcription?: AnswerTranscription,
  recording?: AnswerRecordingInfo,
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
        year: currentRound.currentSong.year,
      },
    };
  }

  const skipped = isPassAnswer(answer);
  const isArtistMode = session.mode === "artist";

  if (session.status === "finished") {
    throw new Error("This game is already finished.");
  }

  let judgeResult: JudgeSongAnswerResult;
  let textJudge: JudgeSongAnswerResult | undefined;
  let audioJudge: AudioJudgeOutcome | undefined;

  if (skipped) {
    judgeResult = {
      artistCorrect: false,
      titleCorrect: false,
      perfectMatch: false,
      reason: "Player skipped the answer.",
      source: "skip",
    };
  } else {
    judgeResult =
      (isArtistMode
        ? judgeTitleOnlyLocally(answer, currentRound.currentSong.title)
        : null) ??
      (await judgeSongAnswer({
        playerAnswer: answer,
        correctArtist: currentRound.currentSong.artist,
        correctTitle: currentRound.currentSong.title,
        titleOnly: isArtistMode,
      }));

    if (isArtistMode) {
      judgeResult = toTitleOnlyResult(judgeResult);
    }

    textJudge = judgeResult;

    if (audio && !judgeResult.perfectMatch) {
      const opinion = await addAudioJudgeOpinion(
        judgeResult,
        audio,
        currentRound.currentSong,
        answer,
        isArtistMode,
      );
      judgeResult = isArtistMode
        ? toTitleOnlyResult(opinion.result)
        : opinion.result;
      audioJudge = opinion.audioJudge;
    }
  }

  const points = isArtistMode
    ? calculateTitleOnlyPoints(judgeResult)
    : calculateAnswerPoints(judgeResult);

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

  await logGameEvent({
    kind: "answer",
    gameId: session.id,
    language: session.language,
    roundNumber: currentRound.roundNumber,
    playerId: player.id,
    transcript: answer,
    ...(transcription
      ? {
          transcriptionMs: transcription.durationMs,
          transcriptionModel: transcription.model,
        }
      : {}),
    correctArtist: currentRound.currentSong.artist,
    correctTitle: currentRound.currentSong.title,
    skipped,
    ...(textJudge ? { textJudge } : {}),
    ...(audioJudge ? { audioJudge } : {}),
    judgeResult,
    pointsAwarded: points,
    playerScoreAfter: player.score,
    ...(recording ? { recording } : {}),
  });

  if (allSongsPlayed) {
    await logGameEnd(session, "all_songs_played");
  }

  return {
    session,
    playerId: player.id,
    pointsAwarded: points,
    skipped,
    judgeResult,
    correctAnswer: {
      artist: currentRound.currentSong.artist,
      title: currentRound.currentSong.title,
      year: currentRound.currentSong.year,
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
    mode: session.mode ?? "classic",
  };
}

export async function handleReplayDecision(
  rawAnswer: string,
): Promise<ReplayDecisionResult> {
  const decision = parseReplayDecision(rawAnswer);

  await logGameEvent({
    kind: "replay_decision",
    accepted: decision !== null,
    decision,
    transcript: rawAnswer,
  });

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
    throw new AppError(
      "not_enough_songs",
      `Not enough playable songs. Required: ${currentSongList.targetSongCount}, available: ${playableSongs.length}.`,
    );
  }
  const gameSongs: GameSong[] = playableSongs.map((song) => ({
    ...song,
    played: false,
  }));

  // Artist mode keeps its own per-artist list of played songs instead.
  if (currentSongList.request.mode === "artist") {
    return selectDiverseGameSongs(gameSongs, currentSongList.targetSongCount);
  }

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
type AudioJudgeOutcome = JudgeSongAnswerResult | { error: string };

async function addAudioJudgeOpinion(
  textResult: JudgeSongAnswerResult,
  audio: AnswerAudio,
  song: { artist: string; title: string },
  transcript: string,
  titleOnly: boolean,
): Promise<{ result: JudgeSongAnswerResult; audioJudge: AudioJudgeOutcome }> {
  try {
    const audioResult = await judgeSongAnswerFromAudio({
      audio: audio.buffer,
      audioMimeType: audio.mimeType,
      transcript,
      titleOnly,
      correctArtist: song.artist,
      correctTitle: song.title,
    });

    return {
      result: mergeJudgeResults(textResult, audioResult),
      audioJudge: audioResult,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.slice(0, 300) : "unknown error";

    console.warn(
      `Audio answer judge failed, keeping the transcript verdict: ${message}`,
    );

    return { result: textResult, audioJudge: { error: message } };
  }
}

async function logGameEnd(
  session: GameSession,
  reason: "all_songs_played" | "no_songs_left" | "finished_by_command",
): Promise<void> {
  await logGameEvent({
    kind: "game_end",
    gameId: session.id,
    reason,
    roundsPlayed: session.rounds?.length ?? 0,
    scores: session.players.map((player) => ({
      playerId: player.id,
      score: player.score,
    })),
  });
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
