import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";

/** Maximum safe integer value (2^53 - 1). */
export const MAX_SAFE_INTEGER_VALUE = 9007199254740991;

/** 2^53, used only as an exact intermediate value for shifted codes. */
export const MAX_SAFE_PLUS_ONE = 9007199254740992;

/** Half of MAX_SAFE_PLUS_ONE (2^52), used for exact overflow checks. */
const HALF_MAX_SAFE_PLUS_ONE = 4503599627370496;

/** Reports whether a number is a finite safe integer. */
export function isSafeIntegerValue(value: number): boolean {
  if (typeof value !== "number" || value !== value) return false;
  if (value === Infinity || value === -Infinity) return false;
  if (Math.floor(value) !== value) return false;
  return value >= -MAX_SAFE_INTEGER_VALUE && value <= MAX_SAFE_INTEGER_VALUE;
}

/**
 * Validates that a value is a non-negative safe integer.
 * Messages follow the Java primitives closely.
 */
export function requireNonNegativeSafeInteger(value: number): void {
  if (typeof value !== "number" || value !== value || value === Infinity || value === -Infinity
      || Math.floor(value) !== value) {
    throw new InvalidArgumentError("Value must be an integer. Value: " + value);
  }
  if (value < 0) {
    throw new InvalidArgumentError("Unsigned numbers cannot be negative. Value: " + value);
  }
  if (value > MAX_SAFE_INTEGER_VALUE) {
    throw new InvalidArgumentError(
        "Value exceeds maximum safe integer " + MAX_SAFE_INTEGER_VALUE + ". Value: " + value);
  }
}

/** Returns the number of bits needed to represent a positive integer. */
export function bitLengthPositive(value: number): number {
  let remaining = value;
  let bitCount = 0;
  while (remaining >= 1) {
    remaining = Math.floor(remaining / 2);
    bitCount++;
  }
  return bitCount;
}

/** Exact integer division and remainder for safe non-negative integers. */
export function divModSafe(value: number, divisor: number): number[] {
  if (divisor <= 0) {
    throw new InvalidArgumentError("Divisor must be >= 1. Divisor: " + divisor);
  }
  const remainder = value % divisor;
  const quotient = (value - remainder) / divisor;
  return [quotient, remainder];
}

/** Adds two non-negative safe integers and rejects results beyond the safe range. */
export function checkedAddSafe(left: number, right: number, message?: string): number {
  if (left > MAX_SAFE_INTEGER_VALUE - right) {
    throw new InvalidArgumentError(
        message === undefined ? "Decoded value out of range." : message);
  }
  return left + right;
}

/**
 * Reads a fixed-width unsigned field into a number, rejecting values above the safe range.
 * The optional flag permits the exact intermediate value 2^53 (used by shifted codes).
 */
export function readUnsignedBits(
    bitInputStream: BitInputStream, sizeInBits: number, allowTwoTo53?: boolean): number {
  if (bitInputStream === null || bitInputStream === undefined) {
    throw new InvalidArgumentError("BitInputStream is null.");
  }
  if (typeof sizeInBits !== "number" || sizeInBits !== sizeInBits
      || Math.floor(sizeInBits) !== sizeInBits || sizeInBits < 0) {
    throw new InvalidArgumentError("Size cannot be negative. Size: " + sizeInBits);
  }
  let value = 0;
  for (let bitIter = 0; bitIter < sizeInBits; bitIter++) {
    const bitValue = bitInputStream.readBit().intValue();
    if (value > HALF_MAX_SAFE_PLUS_ONE) {
      throw new InvalidArgumentError("Decoded value exceeds safe integer range.");
    }
    if (value === HALF_MAX_SAFE_PLUS_ONE) {
      if (bitValue !== 0) {
        throw new InvalidArgumentError("Decoded value exceeds safe integer range.");
      }
      value = MAX_SAFE_PLUS_ONE;
    } else {
      value = value * 2 + bitValue;
    }
  }
  if (value > MAX_SAFE_INTEGER_VALUE
      && !(allowTwoTo53 === true && value === MAX_SAFE_PLUS_ONE)) {
    throw new InvalidArgumentError("Decoded value exceeds safe integer range. Value: " + value);
  }
  return value;
}

/**
 * Writes the low `sizeInBits` bits of a non-negative safe integer, matching BitUtil's
 * fixed-width unsigned field semantics (leading zeros are written for wider fields).
 */
export function writeUnsignedBits(
    bitOutputStream: BitOutputStream, value: number, sizeInBits: number): void {
  if (bitOutputStream === null || bitOutputStream === undefined) {
    throw new InvalidArgumentError("BitOutputStream is null.");
  }
  if (typeof sizeInBits !== "number" || sizeInBits !== sizeInBits
      || Math.floor(sizeInBits) !== sizeInBits || sizeInBits < 0) {
    throw new InvalidArgumentError("Size cannot be negative. Size: " + sizeInBits);
  }
  if (typeof value !== "number" || value !== value || value === Infinity || value === -Infinity
      || Math.floor(value) !== value) {
    throw new InvalidArgumentError("Value must be an integer. Value: " + value);
  }
  if (value < 0) {
    throw new InvalidArgumentError("Unsigned numbers cannot be negative. Value: " + value);
  }
  if (value > MAX_SAFE_INTEGER_VALUE && value !== MAX_SAFE_PLUS_ONE) {
    throw new InvalidArgumentError("Value exceeds safe integer range. Value: " + value);
  }
  for (let bitIter = sizeInBits - 1; bitIter >= 0; bitIter--) {
    const bitWeight = Math.pow(2, bitIter);
    const bitValue = bitWeight === Infinity ? 0 : Math.floor(value / bitWeight) % 2;
    bitOutputStream.writeBit(bitValue === 1 ? Bit.TRUE : Bit.FALSE);
  }
}

/** Writes `sizeInBits` one-bits to the output stream. */
export function writeAllOnesBits(bitOutputStream: BitOutputStream, sizeInBits: number): void {
  for (let bitIter = 0; bitIter < sizeInBits; bitIter++) {
    bitOutputStream.writeBit(Bit.TRUE);
  }
}

/** Returns the bit length of divisor - 1, i.e. ceil(log2(divisor)). */
export function ceilLog2(divisor: number): number {
  if (typeof divisor !== "number" || divisor !== divisor || Math.floor(divisor) !== divisor
      || divisor < 1) {
    throw new InvalidArgumentError("Divisor must be >= 1. Divisor: " + divisor);
  }
  if (divisor === 1) return 0;
  return bitLengthPositive(divisor - 1);
}

/** Returns 2^bitCount - divisor (0 for non-positive bit counts). */
export function threshold(bitCount: number, divisor: number): number {
  if (bitCount <= 0) return 0;
  return Math.pow(2, bitCount) - divisor;
}

/** Writes a truncated binary remainder in [0, divisor) to the output stream. */
export function writeTruncatedBinary(
    bitOutputStream: BitOutputStream, remainder: number, divisor: number): void {
  const bitCount = ceilLog2(divisor);
  if (bitCount === 0) return;
  const limit = threshold(bitCount, divisor);
  if (remainder < limit) {
    writeUnsignedBits(bitOutputStream, remainder, bitCount - 1);
  } else {
    writeUnsignedBits(bitOutputStream, remainder + limit, bitCount);
  }
}

/** Reads a truncated binary remainder in [0, divisor) from the input stream. */
export function readTruncatedBinary(bitInputStream: BitInputStream, divisor: number): number {
  const bitCount = ceilLog2(divisor);
  if (bitCount === 0) return 0;
  const limit = threshold(bitCount, divisor);
  if (limit === 0) {
    return readUnsignedBits(bitInputStream, bitCount);
  }
  const firstBits = readUnsignedBits(bitInputStream, bitCount - 1);
  if (firstBits < limit) {
    return firstBits;
  }
  const extraBit = bitInputStream.readBit().intValue();
  return firstBits * 2 + extraBit - limit;
}

/** Returns the number of bits a truncated binary remainder occupies. */
export function truncatedBinarySizeInBits(remainder: number, divisor: number): number {
  const bitCount = ceilLog2(divisor);
  if (bitCount === 0) return 0;
  const limit = threshold(bitCount, divisor);
  return remainder < limit ? bitCount - 1 : bitCount;
}

/** Writes an Elias Gamma code for a non-negative safe integer. */
export function writeGammaCode(bitOutputStream: BitOutputStream, value: number): void {
  requireNonNegativeSafeInteger(value);
  const shiftedValue = value + 1;
  const bitLength = bitLengthPositive(shiftedValue);
  const leadingZeroBits = bitLength - 1;
  for (let bitIter = 0; bitIter < leadingZeroBits; bitIter++) {
    bitOutputStream.writeBit(Bit.FALSE);
  }
  writeUnsignedBits(bitOutputStream, shiftedValue, bitLength);
}

/** Writes gamma(quotient) followed by the low `parameter` bits of value. */
export function writeGammaWithRawRemainder(
    bitOutputStream: BitOutputStream, value: number, parameter: number): void {
  requireNonNegativeSafeInteger(value);
  if (typeof parameter !== "number" || parameter !== parameter
      || Math.floor(parameter) !== parameter || parameter < 0 || parameter > 63) {
    throw new InvalidArgumentError(
        "Gamma parameter must be in range 0-63. Parameter: " + parameter);
  }
  const quotient = parameter >= 53 ? 0 : Math.floor(value / Math.pow(2, parameter));
  writeGammaCode(bitOutputStream, quotient);
  if (parameter > 0) {
    writeUnsignedBits(bitOutputStream, value, parameter);
  }
}

/** Computes quotient * divisor + remainder with safe-integer range checks. */
export function checkedCombine(quotient: number, divisor: number, remainder: number): number {
  requireNonNegativeSafeInteger(quotient);
  requireNonNegativeSafeInteger(divisor);
  requireNonNegativeSafeInteger(remainder);
  if (divisor < 1) {
    throw new InvalidArgumentError("Divisor must be >= 1. Divisor: " + divisor);
  }
  if (quotient > Math.floor(MAX_SAFE_INTEGER_VALUE / divisor)) {
    throw new InvalidArgumentError("Decoded value out of range.");
  }
  const product = quotient * divisor;
  if (product > MAX_SAFE_INTEGER_VALUE - remainder) {
    throw new InvalidArgumentError("Decoded value out of range.");
  }
  return product + remainder;
}

/** Shared Golomb coding helper functions matching the Java utility. */
export class GolombUtil {
  private constructor() {}

  /** Returns ceil(log2(divisor)). */
  public static ceilLog2(divisor: number): number {
    return ceilLog2(divisor);
  }

  /** Returns 2^bitCount - divisor. */
  public static threshold(bitCount: number, divisor: number): number {
    return threshold(bitCount, divisor);
  }

  /** Writes a truncated binary remainder. */
  public static writeTruncatedBinary(
      bitOutputStream: BitOutputStream, remainder: number, divisor: number): void {
    writeTruncatedBinary(bitOutputStream, remainder, divisor);
  }

  /** Reads a truncated binary remainder. */
  public static readTruncatedBinary(bitInputStream: BitInputStream, divisor: number): number {
    return readTruncatedBinary(bitInputStream, divisor);
  }

  /** Returns the truncated binary size in bits. */
  public static truncatedBinarySizeInBits(remainder: number, divisor: number): number {
    return truncatedBinarySizeInBits(remainder, divisor);
  }

  /** Writes gamma(quotient) followed by raw remainder bits. */
  public static writeGammaWithRawRemainder(
      bitOutputStream: BitOutputStream, value: number, parameter: number): void {
    writeGammaWithRawRemainder(bitOutputStream, value, parameter);
  }

  /** Combines quotient, divisor and remainder with range checks. */
  public static checkedCombine(quotient: number, divisor: number, remainder: number): number {
    return checkedCombine(quotient, divisor, remainder);
  }
}

export default GolombUtil;
