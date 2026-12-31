import { InvalidArgumentError } from "../errors.js";
import { truncDiv } from "../util/numeric.js";

/** Simple intra prediction modes for square grayscale blocks. */
export class IntraPredictor {
  public static readonly DC = 0;
  public static readonly PLANAR = 1;
  public static readonly VERTICAL = 2;
  public static readonly HORIZONTAL = 3;
  public static readonly MODE_COUNT = 4;

  private constructor() {}

  /** Predicts a square block using DC, Planar, Vertical or Horizontal intra prediction. */
  public static predict(
    frame: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    x: number,
    y: number,
    blockSize: number,
    mode: number,
    fallback: number
  ): number[] {
    IntraPredictor.validate(frame, width, height, x, y, blockSize, mode);
    const values = frame as ArrayLike<number>;
    const prediction: number[] = [];
    const top: number[] = [];
    const left: number[] = [];
    for (let index = 0; index < blockSize; index++) {
      prediction.push(0);
      top.push(0);
      left.push(0);
    }
    let hasTop = false;
    let hasLeft = false;
    let sum = 0;
    let count = 0;
    if (y > 0) {
      hasTop = true;
      for (let index = 0; index < blockSize; index++) {
        top[index] = values[(y - 1) * width + x + index];
        sum += top[index];
        count++;
      }
    }
    if (x > 0) {
      hasLeft = true;
      for (let index = 0; index < blockSize; index++) {
        left[index] = values[(y + index) * width + x - 1];
        sum += left[index];
        count++;
      }
    }
    const dc = count === 0 ? fallback : truncDiv(sum + Math.floor(count / 2), count);
    for (let row = 0; row < blockSize; row++) {
      for (let column = 0; column < blockSize; column++) {
        let value: number;
        switch (mode) {
          case IntraPredictor.DC:
            value = dc;
            break;
          case IntraPredictor.PLANAR:
            if (hasTop && hasLeft) {
              value = truncDiv(top[column] + left[row], 2);
            } else if (hasTop) {
              value = top[column];
            } else if (hasLeft) {
              value = left[row];
            } else {
              value = fallback;
            }
            break;
          case IntraPredictor.VERTICAL:
            value = hasTop ? top[column] : fallback;
            break;
          case IntraPredictor.HORIZONTAL:
            value = hasLeft ? left[row] : fallback;
            break;
          default:
            throw new InvalidArgumentError("Unknown intra prediction mode: " + mode);
        }
        prediction[row * blockSize + column] = Math.max(0, Math.min(255, value));
      }
    }
    return prediction;
  }

  private static validate(
    frame: ArrayLike<number> | null | undefined,
    width: number,
    height: number,
    x: number,
    y: number,
    blockSize: number,
    mode: number
  ): void {
    if (frame === null || frame === undefined || width <= 0 || height <= 0 ||
        frame.length !== width * height) {
      throw new InvalidArgumentError("Invalid intra prediction frame.");
    }
    if (blockSize < 1 || x < 0 || y < 0 || x + blockSize > width ||
        y + blockSize > height) {
      throw new InvalidArgumentError("Invalid intra prediction block bounds.");
    }
    if (mode < 0 || mode >= IntraPredictor.MODE_COUNT) {
      throw new InvalidArgumentError("Unknown intra prediction mode: " + mode);
    }
  }
}

export default IntraPredictor;
