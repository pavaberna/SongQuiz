import {
  EARLY_SPEECH_CHECKS,
  LATE_START_EXTRA_MS,
  LATE_START_QUIET_MS,
  MICROPHONE_SOUND_ECHO_GUARD_MS,
  SPEECH_LEVEL_THRESHOLD,
} from "../config/audioRecording";
import {
  MICROPHONE_OPEN_TIMEOUT_MS,
  MICROPHONE_PERMISSION_TIMEOUT_MS,
  RECORDER_STOP_TIMEOUT_MS,
} from "../config/waiting";
import { withTimeout } from "../utils/withTimeout";
import { getLoudestBlockLevel } from "./audioLevel";
import { MicrophoneUnsupportedError } from "./microphoneProblem";
import { MicrophoneTimeoutError } from "./microphoneTimeoutError";
import { getRecordingMimeType } from "./recordingFormat";
import { createSpeechDetector } from "./speechDetector";
import { containsVoice } from "./voicing";
import type {
  AudioRecordingResult,
  RecordAudioOptions,
  RecordingDiagnostics,
} from "../types/audio";
import { playSoundEffectSafely } from "../services/soundEffectPlayer";

const MAX_ANALYSER_SAMPLES = 32768;
const AUDIO_MONITOR_INTERVAL_MS = 50;
const AUDIO_CONTEXT_RESUME_TIMEOUT_MS = 500;
let recordingAudioContext: AudioContext | null = null;
let hasOpenedMicrophone = false;

function getRecordingAudioContext(): AudioContext {
  if (
    recordingAudioContext === null ||
    recordingAudioContext.state === "closed"
  ) {
    recordingAudioContext = new AudioContext();
  }

  return recordingAudioContext;
}

function discardRecordingAudioContext(): void {
  const audioContext = recordingAudioContext;

  recordingAudioContext = null;
  void audioContext?.close().catch(() => undefined);
}

async function resumeAudioContext(audioContext: AudioContext): Promise<void> {
  if (audioContext.state === "running") {
    return;
  }

  await Promise.race([
    audioContext.resume().catch(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, AUDIO_CONTEXT_RESUME_TIMEOUT_MS);
    }),
  ]);
}

export function unlockAudioRecording(): void {
  const audioContext = getRecordingAudioContext();

  if (audioContext.state !== "running") {
    void audioContext.resume().catch(() => undefined);
  }
}

function assertRecordingSupported(): string {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new MicrophoneUnsupportedError(
      "Audio recording is not supported by this browser.",
    );
  }

  const mimeType = getRecordingMimeType();

  if (mimeType === null) {
    throw new MicrophoneUnsupportedError(
      "Neither WebM nor MP4 audio recording is supported.",
    );
  }

  return mimeType;
}

export async function openMicrophone(): Promise<MediaStream> {
  assertRecordingSupported();

  const streamPromise = navigator.mediaDevices.getUserMedia({ audio: true });
  const timeoutMs = hasOpenedMicrophone
    ? MICROPHONE_OPEN_TIMEOUT_MS
    : MICROPHONE_PERMISSION_TIMEOUT_MS;

  try {
    const stream = await withTimeout(
      streamPromise,
      timeoutMs,
      () => new MicrophoneTimeoutError(timeoutMs),
    );

    hasOpenedMicrophone = true;
    return stream;
  } catch (error) {
    if (error instanceof MicrophoneTimeoutError) {
      void streamPromise
        .then((stream) => stream.getTracks().forEach((track) => track.stop()))
        .catch(() => undefined);
    }

    throw error;
  }
}

async function hasGrantedMicrophone(): Promise<boolean> {
  try {
    const [permission, devices] = await Promise.all([
      navigator.permissions.query({ name: "microphone" }),
      navigator.mediaDevices.enumerateDevices(),
    ]);

    return (
      permission.state === "granted" &&
      devices.some((device) => device.kind === "audioinput")
    );
  } catch {
    return false;
  }
}

export async function ensureMicrophoneAccess(): Promise<void> {
  assertRecordingSupported();

  if (await hasGrantedMicrophone()) {
    return;
  }

  const stream = await openMicrophone();
  stream.getTracks().forEach((track) => track.stop());
}

export async function startMicrophoneMeter(
  stream: MediaStream,
  onLevel: (level: number) => void,
): Promise<() => void> {
  const audioContext = getRecordingAudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = MAX_ANALYSER_SAMPLES;
  const samples = new Float32Array(analyser.fftSize);

  source.connect(analyser);
  await resumeAudioContext(audioContext);

  const intervalId = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    onLevel(
      getLoudestBlockLevel(
        samples,
        Math.round(
          (AUDIO_MONITOR_INTERVAL_MS / 1000) * audioContext.sampleRate,
        ),
      ),
    );
  }, AUDIO_MONITOR_INTERVAL_MS);

  return () => {
    window.clearInterval(intervalId);
    source.disconnect();
    analyser.disconnect();
  };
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
  const detectionDelayMs = playMicrophoneOnSound
    ? Math.max(speechDetectionDelayMs, MICROPHONE_SOUND_ECHO_GUARD_MS)
    : speechDetectionDelayMs;

  const mimeType = assertRecordingSupported();

  if (signal?.aborted) {
    throw new Error("Audio recording was cancelled.");
  }

  const microphoneOpenStartedAt = performance.now();
  const stream =
    providedStream ?? (await openMicrophone());
  const microphoneOpenMs =
    providedStream === undefined
      ? Math.round(performance.now() - microphoneOpenStartedAt)
      : 0;
  let recorderStartedAt = performance.now();
  let firstSpeechAt: number | null = null;
  let maxLevel = 0;
  let earlySound = false;
  let startedEarly = false;
  let inputSilent = false;
  const speechDetector = createSpeechDetector();
  const getDiagnostics = (audioBytes: number): RecordingDiagnostics => ({
    microphoneOpenMs,
    microphoneOpenedEarly: providedStream !== undefined,
    recordingMs: Math.round(performance.now() - recorderStartedAt),
    firstSpeechMs:
      firstSpeechAt === null ? null : Math.round(firstSpeechAt - recorderStartedAt),
    maxLevel: Math.round(maxLevel * 1000) / 1000,
    audioBytes,
    microphoneLabel: (stream.getAudioTracks()[0]?.label ?? "").slice(0, 80),
    earlySound,
    inputSilent,
    noiseLevel: Math.round(speechDetector.getNoiseLevel() * 1000) / 1000,
    unclearSound: speechDetector.hasUnclearSound(),
  });

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType });

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  try {
    recorder.start();
    recorderStartedAt = performance.now();

    const audioContext = getRecordingAudioContext();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = MAX_ANALYSER_SAMPLES;
    const audioSamples = new Float32Array(analyser.fftSize);

    source.connect(analyser);

    const audioContextReady = resumeAudioContext(audioContext);
    let listeningStartedAt: number | null = null;

    const recordingResult = new Promise<AudioRecordingResult>(
      (resolve, reject) => {
        let lastCheckAt = performance.now();
        let earlyVoiceChecks = 0;
        let firstEarlyVoiceAt: number | null = null;
        let lastEarlyVoiceAt: number | null = null;
        let lastLoudAt: number | null = null;
        let lastSpeechAt: number | null = null;
        let signalReceived = false;
        let isFinished = false;
        let stopTimer: number | undefined;

        const monitorIntervalId = window.setInterval(
          monitorAudio,
          AUDIO_MONITOR_INTERVAL_MS,
        );

        function stopRecorder(): void {
          stopTimer ??= window.setTimeout(
            finishRecording,
            RECORDER_STOP_TIMEOUT_MS,
          );

          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        }

        function handleContextStateChange(): void {
          void resumeAudioContext(audioContext);
        }

        function cleanUp(): void {
          isFinished = true;
          window.clearInterval(monitorIntervalId);
          window.clearTimeout(stopTimer);
          signal?.removeEventListener("abort", stopRecorder);
          audioContext.removeEventListener(
            "statechange",
            handleContextStateChange,
          );
          source.disconnect();
          analyser.disconnect();
        }

        function getCurrentAudioLevel(
          millisecondsSinceLastCheck: number,
        ): number {
          analyser.getFloatTimeDomainData(audioSamples);

          return getLoudestBlockLevel(
            audioSamples,
            Math.round(
              (millisecondsSinceLastCheck / 1000) * audioContext.sampleRate,
            ),
          );
        }

        function monitorAudio(): void {
          const currentTime = performance.now();
          const millisecondsSinceLastCheck = currentTime - lastCheckAt;
          const currentAudioLevel = getCurrentAudioLevel(
            millisecondsSinceLastCheck,
          );
          lastCheckAt = currentTime;
          maxLevel = Math.max(maxLevel, currentAudioLevel);
          signalReceived ||= currentAudioLevel > 0;

          const hearsVoice = (): boolean =>
            containsVoice(
              audioSamples,
              audioContext.sampleRate,
              Math.round(
                (millisecondsSinceLastCheck / 1000) * audioContext.sampleRate,
              ),
            );
          const checkEarlySound = (): void => {
            if (currentAudioLevel < SPEECH_LEVEL_THRESHOLD) {
              return;
            }

            earlySound = true;

            if (hearsVoice()) {
              earlyVoiceChecks++;
              firstEarlyVoiceAt ??= currentTime;
              lastEarlyVoiceAt = currentTime;
            }
          };

          if (listeningStartedAt === null) {
            checkEarlySound();
            return;
          }

          const elapsedTime = currentTime - listeningStartedAt;

          if (elapsedTime < detectionDelayMs) {
            checkEarlySound();
          } else if (speechDetector.isSpeech(currentAudioLevel)) {
            lastLoudAt = currentTime;
            firstSpeechAt ??= currentTime;

            if (hearsVoice()) {
              lastSpeechAt = currentTime;
            }
          }

          if (!speechDetector.hasSpeech()) {
            lastLoudAt = null;
            lastSpeechAt = null;
            firstSpeechAt = null;
          }

          if (earlyVoiceChecks >= EARLY_SPEECH_CHECKS) {
            startedEarly = true;
            firstSpeechAt = firstEarlyVoiceAt;
            lastSpeechAt ??= lastEarlyVoiceAt;
          }

          const speechDetected = lastSpeechAt !== null;
          const mayBeStarting =
            lastLoudAt !== null &&
            currentTime - lastLoudAt < LATE_START_QUIET_MS &&
            elapsedTime < initialSpeechTimeoutMs + LATE_START_EXTRA_MS;
          const initialSpeechTimeExpired =
            !speechDetected &&
            !mayBeStarting &&
            elapsedTime >= initialSpeechTimeoutMs;
          const silenceAfterSpeechExpired = [lastSpeechAt, lastLoudAt].some(
            (lastHeardAt) =>
              lastHeardAt !== null &&
              currentTime - lastHeardAt >= silenceAfterSpeechMs,
          );
          const maximumDurationExpired = elapsedTime >= maximumDurationMs;

          if (
            initialSpeechTimeExpired ||
            silenceAfterSpeechExpired ||
            maximumDurationExpired
          ) {
            stopRecorder();
          }
        }

        function finishRecording(): void {
          if (isFinished) {
            return;
          }

          cleanUp();

          if (signal?.aborted) {
            reject(new Error("Audio recording was cancelled."));
            return;
          }

          const speechDetected = startedEarly || speechDetector.hasSpeech();
          const track = stream.getAudioTracks()[0];

          inputSilent =
            !speechDetected &&
            (!signalReceived ||
              track === undefined ||
              track.muted ||
              track.readyState === "ended");

          if (inputSilent) {
            discardRecordingAudioContext();
          }

          const audio = new Blob(chunks, { type: mimeType });

          if (speechDetected && audio.size === 0) {
            reject(new Error("No audio was recorded."));
            return;
          }

          resolve({
            audio: audio.size > 0 ? audio : null,
            speechDetected,
            diagnostics: getDiagnostics(audio.size),
          });
        }

        recorder.addEventListener("stop", finishRecording, { once: true });

        recorder.addEventListener(
          "error",
          () => {
            cleanUp();
            reject(new Error("Audio recording failed."));
          },
          { once: true },
        );

        audioContext.addEventListener("statechange", handleContextStateChange);
        signal?.addEventListener("abort", stopRecorder, { once: true });

        if (signal?.aborted) {
          stopRecorder();
        }
      },
    );
    recordingResult.catch(() => undefined);

    if (playMicrophoneOnSound) {
      await playSoundEffectSafely("microphone_on", { signal });
    }

    await audioContextReady;
    listeningStartedAt = performance.now();

    return await recordingResult;
  } finally {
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
