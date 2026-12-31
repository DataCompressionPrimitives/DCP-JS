import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { EntropyUtil } from "../entropy/entropy_util.js";
import { UnsignedInteger } from "./unsigned_integer.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Block Taboo coded unsigned integer.
 *
 * The taboo pattern is an n-bit chunk that terminates a code and never appears as a digit.
 * Digits are encoded in base 2^n - 1, skipping the taboo chunk value.
 */
export class TabooInteger implements BitStreamSerializable<TabooInteger> {
  private readonly integralValue: number;
  private readonly tabooPattern: UnsignedInteger;

  /**
   * Creates a taboo-coded integer.
   * @param integralValue non-negative value
   * @param patternOrBase taboo pattern UnsignedInteger, or base value (default 2)
   */
  constructor(integralValue: number, patternOrBase?: UnsignedInteger | number) {
    requireNonNegativeSafeInteger(integralValue);
    let pattern: UnsignedInteger;
    if (patternOrBase === undefined) {
      pattern = new UnsignedInteger(2, EntropyUtil.findSizeOfBitsToHold(2));
    } else if (patternOrBase === null) {
      throw new InvalidArgumentError("Taboo pattern must not be null.");
    } else if (patternOrBase instanceof UnsignedInteger) {
      pattern = patternOrBase;
    } else if (typeof patternOrBase === "number") {
      pattern = new UnsignedInteger(
          patternOrBase, EntropyUtil.findSizeOfBitsToHold(patternOrBase));
    } else {
      throw new InvalidArgumentError("Taboo pattern must be an UnsignedInteger or number.");
    }
    if (pattern.getSizeInBits() < 1) {
      throw new InvalidArgumentError(
          "Taboo pattern must have at least one bit. Size: " + pattern.getSizeInBits());
    }
    this.integralValue = integralValue;
    this.tabooPattern = pattern;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the taboo pattern. */
  public getTabooPattern(): UnsignedInteger {
    return this.tabooPattern;
  }

  private baseValue(): number {
    return Math.pow(2, this.tabooPattern.getSizeInBits()) - 1;
  }

  private numberOfDigits(): number {
    if (this.integralValue === 0) {
      return 0;
    }
    const base = this.baseValue();
    let baseVal = 1;
    let nextPow = base;
    let digits = 1;
    while (true) {
      if (nextPow > MAX_SAFE_INTEGER_VALUE - baseVal) break;
      if (this.integralValue < baseVal + nextPow) break;
      baseVal += nextPow;
      digits++;
      if (nextPow > Math.floor(MAX_SAFE_INTEGER_VALUE / base)) break;
      nextPow *= base;
    }
    return digits;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    const n = this.tabooPattern.getSizeInBits();
    if (this.integralValue === 0) {
      return n;
    }
    if (n === 1) {
      if (this.integralValue >= MAX_SAFE_INTEGER_VALUE) {
        throw new InvalidArgumentError("Size exceeds safe integer range.");
      }
      return this.integralValue + 1;
    }
    const digits = this.numberOfDigits();
    if (digits + 1 > Math.floor(MAX_SAFE_INTEGER_VALUE / n)) {
      throw new InvalidArgumentError("Size exceeds safe integer range.");
    }
    return (digits + 1) * n;
  }

  /** Reads a taboo-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): TabooInteger {
    const n = this.tabooPattern.getSizeInBits();
    const taboo = this.tabooPattern.value();
    if (n === 1) {
      let count = 0;
      while (bitInputStream.readBit().intValue() !== taboo) {
        count++;
        if (count > MAX_SAFE_INTEGER_VALUE) {
          throw new InvalidArgumentError("Value too large to decode.");
        }
      }
      return new TabooInteger(count, this.tabooPattern);
    }

    const base = this.baseValue();
    let value = 0;
    let baseVal = 0;
    let power = 1;
    while (true) {
      const chunk = readUnsignedBits(bitInputStream, n);
      if (chunk === taboo) {
        break;
      }
      const digit = chunk > taboo ? chunk - 1 : chunk;
      if (value > Math.floor((MAX_SAFE_INTEGER_VALUE - digit) / base)) {
        throw new InvalidArgumentError("Value too large to decode.");
      }
      value = value * base + digit;
      if (baseVal > MAX_SAFE_INTEGER_VALUE - power) {
        throw new InvalidArgumentError("Value too large to decode.");
      }
      baseVal += power;
      if (power > Math.floor(MAX_SAFE_INTEGER_VALUE / base)) {
        power = MAX_SAFE_INTEGER_VALUE;
      } else {
        power *= base;
      }
    }
    if (value > MAX_SAFE_INTEGER_VALUE - baseVal) {
      throw new InvalidArgumentError("Value too large to decode.");
    }
    return new TabooInteger(value + baseVal, this.tabooPattern);
  }

  /** Writes the taboo code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const n = this.tabooPattern.getSizeInBits();
    const taboo = this.tabooPattern.value();
    if (n === 1) {
      const forbiddenBit = taboo === 1;
      for (let count = 0; count < this.integralValue; count++) {
        bitOutputStream.writeBit(Bit.valueOf(!forbiddenBit));
      }
      bitOutputStream.writeBit(Bit.valueOf(forbiddenBit));
      return;
    }
    if (this.integralValue === 0) {
      this.tabooPattern.writeTo(bitOutputStream);
      return;
    }

    const base = this.baseValue();
    const digits = this.numberOfDigits();
    let baseVal = 1;
    let nextPow = base;
    for (let digitIter = 1; digitIter < digits; digitIter++) {
      baseVal += nextPow;
      if (digitIter + 1 < digits) {
        nextPow *= base;
      }
    }

    let remaining = this.integralValue - baseVal;
    const digitValues: number[] = [];
    for (let digitIter = 0; digitIter < digits; digitIter++) {
      const remainder = remaining % base;
      digitValues.push(remainder);
      remaining = (remaining - remainder) / base;
    }
    for (let digitIter = digits - 1; digitIter >= 0; digitIter--) {
      let code = digitValues[digitIter];
      if (code >= taboo) {
        code++;
      }
      writeUnsignedBits(bitOutputStream, code, n);
    }
    this.tabooPattern.writeTo(bitOutputStream);
  }

  /** Compares this value with another TabooInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof TabooInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
