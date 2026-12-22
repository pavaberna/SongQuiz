import { SPEECH_LEVEL_THRESHOLD } from "../config/audioRecording";
import type {
  AudioRecordingResult,
  RecordAudioOptions,
  RecordingDiagnostics,
} from "../types/audio";
import { playSoundEffectSafely } from "../services/soundEffectPlayer";

const AUDIO_MIME_TYPE = "audio/webm";
/** Block size of one level reading: the analyser default the threshold was tuned for. */
const LEVEL_BLOCK_SAMPLES = 2048;
/** Largest analyser buffer the Web Audio API allows. */
const MAX_ANALYSER_SAMPLES = 32768;
const AUDIO_MONITOR_INTERVAL_MS = 50;
let recordingAudioContext: AudioContext | null = null;

function getRecordingAudioContext(): AudioContext {
  if (
    recordingAudioContext === null ||
    recordingAudioContext.state === "closed"
  ) {
    recordingAudioContext = new AudioContext();
  }

  return recordingAudioContext;
}

export function unlockAudioRecording(): void {
  const audioContext = getRecordingAudioContext();

  if (audioContext.state === "suspended") {
    void audioContext.resume().catch(() => undefined);
  }
}

function assertRecordingSupported(): void {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Audio recording is not supported by this browser.");
  }

  if (
    typeof MediaRecorder === "undefined" ||
    !MediaRecorder.isTypeSupported(AUDIO_MIME_TYPE)
  ) {
    throw new Error("WebM audio recording is not supported.");
  }
}

/**
 * Opens the microphone ahead of time, so a recording can start instantly
 * (and the browser's automatic gain control has already settled).
 * The caller owns the stream and must stop its tracks when done.
 */
export async function openMicrophone(): Promise<MediaStream> {
  assertRecordingSupported();

  return navigator.mediaDevices.getUserMedia({ audio: true });
}

/**
 * Asks for microphone permission (and closes the microphone right away).
 * Called from the start button, so the permission prompt never appears in
 * the middle of a game. Failures are left to the first real recording.
 */
export async function requestMicrophonePermission(): Promise<void> {
  try {
    const stream = await openMicrophone();
    stream.getTracks().forEach((track) => track.stop());
  } catch (error) {
    console.warn("Microphone permission was not granted in advance.", error);
  }
}

export async function recordAudio(
  options: RecordAudioOptions,
): Promise<AudioRecordingResult> {
  const {
    initialSpeechTimeoutMs,
    maximumDurationMs,
    playMicrophoneOffSound = true,
    playMicrophoneOnSound = true,
    signal,
    silenceAfterSpeechMs,
    speechDetectionDelayMs = 0,
    stream: providedStream,
  } = options;

  assertRecordingSupported();

  if (signal?.aborted) {
    throw new Error("Audio recording was cancelled.");
  }

  const microphoneOpenStartedAt = performance.now();
  const stream =
    providedStream ??
    (await navigator.mediaDevices.getUserMedia({
      audio: true,
    }));
  const microphoneOpenMs =
    providedStream === undefined
      ? Math.round(performance.now() - microphoneOpenStartedAt)
      : 0;
  let recorderStartedAt = performance.now();
  let firstSpeechAt: number | null = null;
  let maxLevel = 0;
  const getDiagnostics = (audioBytes: number): RecordingDiagnostics => ({
    microphoneOpenMs,
    microphoneOpenedEarly: providedStream !== undefined,
    recordingMs: Math.round(performance.now() - recorderStartedAt),
    firstSpeechMs:
      firstSpeechAt === null ? null : Math.round(firstSpeechAt - recorderStartedAt),
    maxLevel: Math.round(maxLevel * 1000) / 1000,
    audioBytes,
    microphoneLabel: (stream.getAudioTracks()[0]?.label ?? "").slice(0, 80),
  });

  const chunks: Blob[] = [];
  // Recording starts before the "microphone on" sound: a player who answers
  // as soon as the music stops used to lose the first words (2026-12-22:
  // "Until It's Gone" reached both transcribers as "Dán").
  const recorder = new MediaRecorder(stream, {
    mimeType: AUDIO_MIME_TYPE,
  });

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  try {
    recorder.start();
    recorderStartedAt = performance.now();

    if (playMicrophoneOnSound) {
      await playSoundEffectSafely("microphone_on", { signal });
    }

    const audioContext = getRecordingAudioContext();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    // A long buffer (about 0.7 s), so a check also covers the audio since the
    // previous one when a background tab wakes the timer only once a second.
    analyser.fftSize = MAX_ANALYSER_SAMPLES;
    const audioSamples = new Uint8Array(analyser.fftSize);

    source.connect(analyser);

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    return await new Promise<AudioRecordingResult>((resolve, reject) => {
      let monitorIntervalId: number | null = null;
      let lastCheckAt = performance.now();
      let speechDetected = false;
      let lastSpeechAt: number | null = null;
      const recordingStartedAt = performance.now();

      function stopRecorder(): void {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }

      function handleAbort(): void {
        stopRecorder();
      }

      function cleanUp(): void {
        if (monitorIntervalId !== null) {
          window.clearInterval(monitorIntervalId);
        }

        signal?.removeEventListener("abort", handleAbort);
        source.disconnect();
        analyser.disconnect();
      }

      /**
       * Loudest short block in the audio since the previous check, so the
       * level means the same with frequent checks (visible tab) and with
       * one check a second (background tab).
       */
      function getCurrentAudioLevel(millisecondsSinceLastCheck: number): number {
        analyser.getByteTimeDomainData(audioSamples);

        const samplesSinceLastCheck = Math.round(
          (millisecondsSinceLastCheck / 1000) * audioContext.sampleRate,
        );
        const checkedSampleCount = Math.min(
          audioSamples.length,
          Math.max(LEVEL_BLOCK_SAMPLES, samplesSinceLastCheck),
        );
        let loudestBlockLevel = 0;

        for (
          let blockEnd = audioSamples.length;
          blockEnd - LEVEL_BLOCK_SAMPLES >=
          audioSamples.length - checkedSampleCount;
          blockEnd -= LEVEL_BLOCK_SAMPLES
        ) {
          let squaredSampleTotal = 0;

          for (
            let index = blockEnd - LEVEL_BLOCK_SAMPLES;
            index < blockEnd;
            index++
          ) {
            const centeredSample = (audioSamples[index] - 128) / 128;
            squaredSampleTotal += centeredSample * centeredSample;
          }

          loudestBlockLevel = Math.max(
            loudestBlockLevel,
            Math.sqrt(squaredSampleTotal / LEVEL_BLOCK_SAMPLES),
          );
        }

        return loudestBlockLevel;
      }

      function monitorAudio(): void {
        const currentTime = performance.now();
        const elapsedTime = currentTime - recordingStartedAt;
        const currentAudioLevel = getCurrentAudioLevel(currentTime - lastCheckAt);
        lastCheckAt = currentTime;
        maxLevel = Math.max(maxLevel, currentAudioLevel);

        if (
          elapsedTime >= speechDetectionDelayMs &&
          currentAudioLevel >= SPEECH_LEVEL_THRESHOLD
        ) {
          speechDetected = true;
          lastSpeechAt = currentTime;
          firstSpeechAt ??= currentTime;
        }

        const initialSpeechTimeExpired =
          !speechDetected && elapsedTime >= initialSpeechTimeoutMs;
        const silenceAfterSpeechExpired =
          speechDetected &&
          lastSpeechAt !== null &&
          currentTime - lastSpeechAt >= silenceAfterSpeechMs;
        const maximumDurationExpired = elapsedTime >= maximumDurationMs;

        if (
          initialSpeechTimeExpired ||
          silenceAfterSpeechExpired ||
          maximumDurationExpired
        ) {
          stopRecorder();
        }
      }

      recorder.addEventListener(
        "stop",
        () => {
          cleanUp();

          if (signal?.aborted) {
            reject(new Error("Audio recording was cancelled."));
            return;
          }

          if (!speechDetected) {
            resolve({
              audio: null,
              speechDetected: false,
              diagnostics: getDiagnostics(0),
            });
            return;
          }

          if (chunks.length === 0) {
            reject(new Error("No audio was recorded."));
            return;
          }

          const audio = new Blob(chunks, { type: AUDIO_MIME_TYPE });

          resolve({
            audio,
            speechDetected: true,
            diagnostics: getDiagnostics(audio.size),
          });
        },
        { once: true },
      );

      recorder.addEventListener(
        "error",
        () => {
          cleanUp();
          reject(new Error("Audio recording failed."));
        },
        { once: true },
      );

      // A timer, not requestAnimationFrame: animation frames stop entirely in
      // a background tab, timers only slow down to about one a second.
      monitorIntervalId = window.setInterval(
        monitorAudio,
        AUDIO_MONITOR_INTERVAL_MS,
      );

      signal?.addEventListener("abort", handleAbort, {
        once: true,
      });

      if (signal?.aborted) {
        handleAbort();
        return;
      }
    });
  } finally {
    // Cancelled during the "microphone on" sound: the recorder is still on.
    if (recorder.state !== "inactive") {
      recorder.stop();
    }

    if (providedStream === undefined) {
      stream.getTracks().forEach((track) => track.stop());
    }

    if (playMicrophoneOffSound) {
      await playSoundEffectSafely("microphone_off");
    }
  }
}
