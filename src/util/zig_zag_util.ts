import { InvalidArgumentError } from "../errors.js";

/** Shared ZigZag integer mappings and square scan-order permutation. */
export class ZigZagUtil {
  /** Encodes a signed 32-bit integer with ZigZag. */
  public static zigzagEncode32(value: number): number {
    const intValue = value | 0;
    return ((intValue << 1) ^ (intValue >> 31)) | 0;
  }

  /** Decodes a ZigZag-encoded 32-bit integer. */
  public static zigzagDecode32(encodedValue: number): number {
    const encoded = encodedValue | 0;
    return ((encoded >>> 1) ^ -(encoded & 1)) | 0;
  }

  /** Encodes a safe signed integer with the standard ZigZag mapping. */
  public static zigzagEncode(value: number): number {
    if (value >= 0) return value * 2;
    return -value * 2 - 1;
  }

  /** Decodes a safe ZigZag-encoded integer. */
  public static zigzagDecode(encodedValue: number): number {
    if (encodedValue % 2 === 0) return encodedValue / 2;
    return -(encodedValue + 1) / 2;
  }

  /** Returns row-major indices of a square matrix in diagonal ZigZag scan order. */
  public static zigzagOrder(size: number): number[] {
    if (size < 1) throw new InvalidArgumentError("Matrix size must be positive: " + size);
    const order: number[] = [];
    for (let diagonal = 0; diagonal <= 2 * (size - 1); diagonal++) {
      const low = Math.max(0, diagonal - (size - 1));
      const high = Math.min(diagonal, size - 1);
      if ((diagonal & 1) === 0) {
        for (let x = low; x <= high; x++) {
          const y = diagonal - x;
          order.push(y * size + x);
        }
      } else {
        for (let x = high; x >= low; x--) {
          const y = diagonal - x;
          order.push(y * size + x);
        }
      }
    }
    return order;
  }
}

export default ZigZagUtil;
