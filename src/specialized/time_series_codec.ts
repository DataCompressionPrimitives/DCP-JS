import { Bit } from "../bit/bit.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { readUnsignedLong, writeUnsignedLong } from "../bit/bit_stream_codec_support.js";
import {
  doubleFromRawWords,
  doubleToRawWords,
  longBitsToNumber,
  longFromSafeInteger,
  readLongBits,
  writeLongBits,
  zigzagDecodeLongBits,
  zigzagEncodeLongBits
} from "../codec/int64.js";
import type { LongBits } from "../codec/int64.js";

function isSafeIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) &&
    Math.floor(value) === value && Math.abs(value) <= 9007199254740991;
}

function countLeadingZeros32(value: number): number {
  let current = value >>> 0;
  if (current === 0) return 32;
  let count = 0;
  if ((current & 0xffff0000) === 0) {
    count += 16;
    current = (current << 16) >>> 0;
  }
  if ((current & 0xff000000) === 0) {
    count += 8;
    current = (current << 8) >>> 0;
  }
  if ((current & 0xf0000000) === 0) {
    count += 4;
    current = (current << 4) >>> 0;
  }
  if ((current & 0xc0000000) === 0) {
    count += 2;
    current = (current << 2) >>> 0;
  }
  if ((current & 0x80000000) === 0) {
    count += 1;
  }
  return count;
}

function countTrailingZeros32(value: number): number {
  let current = value >>> 0;
  if (current === 0) return 32;
  let count = 0;
  while ((current & 1) === 0) {
    count++;
    current = current >>> 1;
  }
  return count;
}

function leadingZeros64(bits: LongBits): number {
  const hi = bits.hi >>> 0;
  if (hi !== 0) return countLeadingZeros32(hi);
  return 32 + countLeadingZeros32(bits.lo >>> 0);
}

function trailingZeros64(bits: LongBits): number {
  const lo = bits.lo >>> 0;
  if (lo !== 0) return countTrailingZeros32(lo);
  return 32 + countTrailingZeros32(bits.hi >>> 0);
}

function shiftRightUnsigned64(bits: LongBits, shift: number): LongBits {
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  if (shift <= 0) return { hi: hi, lo: lo };
  if (shift < 32) {
    return {
      hi: (hi >>> shift) >>> 0,
      lo: ((lo >>> shift) | (hi << (32 - shift))) >>> 0
    };
  }
  if (shift < 64) {
    return { hi: 0, lo: (hi >>> (shift - 32)) >>> 0 };
  }
  return { hi: 0, lo: 0 };
}

function shiftLeft64(bits: LongBits, shift: number): LongBits {
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  if (shift <= 0) return { hi: hi, lo: lo };
  if (shift < 32) {
    return {
      hi: ((hi << shift) | (lo >>> (32 - shift))) >>> 0,
      lo: (lo << shift) >>> 0
    };
  }
  if (shift < 64) {
    return { hi: (lo << (shift - 32)) >>> 0, lo: 0 };
  }
  return { hi: 0, lo: 0 };
}

function writeBits64(output: BitOutputStream, bits: LongBits, width: number): void {
  if (width <= 0) return;
  if (width <= 32) {
    const value = width === 32
      ? bits.lo >>> 0
      : ((bits.lo & (Math.pow(2, width) - 1)) >>> 0);
    writeUnsignedLong(output, value, width);
    return;
  }
  const highWidth = width - 32;
  const highValue = highWidth === 32
    ? bits.hi >>> 0
    : ((bits.hi & (Math.pow(2, highWidth) - 1)) >>> 0);
  writeUnsignedLong(output, highValue, highWidth);
  writeUnsignedLong(output, bits.lo >>> 0, 32);
}

function readBits64(input: BitInputStream, width: number): LongBits {
  if (width <= 32) {
    return { hi: 0, lo: readUnsignedLong(input, width) >>> 0 };
  }
  const highWidth = width - 32;
  const hi = readUnsignedLong(input, highWidth) >>> 0;
  const lo = readUnsignedLong(input, 32) >>> 0;
  return { hi: hi, lo: lo };
}

/** Time-series primitives: delta-of-delta timestamp transforms and Gorilla-style XOR double coding. */
export class TimeSeriesCodec {
  private constructor() {}

  /** Computes the first and second differences of a timestamp sequence. */
  public static deltaOfDelta(values: ArrayLike<number> | null | undefined): number[] {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    if (values.length === 0) return [];
    for (let index = 0; index < values.length; index++) {
      if (!isSafeIntegerValue(values[index])) {
        throw new InvalidArgumentError("Values must be safe integers. Value: " + values[index]);
      }
    }
    const result: number[] = [];
    result.push(values[0]);
    if (values.length === 1) return result;
    result.push(values[1] - values[0]);
    let previousDelta = result[1];
    for (let index = 2; index < values.length; index++) {
      const delta = values[index] - values[index - 1];
      result.push(delta - previousDelta);
      previousDelta = delta;
    }
    return result;
  }

  /** Integrates delta-of-delta values back into the original timestamp sequence. */
  public static inverseDeltaOfDelta(deltaOfDelta: ArrayLike<number> | null | undefined): number[] {
    if (deltaOfDelta === null || deltaOfDelta === undefined) {
      throw new InvalidArgumentError("Delta-of-delta values must not be null.");
    }
    if (deltaOfDelta.length === 0) return [];
    for (let index = 0; index < deltaOfDelta.length; index++) {
      if (!isSafeIntegerValue(deltaOfDelta[index])) {
        throw new InvalidArgumentError(
          "Delta-of-delta values must be safe integers. Value: " + deltaOfDelta[index]
        );
      }
    }
    const values: number[] = [];
    values.push(deltaOfDelta[0]);
    if (deltaOfDelta.length === 1) return values;
    let delta = deltaOfDelta[1];
    values.push(values[0] + delta);
    for (let index = 2; index < deltaOfDelta.length; index++) {
      delta += deltaOfDelta[index];
      values.push(values[index - 1] + delta);
    }
    return values;
  }

  /** Writes delta-of-delta timestamp values using a 32-bit count and 64-bit ZigZag fields. */
  public static writeDeltaOfDelta(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("Output must not be null.");
    }
    const encoded = TimeSeriesCodec.deltaOfDelta(values);
    new UnsignedInteger(encoded.length, 32).writeTo(output);
    for (let index = 0; index < encoded.length; index++) {
      const bits = zigzagEncodeLongBits(longFromSafeInteger(encoded[index]));
      writeLongBits(output, bits);
    }
  }

  /** Reads delta-of-delta timestamp values and reconstructs the original timestamps. */
  public static readDeltaOfDelta(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(input).value();
    if (count < 0 || count > 2147483647) {
      throw new InvalidArgumentError("Time-series count out of range: " + count);
    }
    const encoded: number[] = [];
    for (let index = 0; index < count; index++) {
      const bits = zigzagDecodeLongBits(readLongBits(input));
      encoded.push(longBitsToNumber(bits));
    }
    return TimeSeriesCodec.inverseDeltaOfDelta(encoded);
  }

  /** Writes doubles using a Gorilla-style XOR-with-previous raw bit encoding. */
  public static writeXorDoubles(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("Output must not be null.");
    }
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    new UnsignedInteger(values.length, 32).writeTo(output);
    if (values.length === 0) return;
    let previous = doubleToRawWords(values[0]);
    writeLongBits(output, previous);
    for (let index = 1; index < values.length; index++) {
      const bits = doubleToRawWords(values[index]);
      const xor: LongBits = {
        hi: (bits.hi ^ previous.hi) >>> 0,
        lo: (bits.lo ^ previous.lo) >>> 0
      };
      if (xor.hi === 0 && xor.lo === 0) {
        output.writeBit(Bit.FALSE);
      } else {
        output.writeBit(Bit.TRUE);
        const leading = leadingZeros64(xor);
        const trailing = trailingZeros64(xor);
        const meaningful = 64 - leading - trailing;
        new UnsignedInteger(leading, 6).writeTo(output);
        new UnsignedInteger(meaningful - 1, 6).writeTo(output);
        const shifted = shiftRightUnsigned64(xor, trailing);
        writeBits64(output, shifted, meaningful);
      }
      previous = bits;
    }
  }

  /** Reads doubles encoded with the Gorilla-style XOR-with-previous format. */
  public static readXorDoubles(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(input).value();
    if (count < 0 || count > 2147483647) {
      throw new InvalidArgumentError("Time-series count out of range: " + count);
    }
    const values: number[] = [];
    if (count === 0) return values;
    let previous = readLongBits(input);
    values.push(doubleFromRawWords(previous.hi, previous.lo));
    for (let index = 1; index < count; index++) {
      let bits: LongBits;
      if (!input.readBit().value()) {
        bits = previous;
      } else {
        const leading = new UnsignedInteger(6).readFrom(input).value();
        const meaningful = new UnsignedInteger(6).readFrom(input).value() + 1;
        const trailing = 64 - leading - meaningful;
        if (trailing < 0 || meaningful < 1 || meaningful > 64) {
          throw new InvalidArgumentError("Invalid XOR double window.");
        }
        const payload = readBits64(input, meaningful);
        const xor = shiftLeft64(payload, trailing);
        bits = {
          hi: (previous.hi ^ xor.hi) >>> 0,
          lo: (previous.lo ^ xor.lo) >>> 0
        };
      }
      values.push(doubleFromRawWords(bits.hi, bits.lo));
      previous = bits;
    }
    return values;
  }
}

export default TimeSeriesCodec;
