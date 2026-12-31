import { InvalidArgumentError } from "../errors.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Unit-quaternion spherical linear interpolation for rotation splines. */
export class QuaternionSpline {
  private static readonly COMPONENTS = 4;
  private static readonly LINEAR_BLEND_THRESHOLD = 0.9995;

  private constructor() {}

  private static readQuaternion(
    quaternion: ArrayLike<number> | null | undefined
  ): number[] {
    if (
      quaternion === null ||
      quaternion === undefined ||
      quaternion.length !== QuaternionSpline.COMPONENTS
    ) {
      throw new InvalidArgumentError(
        "Quaternions must be " + QuaternionSpline.COMPONENTS + "-element arrays."
      );
    }
    const result: number[] = [];
    for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
      result.push(toFloat32(quaternion[index]));
    }
    return result;
  }

  private static normalize(quaternion: ArrayLike<number>): number[] {
    let norm = 0.0;
    for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
      const component = quaternion[index];
      if (!isFiniteNumber(component)) {
        throw new InvalidArgumentError("Quaternion components must be finite.");
      }
      norm += component * component;
    }
    if (norm === 0.0) {
      throw new InvalidArgumentError("Quaternion must have non-zero norm.");
    }
    const length = Math.sqrt(norm);
    const normalized: number[] = [];
    for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
      normalized.push(quaternion[index] / length);
    }
    return normalized;
  }

  private static normalizeFloat(quaternion: number[]): number[] {
    const normalized = QuaternionSpline.normalize(quaternion);
    const result: number[] = [];
    for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
      result.push(toFloat32(normalized[index]));
    }
    return result;
  }

  /** Interpolates between two unit quaternions with shortest-arc slerp. */
  public static slerp(
    start: ArrayLike<number> | null | undefined,
    end: ArrayLike<number> | null | undefined,
    t: number
  ): number[] {
    const startValues = QuaternionSpline.readQuaternion(start);
    const endValues = QuaternionSpline.readQuaternion(end);
    if (!(t >= 0.0) || !(t <= 1.0)) {
      throw new InvalidArgumentError("Interpolation parameter must be in [0, 1].");
    }
    const a = QuaternionSpline.normalize(startValues);
    const b = QuaternionSpline.normalize(endValues);
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const clampedDot = Math.max(-1.0, Math.min(1.0, dot));
    const adjusted =
      clampedDot < 0.0 ? [-b[0], -b[1], -b[2], -b[3]] : b;
    const adjacency = Math.abs(clampedDot);
    const result = [0.0, 0.0, 0.0, 0.0];
    if (adjacency > QuaternionSpline.LINEAR_BLEND_THRESHOLD) {
      for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
        result[index] = toFloat32(a[index] + t * (adjusted[index] - a[index]));
      }
      return QuaternionSpline.normalizeFloat(result);
    }
    const theta = Math.acos(clampedDot);
    const sinTheta = Math.sin(theta);
    const weightA = Math.sin((1.0 - t) * theta) / sinTheta;
    const weightB = Math.sin(t * theta) / sinTheta;
    for (let index = 0; index < QuaternionSpline.COMPONENTS; index++) {
      result[index] = toFloat32(weightA * a[index] + weightB * adjusted[index]);
    }
    return QuaternionSpline.normalizeFloat(result);
  }
}

export default QuaternionSpline;
