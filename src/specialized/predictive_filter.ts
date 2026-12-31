import { InvalidArgumentError } from "../errors.js";

/** Reversible scanline predictors used by PNG-like delta filters: None, Sub, Up, Average and Paeth. */
export class PredictiveFilter {
  public static readonly NONE = 0;
  public static readonly SUB = 1;
  public static readonly UP = 2;
  public static readonly AVERAGE = 3;
  public static readonly PAETH = 4;

  private constructor() {}

  /** Returns the predictor value for the filter and neighboring reconstructed samples. */
  public static predict(filter: number, left: number, up: number, upLeft: number): number {
    switch (filter) {
      case PredictiveFilter.NONE:
        return 0;
      case PredictiveFilter.SUB:
        return left;
      case PredictiveFilter.UP:
        return up;
      case PredictiveFilter.AVERAGE:
        return (left + up) >>> 1;
      case PredictiveFilter.PAETH:
        return PredictiveFilter.paeth(left, up, upLeft);
      default:
        throw new InvalidArgumentError("Unknown predictive filter: " + filter);
    }
  }

  /** Encodes one byte as the modulo-256 difference from the predictor. */
  public static encode(filter: number, value: number, left: number, up: number, upLeft: number): number {
    return (value - PredictiveFilter.predict(filter, left, up, upLeft)) & 0xff;
  }

  /** Decodes one byte by adding the modulo-256 predictor value. */
  public static decode(filter: number, value: number, left: number, up: number, upLeft: number): number {
    return (value + PredictiveFilter.predict(filter, left, up, upLeft)) & 0xff;
  }

  /** Computes the Paeth predictor choosing the closest of left, up and up-left. */
  public static paeth(left: number, up: number, upLeft: number): number {
    const estimate = left + up - upLeft;
    const leftDistance = Math.abs(estimate - left);
    const upDistance = Math.abs(estimate - up);
    const upLeftDistance = Math.abs(estimate - upLeft);
    if (leftDistance <= upDistance && leftDistance <= upLeftDistance) return left;
    if (upDistance <= upLeftDistance) return up;
    return upLeft;
  }
}

export default PredictiveFilter;
