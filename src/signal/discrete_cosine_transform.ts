import { InvalidArgumentError } from "../errors.js";

/** Orthonormal DCT-II / inverse DCT-II transforms for one- and two-dimensional blocks. */
export class DiscreteCosineTransform {
  private constructor() {}

  /** Computes the orthonormal DCT-II of a one-dimensional signal. */
  public static forward(input: ArrayLike<number> | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const size = input.length;
    const output: number[] = [];
    for (let index = 0; index < size; index++) output.push(0);
    if (size === 0) return output;
    const zeroScale = Math.sqrt(1.0 / size);
    const scale = Math.sqrt(2.0 / size);
    for (let k = 0; k < size; k++) {
      let sum = 0.0;
      for (let n = 0; n < size; n++) {
        sum += input[n] * Math.cos((Math.PI * (n + 0.5) * k) / size);
      }
      output[k] = sum * (k === 0 ? zeroScale : scale);
    }
    return output;
  }

  /** Computes the orthonormal inverse DCT-II (DCT-III) of spectral coefficients. */
  public static inverse(coefficients: ArrayLike<number> | null | undefined): number[] {
    if (coefficients === null || coefficients === undefined) {
      throw new InvalidArgumentError("Coefficients must not be null.");
    }
    const size = coefficients.length;
    const output: number[] = [];
    for (let index = 0; index < size; index++) output.push(0);
    if (size === 0) return output;
    const zeroScale = Math.sqrt(1.0 / size);
    const scale = Math.sqrt(2.0 / size);
    for (let n = 0; n < size; n++) {
      let sum = coefficients[0] * zeroScale;
      for (let k = 1; k < size; k++) {
        sum += coefficients[k] * scale * Math.cos((Math.PI * (n + 0.5) * k) / size);
      }
      output[n] = sum;
    }
    return output;
  }

  /** Computes the separable two-dimensional DCT-II of a square block. */
  public static forward2D(block: ArrayLike<number> | null | undefined, size: number): number[] {
    DiscreteCosineTransform.validateBlock(block, size);
    const input = block as ArrayLike<number>;
    const temp: number[] = [];
    for (let index = 0; index < input.length; index++) temp.push(0);
    const row: number[] = [];
    for (let index = 0; index < size; index++) row.push(0);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) row[x] = input[y * size + x];
      const transformedRow = DiscreteCosineTransform.forward(row);
      for (let x = 0; x < size; x++) temp[y * size + x] = transformedRow[x];
    }
    const result: number[] = [];
    for (let index = 0; index < input.length; index++) result.push(0);
    const column: number[] = [];
    for (let index = 0; index < size; index++) column.push(0);

    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) column[y] = temp[y * size + x];
      const transformedColumn = DiscreteCosineTransform.forward(column);
      for (let y = 0; y < size; y++) result[y * size + x] = transformedColumn[y];
    }
    return result;
  }

  /** Computes the separable two-dimensional inverse DCT-II of a square block. */
  public static inverse2D(coefficients: ArrayLike<number> | null | undefined, size: number): number[] {
    DiscreteCosineTransform.validateBlock(coefficients, size);
    const input = coefficients as ArrayLike<number>;
    const temp: number[] = [];
    for (let index = 0; index < input.length; index++) temp.push(0);
    const row: number[] = [];
    for (let index = 0; index < size; index++) row.push(0);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) row[x] = input[y * size + x];
      const inverseRow = DiscreteCosineTransform.inverse(row);
      for (let x = 0; x < size; x++) temp[y * size + x] = inverseRow[x];
    }
    const result: number[] = [];
    for (let index = 0; index < input.length; index++) result.push(0);
    const column: number[] = [];
    for (let index = 0; index < size; index++) column.push(0);

    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) column[y] = temp[y * size + x];
      const inverseColumn = DiscreteCosineTransform.inverse(column);
      for (let y = 0; y < size; y++) result[y * size + x] = inverseColumn[y];
    }
    return result;
  }

  private static validateBlock(block: ArrayLike<number> | null | undefined, size: number): void {
    if (block === null || block === undefined || size < 1 || block.length !== size * size) {
      throw new InvalidArgumentError("Invalid DCT block dimensions.");
    }
  }
}

export default DiscreteCosineTransform;
