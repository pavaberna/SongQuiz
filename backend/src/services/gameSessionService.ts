import type { AnswerRecordingInfo } from "../types/gameLog";
import {
  AppError,
  GameReplacedError,
  type AppErrorCode,
} from "../utils/appError";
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
  ReplayDecisionResult,
} from "../types/game";
import {
  assertOwnGameSetup,
  cancelRunningRequests,
  finishGameSetup,
  getRequestGameDetails,
} from "../lib/requestContext";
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
  isGameOfRequest,
  readCurrentGameSession,
  readGameOfRequest,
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
import {
  addPlayedArtistSong,
  partitionByPlayedTitles,
  readPlayedArtistTitles,
  resetPlayedArtistTitles,
} from "./artistHistoryStore";
import {
  CLIP_DURATION_SECONDS,
  SONG_REFILL_KNOWLEDGE_ATTEMPTS,
  SONG_REFILL_WEB_SEARCH_ATTEMPTS,
} from "../config/songRules";
import {
  judgeAnswerOffline,
  calculateAnswerPoints,
  calculateTitleOnlyPoints,
  judgeTitleOnlyLocally,
  toTitleOnlyResult,
  judgeSongAnswer,
  judgeSongAnswerFromAudio,
  mergeJudgeResults,
} from "./answerJudgeService";
import { detectPassAnswer, mentionsArtistOrTitle } from "./passAnswerService";
import type {
  AnswerAudio,
  AnswerTranscription,
  JudgeSongAnswerResult,
  SubmitAnswerResult,
  OfflineJudging,
} from "../types/answer";
import {
  selectDiverseGameSongs,
  shuffleSongs,
} from "./songDiversityService";
import { addCachedTracksToCurrentSongList } from "./songCacheFallbackService";
import { calculateStartOffset, getNextRoundNumber } from "../utils/gameRound";
import { APP_VERSION } from "../utils/appVersion";
import type { GameEndCommandReason, GameEndLogEntry } from "../types/gameLog";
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
  const artistKey =
    currentSongList.request.mode === "artist" && currentSongList.request.artist
      ? getArtistKey(currentSongList.request.artist)
      : null;
  const songs = selectGameSongs(
    currentSongList,
    artistKey === null ? await readSongHistory() : [],
    artistKey === null ? null : await readPlayedArtistTitles(artistKey),
  );

  if (artistKey !== null && currentSongList.startsNewArtistCycle) {
    await resetPlayedArtistTitles(artistKey);
  }

  const { clientId } = getRequestGameDetails();
  const session: GameSession = {
    id: randomUUID(),
    ...(clientId === null ? {} : { clientId }),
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
    songs,
    roundNumber: 0,
    currentRound: null,
    rounds: [],
    events: [],
  };

  addGameEvent(session, "game_created", "Game session created");
  await logUnfinishedGameEnd("replaced_by_new_game");

  await saveCurrentGameSession(session);
  finishGameSetup();

  await logGameEvent({
    kind: "game_start",
    appVersion: APP_VERSION,
    gameId: session.id,
    request: currentSongList.request,
    players: session.players.length,
    songs: session.songs.map(toLoggedSong),
  });

  return session;
}

export async function prepareGameSession(
  enrichmentLimit: number,
): Promise<PrepareGameSessionResult> {
  assertOwnGameSetup();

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

    if (enrichment.youtubeQuotaExceeded) {
      stage = "database";
      databaseAddedSongs = isArtistMode
        ? await addArtistDatabaseSongs()
        : await addDatabaseSongs();
    }
  } else if (isArtistMode) {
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
  const failureReason: AppErrorCode = enrichment?.youtubeQuotaExceeded
    ? "youtube_quota"
    : ((await readCurrentSongList()).geminiErrorCode ?? "not_enough_songs");

  if (isArtistMode && stage === "database" && !updatedReadiness.readyToStart) {
    try {
      await shrinkArtistSongListToPlayable();
    } catch (error) {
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

export function toLoggedSong(song: StoredSong | GameSong): LoggedSong {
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
  const session = await readGameOfRequest();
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
  await saveCurrentGameSession(session);
  await addSongToHistory(currentSong);

  if (session.mode === "artist" && session.artist) {
    await addPlayedArtistSong(getArtistKey(session.artist), currentSong);
  }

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
  const session = await readGameOfRequest();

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
  const session = await readGameOfRequest({ canTakeOver: true });
  const { clientId } = getRequestGameDetails();
  const isTakenOver = clientId !== null && session.clientId !== clientId;

  if (session.status === "finished") {
    return session;
  }

  if (session.status === "in_progress" && !isTakenOver) {
    return session;
  }

  if (clientId !== null) {
    session.clientId = clientId;
  }

  session.status = "in_progress";
  addGameEvent(session, "game_resumed", "Game resumed.");

  await saveCurrentGameSession(session);

  return session;
}

export async function finishGame(): Promise<GameSession> {
  const session = await readGameOfRequest();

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

export async function endGame(
  reason: GameEndCommandReason = "unknown",
): Promise<EndGameResult> {
  const session = await readCurrentGameSession().catch((error: unknown) => {
    if (error instanceof GameReplacedError) {
      throw error;
    }

    return null;
  });
  const isOwnGame =
    session === null || isGameOfRequest(session, { canTakeOver: true });

  cancelRunningRequests(isOwnGame);

  if (!isOwnGame) {
    return { deleted: false };
  }

  if (session !== null && session.status !== "finished") {
    await logGameEnd(session, reason);
  }

  await deleteCurrentGameSession();

  return { deleted: true };
}

function getCompletedRoundResult(
  session: GameSession,
  currentRound: GameRound,
): SubmitAnswerResult {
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
    skipped:
      currentRound.pointsAwarded === 0 &&
      detectPassAnswer(currentRound.playerAnswer ?? "") !== "none",
    judgeResult: currentRound.judgeResult,
    correctAnswer: {
      artist: currentRound.currentSong.artist,
      title: currentRound.currentSong.title,
      year: currentRound.currentSong.year,
    },
  };
}

export async function submitAnswer(
  answer: string,
  audio?: AnswerAudio,
  transcription?: AnswerTranscription,
  recording?: AnswerRecordingInfo,
  offlineJudging?: OfflineJudging,
): Promise<SubmitAnswerResult> {
  let session = await readGameOfRequest();

  if (!session.currentRound) {
    throw new Error("There is no active round.");
  }

  let currentRound = session.currentRound;

  if (currentRound.status === "completed") {
    return getCompletedRoundResult(session, currentRound);
  }

  const passKind = detectPassAnswer(answer);
  const isFullPass =
    passKind === "full" &&
    !(audio && mentionsArtistOrTitle(answer, currentRound.currentSong));
  const isArtistMode = session.mode === "artist";

  if (session.status === "finished") {
    throw new Error("This game is already finished.");
  }

  let judgeResult: JudgeSongAnswerResult;
  let textJudge: JudgeSongAnswerResult | undefined;
  let audioJudge: AudioJudgeOutcome | undefined;

  if (isFullPass) {
    judgeResult = {
      artistCorrect: false,
      titleCorrect: false,
      perfectMatch: false,
      reason: "Player skipped the answer.",
      source: "skip",
    };
  } else {
    const judgeParams = {
      playerAnswer: answer,
      correctArtist: currentRound.currentSong.artist,
      correctTitle: currentRound.currentSong.title,
      titleOnly: isArtistMode,
    };
    let isJudgedOffline = false;

    judgeResult =
      (isArtistMode
        ? judgeTitleOnlyLocally(answer, currentRound.currentSong.title)
        : null) ??
      (await judgeSongAnswer(judgeParams).catch((error: unknown) => {
        const offlineResult = judgeAnswerOffline(judgeParams);

        if (
          offlineJudging === "always" ||
          (offlineJudging === "matched" &&
            calculateAnswerPoints(offlineResult) > 0)
        ) {
          console.warn("Gemini could not judge, matching the words only.", error);
          isJudgedOffline = true;
          return offlineResult;
        }

        throw error;
      }));

    if (isArtistMode) {
      judgeResult = toTitleOnlyResult(judgeResult);
    }

    textJudge = judgeResult;

    if (audio && !judgeResult.perfectMatch && !isJudgedOffline) {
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
  const skipped = passKind !== "none" && points === 0;
  const judgedRound = currentRound;

  session = await readGameOfRequest();

  if (
    !session.currentRound ||
    session.currentRound.roundNumber !== judgedRound.roundNumber ||
    session.currentRound.currentPlayer.id !== judgedRound.currentPlayer.id ||
    session.currentRound.currentSong.youtubeId !==
      judgedRound.currentSong.youtubeId
  ) {
    throw new Error("The game has moved on since this answer was sent.");
  }

  currentRound = session.currentRound;

  if (currentRound.status === "completed") {
    return getCompletedRoundResult(session, currentRound);
  }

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
  const session = await readGameOfRequest();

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
  endReason?: GameEndCommandReason,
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
      const result = await endGame(endReason);
      return {
        command,
        result,
      };
    }
  }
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

  if (decision === "replay") {
    return { decision: "replay" };
  }

  if (decision === "end") {
    const result = await endGame();
    return { decision: "end", result };
  }

  throw new Error("Unknown replay decision.");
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
  playedArtistTitles: Set<string> | null,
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

  const { freshSongs, recentSongs } =
    playedArtistTitles === null
      ? partitionSongsByHistory(gameSongs, songHistory)
      : partitionByPlayedTitles(gameSongs, playedArtistTitles);
  const selectedFreshSongs = selectDiverseGameSongs(
    freshSongs,
    Math.min(currentSongList.targetSongCount, freshSongs.length),
    currentSongList.request.difficulty,
  );
  const reusedSongCount =
    currentSongList.targetSongCount - selectedFreshSongs.length;
  const reusedSongs =
    playedArtistTitles === null
      ? recentSongs.slice(0, reusedSongCount)
      : selectDiverseGameSongs(
          recentSongs,
          Math.min(reusedSongCount, recentSongs.length),
          currentSongList.request.difficulty,
        );

  if (reusedSongs.length > 0) {
    console.warn(
      `Game session reused ${reusedSongs.length} recently played songs because no fresh playable songs remained.`,
    );
  }

  return shuffleSongs([...selectedFreshSongs, ...reusedSongs]);
}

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

async function logUnfinishedGameEnd(
  reason: GameEndLogEntry["reason"],
): Promise<void> {
  const session = await readCurrentGameSession().catch(() => null);

  if (session !== null && session.status !== "finished") {
    await logGameEnd(session, reason);
  }
}

async function logGameEnd(
  session: GameSession,
  reason: GameEndLogEntry["reason"],
): Promise<void> {
  await logGameEvent({
    kind: "game_end",
    gameId: session.id,
    reason,
    statusBefore: session.status,
    songsPlanned: session.songs.length,
    roundsPlayed: session.rounds?.length ?? 0,
    scores: session.players.map((player) => ({
      playerId: player.id,
      score: player.score,
    })),
  });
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
