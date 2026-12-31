import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { Decimal } from "../primitives/decimal.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { ZigZagUtil } from "../util/zig_zag_util.js";
import { javaRound, isSafeInteger } from "../util/numeric.js";
import { ArithmeticCodingEngine } from "./arithmetic_coding_engine.js";
import { LatentHyperprior } from "./latent_hyperprior.js";
import { LaplaceLatentEntropyModel } from "./laplace_latent_entropy_model.js";
import type { LatentEntropyModel } from "./latent_entropy_model.js";

const DEFAULT_ALPHABET_SIZE = 256;
const WEIGHT_SCALE = 1024.0;
const MAX_TOTAL_WEIGHT = 1099511627776;
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

function validateStep(stepSize: number): void {
  if (typeof stepSize !== "number" || !(stepSize > 0.0) || !isFinite(stepSize)) {
    throw new InvalidArgumentError("Step size must be positive and finite.");
  }
}

function quantizeValue(value: number, stepSize: number): number {
  validateStep(stepSize);
  if (typeof value !== "number" || isNaN(value) || !isFinite(value)) {
    throw new InvalidArgumentError("Value must be finite: " + value);
  }
  const quantized = javaRound(value / stepSize);
  if (quantized < INT32_MIN || quantized > INT32_MAX) {
    throw new InvalidArgumentError("Quantized value out of range: " + quantized);
  }
  return quantized;
}

function validatePair(left: ArrayLike<number> | null | undefined, right: ArrayLike<number> | null | undefined, message: string): void {
  if (left === null || left === undefined || right === null || right === undefined || left.length !== right.length) {
    throw new InvalidArgumentError(message);
  }
}

function isModel(value: unknown): value is LatentEntropyModel {
  if (value === null || value === undefined || typeof value !== "object") return false;
  const candidate = value as { alphabetSize?: unknown; probability?: unknown };
  return typeof candidate.alphabetSize === "function" && typeof candidate.probability === "function";
}

function isHyperprior(value: unknown): value is LatentHyperprior {
  if (value instanceof LatentHyperprior) return true;
  if (value === null || value === undefined || typeof value !== "object") return false;
  const candidate = value as { scale?: unknown; writeTo?: unknown };
  return typeof candidate.scale === "function" && typeof candidate.writeTo === "function";
}

/**
 * Minimal VAE-style latent residual coder: prediction residuals are scalar-quantized,
 * zigzag-mapped and arithmetic coded with a pluggable latent entropy model. Hyperprior scale
 * side information is serialized before the residual stream.
 */
export class LatentResidualCodec {
  private constructor() {}

  /** Computes latents minus predictions and uniformly quantizes the residuals. */
  public static quantizeResiduals(
      latents: ArrayLike<number> | null | undefined,
      predictions: ArrayLike<number> | null | undefined,
      stepSize: number): number[] {
    validatePair(latents, predictions, "Latents and predictions must have equal length.");
    validateStep(stepSize);
    const residuals = latents as ArrayLike<number>;
    const predicted = predictions as ArrayLike<number>;
    const quantized: number[] = [];
    for (let index = 0; index < residuals.length; index++) {
      const residual = residuals[index] - predicted[index];
      quantized.push(quantizeValue(residual, stepSize));
    }
    return quantized;
  }

  /** Dequantizes residuals and adds them back to the predictions. */
  public static reconstruct(
      residuals: ArrayLike<number> | null | undefined,
      predictions: ArrayLike<number> | null | undefined,
      stepSize: number): number[] {
    validatePair(residuals, predictions, "Residuals and predictions must have equal length.");
    validateStep(stepSize);
    const residualValues = residuals as ArrayLike<number>;
    const predicted = predictions as ArrayLike<number>;
    const result: number[] = [];
    for (let index = 0; index < residualValues.length; index++) {
      result.push(predicted[index] + residualValues[index] * stepSize);
    }
    return result;
  }

  /**
   * Writes quantized residuals with hyperprior side information before the residual stream.
   */
  public static writeTo(
      output: BitOutputStream,
      latents: ArrayLike<number> | null | undefined,
      predictions: ArrayLike<number> | null | undefined,
      stepSize: number,
      hyperprior: LatentHyperprior | null): void;
  /**
   * Writes quantized residuals using a caller-supplied entropy model (no hyperprior header).
   */
  public static writeTo(
      output: BitOutputStream,
      latents: ArrayLike<number> | null | undefined,
      predictions: ArrayLike<number> | null | undefined,
      stepSize: number,
      model: LatentEntropyModel | null): void;
  public static writeTo(
      output: BitOutputStream,
      latents: ArrayLike<number> | null | undefined,
      predictions: ArrayLike<number> | null | undefined,
      stepSize: number,
      hyperpriorOrModel: LatentHyperprior | LatentEntropyModel | null | undefined): void {
    if (isModel(hyperpriorOrModel)) {
      validateStep(stepSize);
      new Decimal(stepSize).writeTo(output);
      LatentResidualCodec.writeResiduals(
          output,
          LatentResidualCodec.quantizeResiduals(latents, predictions, stepSize),
          hyperpriorOrModel);
      return;
    }
    if (!isHyperprior(hyperpriorOrModel)) {
      throw new InvalidArgumentError("Hyperprior must not be null.");
    }
    validateStep(stepSize);
    new Decimal(stepSize).writeTo(output);
    hyperpriorOrModel.writeTo(output);
    LatentResidualCodec.writeResiduals(
        output,
        LatentResidualCodec.quantizeResiduals(latents, predictions, stepSize),
        new LaplaceLatentEntropyModel(DEFAULT_ALPHABET_SIZE, hyperpriorOrModel));
  }

  /** Reads residuals encoded with hyperprior side information and reconstructs predictions. */
  public static readFrom(
      input: BitInputStream,
      predictions: ArrayLike<number> | null | undefined): number[];
  /** Reads residuals encoded with a caller-supplied entropy model and reconstructs predictions. */
  public static readFrom(
      input: BitInputStream,
      predictions: ArrayLike<number> | null | undefined,
      model: LatentEntropyModel | null): number[];
  public static readFrom(
      input: BitInputStream,
      predictions: ArrayLike<number> | null | undefined,
      model?: LatentEntropyModel | null): number[] {
    if (model === undefined) {
      if (predictions === null || predictions === undefined) {
        throw new InvalidArgumentError("Predictions must not be null.");
      }
      const stepSize = new Decimal().readFrom(input).doubleValue();
      const hyperprior = new LatentHyperprior(1.0).readFrom(input);
      return LatentResidualCodec.readPredicted(
          input,
          predictions,
          stepSize,
          new LaplaceLatentEntropyModel(DEFAULT_ALPHABET_SIZE, hyperprior));
    }
    if (predictions === null || predictions === undefined || model === null) {
      throw new InvalidArgumentError("Predictions and model must not be null.");
    }
    const stepSize = new Decimal().readFrom(input).doubleValue();
    return LatentResidualCodec.readPredicted(input, predictions, stepSize, model);
  }

  private static readPredicted(
      input: BitInputStream,
      predictions: ArrayLike<number>,
      stepSize: number,
      model: LatentEntropyModel): number[] {
    const residuals = LatentResidualCodec.readResiduals(input, model);
    if (residuals.length !== predictions.length) {
      throw new InvalidArgumentError("Latent residual count does not match predictions.");
    }
    return LatentResidualCodec.reconstruct(residuals, predictions, stepSize);
  }

  /** Writes a framed, arithmetic-coded residual sequence for the given entropy model. */
  public static writeResiduals(
      output: BitOutputStream,
      residuals: ArrayLike<number> | null | undefined,
      model: LatentEntropyModel | null | undefined): void {
    if (residuals === null || residuals === undefined || model === null || model === undefined) {
      throw new InvalidArgumentError("Residuals and model must not be null.");
    }
    if (!isModel(model)) {
      throw new InvalidArgumentError("Model must implement alphabetSize and probability.");
    }
    const weights = LatentResidualCodec.normalizedWeights(model);
    let total = 0;
    for (let index = 0; index < weights.length; index++) total += weights[index];
    new UnsignedInteger(residuals.length, 32).writeTo(output);
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    for (let index = 0; index < residuals.length; index++) {
      const residual = residuals[index];
      if (typeof residual !== "number" || !isFinite(residual) || Math.floor(residual) !== residual
          || residual < INT32_MIN || residual > INT32_MAX) {
        throw new InvalidArgumentError("Residual must be a 32-bit integer. Value: " + residual);
      }
      const symbol = ZigZagUtil.zigzagEncode32(residual);
      if (symbol < 0 || symbol >= weights.length) {
        throw new InvalidArgumentError("Latent residual outside model alphabet: " + residual);
      }
      let cumulative = 0;
      for (let weightIndex = 0; weightIndex < symbol; weightIndex++) cumulative += weights[weightIndex];
      encoder.encode(cumulative, cumulative + weights[symbol], total);
    }
    encoder.finish();
    new UnsignedInteger(0, 32).writeTo(output);
  }

  /** Reads a framed, arithmetic-coded residual sequence for the given entropy model. */
  public static readResiduals(
      input: BitInputStream,
      model: LatentEntropyModel | null | undefined): number[] {
    if (model === null || model === undefined) {
      throw new InvalidArgumentError("Model must not be null.");
    }
    const countLong = new UnsignedInteger(32).readFrom(input).value();
    if (countLong < 0 || countLong > INT32_MAX) {
      throw new InvalidArgumentError("Latent count out of range: " + countLong);
    }
    const count = countLong;
    const residuals: number[] = [];
    if (count === 0) return residuals;
    if (!isModel(model)) {
      throw new InvalidArgumentError("Model must implement alphabetSize and probability.");
    }
    const weights = LatentResidualCodec.normalizedWeights(model);
    let total = 0;
    for (let index = 0; index < weights.length; index++) total += weights[index];
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    for (let index = 0; index < count; index++) {
      const value = decoder.value(total);
      let cumulative = 0;
      let symbol = -1;
      for (let candidate = 0; candidate < weights.length; candidate++) {
        const next = cumulative + weights[candidate];
        if (value < next) {
          symbol = candidate;
          decoder.update(cumulative, next, total);
          break;
        }
        cumulative = next;
      }
      if (symbol < 0) {
        throw new InvalidArgumentError("Latent entropy model failed to decode symbol.");
      }
      residuals.push(ZigZagUtil.zigzagDecode32(symbol));
    }
    return residuals;
  }

  private static normalizedWeights(model: LatentEntropyModel): number[] {
    const alphabetSize = model.alphabetSize();
    if (typeof alphabetSize !== "number" || !isFinite(alphabetSize)
        || Math.floor(alphabetSize) !== alphabetSize
        || alphabetSize < 1 || alphabetSize > 65536) {
      throw new InvalidArgumentError("Unsupported latent alphabet size: " + alphabetSize);
    }
    const weights: number[] = [];
    let total = 0;
    for (let symbol = 0; symbol < alphabetSize; symbol++) {
      const probability = model.probability(symbol);
      if (typeof probability !== "number" || isNaN(probability) || !isFinite(probability) || probability < 0.0) {
        throw new InvalidArgumentError("Invalid latent probability for symbol: " + symbol);
      }
      const weight = Math.max(1, javaRound(probability * WEIGHT_SCALE));
      if (!isSafeInteger(weight)) {
        throw new InvalidArgumentError("Latent model total weight out of range.");
      }
      weights.push(weight);
      total += weight;
    }
    if (total <= 0 || total > MAX_TOTAL_WEIGHT || !isSafeInteger(total)) {
      throw new InvalidArgumentError("Latent model total weight out of range.");
    }
    return weights;
  }
}

export default LatentResidualCodec;

