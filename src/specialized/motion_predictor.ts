import { InvalidArgumentError } from "../errors.js";

/** Block translation motion predictor for 8-bit frames. */
export class MotionPredictor {
  private constructor() {}

  /** Finds the integer translation minimizing boundary-clipped sum of absolute differences. */
  public static findBestTranslation(
    previous: ArrayLike<number> | null | undefined,
    current: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    searchRadius: number
  ): number[] {
    MotionPredictor.validateFrames(previous, current, width, height);
    const source = previous as ArrayLike<number>;
    const target = current as ArrayLike<number>;
    if (searchRadius < 0) {
      throw new InvalidArgumentError("Search radius cannot be negative: " + searchRadius);
    }
    let bestDx = 0;
    let bestDy = 0;
    let bestSad = Number.MAX_VALUE;
    for (let dy = -searchRadius; dy <= searchRadius; dy++) {
      for (let dx = -searchRadius; dx <= searchRadius; dx++) {
        let sad = 0;
        let compared = 0;
        for (let y = 0; y < height; y++) {
          const sourceY = y - dy;
          if (sourceY < 0 || sourceY >= height) continue;
          for (let x = 0; x < width; x++) {
            const sourceX = x - dx;
            if (sourceX < 0 || sourceX >= width) continue;
            sad += Math.abs(
              (target[y * width + x] & 0xff) -
              (source[sourceY * width + sourceX] & 0xff)
            );
            compared++;
          }
        }
        if (compared > 0 && sad < bestSad) {
          bestSad = sad;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }
    return [bestDx, bestDy];
  }

  /** Builds a motion-compensated prediction with zero fill outside the frame. */
  public static predict(
    previous: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    dx: number,
    dy: number
  ): Uint8Array {
    MotionPredictor.validateFrame(previous, width, height);
    const source = previous as ArrayLike<number>;
    const prediction = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const sourceY = y - dy;
      if (sourceY < 0 || sourceY >= height) continue;
      for (let x = 0; x < width; x++) {
        const sourceX = x - dx;
        if (sourceX < 0 || sourceX >= width) continue;
        prediction[y * width + x] = source[sourceY * width + sourceX] & 0xff;
      }
    }
    return prediction;
  }

  /** Computes the modulo-256 residual between current and motion prediction. */
  public static residual(
    previous: ArrayLike<number> | null | undefined,
    current: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    dx: number,
    dy: number
  ): Uint8Array {
    MotionPredictor.validateFrames(previous, current, width, height);
    const target = current as ArrayLike<number>;
    const prediction = MotionPredictor.predict(previous, width, height, dx, dy);
    const residual = new Uint8Array(target.length);
    for (let index = 0; index < target.length; index++) {
      residual[index] = (target[index] - prediction[index]) & 0xff;
    }
    return residual;
  }

  /** Reconstructs a frame by adding the modulo-256 residual to the motion prediction. */
  public static reconstruct(
    previous: ArrayLike<number> | null | undefined,
    residual: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    dx: number,
    dy: number
  ): Uint8Array {
    MotionPredictor.validateFrames(previous, residual, width, height);
    const values = residual as ArrayLike<number>;
    const prediction = MotionPredictor.predict(previous, width, height, dx, dy);
    const reconstructed = new Uint8Array(values.length);
    for (let index = 0; index < values.length; index++) {
      reconstructed[index] = (prediction[index] + values[index]) & 0xff;
    }
    return reconstructed;
  }

  private static validateFrame(
    frame: ArrayLike<number> | null | undefined,
    width: number,
    height: number
  ): void {
    if (frame === null || frame === undefined || width <= 0 || height <= 0 ||
        frame.length !== width * height) {
      throw new InvalidArgumentError("Invalid frame dimensions or length.");
    }
  }

  private static validateFrames(
    first: ArrayLike<number> | null | undefined,
    second: ArrayLike<number> | null | undefined,
    width: number,
    height: number
  ): void {
    MotionPredictor.validateFrame(first, width, height);
    MotionPredictor.validateFrame(second, width, height);
  }
}

export default MotionPredictor;
