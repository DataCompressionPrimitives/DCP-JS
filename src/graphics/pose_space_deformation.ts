import { InvalidArgumentError } from "../errors.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Pose-space deformation matrix blending and point transformation helpers. */
export class PoseSpaceDeformation {
  private static readonly MATRIX_ENTRIES = 16;

  private constructor() {}

  /** Blends 4x4 pose matrices using normalized non-negative weights. */
  public static blendMatrices(
    matrices: ArrayLike<ArrayLike<number>> | null | undefined,
    weights: ArrayLike<number> | null | undefined
  ): number[] {
    if (
      matrices === null ||
      matrices === undefined ||
      weights === null ||
      weights === undefined ||
      matrices.length === 0 ||
      matrices.length !== weights.length
    ) {
      throw new InvalidArgumentError(
        "Matrices and weights must be non-empty and equal length."
      );
    }
    const matrixValues: number[][] = [];
    const weightValues: number[] = [];
    let totalWeight = 0.0;
    for (let matrix = 0; matrix < matrices.length; matrix++) {
      const row = matrices[matrix];
      if (
        row === null ||
        row === undefined ||
        row.length !== PoseSpaceDeformation.MATRIX_ENTRIES
      ) {
        throw new InvalidArgumentError(
          "Pose matrices must contain " + PoseSpaceDeformation.MATRIX_ENTRIES + " entries."
        );
      }
      const weight = toFloat32(weights[matrix]);
      if (!isFiniteNumber(weight) || weight < 0.0) {
        throw new InvalidArgumentError("Pose weights must be finite and non-negative.");
      }
      totalWeight = toFloat32(totalWeight + weight);
      weightValues.push(weight);
      const rowValues: number[] = [];
      for (let entry = 0; entry < PoseSpaceDeformation.MATRIX_ENTRIES; entry++) {
        rowValues.push(toFloat32(row[entry]));
      }
      matrixValues.push(rowValues);
    }
    if (totalWeight <= 0.0) {
      throw new InvalidArgumentError("Pose weight sum must be positive.");
    }
    const blended: number[] = [];
    for (let entry = 0; entry < PoseSpaceDeformation.MATRIX_ENTRIES; entry++) {
      let sum = 0.0;
      for (let matrix = 0; matrix < matrices.length; matrix++) {
        const weight = toFloat32(weightValues[matrix] / totalWeight);
        const value = matrixValues[matrix][entry];
        if (!isFiniteNumber(value)) {
          throw new InvalidArgumentError("Pose matrix entries must be finite.");
        }
        sum = toFloat32(sum + toFloat32(value * weight));
      }
      blended.push(sum);
    }
    return blended;
  }

  /** Transforms a point by a 4x4 matrix with perspective division. */
  public static transformPoint(
    matrix: ArrayLike<number> | null | undefined,
    x: number,
    y: number,
    z: number
  ): number[] {
    if (
      matrix === null ||
      matrix === undefined ||
      matrix.length !== PoseSpaceDeformation.MATRIX_ENTRIES
    ) {
      throw new InvalidArgumentError(
        "Pose matrix must contain " + PoseSpaceDeformation.MATRIX_ENTRIES + " entries."
      );
    }
    const fx = toFloat32(x);
    const fy = toFloat32(y);
    const fz = toFloat32(z);
    const m10 = toFloat32(matrix[10]);
    const m11 = toFloat32(matrix[11]);
    let w = toFloat32(toFloat32(matrix[12]) * fx);
    w = toFloat32(w + toFloat32(toFloat32(matrix[13]) * fy));
    w = toFloat32(w + toFloat32(toFloat32(matrix[14]) * fz));
    w = toFloat32(w + toFloat32(matrix[15]));
    if (w === 0.0) {
      throw new InvalidArgumentError("Point transforms to w=0.");
    }
    let xValue = toFloat32(toFloat32(matrix[0]) * fx);
    xValue = toFloat32(xValue + toFloat32(toFloat32(matrix[1]) * fy));
    xValue = toFloat32(xValue + toFloat32(toFloat32(matrix[2]) * fz));
    xValue = toFloat32(xValue + toFloat32(matrix[3]));
    let yValue = toFloat32(toFloat32(matrix[4]) * fx);
    yValue = toFloat32(yValue + toFloat32(toFloat32(matrix[5]) * fy));
    yValue = toFloat32(yValue + toFloat32(toFloat32(matrix[6]) * fz));
    yValue = toFloat32(yValue + toFloat32(matrix[7]));
    let zValue = toFloat32(toFloat32(matrix[8]) * fx);
    zValue = toFloat32(zValue + toFloat32(toFloat32(matrix[9]) * fy));
    zValue = toFloat32(zValue + toFloat32(m10 * fz));
    zValue = toFloat32(zValue + toFloat32(m11));
    return [
      toFloat32(xValue / w),
      toFloat32(yValue / w),
      toFloat32(zValue / w)
    ];
  }

  /** Returns a new 4x4 identity matrix. */
  public static identity(): number[] {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
}

export default PoseSpaceDeformation;
