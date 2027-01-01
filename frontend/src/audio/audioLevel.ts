export const LEVEL_BLOCK_SAMPLES = 2048;

export function getLoudestBlockLevel(
  samples: Float32Array,
  checkedSampleCount: number,
): number {
  const sampleCount = Math.min(
    samples.length,
    Math.max(LEVEL_BLOCK_SAMPLES, checkedSampleCount),
  );
  let loudestBlockLevel = 0;

  for (
    let blockEnd = samples.length;
    blockEnd - LEVEL_BLOCK_SAMPLES >= samples.length - sampleCount;
    blockEnd -= LEVEL_BLOCK_SAMPLES
  ) {
    let squaredSampleTotal = 0;

    for (let index = blockEnd - LEVEL_BLOCK_SAMPLES; index < blockEnd; index++) {
      squaredSampleTotal += samples[index] * samples[index];
    }

    loudestBlockLevel = Math.max(
      loudestBlockLevel,
      Math.sqrt(squaredSampleTotal / LEVEL_BLOCK_SAMPLES),
    );
  }

  return loudestBlockLevel;
}
