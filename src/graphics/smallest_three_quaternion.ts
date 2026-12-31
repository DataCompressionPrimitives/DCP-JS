import { InvalidArgumentError } from "../errors.js";
import { javaRound } from "../util/numeric.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Smallest-three 10-bit quantized quaternion packing helper. */
export class SmallestThreeQuaternion {
  /** Bits used for each stored component. */
  public static readonly COMPONENT_BITS = 10;
  private static readonly COMPONENT_MASK = (1 << SmallestThreeQuaternion.COMPONENT_BITS) - 1;
  private static readonly COMPONENT_MAX = toFloat32(1.0 / Math.sqrt(2.0));
  private static readonly TWO_COMPONENT_MAX = toFloat32(2.0 * SmallestThreeQuaternion.COMPONENT_MAX);

  private constructor() {}

  private static validateFinite(x: number, y: number, z: number, w: number): void {
    if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z) || !isFiniteNumber(w)) {
      throw new InvalidArgumentError("Quaternion components must be finite.");
    }
  }

  /** Packs a quaternion into a 32-bit signed integer value. */
  public static pack(x: number, y: number, z: number, w: number): number {
    const fx = toFloat32(x);
    const fy = toFloat32(y);
    const fz = toFloat32(z);
    const fw = toFloat32(w);
    SmallestThreeQuaternion.validateFinite(fx, fy, fz, fw);
    const norm = Math.sqrt(fx * fx + fy * fy + fz * fz + fw * fw);
    if (norm === 0.0) {
      throw new InvalidArgumentError("Quaternion must have non-zero norm.");
    }
    const components = [
      toFloat32(fx / norm),
      toFloat32(fy / norm),
      toFloat32(fz / norm),
      toFloat32(fw / norm)
    ];
    let largest = 0;
    for (let index = 1; index < 4; index++) {
      if (Math.abs(components[index]) > Math.abs(components[largest])) largest = index;
    }
    if (components[largest] < 0.0) {
      for (let index = 0; index < 4; index++) {
        components[index] = toFloat32(-components[index]);
      }
    }
    let packed = largest & 3;
    let shift = 2;
    for (let index = 0; index < 4; index++) {
      if (index === largest) continue;
      const quantized = SmallestThreeQuaternion.quantize(components[index]);
      packed |= quantized << shift;
      shift += SmallestThreeQuaternion.COMPONENT_BITS;
    }
    return packed | 0;
  }

  /** Unpacks a packed quaternion into filtered x, y, z, w components. */
  public static unpack(packed: number): number[] {
    const largest = packed & 3;
    const components = [0.0, 0.0, 0.0, 0.0];
    let sumSquares = 0.0;
    let shift = 2;
    for (let index = 0; index < 4; index++) {
      if (index === largest) continue;
      const quantized = (packed >>> shift) & SmallestThreeQuaternion.COMPONENT_MASK;
      const value = SmallestThreeQuaternion.dequantize(quantized);
      components[index] = value;
      sumSquares += value * value;
      shift += SmallestThreeQuaternion.COMPONENT_BITS;
    }
    components[largest] = toFloat32(Math.sqrt(Math.max(0.0, 1.0 - sumSquares)));
    return components;
  }

  private static quantize(value: number): number {
    let clamped = value;
    if (clamped < -SmallestThreeQuaternion.COMPONENT_MAX) {
      clamped = -SmallestThreeQuaternion.COMPONENT_MAX;
    } else if (clamped > SmallestThreeQuaternion.COMPONENT_MAX) {
      clamped = SmallestThreeQuaternion.COMPONENT_MAX;
    }
    const shifted = toFloat32(clamped + SmallestThreeQuaternion.COMPONENT_MAX);
    const normalized = toFloat32(shifted / SmallestThreeQuaternion.TWO_COMPONENT_MAX);
    const scaled = toFloat32(normalized * SmallestThreeQuaternion.COMPONENT_MASK);
    const rounded = javaRound(scaled);
    if (rounded < 0) return 0;
    if (rounded > SmallestThreeQuaternion.COMPONENT_MASK) {
      return SmallestThreeQuaternion.COMPONENT_MASK;
    }
    return rounded;
  }

  private static dequantize(value: number): number {
    const normalized = toFloat32(value / SmallestThreeQuaternion.COMPONENT_MASK);
    const scaled = toFloat32(normalized * SmallestThreeQuaternion.TWO_COMPONENT_MAX);
    return toFloat32(scaled - SmallestThreeQuaternion.COMPONENT_MAX);
  }
}

export default SmallestThreeQuaternion;
