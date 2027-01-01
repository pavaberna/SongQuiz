import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Square } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { SongPlayer } from "./SongPlayer";
import type {
  PendingAnswer,
  SubmitAudioAnswerResponse,
} from "../../types/answer";
import type { GameplayPhase, GameplayProps } from "../../types/gameplay";
import {
  type AnswerRetryReason,
  MicrophoneSilentError,
  recordAndSubmitAnswer,
  UnreadableRecordingError,
} from "./recordAndSubmitAnswer";
import { AnswerNotScoredError } from "./submitPendingAnswer";
import { withConnectionRetry } from "../../api/withConnectionRetry";
import { isCancelledError, playVoiceSafely } from "../../audio/playVoiceSafely";
import { UNHEARD_VOICE_READING_MS } from "../../config/waiting";
import { getErrorCode, getErrorMessage } from "../../utils/errorMessages";
import { wait } from "../../utils/wait";
import { NobodyAnsweredError } from "../game-setup/questionLimit";
import {
  logGamePause,
  logGameResume,
  toLoggedRound,
} from "../../services/logGameInterruption";
import type { GamePauseReason } from "../../types/gameLog";
import {
  getMicrophoneProblem,
  getMicrophoneProblemMessage,
} from "../../audio/microphoneProblem";
import {
  ensureMicrophoneAccess,
  unlockAudioRecording,
} from "../../audio/recordAudio";
import { MicrophoneTimeoutError } from "../../audio/microphoneTimeoutError";
import { useWakeLock } from "../../hooks/useWakeLock";
import {
  pauseVoicePlayback,
  playVoiceInstruction,
  playVoiceLine,
  resumeVoicePlayback,
  stopVoicePlayback,
  unlockVoicePlayback,
} from "../../api/voiceApi";
import {
  getGameSummary,
  replaceUnplayableSong,
  startRound,
} from "../../api/gameApi";
import type { GameSummary } from "../../types/gameSummary";
import { sendGameCommand } from "../../api/gameCommandApi";
import type { GameCommand, GameEndReason } from "../../types/gameCommand";
import { GameControls } from "./GameControls";
import {
  saveGameError,
} from "../../services/gameLogStore";
import { AppHeader } from "../../components/layout/AppHeader";
import { GameEndControls } from "./GameEndControls";
import { GameResultsTable } from "./GameResultsTable";
import { listenForReplayDecision } from "./listenForReplayDecision";
import { getAnswerSoundEffect } from "./getAnswerSoundEffect";
import {
  pauseSoundEffects,
  playSoundEffectSafely,
  resumeSoundEffects,
  stopSoundEffects,
  unlockSoundEffectPlayback,
} from "../../services/soundEffectPlayer";
import { MAX_ANSWER_SOUND_EFFECT_DURATION_MS } from "../../config/soundEffects";
import {
  isReplaceablePlayerError,
  MAX_SONG_REPLACEMENTS_PER_TURN,
} from "../../config/playback";

const textByLanguage = {
  hu: {
    listen: "Figyelj!",
    player: "Játékos",
    round: "Kör",
    cover: "Találd el a zenét!",
    manualPlay: "Koppints a zene indításához.",
    answering: "Mondd az előadót és a dal címét!",
    replacingSong: "Ez a dal nem játszható le, jön egy másik.",
    playbackFailed: "A zenét most nem sikerült lejátszani.",
    unexpectedError: "Váratlan hiba történt.",
    nextPlayer: "Következő játékos",
    replayQuestionFailed:
      "Most nem értem a választ. A gombokkal indíthatsz új játékot vagy léphetsz ki.",
    microphoneRetry: "Nem hallom a mikrofont. Mondd be újra a választ!",
    microphoneSilent:
      "Nem hallom a mikrofont. Ellenőrizd, hogy a jó mikrofon van-e kiválasztva (telefon, autó vagy fülhallgató), majd a Folytatás gombbal válaszolhatsz újra. Pontot nem vesztettél.",
    recordingRetry: "A felvétel nem sikerült. Mondd be újra a választ!",
    scoring: "Egy pillanat, még pontozom a választ...",
    answerNotScored:
      "Most nem sikerült pontozni a választ, de a felvétel megvan. A Folytatás gombbal újraküldöm, nem kell újra bemondanod.",
    recordingUnreadable:
      "A felvételt nem sikerült feldolgozni. A Folytatás gombbal válaszolhatsz újra. Pontot nem vesztettél.",
    correctAnswer: "Helyes válasz",
    points: "Pontok",
    recognizedAnswer: "Felismert válasz",
    gameOver: "A játék véget ért",
    ranking: "Eredmény",
    winners: "Nyertes játékosok",
    pause: "Szünet",
    resume: "Folytatás",
    stop: "Stop",
    newGame: "Újra",
    playAgainQuestion: "Szeretnétek új játékot kezdeni?",
    yes: "Igen",
    no: "Nem",
    position: "Helyezés",
    pointUnit: "pont",
    score: "Pontszám",
    interrupted:
      "A játék megszakadt. A Folytatás gombbal ugyanonnan folytathatod.",
  },
  en: {
    listen: "Listen!",
    player: "Player",
    round: "Round",
    cover: "Guess the song!",
    manualPlay: "Tap to start the song.",
    answering: "Say the artist and song title!",
    replacingSong: "This song cannot be played, here comes another one.",
    playbackFailed: "The music could not be played right now.",
    unexpectedError: "An unexpected error happened.",
    nextPlayer: "Next player",
    replayQuestionFailed:
      "I cannot understand the answer right now. Use the buttons to start a new game or to exit.",
    microphoneRetry: "I can't hear the microphone. Please say your answer again!",
    microphoneSilent:
      "I can't hear the microphone. Check that the right one is selected (phone, car or headset), then press Resume to answer again. You have not lost any points.",
    recordingRetry: "The recording failed. Please say your answer again!",
    scoring: "One moment, still scoring the answer...",
    answerNotScored:
      "The answer could not be scored right now, but the recording is kept. Press Resume to send it again, you do not have to repeat it.",
    recordingUnreadable:
      "The recording could not be processed. Press Resume to answer again. You have not lost any points.",
    correctAnswer: "Correct answer",
    points: "Points",
    recognizedAnswer: "Recognized answer",
    gameOver: "Game over",
    ranking: "Results",
    winners: "Winners",
    pause: "Pause",
    resume: "Resume",
    stop: "End game",
    newGame: "Restart",
    playAgainQuestion: "Would you like to start a new game?",
    yes: "Yes",
    no: "No",
    position: "Place",
    pointUnit: "points",
    score: "Score",
    interrupted:
      "The game was interrupted. Use Resume to continue from the same point.",
  },
};

function isTouchDevice(): boolean {
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

export function Gameplay({
  currentRound,
  initiallyPaused = false,
  language,
  onGameEnd,
  onGameReplaced,
  onReplay,
  onRoundChange,
  onSettingsChange,
  settings,
}: GameplayProps) {
  const text = textByLanguage[language];
  const [answerResponse, setAnswerResponse] =
    useState<SubmitAudioAnswerResponse | null>(null);
  const [gameplayError, setGameplayError] = useState<string | null>(null);
  const [phase, setPhase] = useState<GameplayPhase>(
    currentRound.status === "completed" ? "result" : "playing",
  );
  const [gameSummary, setGameSummary] = useState<GameSummary | null>(null);
  const [isPaused, setIsPaused] = useState(initiallyPaused);
  const [answerNotice, setAnswerNotice] = useState<
    AnswerRetryReason | "scoring" | null
  >(null);
  const [isReplacingSong, setIsReplacingSong] = useState(false);
  const [isCommandPending, setIsCommandPending] = useState(false);

  const activePlaybackIdRef = useRef<string | null>(null);
  const latestStateRef = useRef({ phase, round: currentRound });
  const answerAbortControllerRef = useRef<AbortController | null>(null);
  const answerResponseRef = useRef<SubmitAudioAnswerResponse | null>(null);
  const answeringPlaybackIdRef = useRef<string | null>(null);
  const pendingAnswerRef = useRef<{
    answer: PendingAnswer;
    playbackId: string;
  } | null>(null);
  const replayAbortControllerRef = useRef<AbortController | null>(null);
  const replacementAbortControllerRef = useRef<AbortController | null>(null);
  const needsMicrophoneCheckRef = useRef(initiallyPaused);
  const replacementCountRef = useRef({ count: 0, turn: "" });

  const [isAskingReplay, setIsAskingReplay] = useState(false);
  const [nextPlayerId, setNextPlayerId] = useState<number | null>(null);

  useWakeLock(phase === "finished" ? isAskingReplay : !isPaused);

  const youtubeId = currentRound.currentSong.youtubeId;
  const playbackId = [
    currentRound.roundNumber,
    currentRound.currentPlayer.id,
    youtubeId,
    currentRound.startOffset,
  ].join(":");
  activePlaybackIdRef.current = playbackId;
  latestStateRef.current = { phase, round: currentRound };

  const pauseGameplay = useCallback((message: string): void => {
    answerAbortControllerRef.current?.abort();
    answerAbortControllerRef.current = null;
    answeringPlaybackIdRef.current = null;
    replayAbortControllerRef.current?.abort();
    replayAbortControllerRef.current = null;
    pauseVoicePlayback();
    pauseSoundEffects();
    setGameplayError(message);
    setIsPaused(true);
  }, []);

  useEffect(() => {
    if (phase === "finished" || isPaused) {
      return;
    }

    let isInterrupted = false;

    function handleInterruption(reason: GamePauseReason): void {
      if (isInterrupted) {
        return;
      }

      isInterrupted = true;
      pauseGameplay(text.interrupted);
      logGamePause(currentRound, phase, reason);

      void sendGameCommand("pause", { keepalive: true }).catch(
        (error: unknown) => {
          console.error(
            "The game was paused locally, but the server could not be reached.",
            error,
          );
        },
      );
    }

    function handleVisibilityChange(): void {
      if (document.visibilityState === "hidden" && isTouchDevice()) {
        handleInterruption("page_hidden");
      }
    }

    function handleOffline(): void {
      handleInterruption("offline");
    }

    function handlePageLeft(): void {
      handleInterruption("page_left");
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pagehide", handlePageLeft);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pagehide", handlePageLeft);
    };
  }, [currentRound, isPaused, pauseGameplay, phase, text.interrupted]);

  useEffect(() => {
    return () => {
      replacementAbortControllerRef.current?.abort();
    };
  }, []);

  function createAnswerSignal(): AbortSignal {
    answerAbortControllerRef.current?.abort();

    const controller = new AbortController();
    answerAbortControllerRef.current = controller;

    return controller.signal;
  }

  function cancelAnswerRecording(): void {
    answerAbortControllerRef.current?.abort();
    answerAbortControllerRef.current = null;
    answeringPlaybackIdRef.current = null;
  }

  function cancelReplayDecision(): void {
    replayAbortControllerRef.current?.abort();
    replayAbortControllerRef.current = null;
  }

  function cancelSongReplacement(): void {
    replacementAbortControllerRef.current?.abort();
    replacementAbortControllerRef.current = null;
    setIsReplacingSong(false);
  }

  async function handlePlayerError(
    message: string,
    errorCode?: number,
  ): Promise<void> {
    if (
      phase !== "playing" ||
      replacementAbortControllerRef.current !== null
    ) {
      return;
    }

    const turn = `${currentRound.roundNumber}:${currentRound.currentPlayer.id}`;

    if (replacementCountRef.current.turn !== turn) {
      replacementCountRef.current = { count: 0, turn };
    }

    if (
      youtubeId === null ||
      errorCode === undefined ||
      !isReplaceablePlayerError(errorCode) ||
      replacementCountRef.current.count >= MAX_SONG_REPLACEMENTS_PER_TURN
    ) {
      replacementCountRef.current.count = 0;
      handleGameplayFailure(
        new Error(message),
        text.playbackFailed,
        "playback",
      );
      return;
    }

    const controller = new AbortController();
    replacementAbortControllerRef.current = controller;
    replacementCountRef.current.count++;
    setIsReplacingSong(true);

    try {
      const newRound = await replaceUnplayableSong(
        youtubeId,
        errorCode,
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }

      if (newRound === null) {
        await showGameSummary();
        return;
      }

      onRoundChange(newRound);
    } catch (error) {
      if (!controller.signal.aborted) {
        handleGameplayFailure(error, text.playbackFailed, "song_replacement");
      }
    } finally {
      if (replacementAbortControllerRef.current === controller) {
        replacementAbortControllerRef.current = null;
        setIsReplacingSong(false);
      }
    }
  }

  function leaveReplacedGame(): void {
    cancelAnswerRecording();
    cancelReplayDecision();
    cancelSongReplacement();
    onGameReplaced();
  }

  function handleGameplayFailure(
    error: unknown,
    userMessage?: string,
    source = "gameplay",
  ): void {
    if (getErrorCode(error) === "game_replaced") {
      leaveReplacedGame();
      return;
    }

    const microphoneProblem = getMicrophoneProblem(error);
    const message =
      userMessage ??
      (microphoneProblem === null
        ? null
        : getMicrophoneProblemMessage(microphoneProblem, language)) ??
      getErrorMessage(error, language) ??
      text.unexpectedError;

    const latestState = latestStateRef.current;

    saveGameError(error, source, {
      phase: latestState.phase,
      round: toLoggedRound(latestState.round),
    });
    logGamePause(latestState.round, latestState.phase, "error");

    pauseGameplay(
      error instanceof MicrophoneSilentError ||
        error instanceof MicrophoneTimeoutError
        ? text.microphoneSilent
        : error instanceof UnreadableRecordingError
          ? text.recordingUnreadable
          : error instanceof AnswerNotScoredError
            ? text.answerNotScored
              : `${message} ${text.interrupted}`,
    );

    void sendGameCommand("pause").catch((pauseError: unknown) => {
      console.error("The server-side game could not be paused.", pauseError);
    });
  }

  async function handleHome(reason: GameEndReason): Promise<void> {
    cancelAnswerRecording();
    cancelReplayDecision();
    cancelSongReplacement();
    stopVoicePlayback();
    stopSoundEffects();
    setIsPaused(true);
    setIsCommandPending(true);

    try {
      await sendGameCommand("end", { reason });
    } catch (error) {
      console.error("Failed to end the current game.", error);
    } finally {
      setIsCommandPending(false);
      onGameEnd();
    }
  }

  async function handleControlCommand(command: GameCommand): Promise<void> {
    const previousPausedState = isPaused;

    if (command === "end") {
      await handleHome("stop_button");
      return;
    }

    if (command === "resume") {
      unlockAudioRecording();
      unlockSoundEffectPlayback();
      unlockVoicePlayback();
    }

    setGameplayError(null);
    setIsCommandPending(true);

    if (command === "pause" || command === "finish") {
      cancelAnswerRecording();
    }

    if (command === "finish") {
      cancelSongReplacement();
    }

    try {
      if (command === "resume" && needsMicrophoneCheckRef.current) {
        await ensureMicrophoneAccess();
        needsMicrophoneCheckRef.current = false;
      }

      const response = await sendGameCommand(command);
      const completedCommand = response.result.command;

      if (completedCommand === "pause") {
        pauseVoicePlayback();
        pauseSoundEffects();
        setIsPaused(true);
        logGamePause(currentRound, phase, "button");
        return;
      }

      if (completedCommand === "resume") {
        resumeVoicePlayback();
        resumeSoundEffects();
        setIsPaused(false);
        logGameResume(currentRound, phase);

        if (phase === "answering") {
          void handleClipComplete(playbackId, true);
        }

        if (phase === "result") {
          const pendingAnswer = answerResponseRef.current;
          const continuation =
            pendingAnswer === null
              ? startNextRound(createAnswerSignal())
              : continueAfterAnswer(pendingAnswer, createAnswerSignal());

          void continuation.catch((error: unknown) => {
            if (!isCancelledError(error)) {
              handleGameplayFailure(error);
            }
          });
        }

        return;
      }

      setIsPaused(true);

      if (completedCommand === "finish") {
        await showGameSummary();
        return;
      }

      onGameEnd();
    } catch (error) {
      setIsPaused(previousPausedState);
      handleGameplayFailure(error);
    } finally {
      setIsCommandPending(false);
    }
  }

  async function askToRepeatAnswer(
    reason: AnswerRetryReason,
    signal: AbortSignal,
  ): Promise<void> {
    setAnswerNotice(reason);

    await playVoiceSafely(() =>
      playVoiceLine(language, `${reason}_retry`, signal),
    );
  }

  async function handleClipComplete(
    completedPlaybackId: string,
    isResumingAnswer = false,
  ) {
    const expectedPhase = isResumingAnswer ? "answering" : "playing";

    if (
      completedPlaybackId !== activePlaybackIdRef.current ||
      answeringPlaybackIdRef.current === completedPlaybackId ||
      phase !== expectedPhase ||
      (!isResumingAnswer && isPaused)
    ) {
      return;
    }

    answeringPlaybackIdRef.current = completedPlaybackId;
    setGameplayError(null);
    const pendingAnswer =
      pendingAnswerRef.current?.playbackId === completedPlaybackId
        ? pendingAnswerRef.current.answer
        : undefined;

    setAnswerNotice(pendingAnswer ? "scoring" : null);
    setPhase("answering");

    try {
      const answerSignal = createAnswerSignal();
      const response = await recordAndSubmitAnswer({
        language,
        onAnswerRecorded: (answer) => {
          pendingAnswerRef.current =
            answer === null ? null : { answer, playbackId: completedPlaybackId };
        },
        onAnswerRetry: (reason) => askToRepeatAnswer(reason, answerSignal),
        onSubmitRetry: () => setAnswerNotice("scoring"),
        pendingAnswer,
        signal: answerSignal,
      });

      pendingAnswerRef.current = null;
      answerResponseRef.current = response;
      setAnswerResponse(response);
      setPhase("result");

      await continueAfterAnswer(response, answerSignal);
    } catch (error) {
      if (isCancelledError(error)) {
        return;
      }

      handleGameplayFailure(error);
    }
  }

  async function continueAfterAnswer(
    response: SubmitAudioAnswerResponse,
    signal: AbortSignal,
  ): Promise<void> {
    if (settings.playAnswerSoundEffects) {
      await playSoundEffectSafely(getAnswerSoundEffect(response), {
        maximumDurationMs: MAX_ANSWER_SOUND_EFFECT_DURATION_MS,
        signal,
      });
    }

    const wasHeard = await playVoiceSafely(() =>
      playVoiceInstruction(language, response.voice, signal),
    );

    if (!wasHeard) {
      await wait(UNHEARD_VOICE_READING_MS, signal);
    }

    if (response.result.session.status === "finished") {
      await showGameSummary();
      return;
    }

    await startNextRound(signal);
  }

  async function startNextRound(signal: AbortSignal) {
    const response = await withConnectionRetry(() => startRound(signal), {
      signal,
    });
    const nextRound = response.session.currentRound;
    const nextRoundVoice = response.voice;

    if (nextRound === null || nextRoundVoice === null) {
      throw new Error("The next round could not be started.");
    }

    const wasHeard = await playVoiceSafely(() =>
      playVoiceInstruction(language, nextRoundVoice, signal),
    );

    if (!wasHeard) {
      setNextPlayerId(nextRound.currentPlayer.id);

      try {
        await wait(UNHEARD_VOICE_READING_MS, signal);
      } finally {
        setNextPlayerId(null);
      }
    }

    setAnswerResponse(null);
    answerResponseRef.current = null;
    setGameplayError(null);
    setIsPaused(false);
    setPhase("playing");
    onRoundChange(nextRound);
  }

  async function showGameSummary() {
    cancelReplayDecision();

    const replayController = new AbortController();
    const { signal } = replayController;
    replayAbortControllerRef.current = replayController;

    const response = await withConnectionRetry(getGameSummary, { signal });
    setGameSummary(response.summary);
    setPhase("finished");
    setGameplayError(null);
    setIsAskingReplay(true);

    try {
      await playVoiceSafely(() =>
        playVoiceInstruction(language, response.voice, signal),
      );

      if (settings.manualSetup) {
        return;
      }

      const replayResponse = await listenForReplayDecision(language, signal);

      if (replayResponse.result.decision === "replay") {
        await onReplay({
          language,
          players: response.summary.leaderboard.length,
        });
        return;
      }

      await playVoiceSafely(() =>
        playVoiceLine(language, replayResponse.voice.key, signal),
      );
      onGameEnd();
    } catch (error) {
      if (isCancelledError(error) || error instanceof NobodyAnsweredError) {
        return;
      }

      if (getErrorCode(error) === "game_replaced") {
        leaveReplacedGame();
        return;
      }

      saveGameError(error, "gameplay");
      setGameplayError(text.replayQuestionFailed);
    } finally {
      if (replayAbortControllerRef.current === replayController) {
        replayAbortControllerRef.current = null;
        setIsAskingReplay(false);
      }
    }
  }

  async function handlePlayAgain(): Promise<void> {
    if (gameSummary === null) {
      return;
    }

    cancelReplayDecision();
    setGameplayError(null);
    await onReplay({ language, players: gameSummary.leaderboard.length });
  }

  return (
    <main className="song-screen song-gameplay flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-5 text-foreground sm:px-8 sm:py-6">
      <AppHeader
        centerContent={
          phase === "finished" ? (
            settings.manualSetup ? undefined : (
              <GameEndControls
                disabled={isCommandPending}
                newGameLabel={text.newGame}
                onEnd={() => void handleControlCommand("end")}
                onNewGame={() => void handlePlayAgain()}
                stopLabel={text.stop}
              />
            )
          ) : (
            <GameControls
              disabled={
                isCommandPending || (phase === "result" && !isPaused)
              }
              isPaused={isPaused}
              labels={{
                pause: text.pause,
                resume: text.resume,
                stop: text.stop,
              }}
              onCommand={(command) => void handleControlCommand(command)}
            />
          )
        }
        isLanguageLocked
        isSettingsLocked={phase !== "finished"}
        language={language}
        onHome={() => void handleHome("home_button")}
        onSettingsChange={onSettingsChange}
        settings={settings}
      />

      <section className="song-gameplay-content song-fade-in flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-5 self-center py-6">
        {phase !== "finished" && (
          <div className="song-gameplay-player flex w-full max-w-[480px] flex-col items-center gap-5">
            <div className="flex w-full items-center justify-between rounded-2xl border border-neutral-800 bg-neutral-950/75 px-5 py-3 shadow-[0_0_24px_rgba(217,70,239,0.14)] backdrop-blur">
              <p className="text-sm font-black uppercase tracking-[0.18em] text-cyan-300">
                {text.round}: {currentRound.roundNumber}
              </p>

              <p className="text-sm font-black uppercase tracking-[0.18em] text-fuchsia-300">
                {text.player}: {currentRound.currentPlayer.id}
              </p>
            </div>

            {youtubeId !== null && (
              <SongPlayer
                clipDuration={currentRound.clipDuration}
                coverText={text.cover}
                manualPlayText={text.manualPlay}
                isCovered={phase !== "result"}
                isPaused={isPaused || phase !== "playing"}
                onComplete={handleClipComplete}
                onError={(message, errorCode) =>
                  void handlePlayerError(message, errorCode)
                }
                playbackId={playbackId}
                startOffset={currentRound.startOffset}
                youtubeId={youtubeId}
              />
            )}

          </div>
        )}

        {phase === "playing" && isReplacingSong && (
          <p className="w-full max-w-[480px] rounded-full border border-cyan-400/30 bg-cyan-950/30 px-4 py-2 text-center text-sm font-bold text-cyan-100">
            {text.replacingSong}
          </p>
        )}

        {phase === "answering" && !isPaused && (
          <p className="w-full max-w-[480px] rounded-full border border-fuchsia-400/30 bg-fuchsia-950/30 px-4 py-2 text-center text-sm font-bold uppercase tracking-[0.16em] text-fuchsia-100">
            {answerNotice === "microphone"
              ? text.microphoneRetry
              : answerNotice === "recording"
                ? text.recordingRetry
                : answerNotice === "scoring"
                  ? text.scoring
                  : text.answering}
          </p>
        )}

        {nextPlayerId !== null && (
          <p className="w-full max-w-[480px] rounded-full border border-cyan-400/30 bg-cyan-950/30 px-4 py-2 text-center text-sm font-bold text-cyan-100">
            {text.nextPlayer}: {nextPlayerId}
          </p>
        )}

        {phase === "result" && answerResponse !== null && (
          <div className="song-result-card w-full max-w-[480px] rounded-2xl border border-cyan-400/30 bg-neutral-950/80 px-5 py-5 text-center shadow-[0_0_30px_rgba(6,182,212,0.16)] backdrop-blur">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">
              {text.correctAnswer}
            </p>

            <p className="mt-2 text-xl font-black text-white">
              {answerResponse.result.correctAnswer.artist} -{" "}
              {answerResponse.result.correctAnswer.title}
            </p>
            {answerResponse.result.correctAnswer.year !== undefined && (
              <p className="mt-1 text-sm font-semibold text-neutral-400">
                {answerResponse.result.correctAnswer.year}
              </p>
            )}

            <p className="mt-4 text-lg font-black text-amber-300">
              {answerResponse.result.pointsAwarded} {text.points}
            </p>
          </div>
        )}

        {phase === "finished" && gameSummary !== null && (
          <div className="flex w-full max-w-2xl flex-col items-center gap-6">
            <h1 className="bg-gradient-to-r from-fuchsia-300 via-purple-200 to-cyan-300 bg-clip-text text-4xl font-black tracking-tight text-transparent">
              {text.gameOver}
            </h1>

            <GameResultsTable
              entries={gameSummary.leaderboard}
              labels={{
                pointUnit: text.pointUnit,
                player: text.player,
                points: text.score,
                position: text.position,
              }}
            />

            {settings.manualSetup && (
              <div className="flex w-full max-w-[480px] flex-col items-center gap-4 rounded-2xl border border-cyan-400/30 bg-neutral-950/80 px-5 py-5 text-center shadow-[0_0_30px_rgba(6,182,212,0.16)] backdrop-blur">
                <p className="text-lg font-black text-white">
                  {text.playAgainQuestion}
                </p>

                <div className="flex w-full gap-3">
                  <Button
                    className="min-w-0 flex-1"
                    disabled={isCommandPending}
                    onClick={() => void handleControlCommand("end")}
                    title={text.no}
                    variant="ghost"
                  >
                    <Square size={20} />
                    <span>{text.no}</span>
                  </Button>

                  <Button
                    className="min-w-0 flex-1"
                    disabled={isCommandPending}
                    onClick={() => void handlePlayAgain()}
                    title={text.yes}
                    variant="secondary"
                  >
                    <RotateCcw size={20} />
                    <span>{text.yes}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {gameplayError !== null && (
          <p className="w-full max-w-[480px] rounded-control border border-danger/40 bg-danger/10 px-5 py-4 text-center text-danger">
            {gameplayError}
          </p>
        )}
      </section>
    </main>
  );
}
