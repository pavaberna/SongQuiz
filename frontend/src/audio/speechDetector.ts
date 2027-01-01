import {
  MAX_SPEECH_LEVEL_THRESHOLD,
  MIN_SPEECH_LEVEL_THRESHOLD,
  NOISE_LEVEL_PERCENTILE,
  NOISE_WARMUP_CHECKS,
  NOISE_WINDOW_CHECKS,
  SPEECH_LEVEL_THRESHOLD,
  SPEECH_TO_NOISE_RATIO,
  UNCLEAR_SOUND_LEVEL,
  UNCLEAR_SOUND_TO_NOISE_RATIO,
} from "../config/audioRecording";

export type SpeechDetector = {
  getNoiseLevel: () => number;
  hasSpeech: () => boolean;
  hasUnclearSound: () => boolean;
  isSpeech: (level: number) => boolean;
};

export function createSpeechDetector(): SpeechDetector {
  const recentLevels: number[] = [];
  let loudestLevel = 0;
  let speechDetected = false;
  let isWarmedUp = false;

  function getNoiseLevel(): number {
    if (recentLevels.length === 0) {
      return 0;
    }

    const sortedLevels = [...recentLevels].sort((a, b) => a - b);

    return sortedLevels[
      Math.floor((sortedLevels.length - 1) * NOISE_LEVEL_PERCENTILE)
    ];
  }

  function getThreshold(): number {
    if (recentLevels.length < NOISE_WARMUP_CHECKS) {
      return SPEECH_LEVEL_THRESHOLD;
    }

    return Math.min(
      MAX_SPEECH_LEVEL_THRESHOLD,
      Math.max(
        MIN_SPEECH_LEVEL_THRESHOLD,
        getNoiseLevel() * SPEECH_TO_NOISE_RATIO,
      ),
    );
  }

  return {
    getNoiseLevel,
    hasSpeech: () => speechDetected,
    hasUnclearSound: () =>
      !speechDetected &&
      (loudestLevel >= SPEECH_LEVEL_THRESHOLD ||
        (loudestLevel >= UNCLEAR_SOUND_LEVEL &&
          loudestLevel >= getNoiseLevel() * UNCLEAR_SOUND_TO_NOISE_RATIO)),
    isSpeech: (level) => {
      if (level === 0 && loudestLevel === 0) {
        return false;
      }

      const isLoud = level >= getThreshold();

      recentLevels.push(level);

      if (recentLevels.length > NOISE_WINDOW_CHECKS) {
        recentLevels.shift();
      }

      loudestLevel = Math.max(loudestLevel, level);
      speechDetected ||= isLoud;

      if (recentLevels.length === NOISE_WARMUP_CHECKS && !isWarmedUp) {
        isWarmedUp = true;
        speechDetected = loudestLevel >= getThreshold();
      }

      return isLoud;
    },
  };
}
