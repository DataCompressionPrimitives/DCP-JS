import { InvalidArgumentError } from "../errors.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Order-2 real spherical-harmonic lightmap probe with 9 immutable coefficients. */
export class SphericalHarmonicProbe {
  /** Number of real SH coefficients. */
  public static readonly COEFFICIENT_COUNT = 9;

  private readonly coefficientValues: number[];

  /** Creates a probe from nine finite spherical-harmonic coefficients. */
  constructor(coefficients: ArrayLike<number> | null | undefined) {
    if (
      coefficients === null ||
      coefficients === undefined ||
      coefficients.length !== SphericalHarmonicProbe.COEFFICIENT_COUNT
    ) {
      throw new InvalidArgumentError("Spherical-harmonic probe requires 9 coefficients.");
    }
    const values: number[] = [];
    for (let index = 0; index < SphericalHarmonicProbe.COEFFICIENT_COUNT; index++) {
      const value = toFloat32(coefficients[index]);
      if (!isFiniteNumber(value)) {
        throw new InvalidArgumentError("Probe coefficients must be finite.");
      }
      values.push(value);
    }
    this.coefficientValues = values;
  }

  /** Returns a copy of the nine coefficients. */
  public coefficients(): number[] {
    return this.coefficientValues.slice();
  }

  /** Evaluates irradiance along a direction normalized internally. */
  public evaluate(x: number, y: number, z: number): number {
    const fx = toFloat32(x);
    const fy = toFloat32(y);
    const fz = toFloat32(z);
    if (!isFiniteNumber(fx) || !isFiniteNumber(fy) || !isFiniteNumber(fz)) {
      throw new InvalidArgumentError("Probe direction must be finite.");
    }
    const length = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (length === 0.0) {
      throw new InvalidArgumentError("Probe direction must be non-zero.");
    }
    const nx = fx / length;
    const ny = fy / length;
    const nz = fz / length;
    const coefficients = this.coefficientValues;
    let value = coefficients[0] * 0.28209479177387814;
    value += coefficients[1] * 0.4886025119029199 * ny;
    value += coefficients[2] * 0.4886025119029199 * nz;
    value += coefficients[3] * 0.4886025119029199 * nx;
    value += coefficients[4] * 1.0925484305920792 * nx * ny;
    value += coefficients[5] * 1.0925484305920792 * ny * nz;
    value += coefficients[6] * 0.31539156525252005 * (3.0 * nz * nz - 1.0);
    value += coefficients[7] * 1.0925484305920792 * nx * nz;
    value += coefficients[8] * 0.5462742152960396 * (nx * nx - ny * ny);
    return value;
  }
}

export default SphericalHarmonicProbe;
