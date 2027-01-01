import { useEffect, useRef, useState } from "react";

import { askUntilValid } from "./features/game-setup/askUntilValid";
import { GameSetup } from "./features/game-setup/GameSetup";
import { generateSongs, interpretArtist } from "./api/songApi";
import { parseYesNo } from "./features/game-setup/parseYesNo";
import type { GenerateSongRequest } from "./types/song";
import { parsePlayerCount } from "./features/game-setup/parsePlayerCount";
import { parseTextAnswer } from "./features/game-setup/parseTextAnswer";
import { prepareGame } from "./features/game-setup/prepareGame";
import {
  pauseVoicePlayback,
  playVoiceInstruction,
  playVoiceLine,
  resumeVoicePlayback,
  stopVoicePlayback,
  unlockVoicePlayback,
} from "./api/voiceApi";
import { getCurrentGameSession, startRound } from "./api/gameApi";
import type { GameRound } from "./types/game";
import type {
  GameSetupErrorStage,
  GameSetupStatus,
  ManualSetupValues,
  SetupQuestion,
} from "./types/gameSetup";
import type { GameLanguage } from "./types/language";
import { Gameplay } from "./features/gameplay/Gameplay";
import type { StaticVoiceLineKey } from "./types/voice";
import type { ReplaySetup } from "./types/replay";
import { parseMusicPeriod } from "./features/game-setup/parseMusicPeriod";
import type { GameCommand } from "./types/gameCommand";
import { sendGameCommand, waitForGameEnd } from "./api/gameCommandApi";
import { AppLayout } from "./components/layout/AppLayout";
import type { GameSettings } from "./types/settings";
import type { ApiErrorCode } from "./types/api";
import { ApiError } from "./api/apiError";
import { setCurrentGameId } from "./api/gameIdentity";
import {
  ensureMicrophoneAccess,
  unlockAudioRecording,
} from "./audio/recordAudio";
import {
  getMicrophoneProblem,
  getMicrophoneProblemMessage,
  type MicrophoneProblem,
} from "./audio/microphoneProblem";
import { isCancelledError, playVoiceSafely } from "./audio/playVoiceSafely";
import {
  createQuestionLimit,
  NobodyAnsweredError,
} from "./features/game-setup/questionLimit";
import { withConnectionRetry } from "./api/withConnectionRetry";
import { useWakeLock } from "./hooks/useWakeLock";
import { createRequestId } from "./utils/createRequestId";
import { getErrorCode, getErrorReason } from "./utils/errorMessages";
import {
  readSavedLanguage,
  readSavedSettings,
  saveLanguage,
  saveSettings,
} from "./utils/savedSettings";
import { saveGameError } from "./services/gameLogStore";
import { logGamePause } from "./services/logGameInterruption";
import {
  pauseSoundEffects,
  playSoundEffectSafely,
  preloadSoundEffects,
  resumeSoundEffects,
  stopSoundEffects,
  unlockSoundEffectPlayback,
} from "./services/soundEffectPlayer";

class GameSetupError extends Error {
  stage: GameSetupErrorStage;
  code: ApiErrorCode | null;
  microphoneProblem: MicrophoneProblem | null;
  params?: Record<string, string | number>;

  constructor(stage: GameSetupErrorStage, cause: unknown) {
    super(cause instanceof Error ? cause.message : "Unknown error.");
    this.name = "GameSetupError";
    this.stage = stage;
    this.microphoneProblem = getMicrophoneProblem(cause);
    this.code = getErrorCode(cause);
    this.params = cause instanceof ApiError ? cause.params : undefined;
  }
}

async function runSetupStep<T>(
  stage: GameSetupErrorStage,
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isCancelledError(error) || error instanceof NobodyAnsweredError) {
      throw error;
    }

    throw new GameSetupError(stage, error);
  }
}

const setupErrorLabels: Record<
  GameLanguage,
  Record<GameSetupErrorStage, string>
> = {
  hu: {
    decade: "Az évtized bekérése nem sikerült.",
    first_round: "Az első kör elindítása nem sikerült.",
    game_preparation: "A játszható dalok előkészítése nem sikerült.",
    genre: "A műfaj bekérése nem sikerült.",
    artist: "Az előadó bekérése nem sikerült.",
    player_count: "A játékosok számának bekérése nem sikerült.",
    song_generation: "A dalok összeállítása nem sikerült.",
  },
  en: {
    decade: "Getting the decade failed.",
    first_round: "Starting the first round failed.",
    game_preparation: "Preparing playable songs failed.",
    genre: "Getting the genre failed.",
    artist: "Getting the artist failed.",
    player_count: "Getting the player count failed.",
    song_generation: "Generating the song list failed.",
  },
};

const CODES_WITH_DETAILS = new Set<ApiErrorCode>([
  "server_error",
  "gemini_error",
]);

function getSetupErrorMessage(error: unknown, language: GameLanguage): string {
  if (error instanceof NobodyAnsweredError) {
    return language === "hu"
      ? "Nem kaptam érthető választ, ezért abbahagytam a kérdezést. Ellenőrizd a mikrofont, majd indítsd el újra a játékot."
      : "I did not get a clear answer, so I stopped asking. Check the microphone, then start the game again.";
  }

  const microphoneProblem =
    error instanceof GameSetupError
      ? error.microphoneProblem
      : getMicrophoneProblem(error);

  if (microphoneProblem !== null) {
    return getMicrophoneProblemMessage(microphoneProblem, language);
  }

  if (!(error instanceof GameSetupError)) {
    return language === "hu" ? "Ismeretlen hiba történt." : "Unknown error.";
  }

  const label = setupErrorLabels[language][error.stage];
  const detailLabel = language === "hu" ? "Részletek" : "Details";
  const details = `${detailLabel}: ${error.message}`;

  if (error.code === null) {
    return `${label} ${details}`;
  }

  const reason = getErrorReason(error.code, language, error.params);

  return CODES_WITH_DETAILS.has(error.code)
    ? `${label} ${reason} ${details}`
    : `${label} ${reason}`;
}

function App() {
  const [language, setLanguage] = useState<GameLanguage>(readSavedLanguage);
  const [settings, setSettings] = useState<GameSettings>(readSavedSettings);
  const [setupStatus, setSetupStatus] = useState<GameSetupStatus>("idle");
  const [isSetupActive, setIsSetupActive] = useState(false);
  const [isSetupPaused, setIsSetupPaused] = useState(false);
  const [isVoicePlaying, setIsVoicePlaying] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [unheardQuestion, setUnheardQuestion] = useState<SetupQuestion | null>(
    null,
  );
  const [startError, setStartError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [players, setPlayers] = useState<number | null>(null);
  const [decade, setDecade] = useState<string | null>(null);
  const [genre, setGenre] = useState<string | null>(null);
  const [artist, setArtist] = useState<string | null>(null);
  const [currentRound, setCurrentRound] = useState<GameRound | null>(null);
  const [isRestoredGamePaused, setIsRestoredGamePaused] = useState(false);
  const [manualReplayPlayers, setManualReplayPlayers] = useState<number | null>(
    null,
  );
  const isStartingNewGameRef = useRef(false);
  const setupAbortControllerRef = useRef<AbortController | null>(null);

  useWakeLock(isSetupActive && !isSetupPaused);

  useEffect(() => {
    void preloadSoundEffects().catch((error: unknown) => {
      console.error("Failed to preload sound effects.", error);
    });

    let isMounted = true;

    void getCurrentGameSession()
      .then((session) => {
        if (
          !isMounted ||
          isStartingNewGameRef.current ||
          session === null ||
          session.currentRound === null ||
          session.status === "ready" ||
          session.status === "finished"
        ) {
          return;
        }

        setCurrentGameId(session.id);
        setLanguage(session.language);
        setPlayers(session.players.length);
        if (session.mode === "artist") {
          setArtist(session.artist ?? null);
        } else {
          setDecade(session.decade);
          setGenre(session.genre);
        }
        setIsRestoredGamePaused(true);
        setCurrentRound(session.currentRound);

        if (session.status === "in_progress") {
          logGamePause(
            session.currentRound,
            session.currentRound.status,
            "page_reloaded",
          );
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to restore the current game.", error);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  function handleLanguageChange(newLanguage: GameLanguage): void {
    setLanguage(newLanguage);
    saveLanguage(newLanguage);
  }

  function handleSettingsChange(newSettings: GameSettings): void {
    setSettings(newSettings);
    saveSettings(newSettings);
  }

  async function handleSetupFailure(
    error: unknown,
    errorLanguage: GameLanguage,
  ): Promise<void> {
    saveGameError(error, "game_setup");
    setupAbortControllerRef.current?.abort();
    stopVoicePlayback();
    stopSoundEffects();

    try {
      await sendGameCommand("end", { reason: "setup_failed" });
    } catch (cleanupError) {
      console.error(
        "Failed to delete the current game after an error.",
        cleanupError,
      );
    }

    setCurrentRound(null);
    setIsRestoredGamePaused(false);
    setPlayers(null);
    setDecade(null);
    setGenre(null);
    setArtist(null);
    setTranscript(null);
    setIsSetupPaused(false);
    setIsVoicePlaying(false);
    setStartError(getSetupErrorMessage(error, errorLanguage));
  }

  async function askForArtist(
    isRestart: boolean,
    signal: AbortSignal,
    typedArtist?: string,
  ): Promise<string> {
    if (typedArtist !== undefined) {
      setSetupStatus("transcribing");
      const artistName = await withConnectionRetry(
        () => interpretArtist(typedArtist, signal),
        { onReconnectingChange: setIsReconnecting, signal },
      );

      if (artistName === null) {
        throw new Error(
          language === "hu"
            ? `Nem találtam ilyen előadót: ${typedArtist}.`
            : `No artist was found for: ${typedArtist}.`,
        );
      }

      return artistName;
    }

    const questionLimit = createQuestionLimit();
    let questionKey: StaticVoiceLineKey = isRestart
      ? "restart_ask_artist"
      : "ask_artist";

    while (true) {
      const artistAnswer = await askUntilValid({
        language,
        onQuestionUnheard: setUnheardQuestion,
        onStatusChange: setSetupStatus,
        parseAnswer: parseTextAnswer,
        signal,
        transcriptionContext: "artist",
        voiceLineKey: questionKey,
      });

      setTranscript(artistAnswer.transcript);
      setSetupStatus("transcribing");

      const artistName = await withConnectionRetry(
        () => interpretArtist(artistAnswer.value, signal),
        { onReconnectingChange: setIsReconnecting, signal },
      );

      if (artistName === null) {
        questionLimit.countUnclear();
        questionKey = "artist_not_found";
        continue;
      }

      setArtist(artistName);

      const confirmation = await askUntilValid({
        language,
        onQuestionUnheard: setUnheardQuestion,
        onStatusChange: setSetupStatus,
        parseAnswer: parseYesNo,
        signal,
        transcriptionContext: "confirmation",
        voiceLineKey: { key: "artist_confirm", params: { artist: artistName } },
      });

      if (confirmation.value === "yes") {
        return artistName;
      }

      questionLimit.countUnclear();
      setArtist(null);
      questionKey = "ask_artist";
    }
  }

  async function setupGame(
    playerCount: number,
    isRestart: boolean,
    signal: AbortSignal,
    preset?: { decade: string; genre: string; artist?: string },
  ) {
    const gameMode = settings.gameMode;
    let request: GenerateSongRequest;

    if (gameMode === "artist") {
      const artistName = await runSetupStep("artist", () =>
        askForArtist(isRestart, signal, preset?.artist),
      );

      setArtist(artistName);
      request = {
        artist: artistName,
        decade: "mixed",
        difficulty: settings.difficulty,
        genre: "",
        hungarianSongMode: settings.hungarianSongMode,
        language,
        mode: "artist",
        players: playerCount,
        songsPerPlayer: settings.songsPerPlayer,
      };
    } else {
      let trimmedDecade: string;
      let trimmedGenre: string;

      if (preset !== undefined) {
        trimmedDecade = preset.decade;
        trimmedGenre = preset.genre;
        setDecade(trimmedDecade);
        setGenre(trimmedGenre);
      } else {
        const decadeAnswer = await runSetupStep("decade", () =>
          askUntilValid({
            language,
            onQuestionUnheard: setUnheardQuestion,
            onStatusChange: setSetupStatus,
            parseAnswer: parseMusicPeriod,
            signal,
            transcriptionContext: "decade",
            voiceLineKey: isRestart ? "restart_ask_decade" : "ask_decade",
          }),
        );

        trimmedDecade = decadeAnswer.value;

        setDecade(trimmedDecade);
        setTranscript(decadeAnswer.transcript);

        const genreAnswer = await runSetupStep("genre", () =>
          askUntilValid({
            language,
            onQuestionUnheard: setUnheardQuestion,
            onStatusChange: setSetupStatus,
            parseAnswer: parseTextAnswer,
            signal,
            transcriptionContext: "genre",
            voiceLineKey: "ask_genre",
          }),
        );

        trimmedGenre = genreAnswer.value;

        setGenre(trimmedGenre);
        setTranscript(genreAnswer.transcript);
      }

      request = {
        decade: trimmedDecade,
        difficulty: settings.difficulty,
        genre: trimmedGenre,
        hungarianSongMode: settings.hungarianSongMode,
        language,
        mode: "classic",
        players: playerCount,
        songsPerPlayer: settings.songsPerPlayer,
      };
    }

    setUnheardQuestion(null);
    setSetupStatus("generating");

    await waitForGameEnd();

    const songRequestId = createRequestId();
    const gamePromise = runSetupStep("song_generation", () =>
      withConnectionRetry(() => generateSongs(request, songRequestId, signal), {
        onReconnectingChange: setIsReconnecting,
        signal,
      }),
    ).then(() => {
      setSetupStatus("preparing");

      return runSetupStep("game_preparation", () =>
        prepareGame(signal, setIsReconnecting),
      );
    });

    const rulesVoiceLineKey: StaticVoiceLineKey =
      gameMode === "artist" ? "explain_rules_artist" : "explain_rules";
    const preparationVoiceLineKey: StaticVoiceLineKey = settings.playRules
      ? rulesVoiceLineKey
      : "game_starting_soon";

    setIsVoicePlaying(true);

    const preparationVoicePromise = playVoiceSafely(() =>
      playVoiceLine(language, preparationVoiceLineKey, signal),
    ).finally(() => setIsVoicePlaying(false));

    if (settings.playRules) {
      await Promise.all([gamePromise, preparationVoicePromise]);
    } else {
      const introController = new AbortController();
      const stopIntro = () => introController.abort();

      signal.addEventListener("abort", stopIntro, { once: true });

      const introPromise = preparationVoicePromise
        .then(() =>
          playSoundEffectSafely("intro", {
            loop: true,
            signal: introController.signal,
            volume: 0.24,
          }),
        )
        .catch((error: unknown) => {
          if (!(error instanceof Error && error.name === "AbortError")) {
            throw error;
          }
        });

      try {
        await Promise.all([gamePromise, preparationVoicePromise]);
      } finally {
        stopIntro();
        signal.removeEventListener("abort", stopIntro);
        await introPromise;
      }
    }

    const roundResult = await runSetupStep("first_round", () =>
      withConnectionRetry(() => startRound(signal), {
        onReconnectingChange: setIsReconnecting,
        signal,
      }),
    );
    const startedRound = roundResult.session.currentRound;
    const roundVoice = roundResult.voice;

    if (startedRound === null || roundVoice === null) {
      throw new GameSetupError(
        "first_round",
        new Error("The first round response did not contain a playable round."),
      );
    }

    setSetupStatus("speaking");

    await playVoiceSafely(() =>
      playVoiceInstruction(language, roundVoice, signal),
    );

    setCurrentRound(startedRound);
  }

  async function checkMicrophone(signal: AbortSignal): Promise<void> {
    setSetupStatus("checking_microphone");
    await ensureMicrophoneAccess();

    if (signal.aborted) {
      throw new DOMException("The setup was cancelled.", "AbortError");
    }
  }

  async function handleStart() {
    await runNewGameSetup(async (signal) => {
      await checkMicrophone(signal);

      const playerAnswer = await runSetupStep("player_count", () =>
        askUntilValid({
          language,
          onQuestionUnheard: setUnheardQuestion,
          onStatusChange: setSetupStatus,
          parseAnswer: parsePlayerCount,
          signal,
          transcriptionContext: "player_count",
          voiceLineKey: "welcome_player_count",
        }),
      );

      const parsedPlayers = playerAnswer.value;

      setTranscript(playerAnswer.transcript);
      setPlayers(parsedPlayers);
      await setupGame(parsedPlayers, false, signal);
    });
  }

  async function handleManualStart(values: ManualSetupValues) {
    await runNewGameSetup(async (signal) => {
      await checkMicrophone(signal);
      setPlayers(values.players);
      await setupGame(values.players, false, signal, {
        artist: values.artist,
        decade: values.decade,
        genre: values.genre,
      });
    });
  }

  async function runNewGameSetup(
    setup: (signal: AbortSignal) => Promise<void>,
  ) {
    isStartingNewGameRef.current = true;
    unlockAudioRecording();
    unlockSoundEffectPlayback();
    unlockVoicePlayback();
    void preloadSoundEffects();

    const setupController = new AbortController();
    setupAbortControllerRef.current?.abort();
    setupAbortControllerRef.current = setupController;
    setIsSetupActive(true);
    setIsSetupPaused(false);
    stopVoicePlayback();
    stopSoundEffects();
    setDecade(null);
    setPlayers(null);
    setStartError(null);
    setTranscript(null);
    setGenre(null);
    setArtist(null);
    setCurrentGameId(null);
    setCurrentRound(null);
    setIsRestoredGamePaused(false);
    setManualReplayPlayers(null);

    try {
      await setup(setupController.signal);
    } catch (error) {
      if (isCancelledError(error)) {
        return;
      }

      console.error(error);

      await handleSetupFailure(error, language);
    } finally {
      cleanUpSetup(setupController);
    }
  }

  function cleanUpSetup(controller: AbortController): void {
    const activeController = setupAbortControllerRef.current;

    if (activeController !== null && activeController !== controller) {
      return;
    }

    setupAbortControllerRef.current = null;
    setIsSetupActive(false);
    setIsSetupPaused(false);
    setSetupStatus("idle");
    setUnheardQuestion(null);
    resumeVoicePlayback();
    resumeSoundEffects();
  }

  async function handleReplay(setup: ReplaySetup) {
    if (settings.manualSetup) {
      isStartingNewGameRef.current = true;
      handleGameEnd();
      setLanguage(setup.language);
      setManualReplayPlayers(setup.players);
      return;
    }

    isStartingNewGameRef.current = true;
    const setupController = new AbortController();
    setupAbortControllerRef.current?.abort();
    setupAbortControllerRef.current = setupController;
    setIsSetupActive(true);
    setIsSetupPaused(false);
    stopVoicePlayback();
    stopSoundEffects();
    setCurrentGameId(null);
    setCurrentRound(null);
    setIsRestoredGamePaused(false);
    setDecade(null);
    setGenre(null);
    setArtist(null);
    setTranscript(null);
    setStartError(null);

    setLanguage(setup.language);
    setPlayers(setup.players);
    try {
      await setupGame(setup.players, true, setupController.signal);
    } catch (error) {
      if (isCancelledError(error)) {
        return;
      }

      console.error(error);

      await handleSetupFailure(error, setup.language);
    } finally {
      cleanUpSetup(setupController);
    }
  }

  function handleSetupCommand(command: GameCommand): void {
    if (command === "pause") {
      pauseVoicePlayback();
      pauseSoundEffects();
      setIsSetupPaused(true);
      return;
    }

    if (command === "resume") {
      resumeVoicePlayback();
      resumeSoundEffects();
      setIsSetupPaused(false);
      return;
    }

    setupAbortControllerRef.current?.abort();
    stopVoicePlayback();
    stopSoundEffects();

    void sendGameCommand("end", { reason: "setup_stopped" }).catch(
      (error: unknown) => console.error(error),
    );

    handleGameEnd();
  }

  function handleGameReplaced(): void {
    handleGameEnd();
    setStartError(getErrorReason("game_replaced", language));
  }

  function handleGameEnd(): void {
    setCurrentGameId(null);
    setupAbortControllerRef.current?.abort();
    setupAbortControllerRef.current = null;
    stopVoicePlayback();
    stopSoundEffects();
    setCurrentRound(null);
    setIsRestoredGamePaused(false);
    setPlayers(null);
    setDecade(null);
    setGenre(null);
    setArtist(null);
    setTranscript(null);
    setStartError(null);
    setSetupStatus("idle");
    setIsSetupActive(false);
    setIsSetupPaused(false);
    setIsVoicePlaying(false);
    setManualReplayPlayers(null);
  }

  return (
    <AppLayout language={language}>
      {currentRound !== null ? (
        <Gameplay
          currentRound={currentRound}
          initiallyPaused={isRestoredGamePaused}
          language={language}
          onGameEnd={handleGameEnd}
          onGameReplaced={handleGameReplaced}
          onReplay={handleReplay}
          onRoundChange={setCurrentRound}
          onSettingsChange={handleSettingsChange}
          settings={settings}
        />
      ) : (
        <GameSetup
          errorMessage={startError}
          isPaused={isSetupPaused}
          isReconnecting={isReconnecting}
          unheardQuestion={unheardQuestion}
          isSetupActive={isSetupActive}
          isVoicePlaying={isVoicePlaying}
          language={language}
          onCommand={handleSetupCommand}
          onLanguageChange={handleLanguageChange}
          onSettingsChange={handleSettingsChange}
          onManualStart={handleManualStart}
          onStart={handleStart}
          initialManualPlayers={manualReplayPlayers}
          setupStatus={setupStatus}
          transcript={transcript}
          players={players}
          artist={artist}
          decade={decade}
          genre={genre}
          settings={settings}
        />
      )}
    </AppLayout>
  );
}

export default App;
