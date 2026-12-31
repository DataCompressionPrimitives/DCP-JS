import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { readSigned, writeSigned } from "../bit/bit_stream_codec_support.js";
import { normalizeFloat } from "../codec/int64.js";
import { javaRound } from "../util/numeric.js";

export { normalizeFloat, javaRound };

/** Returns true for finite JavaScript numbers, excluding NaN and infinities. */
export function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && isFinite(value) && !isNaN(value);
}

/** Returns true when value is an integer (not NaN or infinite). */
export function isIntegralNumber(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

/** Validates that a required object argument is present. */
export function requireValue<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) {
    throw new InvalidArgumentError(message);
  }
  return value;
}

/** Validates an input stream argument. */
export function requireInput(input: BitInputStream | null | undefined): BitInputStream {
  if (input === null || input === undefined) {
    throw new InvalidArgumentError("BitInputStream must not be null.");
  }
  return input;
}

/** Validates an output stream argument. */
export function requireOutput(output: BitOutputStream | null | undefined): BitOutputStream {
  if (output === null || output === undefined) {
    throw new InvalidArgumentError("BitOutputStream must not be null.");
  }
  return output;
}

/** Writes a signed 32-bit integer with Java Integer sign-magnitude bit layout. */
export function writeInt32(output: BitOutputStream, value: number): void {
  writeSigned(output, value, 32);
}

/** Reads a signed 32-bit integer with Java Integer sign-magnitude bit layout. */
export function readInt32(input: BitInputStream): number {
  return readSigned(input, 32);
}

/** Counts leading zero bits of an unsigned 32-bit integer. */
export function countLeadingZeros32(value: number): number {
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

/** Copies a numeric array with Java Arrays.copyOf semantics, zero-padding or truncating. */
export function copyOfNumbers(source: ArrayLike<number>, length: number): number[] {
  const result: number[] = [];
  for (let index = 0; index < length; index++) {
    result.push(index < source.length ? source[index] : 0);
  }
  return result;
}

/** Copies a numeric array into a fresh plain array. */
export function copyNumbers(source: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let index = 0; index < source.length; index++) {
    result.push(source[index]);
  }
  return result;
}

/** Casts a value to Java single precision (IEEE-754 float). */
export function toFloat(value: number): number {
  return normalizeFloat(value);
}

/** Copies a numeric array and rounds each element to single precision. */
export function copyFloats(source: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let index = 0; index < source.length; index++) {
    result.push(normalizeFloat(source[index]));
  }
  return result;
}

/** Rounds a double like Java Math.round for finite values. */
export function roundLikeJava(value: number): number {
  return javaRound(value);
}
