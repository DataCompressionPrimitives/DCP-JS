import { InvalidArgumentError } from "../errors.js";
import { truncDiv } from "../util/numeric.js";

/** Simple low-pass deblocking filter across block boundaries for grayscale frames. */
export class LoopFilter {
  private constructor() {}

  /** Smooths pixels across block edges whose difference is within the threshold. */
  public static deblock(
    frame: number[] | null | undefined,
    width: number,
    height: number,
    blockSize: number,
    threshold: number
  ): void {
    if (frame === null || frame === undefined || width <= 0 || height <= 0 ||
        frame.length !== width * height) {
      throw new InvalidArgumentError("Invalid loop filter frame.");
    }
    if (blockSize < 1) {
      throw new InvalidArgumentError("Block size must be positive.");
    }
    if (threshold <= 0) return;
    for (let y = 0; y < height; y++) {
      for (let x = blockSize; x < width; x += blockSize) {
        const leftIndex = y * width + x - 1;
        const rightIndex = y * width + x;
        LoopFilter.smooth(frame, leftIndex, rightIndex, threshold);
      }
    }
    for (let y = blockSize; y < height; y += blockSize) {
      for (let x = 0; x < width; x++) {
        const topIndex = (y - 1) * width + x;
        const bottomIndex = y * width + x;
        LoopFilter.smooth(frame, topIndex, bottomIndex, threshold);
      }
    }
  }

  private static smooth(
    frame: number[],
    firstIndex: number,
    secondIndex: number,
    threshold: number
  ): void {
    const first = frame[firstIndex];
    const second = frame[secondIndex];
    if (Math.abs(first - second) <= threshold) {
      frame[firstIndex] = truncDiv(3 * first + second + 2, 4);
      frame[secondIndex] = truncDiv(3 * second + first + 2, 4);
    }
  }
}

export default LoopFilter;
