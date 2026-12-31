import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";

const LIMB_BASE = 65536;
const LIMB_BITS = 16;

function valueToLimbs(value: number): number[] {
  const limbs: number[] = [];
  let current = value;
  while (current > 0) {
    const quotient = Math.floor(current / LIMB_BASE);
    limbs.push(current - quotient * LIMB_BASE);
    current = quotient;
  }
  return limbs;
}

function multiplyToLimbs(a: number, b: number): number[] {
  if (a === 0 || b === 0) return [];
  const left = valueToLimbs(a);
  const right = valueToLimbs(b);
  const product: number[] = [];
  for (let index = 0; index < left.length + right.length; index++) product.push(0);
  for (let i = 0; i < left.length; i++) {
    for (let j = 0; j < right.length; j++) {
      product[i + j] += left[i] * right[j];
    }
  }
  for (let k = 0; k < product.length; k++) {
    const carry = Math.floor(product[k] / LIMB_BASE);
    product[k] = product[k] - carry * LIMB_BASE;
    if (carry > 0) {
      if (k + 1 < product.length) product[k + 1] += carry;
      else product.push(carry);
    }
  }
  while (product.length > 0 && product[product.length - 1] === 0) product.pop();
  return product;
}

function subtractOneFromLimbs(limbs: number[]): void {
  let index = 0;
  while (index < limbs.length && limbs[index] === 0) {
    limbs[index] = LIMB_BASE - 1;
    index++;
  }
  if (index < limbs.length) limbs[index]--;
  while (limbs.length > 0 && limbs[limbs.length - 1] === 0) limbs.pop();
}

function divideLimbsBy(product: number[], divisor: number): number {
  if (product.length === 0) return 0;
  const divisorLimbs = valueToLimbs(divisor);
  const limbCount = Math.max(divisorLimbs.length + 1, 4);
  const divisorFixed: number[] = [];
  const remainder: number[] = [];
  for (let index = 0; index < limbCount; index++) {
    divisorFixed.push(index < divisorLimbs.length ? divisorLimbs[index] : 0);
    remainder.push(0);
  }
  let quotient = 0;
  for (let limbIndex = product.length - 1; limbIndex >= 0; limbIndex--) {
    for (let bitIndex = LIMB_BITS - 1; bitIndex >= 0; bitIndex--) {
      const bitValue = Math.floor(product[limbIndex] / Math.pow(2, bitIndex)) % 2;
      let carry = bitValue;
      for (let index = 0; index < limbCount; index++) {
        const doubled = remainder[index] * 2 + carry;
        const nextCarry = Math.floor(doubled / LIMB_BASE);
        remainder[index] = doubled - nextCarry * LIMB_BASE;
        carry = nextCarry;
      }
      let comparison = 0;
      for (let index = limbCount - 1; index >= 0; index--) {
        if (remainder[index] !== divisorFixed[index]) {
          comparison = remainder[index] > divisorFixed[index] ? 1 : -1;
          break;
        }
      }
      let quotientBit = 0;
      if (comparison >= 0) {
        let borrow = 0;
        for (let index = 0; index < limbCount; index++) {
          let difference = remainder[index] - divisorFixed[index] - borrow;
          if (difference < 0) {
            difference += LIMB_BASE;
            borrow = 1;
          } else {
            borrow = 0;
          }
          remainder[index] = difference;
        }
        quotientBit = 1;
      }
      quotient = quotient * 2 + quotientBit;
    }
  }
  return quotient;
}

function multiplyDivideFloor(a: number, b: number, divisor: number): number {
  if (a === 0 || b === 0) return 0;
  return divideLimbsBy(multiplyToLimbs(a, b), divisor);
}

function validateNonNegativeInteger(value: number, label: string): void {
  if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value
      || value < 0 || value > 9007199254740991) {
    throw new InvalidArgumentError(label + " must be a non-negative safe integer. Value: " + value);
  }
}

function validateInterval(symbolLow: number, symbolHigh: number, total: number): void {
  validateNonNegativeInteger(symbolLow, "Symbol low");
  validateNonNegativeInteger(symbolHigh, "Symbol high");
  validateNonNegativeInteger(total, "Total");
  if (total <= 0 || symbolLow >= symbolHigh || symbolHigh > total) {
    throw new InvalidArgumentError("Invalid arithmetic coding interval.");
  }
}

function validateTotal(total: number): void {
  validateNonNegativeInteger(total, "Total");
  if (total <= 0) {
    throw new InvalidArgumentError("Total must be positive. Total: " + total);
  }
}

/** Shared 32-bit arithmetic coding engine for multi-symbol and binary codecs. */
export class ArithmeticCodingEngine {
  /** Bit mask for the 32-bit coding state. */
  public static readonly MASK = 4294967295;
  /** Half of the 32-bit coding range. */
  public static readonly HALF = 2147483648;
  /** Quarter of the 32-bit coding range. */
  public static readonly QUARTER = 1073741824;
  /** Three quarters of the 32-bit coding range. */
  public static readonly THREE_QUARTERS = 3221225472;

  private constructor() {}
}

export namespace ArithmeticCodingEngine {
  /** Streaming arithmetic encoder writing bits to a BitOutputStream. */
  export class Encoder {
    private readonly bitOutputStream: BitOutputStream;
    private low = 0;
    private high = ArithmeticCodingEngine.MASK;
    private pendingBits = 0;

    /** Creates an encoder writing to the given bit output stream. */
    constructor(bitOutputStream: BitOutputStream) {
      if (bitOutputStream === null || bitOutputStream === undefined) {
        throw new InvalidArgumentError("BitOutputStream must not be null.");
      }
      this.bitOutputStream = bitOutputStream;
    }

    /** Encodes a symbol interval [symbolLow, symbolHigh) out of total. */
    encode(symbolLow: number, symbolHigh: number, total: number): void {
      validateInterval(symbolLow, symbolHigh, total);
      const range = this.high - this.low + 1;
      const newLow = this.low + multiplyDivideFloor(range, symbolLow, total);
      const newHigh = this.low + multiplyDivideFloor(range, symbolHigh, total) - 1;
      this.low = newLow;
      this.high = newHigh;
      while (true) {
        if (this.high < ArithmeticCodingEngine.HALF) {
          this.outputBit(false);
          this.outputPendingBits(true);
        } else if (this.low >= ArithmeticCodingEngine.HALF) {
          this.outputBit(true);
          this.outputPendingBits(false);
          this.low -= ArithmeticCodingEngine.HALF;
          this.high -= ArithmeticCodingEngine.HALF;
        } else if (this.low >= ArithmeticCodingEngine.QUARTER && this.high < ArithmeticCodingEngine.THREE_QUARTERS) {
          this.pendingBits++;
          this.low -= ArithmeticCodingEngine.QUARTER;
          this.high -= ArithmeticCodingEngine.QUARTER;
        } else {
          break;
        }
        this.low = (this.low * 2) % 4294967296;
        this.high = (this.high * 2 + 1) % 4294967296;
      }
    }

    /** Flushes the final pending bits to the output stream. */
    finish(): void {
      this.pendingBits++;
      if (this.low < ArithmeticCodingEngine.QUARTER) {
        this.outputBit(false);
        this.outputPendingBits(true);
      } else {
        this.outputBit(true);
        this.outputPendingBits(false);
      }
    }

    private outputPendingBits(bitValue: boolean): void {
      for (let pending = 0; pending < this.pendingBits; pending++) {
        this.outputBit(bitValue);
      }
      this.pendingBits = 0;
    }

    private outputBit(bitValue: boolean): void {
      this.bitOutputStream.writeBit(bitValue ? Bit.TRUE : Bit.FALSE);
    }
  }

  /** Streaming arithmetic decoder reading bits from a BitInputStream. */
  export class Decoder {
    private readonly bitInputStream: BitInputStream;
    private low = 0;
    private high = ArithmeticCodingEngine.MASK;
    private code = 0;

    /** Creates a decoder reading from the given bit input stream. */
    constructor(bitInputStream: BitInputStream) {
      if (bitInputStream === null || bitInputStream === undefined) {
        throw new InvalidArgumentError("BitInputStream must not be null.");
      }
      this.bitInputStream = bitInputStream;
      for (let bitIter = 0; bitIter < 32; bitIter++) {
        this.code = (this.code * 2 + bitInputStream.readBit().intValue()) % 4294967296;
      }
    }

    /** Returns the decoded cumulative value in [0, total). */
    value(total: number): number {
      validateTotal(total);
      const range = this.high - this.low + 1;
      const scaledValue = this.code - this.low + 1;
      if (scaledValue <= 0) {
        throw new InvalidArgumentError("Arithmetic coding state is out of range.");
      }
      const productLimbs = multiplyToLimbs(scaledValue, total);
      subtractOneFromLimbs(productLimbs);
      return divideLimbsBy(productLimbs, range);
    }

    /** Updates the decoder state with the decoded symbol interval [symbolLow, symbolHigh). */
    update(symbolLow: number, symbolHigh: number, total: number): void {
      validateInterval(symbolLow, symbolHigh, total);
      const range = this.high - this.low + 1;
      const newLow = this.low + multiplyDivideFloor(range, symbolLow, total);
      const newHigh = this.low + multiplyDivideFloor(range, symbolHigh, total) - 1;
      this.low = newLow;
      this.high = newHigh;
      while (true) {
        if (this.high < ArithmeticCodingEngine.HALF) {
          // No offset adjustment needed.
        } else if (this.low >= ArithmeticCodingEngine.HALF) {
          this.low -= ArithmeticCodingEngine.HALF;
          this.high -= ArithmeticCodingEngine.HALF;
          this.code -= ArithmeticCodingEngine.HALF;
        } else if (this.low >= ArithmeticCodingEngine.QUARTER && this.high < ArithmeticCodingEngine.THREE_QUARTERS) {
          this.low -= ArithmeticCodingEngine.QUARTER;
          this.high -= ArithmeticCodingEngine.QUARTER;
          this.code -= ArithmeticCodingEngine.QUARTER;
        } else {
          break;
        }
        this.low = (this.low * 2) % 4294967296;
        this.high = (this.high * 2 + 1) % 4294967296;
        this.code = (this.code * 2 + this.bitInputStream.readBit().intValue()) % 4294967296;
      }
    }
  }
}

export default ArithmeticCodingEngine;

