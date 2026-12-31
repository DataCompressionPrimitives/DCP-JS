import { InvalidArgumentError } from "../errors.js";
import { integerDoubleToLongBits } from "../codec/int64.js";
import type { LongBits } from "../codec/int64.js";
import { isIntegerNumber } from "./graphics_support.js";

/** 64-bit Morton code represented either as a safe number or as two 32-bit words. */
export type MortonCode = number | LongBits;

/** 3D Morton (Z-order) encoding, decoding and stable sorting helper. */
export class Morton3D {
  /** Number of bits allocated to each coordinate. */
  public static readonly BITS_PER_COORDINATE = 21;
  private static readonly MAXIMUM_COORDINATE = (1 << Morton3D.BITS_PER_COORDINATE) - 1;

  private constructor() {}

  private static validateCoordinate(coordinate: number): void {
    if (
      !isIntegerNumber(coordinate) ||
      coordinate < 0 ||
      coordinate > Morton3D.MAXIMUM_COORDINATE
    ) {
      throw new InvalidArgumentError(
        "Morton coordinate out of range 0-" + Morton3D.MAXIMUM_COORDINATE + ": " + coordinate
      );
    }
  }

  private static encodeBits(x: number, y: number, z: number): LongBits {
    Morton3D.validateCoordinate(x);
    Morton3D.validateCoordinate(y);
    Morton3D.validateCoordinate(z);
    let low = 0;
    let high = 0;
    for (let bit = 0; bit < Morton3D.BITS_PER_COORDINATE; bit++) {
      const base = bit * 3;
      if (((x >>> bit) & 1) !== 0) {
        if (base < 32) low |= 1 << base;
        else high |= 1 << (base - 32);
      }
      if (((y >>> bit) & 1) !== 0) {
        if (base + 1 < 32) low |= 1 << (base + 1);
        else high |= 1 << (base + 1 - 32);
      }
      if (((z >>> bit) & 1) !== 0) {
        if (base + 2 < 32) low |= 1 << (base + 2);
        else high |= 1 << (base + 2 - 32);
      }
    }
    return { hi: high >>> 0, lo: low >>> 0 };
  }

  /** Encodes 21-bit coordinates into a Morton code, as a number when safe or LongBits otherwise. */
  public static encode(x: number, y: number, z: number): MortonCode {
    const bits = Morton3D.encodeBits(x, y, z);
    if (bits.hi <= 0x1fffff) {
      return bits.hi * 4294967296 + bits.lo;
    }
    return bits;
  }

  /** Encodes coordinates directly into a pair of 32-bit words. */
  public static encodeLongBits(x: number, y: number, z: number): LongBits {
    return Morton3D.encodeBits(x, y, z);
  }

  private static toBits(code: MortonCode): LongBits {
    if (typeof code === "number") {
      if (!isIntegerNumber(code) || code < 0) {
        throw new InvalidArgumentError("Morton code must be non-negative.");
      }
      if (code <= 9007199254740991) {
        return {
          hi: Math.floor(code / 4294967296) >>> 0,
          lo: (code % 4294967296) >>> 0
        };
      }
      return integerDoubleToLongBits(code);
    }
    if (
      code === null ||
      code === undefined ||
      typeof code !== "object" ||
      typeof (code as LongBits).hi !== "number" ||
      typeof (code as LongBits).lo !== "number"
    ) {
      throw new InvalidArgumentError("Morton code must be a number or LongBits.");
    }
    return {
      hi: (code as LongBits).hi >>> 0,
      lo: (code as LongBits).lo >>> 0
    };
  }

  private static readBit(bits: LongBits, position: number): number {
    if (position < 32) return (bits.lo >>> position) & 1;
    return (bits.hi >>> (position - 32)) & 1;
  }

  /** Decodes a Morton code into x, y and z coordinates. */
  public static decode(code: MortonCode): number[] {
    const bits = Morton3D.toBits(code);
    if ((bits.hi & 0x80000000) !== 0) {
      throw new InvalidArgumentError("Morton code must be non-negative.");
    }
    let x = 0;
    let y = 0;
    let z = 0;
    for (let bit = 0; bit < Morton3D.BITS_PER_COORDINATE; bit++) {
      const base = bit * 3;
      if (Morton3D.readBit(bits, base) !== 0) x |= 1 << bit;
      if (Morton3D.readBit(bits, base + 1) !== 0) y |= 1 << bit;
      if (Morton3D.readBit(bits, base + 2) !== 0) z |= 1 << bit;
    }
    return [x, y, z];
  }

  /** Returns indices sorted by Morton code, stable on equal codes, without mutating inputs. */
  public static sortOrder(
    x: ArrayLike<number> | null | undefined,
    y: ArrayLike<number> | null | undefined,
    z: ArrayLike<number> | null | undefined
  ): number[] {
    if (x === null || x === undefined || y === null || y === undefined || z === null || z === undefined) {
      throw new InvalidArgumentError("Coordinate arrays must not be null.");
    }
    if (x.length !== y.length || x.length !== z.length) {
      throw new InvalidArgumentError("Coordinate arrays must have equal lengths.");
    }
    const length = x.length;
    const order: number[] = [];
    const keyHigh: number[] = [];
    const keyLow: number[] = [];
    for (let index = 0; index < length; index++) {
      order.push(index);
      const bits = Morton3D.encodeBits(x[index], y[index], z[index]);
      keyHigh.push(bits.hi);
      keyLow.push(bits.lo);
    }
    Morton3D.mergeSort(order, keyHigh, keyLow, 0, length);
    return order;
  }

  private static mergeSort(
    order: number[],
    keyHigh: number[],
    keyLow: number[],
    start: number,
    end: number
  ): void {
    if (end - start < 2) return;
    const middle = (start + end) >>> 1;
    Morton3D.mergeSort(order, keyHigh, keyLow, start, middle);
    Morton3D.mergeSort(order, keyHigh, keyLow, middle, end);
    const tempOrder: number[] = [];
    const tempHigh: number[] = [];
    const tempLow: number[] = [];
    let left = start;
    let right = middle;
    while (left < middle && right < end) {
      const leftBeforeRight =
        keyHigh[left] < keyHigh[right] ||
        (keyHigh[left] === keyHigh[right] && keyLow[left] <= keyLow[right]);
      if (leftBeforeRight) {
        tempOrder.push(order[left]);
        tempHigh.push(keyHigh[left]);
        tempLow.push(keyLow[left]);
        left++;
      } else {
        tempOrder.push(order[right]);
        tempHigh.push(keyHigh[right]);
        tempLow.push(keyLow[right]);
        right++;
      }
    }
    while (left < middle) {
      tempOrder.push(order[left]);
      tempHigh.push(keyHigh[left]);
      tempLow.push(keyLow[left]);
      left++;
    }
    while (right < end) {
      tempOrder.push(order[right]);
      tempHigh.push(keyHigh[right]);
      tempLow.push(keyLow[right]);
      right++;
    }
    for (let index = 0; index < tempOrder.length; index++) {
      order[start + index] = tempOrder[index];
      keyHigh[start + index] = tempHigh[index];
      keyLow[start + index] = tempLow[index];
    }
  }
}

export default Morton3D;
