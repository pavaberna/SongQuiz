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
import { DEFAULT_GAME_SETTINGS } from "./config/gameSettings";
import type { GameSettings } from "./types/settings";
import type { ApiErrorCode } from "./types/api";
import { ApiError } from "./api/apiError";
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
    this.code =
      cause instanceof ApiError
        ? cause.code
        : cause instanceof TypeError
          ? "network"
          : null;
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

type ErrorParams = Record<string, string | number> | undefined;

const errorReasonMessages: Record<
  GameLanguage,
  Record<ApiErrorCode, (params: ErrorParams) => string>
> = {
  hu: {
    gemini_quota: () =>
      "A Gemini (a dalokat válogató MI) elérte a használati keretét. Próbáld újra pár perc múlva; ha nem múlik el, a Google AI Studióban nézd meg a keretet és a számlázást.",
    gemini_overloaded: () =>
      "A Gemini most túlterhelt vagy átmenetileg nem elérhető (a Google oldalán van a hiba). Próbáld újra pár perc múlva.",
    gemini_auth: () =>
      "A Gemini nem fogadja el az API-kulcsot: hiányzik, érvénytelen, vagy gond van a számlázással. Ellenőrizd a szerveren a GEMINI_API_KEY-t.",
    gemini_network: () =>
      "A szerver nem éri el a Geminit (hálózati hiba). Próbáld újra kicsit később.",
    gemini_error: () => "A Gemini hibás vagy üres választ adott. Próbáld újra.",
    youtube_quota: () =>
      "Elfogyott a napi YouTube-keret, és a tartalék keresés sem működik, ezért az új dalokhoz nem lehet videót keresni. A keret magyar idő szerint reggel 9-kor nullázódik.",
    not_enough_songs: () =>
      "Nincs elég lejátszható dal ehhez a beállításhoz. Válassz tágabb évtizedet, kevesebb vagy más műfajt, vagy kevesebb dalt játékosonként.",
    artist_no_songs: (params) =>
      `Nem találtam dalokat ettől az előadótól: ${params?.artist ?? ""}.`,
    artist_too_few_songs: (params) =>
      `${params?.artist ?? "Az előadó"} dalaiból csak ${params?.count ?? 0} lejátszható, ez ${params?.players ?? ""} játékosnak kevés (fejenként legalább 2 kell).`,
    audio_unreadable: () => "A felvétel megsérült. Próbáld újra.",
    speech_to_text_error: () =>
      "A beszédfelismerő most nem elérhető. Próbáld újra kicsit később.",
    game_replaced: () =>
      "Ezzel a fiókkal közben új játék indult, vagy a játékot leállították.",
    too_many_requests: () =>
      "Túl sok kérés érkezett rövid idő alatt. Próbáld újra 10 perc múlva.",
    server_error: () => "Váratlan hiba történt a szerveren.",
    server_unavailable: () =>
      "A szerver most nem elérhető, lehet, hogy éppen újraindul. Próbáld újra egy perc múlva.",
    network: () =>
      "Nincs kapcsolat a szerverrel. Ellenőrizd az internetkapcsolatot.",
  },
  en: {
    gemini_quota: () =>
      "Gemini (the AI that picks the songs) has reached its usage limit. Try again in a few minutes; if it persists, check the quota and billing in Google AI Studio.",
    gemini_overloaded: () =>
      "Gemini is overloaded or temporarily unavailable (a problem on Google's side). Try again in a few minutes.",
    gemini_auth: () =>
      "Gemini does not accept the API key: it is missing, invalid, or there is a billing problem. Check GEMINI_API_KEY on the server.",
    gemini_network: () =>
      "The server cannot reach Gemini (network error). Try again a bit later.",
    gemini_error: () => "Gemini sent an invalid or empty answer. Try again.",
    youtube_quota: () =>
      "The daily YouTube quota is used up and the backup search does not work either, so no videos can be found for new songs. The quota resets at midnight Pacific time.",
    not_enough_songs: () =>
      "There are not enough playable songs for these settings. Choose a wider decade, fewer or other genres, or fewer songs per player.",
    artist_no_songs: (params) =>
      `No songs were found for this artist: ${params?.artist ?? ""}.`,
    artist_too_few_songs: (params) =>
      `Only ${params?.count ?? 0} songs by ${params?.artist ?? "the artist"} are playable, too few for ${params?.players ?? ""} players (at least 2 each).`,
    audio_unreadable: () => "The recording is damaged. Try again.",
    speech_to_text_error: () =>
      "Speech recognition is not available right now. Try again a bit later.",
    game_replaced: () =>
      "This game was ended or a new one was started with this account.",
    too_many_requests: () =>
      "Too many requests in a short time. Try again in 10 minutes.",
    server_error: () => "An unexpected server error happened.",
    server_unavailable: () =>
      "The server is not available right now, it may be restarting. Try again in a minute.",
    network: () =>
      "There is no connection to the server. Check your internet connection.",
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

  const reason = errorReasonMessages[language][error.code](error.params);

  return CODES_WITH_DETAILS.has(error.code)
    ? `${label} ${reason} ${details}`
    : `${label} ${reason}`;
}

function App() {
  const [language, setLanguage] = useState<GameLanguage>("hu");
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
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
          void sendGameCommand("pause", { keepalive: true }).catch(
            (error: unknown) => {
              console.error(
                "The restored game could only be paused locally.",
                error,
              );
            },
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

  function handleGameEnd(): void {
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
          onReplay={handleReplay}
          onRoundChange={setCurrentRound}
          onSettingsChange={setSettings}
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
          onLanguageChange={setLanguage}
          onSettingsChange={setSettings}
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
