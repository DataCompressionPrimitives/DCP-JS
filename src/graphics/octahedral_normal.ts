import { InvalidArgumentError } from "../errors.js";
import { javaRound } from "../util/numeric.js";
import { isFiniteNumber, toFloat32 } from "./graphics_support.js";

/** Octahedral unit-normal mapping with configurable per-component quantization. */
export class OctahedralNormal {
  /** Minimum bits per octahedral component. */
  public static readonly MINIMUM_BITS = 2;
  /** Maximum bits per octahedral component. */
  public static readonly MAXIMUM_BITS = 15;
  /** Default bits per octahedral component. */
  public static readonly DEFAULT_BITS = 10;

  private constructor() {}

  private static validateBits(bits: number): void {
    if (
      typeof bits !== "number" ||
      Math.floor(bits) !== bits ||
      bits < OctahedralNormal.MINIMUM_BITS ||
      bits > OctahedralNormal.MAXIMUM_BITS
    ) {
      throw new InvalidArgumentError(
        "Octahedral bits must be in range " +
          OctahedralNormal.MINIMUM_BITS +
          "-" +
          OctahedralNormal.MAXIMUM_BITS +
          ": " +
          bits
      );
    }
  }

  private static sign(value: number): number {
    return value >= 0.0 ? 1.0 : -1.0;
  }

  private static packCoordinates(octX: number, octY: number, bits: number): number {
    const mask = (1 << bits) - 1;
    let scaledX = toFloat32(octX + 1.0);
    scaledX = toFloat32(scaledX * 0.5);
    scaledX = toFloat32(scaledX * mask);
    let scaledY = toFloat32(octY + 1.0);
    scaledY = toFloat32(scaledY * 0.5);
    scaledY = toFloat32(scaledY * mask);
    const qx = Math.max(0, Math.min(mask, javaRound(scaledX)));
    const qy = Math.max(0, Math.min(mask, javaRound(scaledY)));
    return qx | (qy << bits);
  }

  /** Packs a unit normal into octahedral coordinates stored in the low 2 * bits bits. */
  public static pack(x: number, y: number, z: number, bits: number): number {
    OctahedralNormal.validateBits(bits);
    const fx = toFloat32(x);
    const fy = toFloat32(y);
    const fz = toFloat32(z);
    if (!isFiniteNumber(fx) || !isFiniteNumber(fy) || !isFiniteNumber(fz)) {
      throw new InvalidArgumentError("Normal components must be finite.");
    }
    let length = toFloat32(Math.abs(fx) + Math.abs(fy));
    length = toFloat32(length + Math.abs(fz));
    if (length === 0.0) {
      return OctahedralNormal.packCoordinates(0.0, 0.0, bits);
    }
    let octX = toFloat32(fx / length);
    let octY = toFloat32(fy / length);
    if (fz < 0.0) {
      const oldX = octX;
      octX = toFloat32(toFloat32(1.0 - Math.abs(octY)) * OctahedralNormal.sign(oldX));
      octY = toFloat32(toFloat32(1.0 - Math.abs(oldX)) * OctahedralNormal.sign(octY));
    }
    return OctahedralNormal.packCoordinates(octX, octY, bits);
  }

  /** Unpacks octahedral coordinates into a normalized unit normal. */
  public static unpack(packed: number, bits: number): number[] {
    OctahedralNormal.validateBits(bits);
    const mask = (1 << bits) - 1;
    const qx = packed & mask;
    const qy = (packed >>> bits) & mask;
    let x = toFloat32(toFloat32(toFloat32(qx / mask) * 2.0) - 1.0);
    let y = toFloat32(toFloat32(toFloat32(qy / mask) * 2.0) - 1.0);
    let z = toFloat32(toFloat32(1.0 - Math.abs(x)) - Math.abs(y));
    if (z < 0.0) {
      const oldX = x;
      x = toFloat32(toFloat32(1.0 - Math.abs(y)) * OctahedralNormal.sign(oldX));
      y = toFloat32(toFloat32(1.0 - Math.abs(oldX)) * OctahedralNormal.sign(y));
    }
    const length = toFloat32(Math.sqrt(x * x + y * y + z * z));
    if (length === 0.0) return [0.0, 0.0, 1.0];
    return [toFloat32(x / length), toFloat32(y / length), toFloat32(z / length)];
  }
}

export default OctahedralNormal;
