import { InvalidArgumentError } from "../errors.js";
import {
  longBitsToNumber,
  longFromSafeInteger
} from "../codec/int64.js";

interface LongBits {
  hi: number;
  lo: number;
}

const LIMB = 65536;

function multiply64(first: LongBits, second: LongBits): LongBits {
  const a: number[] = [
    first.lo & 0xffff,
    (first.lo >>> 16) & 0xffff,
    first.hi & 0xffff,
    (first.hi >>> 16) & 0xffff
  ];
  const b: number[] = [
    second.lo & 0xffff,
    (second.lo >>> 16) & 0xffff,
    second.hi & 0xffff,
    (second.hi >>> 16) & 0xffff
  ];
  const result: number[] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    let carry = 0;
    for (let j = 0; j + i < 4; j++) {
      const k = i + j;
      const value = result[k] + a[i] * b[j] + carry;
      result[k] = value % LIMB;
      carry = Math.floor(value / LIMB);
    }
  }
  const lo = result[0] + result[1] * LIMB;
  const hi = result[2] + result[3] * LIMB;
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

function add64(first: LongBits, second: LongBits): LongBits {
  const loSum = first.lo + second.lo;
  const lo = loSum >>> 0;
  const carry = loSum >= 4294967296 ? 1 : 0;
  const hi = (first.hi + second.hi + carry) >>> 0;
  return { hi: hi, lo: lo };
}

function subtract64(first: LongBits, second: LongBits): LongBits {
  const lo = (first.lo - second.lo) >>> 0;
  const borrow = first.lo < second.lo ? 1 : 0;
  const hi = (first.hi - second.hi - borrow) >>> 0;
  return { hi: hi, lo: lo };
}

function fromByte(value: number): LongBits {
  return { hi: 0, lo: value & 0xff };
}

/** Polynomial rolling hash over fixed-size byte windows. */
export class RollingHash {
  private readonly windowSizeValue: number;
  private readonly base: LongBits;
  private readonly basePower: LongBits;
  private hash: LongBits = { hi: 0, lo: 0 };

  /** Creates a rolling hash over windows of the given positive length and base > 1. */
  constructor(windowSize: number, base: number) {
    if (windowSize < 1 || Math.floor(windowSize) !== windowSize) {
      throw new InvalidArgumentError("Window size must be positive: " + windowSize);
    }
    if (typeof base !== "number" || !isFinite(base) || Math.floor(base) !== base ||
        base <= 1 || !isFinite(base)) {
      throw new InvalidArgumentError("Hash base must be greater than one: " + base);
    }
    this.windowSizeValue = windowSize;
    this.base = longFromSafeInteger(base);
    let power: LongBits = { hi: 0, lo: 1 };
    for (let index = 0; index < windowSize - 1; index++) {
      power = multiply64(power, this.base);
    }
    this.basePower = power;
  }

  /** Returns the configured rolling window size. */
  public windowSize(): number {
    return this.windowSizeValue;
  }

  /** Returns the signed 64-bit hash value approximated as a JavaScript number. */
  public value(): number {
    return longBitsToNumber(this.hash);
  }

  /** Returns the exact unsigned low 32 bits of the hash for boundary masking. */
  public lowBits(): number {
    return this.hash.lo >>> 0;
  }

  /** Resets the rolling hash state to zero. */
  public reset(): void {
    this.hash = { hi: 0, lo: 0 };
  }

  /** Appends one byte to the rolling hash and returns the current value. */
  public append(value: number): number {
    this.hash = add64(multiply64(this.hash, this.base), fromByte(value));
    return this.value();
  }

  /** Slides the window by removing one outgoing byte and adding one incoming byte. */
  public slide(outgoing: number, incoming: number): number {
    const outgoingProduct = multiply64(fromByte(outgoing), this.basePower);
    const subtracted = subtract64(this.hash, outgoingProduct);
    this.hash = add64(multiply64(subtracted, this.base), fromByte(incoming));
    return this.value();
  }
}

export default RollingHash;
