import { InvalidArgumentError } from "../errors.js";
import { normalizeFloat } from "../codec/int64.js";
import { isInteger } from "../util/numeric.js";

/** Stage index indicating that the residual was small enough to leave the stage unused. */
export const FACTORIZED_RVQ_SKIP = -1;

/** Immutable RVQ selection result. */
export class FactorizedRvqResult {
  private readonly indicesValue: number[];
  private readonly reconstructionValue: number[];

  constructor(indices: number[], reconstruction: number[]) {
    this.indicesValue = indices.slice(0);
    this.reconstructionValue = reconstruction.slice(0);
  }

  /** Returns a copy of the selected codebook indices per stage. */
  public indices(): number[] {
    return this.indicesValue.slice(0);
  }

  /** Returns a copy of the reconstructed vector. */
  public reconstruction(): number[] {
    return this.reconstructionValue.slice(0);
  }
}

/**
 * L2-normalized factorized residual vector quantization (RVQ).
 *
 * <p>Codebooks contain unit-norm candidates; quantization selects the nearest candidate per stage
 * and subtracts it from the residual. Once no unit candidate reduces the residual error (for
 * example when the residual is zero or shorter than half a unit vector), the stage is marked with
 * {@link FACTORIZED_RVQ_SKIP} and contributes nothing. The returned reconstruction is the sum of
 * selected stage vectors, and stages are stateless reusable codebook data.
 */
export class FactorizedRvq {
  /** Stage index indicating that the residual was small enough to leave the stage unused. */
  public static readonly SKIP = FACTORIZED_RVQ_SKIP;

  private constructor() {}

  /** Returns a unit-norm copy of the given vector. */
  public static normalize(vector: ArrayLike<number> | null | undefined): number[] {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    let norm = 0.0;
    const values: number[] = [];
    for (let index = 0; index < vector.length; index++) {
      const value = normalizeFloat(vector[index]);
      if (!isFinite(value)) {
        throw new InvalidArgumentError("Vector values must be finite.");
      }
      values.push(value);
      norm += value * value;
    }
    if (norm === 0.0) {
      throw new InvalidArgumentError("Vector must have non-zero norm.");
    }
    const length = Math.sqrt(norm);
    const result: number[] = [];
    for (let index = 0; index < values.length; index++) {
      result.push(normalizeFloat(values[index] / length));
    }
    return result;
  }

  /** Quantizes a vector over factorized codebook stages. */
  public static quantize(
    vector: ArrayLike<number> | null | undefined,
    codebooks: Array<Array<Array<number>> | null | undefined> | null | undefined
  ): FactorizedRvqResult {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    if (codebooks === null || codebooks === undefined || codebooks.length === 0) {
      throw new InvalidArgumentError("Codebooks must not be null or empty.");
    }
    const dimension = vector.length;
    if (dimension === 0) {
      throw new InvalidArgumentError("Vector must not be empty.");
    }
    const residual: number[] = [];
    const reconstruction: number[] = [];
    for (let axis = 0; axis < dimension; axis++) {
      residual.push(normalizeFloat(vector[axis]));
      reconstruction.push(0);
    }
    const indices: number[] = [];
    for (let stage = 0; stage < codebooks.length; stage++) {
      const codebook = codebooks[stage];
      if (codebook === null || codebook === undefined || codebook.length === 0) {
        throw new InvalidArgumentError("Codebook stage must not be empty.");
      }
      let residualSquared = 0.0;
      for (let axis = 0; axis < dimension; axis++) {
        residualSquared += residual[axis] * residual[axis];
      }
      let best = -1;
      let bestDistance = Number.MAX_VALUE;
      for (let entry = 0; entry < codebook.length; entry++) {
        const candidate = codebook[entry];
        if (
          candidate === null ||
          candidate === undefined ||
          candidate.length !== dimension
        ) {
          throw new InvalidArgumentError("Codebook entry dimension mismatch.");
        }
        let distance = 0.0;
        for (let axis = 0; axis < dimension; axis++) {
          const candidateValue = normalizeFloat(candidate[axis]);
          if (!isFinite(candidateValue)) {
            throw new InvalidArgumentError("Codebook values must be finite.");
          }
          const difference = normalizeFloat(residual[axis] - candidateValue);
          distance += difference * difference;
        }
        if (distance < bestDistance) {
          bestDistance = distance;
          best = entry;
        }
      }
      if (bestDistance >= residualSquared) {
        indices.push(FACTORIZED_RVQ_SKIP);
        continue;
      }
      indices.push(best);
      const bestEntry = codebook[best] as Array<number>;
      for (let axis = 0; axis < dimension; axis++) {
        const bestValue = normalizeFloat(bestEntry[axis]);
        residual[axis] = normalizeFloat(residual[axis] - bestValue);
        reconstruction[axis] = normalizeFloat(reconstruction[axis] + bestValue);
      }
    }
    return new FactorizedRvqResult(indices, reconstruction);
  }

  /** Reconstructs a vector from per-stage codebook indices. */
  public static reconstruct(
    indices: ArrayLike<number> | null | undefined,
    codebooks: Array<Array<Array<number>> | null | undefined> | null | undefined
  ): number[] {
    if (
      indices === null ||
      indices === undefined ||
      codebooks === null ||
      codebooks === undefined ||
      indices.length !== codebooks.length ||
      indices.length === 0
    ) {
      throw new InvalidArgumentError("Indices and codebooks must match.");
    }
    const firstCodebook = codebooks[0];
    const firstEntry =
      firstCodebook !== null &&
      firstCodebook !== undefined &&
      firstCodebook.length > 0
        ? firstCodebook[0]
        : null;
    const dimension =
      firstEntry !== null && firstEntry !== undefined ? firstEntry.length : -1;
    if (dimension <= 0) {
      throw new InvalidArgumentError("Invalid codebook dimensions.");
    }
    const reconstruction: number[] = [];
    for (let axis = 0; axis < dimension; axis++) reconstruction.push(0);
    for (let stage = 0; stage < codebooks.length; stage++) {
      const codebook = codebooks[stage];
      if (codebook === null || codebook === undefined) {
        throw new InvalidArgumentError("Invalid RVQ index or entry.");
      }
      const index = indices[stage];
      if (index === FACTORIZED_RVQ_SKIP) {
        continue;
      }
      if (
        !isInteger(index) ||
        index < 0 ||
        index >= codebook.length ||
        codebook[index] === null ||
        codebook[index] === undefined ||
        (codebook[index] as Array<number>).length !== dimension
      ) {
        throw new InvalidArgumentError("Invalid RVQ index or entry.");
      }
      const entry = codebook[index] as Array<number>;
      for (let axis = 0; axis < dimension; axis++) {
        reconstruction[axis] = normalizeFloat(
          reconstruction[axis] + normalizeFloat(entry[axis])
        );
      }
    }
    return reconstruction;
  }
}

export default FactorizedRvq;
