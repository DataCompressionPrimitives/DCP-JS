import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";

/** Perceptual frequency weights and masking-threshold hooks for lossy quantizers. */
export class PerceptualWeights {
  private readonly weights: number[];

  /** Creates perceptual weights from positive finite per-bin values. */
  constructor(weights: ArrayLike<number> | null | undefined) {
    if (weights === null || weights === undefined || weights.length === 0) {
      throw new InvalidArgumentError("Weights must not be null or empty.");
    }
    this.weights = [];
    for (let index = 0; index < weights.length; index++) {
      if (!(weights[index] > 0.0) || !isFinite(weights[index])) {
        throw new InvalidArgumentError("Perceptual weights must be positive and finite.");
      }
      this.weights.push(weights[index]);
    }
  }

  /** Builds linearly interpolated weights from a low- to high-frequency endpoint. */
  public static linear(
    binCount: number,
    lowFrequencyWeight: number,
    highFrequencyWeight: number
  ): PerceptualWeights {
    if (binCount < 1) {
      throw new InvalidArgumentError("Bin count must be positive.");
    }
    if (!(lowFrequencyWeight > 0.0) || !(highFrequencyWeight > 0.0) ||
        !isFinite(lowFrequencyWeight) || !isFinite(highFrequencyWeight)) {
      throw new InvalidArgumentError("Endpoint weights must be positive and finite.");
    }
    const weights: number[] = [];
    for (let bin = 0; bin < binCount; bin++) {
      const fraction = binCount === 1 ? 0.0 : bin / (binCount - 1);
      weights.push(lowFrequencyWeight + fraction * (highFrequencyWeight - lowFrequencyWeight));
    }
    return new PerceptualWeights(weights);
  }

  /** Returns the number of bins. */
  public size(): number {
    return this.weights.length;
  }

  /** Returns the weight for a bin, rejecting out-of-range bins. */
  public weight(bin: number): number {
    if (bin < 0 || bin >= this.weights.length) {
      throw new IndexOutOfBoundsError("Perceptual bin out of range: " + bin);
    }
    return this.weights[bin];
  }

  /** Scales a base masking threshold by the inverse of the bin weight. */
  public maskingThreshold(bin: number, baseThreshold: number): number {
    return baseThreshold / this.weight(bin);
  }

  /** Multiplies coefficients by the perceptual weights. */
  public apply(coefficients: ArrayLike<number> | null | undefined): number[] {
    if (coefficients === null || coefficients === undefined) {
      throw new InvalidArgumentError("Coefficients must not be null.");
    }
    if (coefficients.length !== this.weights.length) {
      throw new InvalidArgumentError("Coefficient count does not match perceptual weights.");
    }
    const result: number[] = [];
    for (let index = 0; index < coefficients.length; index++) {
      result.push(coefficients[index] * this.weights[index]);
    }
    return result;
  }

  /** Divides weighted coefficients by the perceptual weights. */
  public inverse(weightedCoefficients: ArrayLike<number> | null | undefined): number[] {
    if (weightedCoefficients === null || weightedCoefficients === undefined) {
      throw new InvalidArgumentError("Coefficients must not be null.");
    }
    if (weightedCoefficients.length !== this.weights.length) {
      throw new InvalidArgumentError("Coefficient count does not match perceptual weights.");
    }
    const result: number[] = [];
    for (let index = 0; index < weightedCoefficients.length; index++) {
      result.push(weightedCoefficients[index] / this.weights[index]);
    }
    return result;
  }
}

export default PerceptualWeights;
