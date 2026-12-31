import { InvalidArgumentError } from "../errors.js";
import { longBitsToNumber, longFromSafeInteger } from "../codec/int64.js";
import type { LongBits } from "../codec/int64.js";

export { longBitsToNumber, longFromSafeInteger };
export type { LongBits };

const TWO_TO_32 = 4294967296;

/**
 * SplitMix64 increment constant, {@code 0x9E3779B97F4A7C15}, as unsigned 32-bit high and low
 * words.
 */
export const GAMMA: LongBits = { hi: 0x9e3779b9, lo: 0x7f4a7c15 };

const MIX_MULTIPLIER_1: LongBits = { hi: 0xbf58476d, lo: 0x1ce4e5b9 };
const MIX_MULTIPLIER_2: LongBits = { hi: 0x94d049bb, lo: 0x133111eb };

/** Builds a 64-bit bit pattern from unsigned 32-bit high and low words. */
export function longBitsFromWords(hi: number, lo: number): LongBits {
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

/**
 * Converts a safe integer or a {@link LongBits} object into normalized unsigned 32-bit words.
 * Numbers outside the JavaScript safe integer range cannot be represented exactly and are rejected.
 */
export function toLongBits(value: LongBits | number | null | undefined): LongBits {
  if (typeof value === "number") {
    return longFromSafeInteger(value);
  }
  if (value !== null && value !== undefined && typeof value === "object") {
    const candidate = value as LongBits;
    if (typeof candidate.hi === "number" && typeof candidate.lo === "number") {
      return { hi: candidate.hi >>> 0, lo: candidate.lo >>> 0 };
    }
  }
  throw new InvalidArgumentError("Value must be a 64-bit LongBits object or a safe integer.");
}

/** Adds two 64-bit values modulo 2^64. */
export function addLongBits(first: LongBits, second: LongBits): LongBits {
  const firstLo = first.lo >>> 0;
  const secondLo = second.lo >>> 0;
  const lowSum = firstLo + secondLo;
  const carry = lowSum >= TWO_TO_32 ? 1 : 0;
  const highSum = (first.hi >>> 0) + (second.hi >>> 0) + carry;
  return { hi: highSum >>> 0, lo: lowSum >>> 0 };
}

/** Subtracts the second 64-bit value from the first modulo 2^64. */
export function subtractLongBits(first: LongBits, second: LongBits): LongBits {
  const firstLo = first.lo >>> 0;
  const secondLo = second.lo >>> 0;
  const borrow = firstLo < secondLo ? 1 : 0;
  const lowDifference = firstLo - secondLo;
  const highDifference = (first.hi >>> 0) - (second.hi >>> 0) - borrow;
  return { hi: highDifference >>> 0, lo: lowDifference >>> 0 };
}

/** XORs two 64-bit values. */
export function xorLongBits(first: LongBits, second: LongBits): LongBits {
  return { hi: ((first.hi >>> 0) ^ (second.hi >>> 0)) >>> 0, lo: ((first.lo >>> 0) ^ (second.lo >>> 0)) >>> 0 };
}

/** ANDs two 64-bit values. */
export function andLongBits(first: LongBits, second: LongBits): LongBits {
  return { hi: ((first.hi >>> 0) & (second.hi >>> 0)) >>> 0, lo: ((first.lo >>> 0) & (second.lo >>> 0)) >>> 0 };
}

/** ORs two 64-bit values. */
export function orLongBits(first: LongBits, second: LongBits): LongBits {
  return { hi: ((first.hi >>> 0) | (second.hi >>> 0)) >>> 0, lo: ((first.lo >>> 0) | (second.lo >>> 0)) >>> 0 };
}

/** Bitwise complements a 64-bit value. */
export function notLongBits(value: LongBits): LongBits {
  return { hi: (~(value.hi >>> 0)) >>> 0, lo: (~(value.lo >>> 0)) >>> 0 };
}

/**
 * Multiplies two 64-bit values modulo 2^64 using 16-bit limb arithmetic. Every intermediate value
 * stays below 2^53, so it is exact in JavaScript numbers without BigInt.
 */
export function multiplyLongBits(first: LongBits, second: LongBits): LongBits {
  const firstLo = first.lo >>> 0;
  const firstHi = first.hi >>> 0;
  const secondLo = second.lo >>> 0;
  const secondHi = second.hi >>> 0;

  const a0 = firstLo & 0xffff;
  const a1 = firstLo >>> 16;
  const a2 = firstHi & 0xffff;
  const a3 = firstHi >>> 16;
  const b0 = secondLo & 0xffff;
  const b1 = secondLo >>> 16;
  const b2 = secondHi & 0xffff;
  const b3 = secondHi >>> 16;

  const p0 = a0 * b0;
  const p1 = a0 * b1 + a1 * b0;
  const p2 = a0 * b2 + a1 * b1 + a2 * b0;
  const p3 = a0 * b3 + a1 * b2 + a2 * b1 + a3 * b0;

  const t0 = p0;
  const d0 = t0 % 65536;
  let carry = Math.floor(t0 / 65536);
  const t1 = p1 + carry;
  const d1 = t1 % 65536;
  carry = Math.floor(t1 / 65536);
  const t2 = p2 + carry;
  const d2 = t2 % 65536;
  carry = Math.floor(t2 / 65536);
  const t3 = p3 + carry;
  const d3 = t3 % 65536;

  return {
    hi: (d2 + d3 * 65536) >>> 0,
    lo: (d0 + d1 * 65536) >>> 0
  };
}

/** Shifts a 64-bit value left modulo 2^64; the shift distance is taken modulo 64. */
export function shiftLeftLongBits(value: LongBits, shift: number): LongBits {
  const amount = Math.floor(shift) & 63;
  const hi = value.hi >>> 0;
  const lo = value.lo >>> 0;
  if (amount === 0) return { hi: hi, lo: lo };
  if (amount < 32) {
    return {
      hi: ((hi << amount) | (lo >>> (32 - amount))) >>> 0,
      lo: (lo << amount) >>> 0
    };
  }
  if (amount === 32) return { hi: lo, lo: 0 };
  return { hi: (lo << (amount - 32)) >>> 0, lo: 0 };
}

/** Unsigned (logical) right shift of a 64-bit value; the shift distance is taken modulo 64. */
export function shiftRightUnsignedLongBits(value: LongBits, shift: number): LongBits {
  const amount = Math.floor(shift) & 63;
  const hi = value.hi >>> 0;
  const lo = value.lo >>> 0;
  if (amount === 0) return { hi: hi, lo: lo };
  if (amount < 32) {
    return {
      hi: hi >>> amount,
      lo: ((lo >>> amount) | (hi << (32 - amount))) >>> 0
    };
  }
  if (amount === 32) return { hi: 0, lo: hi };
  return { hi: 0, lo: hi >>> (amount - 32) };
}

/** Counts leading zero bits of an unsigned 32-bit integer, matching Java Integer.numberOfLeadingZeros. */
export function numberOfLeadingZeros32(value: number): number {
  let current = value >>> 0;
  if (current === 0) return 32;
  let count = 0;
  if ((current >>> 16) === 0) {
    count += 16;
    current = (current << 16) >>> 0;
  }
  if ((current >>> 24) === 0) {
    count += 8;
    current = (current << 8) >>> 0;
  }
  if ((current >>> 28) === 0) {
    count += 4;
    current = (current << 4) >>> 0;
  }
  if ((current >>> 30) === 0) {
    count += 2;
    current = (current << 2) >>> 0;
  }
  if ((current >>> 31) === 0) {
    count += 1;
  }
  return count;
}

/** Counts leading zero bits of a 64-bit value, matching Java Long.numberOfLeadingZeros. */
export function numberOfLeadingZerosLongBits(value: LongBits): number {
  const hi = value.hi >>> 0;
  if (hi !== 0) return numberOfLeadingZeros32(hi);
  return 32 + numberOfLeadingZeros32(value.lo);
}

function multiplyModulo(left: number, right: number, modulus: number): number {
  const high = Math.floor(left / 65536);
  const low = left % 65536;
  const first = (high * right) % modulus;
  const second = low * right;
  return (first * 65536 + second) % modulus;
}

/**
 * Computes the unsigned remainder of a 64-bit value divided by a positive integer bound, matching
 * Java Long.remainderUnsigned, without converting the full 64-bit value to a double.
 */
export function unsignedRemainderLongBits(
  state: LongBits | number | null | undefined,
  bound: number
): number {
  if (
    typeof bound !== "number" ||
    !isFinite(bound) ||
    Math.floor(bound) !== bound ||
    bound <= 0 ||
    bound > 4294967295
  ) {
    throw new InvalidArgumentError("Bound must be a positive 32-bit integer. Bound: " + bound);
  }
  const bits = toLongBits(state);
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  const highRemainder = hi % bound;
  const two32Remainder = TWO_TO_32 % bound;
  const combined = (multiplyModulo(highRemainder, two32Remainder, bound) + (lo % bound)) % bound;
  return combined;
}

/**
 * Applies the SplitMix64 mixing step used by Java Mix64Util.mix: adds {@link GAMMA} and then mixes
 * with the two SplitMix64 constants using exact 64-bit unsigned arithmetic.
 *
 * Accepts either a {@link LongBits} object or a safe integer. The result is always returned as
 * unsigned 32-bit high and low words because values such as mix(0) = 0xE220A8397B1DCDAF exceed
 * JavaScript's safe integer range.
 */
export function mix(value: LongBits | number): LongBits {
  let mixed = addLongBits(toLongBits(value), GAMMA);
  mixed = multiplyLongBits(
    xorLongBits(mixed, shiftRightUnsignedLongBits(mixed, 30)),
    MIX_MULTIPLIER_1
  );
  mixed = multiplyLongBits(
    xorLongBits(mixed, shiftRightUnsignedLongBits(mixed, 27)),
    MIX_MULTIPLIER_2
  );
  return xorLongBits(mixed, shiftRightUnsignedLongBits(mixed, 31));
}

/**
 * Converts the top 53 bits of a 64-bit state into a double in [0, 1), matching Java
 * Mix64Util.unitDouble: (state >>> 11) * 2^-53.
 */
export function unitDouble(state: LongBits | number): number {
  const bits = toLongBits(state);
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  const high = hi >>> 11;
  const low = (hi & 0x7ff) * 2097152 + (lo >>> 11);
  const shifted = high * TWO_TO_32 + low;
  return shifted * Math.pow(2, -53);
}

/**
 * Returns an unsigned remainder in [0, bound) for a 64-bit state, matching Java
 * Mix64Util.boundedInt. The bound must be a positive 32-bit integer.
 */
export function boundedInt(state: LongBits | number, bound: number): number {
  if (
    typeof bound !== "number" ||
    !isFinite(bound) ||
    Math.floor(bound) !== bound ||
    bound <= 0 ||
    bound > 2147483647
  ) {
    throw new InvalidArgumentError("Bound must be positive. Bound: " + bound);
  }
  return unsignedRemainderLongBits(state, bound);
}

/** SplitMix64 helper class mirroring the Java Mix64Util API on top of the named helpers. */
export class Mix64Util {
  /** SplitMix64 increment constant 0x9E3779B97F4A7C15L. */
  public static readonly GAMMA: LongBits = GAMMA;

  /** Applies the SplitMix64 mixing step to a 64-bit value. */
  public static mix(value: LongBits | number): LongBits {
    return mix(value);
  }

  /** Converts a 64-bit state into a double in [0, 1). */
  public static unitDouble(state: LongBits | number): number {
    return unitDouble(state);
  }

  /** Returns an unsigned bounded integer in [0, bound). */
  public static boundedInt(state: LongBits | number, bound: number): number {
    return boundedInt(state, bound);
  }

  /** Adds two 64-bit values modulo 2^64. */
  public static add(first: LongBits, second: LongBits): LongBits {
    return addLongBits(first, second);
  }

  /** Subtracts two 64-bit values modulo 2^64. */
  public static subtract(first: LongBits, second: LongBits): LongBits {
    return subtractLongBits(first, second);
  }

  /** Multiplies two 64-bit values modulo 2^64. */
  public static multiply(first: LongBits, second: LongBits): LongBits {
    return multiplyLongBits(first, second);
  }

  /** XORs two 64-bit values. */
  public static xor(first: LongBits, second: LongBits): LongBits {
    return xorLongBits(first, second);
  }

  /** Shifts a 64-bit value left modulo 2^64. */
  public static shiftLeft(value: LongBits, shift: number): LongBits {
    return shiftLeftLongBits(value, shift);
  }

  /** Unsigned right shift of a 64-bit value. */
  public static shiftRightUnsigned(value: LongBits, shift: number): LongBits {
    return shiftRightUnsignedLongBits(value, shift);
  }

  /** Counts leading zero bits of a 64-bit value. */
  public static numberOfLeadingZeros(value: LongBits): number {
    return numberOfLeadingZerosLongBits(value);
  }

  /** Computes unsigned remainder for a 64-bit value. */
  public static remainderUnsigned(state: LongBits | number, bound: number): number {
    return unsignedRemainderLongBits(state, bound);
  }

  /** Converts a safe integer or LongBits into normalized unsigned words. */
  public static toLongBits(value: LongBits | number | null | undefined): LongBits {
    return toLongBits(value);
  }

  /** Converts 64-bit words into a JavaScript number when representable. */
  public static toNumber(value: LongBits): number {
    return longBitsToNumber(value);
  }
}

export default Mix64Util;
