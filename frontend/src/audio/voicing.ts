const ANALYSIS_RATE = 8000;
const FRAME_SECONDS = 0.05;
const MIN_PITCH_HZ = 75;
const MAX_PITCH_HZ = 400;
const VOICED_CORRELATION = 0.5;

function downsample(
  samples: Float32Array,
  start: number,
  factor: number,
  length: number,
): Float32Array {
  const frame = new Float32Array(length);
  let average = 0;

  for (let index = 0; index < length; index++) {
    let total = 0;

    for (let offset = 0; offset < factor; offset++) {
      total += samples[start + index * factor + offset];
    }

    frame[index] = total / factor;
    average += frame[index] / length;
  }

  return frame.map((value) => value - average);
}

function getPitchCorrelation(frame: Float32Array): number {
  const minLag = Math.floor(ANALYSIS_RATE / MAX_PITCH_HZ);
  const maxLag = Math.ceil(ANALYSIS_RATE / MIN_PITCH_HZ);
  let best = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let product = 0;
    let firstEnergy = 0;
    let secondEnergy = 0;

    for (let index = 0; index + lag < frame.length; index++) {
      product += frame[index] * frame[index + lag];
      firstEnergy += frame[index] ** 2;
      secondEnergy += frame[index + lag] ** 2;
    }

    const energy = Math.sqrt(firstEnergy * secondEnergy);

    if (energy > 0) {
      best = Math.max(best, product / energy);
    }
  }

  return best;
}

export function containsVoice(
  samples: Float32Array,
  sampleRate: number,
  checkedSampleCount: number,
): boolean {
  const factor = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  const frameLength = Math.round((sampleRate / factor) * FRAME_SECONDS);
  const frameSamples = frameLength * factor;
  const firstSample = Math.max(
    0,
    samples.length - Math.max(frameSamples, checkedSampleCount),
  );

  for (
    let start = samples.length - frameSamples;
    start >= firstSample;
    start -= frameSamples
  ) {
    if (
      getPitchCorrelation(
        downsample(samples, start, factor, frameLength),
      ) >= VOICED_CORRELATION
    ) {
      return true;
    }
  }

  return false;
}
