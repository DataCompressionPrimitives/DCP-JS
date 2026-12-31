import { InvalidArgumentError } from "../errors.js";
import { isInteger, javaRound } from "../util/numeric.js";

const TEMPORAL_SCALE = 8;
const SHORT_MIN_VALUE = -32768;
const SHORT_MAX_VALUE = 32767;

/**
 * Deterministic integer temporal latent conditioning at 1/8 frame rate and blended intra/inter
 * refresh block selection.
 */
export class LatentTemporalConditioner {
  private constructor() {}

  /** Downsamples 8-frame groups to 1/8-rate latents using integer arithmetic. */
  public static downsample8(
    frames: ArrayLike<number> | null | undefined,
    frameLength: number
  ): number[] {
    if (
      frames === null ||
      frames === undefined ||
      !isInteger(frameLength) ||
      frameLength <= 0
    ) {
      throw new InvalidArgumentError("Frames and frame length must be valid.");
    }
    if (frames.length % (frameLength * TEMPORAL_SCALE) !== 0) {
      throw new InvalidArgumentError("Frame count must be a multiple of eight.");
    }
    const outputFrames = frames.length / (frameLength * TEMPORAL_SCALE);
    const latent: number[] = [];
    for (let frame = 0; frame < outputFrames; frame++) {
      for (let pixel = 0; pixel < frameLength; pixel++) {
        let sum = 0;
        for (let sample = 0; sample < TEMPORAL_SCALE; sample++) {
          sum += frames[(frame * TEMPORAL_SCALE + sample) * frameLength + pixel];
        }
        latent.push(javaRound(sum / TEMPORAL_SCALE));
      }
    }
    return latent;
  }

  /** Repeats each latent frame eight times for deterministic 1/8-scale expansion. */
  public static upsample8(
    latent: ArrayLike<number> | null | undefined,
    outputFrameCount: number,
    frameLength: number
  ): number[] {
    if (
      latent === null ||
      latent === undefined ||
      !isInteger(outputFrameCount) ||
      outputFrameCount < 0 ||
      !isInteger(frameLength) ||
      frameLength <= 0 ||
      latent.length % frameLength !== 0
    ) {
      throw new InvalidArgumentError("Invalid latent expansion arguments.");
    }
    const latentFrames = latent.length / frameLength;
    if (latentFrames === 0 && outputFrameCount > 0) {
      throw new InvalidArgumentError("Empty latent cannot expand to frames.");
    }
    const frames: number[] = [];
    for (let frame = 0; frame < outputFrameCount; frame++) {
      const latentFrame = Math.min(latentFrames - 1, Math.floor(frame / TEMPORAL_SCALE));
      for (let pixel = 0; pixel < frameLength; pixel++) {
        const value = latent[latentFrame * frameLength + pixel];
        frames.push(Math.max(SHORT_MIN_VALUE, Math.min(SHORT_MAX_VALUE, value)));
      }
    }
    return frames;
  }

  /** Selects intra samples for refreshed blocks and inter samples otherwise. */
  public static blendRefresh(
    inter: ArrayLike<number> | null | undefined,
    intra: ArrayLike<number> | null | undefined,
    blockSize: number,
    refreshedBlocks: ArrayLike<boolean> | null | undefined
  ): number[] {
    if (
      inter === null ||
      inter === undefined ||
      intra === null ||
      intra === undefined ||
      refreshedBlocks === null ||
      refreshedBlocks === undefined
    ) {
      throw new InvalidArgumentError("Refresh inputs must not be null.");
    }
    if (
      inter.length !== intra.length ||
      !isInteger(blockSize) ||
      blockSize <= 0 ||
      inter.length % blockSize !== 0 ||
      refreshedBlocks.length !== inter.length / blockSize
    ) {
      throw new InvalidArgumentError("Invalid refresh block dimensions.");
    }
    const result: number[] = [];
    for (let block = 0; block < refreshedBlocks.length; block++) {
      const start = block * blockSize;
      const source = refreshedBlocks[block] ? intra : inter;
      for (let offset = 0; offset < blockSize; offset++) {
        result.push(source[start + offset]);
      }
    }
    return result;
  }
}

export default LatentTemporalConditioner;
