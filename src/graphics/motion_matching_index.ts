import { InvalidArgumentError } from "../errors.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Immutable feature index for nearest-neighbour motion-matching queries. */
export class MotionMatchingIndex {
  private readonly featureRows: number[][];
  private readonly featureDimensions: number;

  /** Creates an index from non-empty equal-dimension finite feature rows. */
  constructor(features: ArrayLike<ArrayLike<number> | null | undefined> | null | undefined) {
    if (features === null || features === undefined || features.length === 0) {
      throw new InvalidArgumentError("Features must not be null or empty.");
    }
    const firstRow = features[0];
    if (firstRow === null || firstRow === undefined) {
      throw new InvalidArgumentError("Feature rows must have equal dimensions.");
    }
    this.featureDimensions = firstRow.length;
    if (this.featureDimensions <= 0) {
      throw new InvalidArgumentError("Feature dimension must be positive.");
    }
    this.featureRows = [];
    for (let row = 0; row < features.length; row++) {
      const featureRow = features[row];
      if (
        featureRow === null ||
        featureRow === undefined ||
        featureRow.length !== this.featureDimensions
      ) {
        throw new InvalidArgumentError("Feature rows must have equal dimensions.");
      }
      const values: number[] = [];
      for (let column = 0; column < this.featureDimensions; column++) {
        const value = toFloat32(featureRow[column]);
        if (!isFiniteNumber(value)) {
          throw new InvalidArgumentError("Feature values must be finite.");
        }
        values.push(value);
      }
      this.featureRows.push(values);
    }
  }

  /** Returns the number of indexed feature rows. */
  public size(): number {
    return this.featureRows.length;
  }

  /** Returns the feature dimension. */
  public dimensions(): number {
    return this.featureDimensions;
  }

  private static distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let squared = 0.0;
    for (let index = 0; index < a.length; index++) {
      const difference = a[index] - b[index];
      squared += difference * difference;
    }
    return Math.sqrt(squared);
  }

  /** Returns the nearest feature row and Euclidean distance for a query. */
  public findNearest(query: ArrayLike<number> | null | undefined): MotionMatchingIndex.Match {
    if (
      query === null ||
      query === undefined ||
      query.length !== this.featureDimensions
    ) {
      throw new InvalidArgumentError("Query must match the feature dimension.");
    }
    const queryValues: number[] = [];
    for (let index = 0; index < query.length; index++) {
      const value = toFloat32(query[index]);
      if (!isFiniteNumber(value)) {
        throw new InvalidArgumentError("Query values must be finite.");
      }
      queryValues.push(value);
    }
    let best = 0;
    let bestDistance = MotionMatchingIndex.distance(this.featureRows[0], queryValues);
    for (let row = 1; row < this.featureRows.length; row++) {
      const candidate = MotionMatchingIndex.distance(this.featureRows[row], queryValues);
      if (candidate < bestDistance) {
        bestDistance = candidate;
        best = row;
      }
    }
    return new MotionMatchingIndex.Match(best, bestDistance);
  }
}

/** Nested nearest-neighbour match result matching Java's MotionMatchingIndex.Match. */
export namespace MotionMatchingIndex {
  /** Immutable nearest-neighbour match result. */
  export class Match {
    private readonly matchIndex: number;
    private readonly matchDistance: number;

    /** Creates a match result. */
    constructor(index: number, distance: number) {
      this.matchIndex = index;
      this.matchDistance = distance;
    }

    /** Returns the matched feature row index. */
    public index(): number {
      return this.matchIndex;
    }

    /** Returns the Euclidean match distance. */
    public distance(): number {
      return this.matchDistance;
    }
  }
}

export default MotionMatchingIndex;
