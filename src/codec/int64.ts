import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readUnsignedLong, writeUnsignedLong } from "../bit/bit_stream_codec_support.js";

/** Unsigned 32-bit high and low words of a 64-bit value. */
export interface LongBits {
  hi: number;
  lo: number;
}

const buffer = new ArrayBuffer(8);
const view = new DataView(buffer);

/** Returns raw IEEE-754 double bits as high and low 32-bit words. */
export function doubleToRawWords(value: number): LongBits {
  view.setFloat64(0, value);
  return { hi: view.getUint32(0) >>> 0, lo: view.getUint32(4) >>> 0 };
}

/** Creates a double from raw IEEE-754 high and low 32-bit words. */
export function doubleFromRawWords(hi: number, lo: number): number {
  view.setUint32(0, hi >>> 0);
  view.setUint32(4, lo >>> 0);
  return view.getFloat64(0);
}

/** Returns raw IEEE-754 float bits as an unsigned 32-bit integer. */
export function floatToRaw32(value: number): number {
  view.setFloat32(0, value);
  return view.getUint32(0) >>> 0;
}

/** Creates a float value from raw unsigned 32-bit IEEE-754 bits. */
export function floatFromRaw32(raw: number): number {
  view.setUint32(0, raw >>> 0);
  return view.getFloat32(0);
}

/** Rounds a number to the nearest IEEE-754 single-precision value. */
export function normalizeFloat(value: number): number {
  return floatFromRaw32(floatToRaw32(value));
}

function negateWords(hi: number, lo: number): LongBits {
  const shiftedLo = lo === 0 ? 0 : 4294967296 - lo;
  const carry = lo === 0 ? 1 : 0;
  const shiftedHi = (4294967295 - hi + carry) % 4294967296;
  return { hi: shiftedHi >>> 0, lo: shiftedLo >>> 0 };
}

/** Converts a safe integer into its 64-bit two's-complement representation. */
export function longFromSafeInteger(value: number): LongBits {
  if (Math.floor(value) !== value || !isFinite(value) || Math.abs(value) > 9007199254740991) {
    throw new InvalidArgumentError("Value must be a safe integer. Value: " + value);
  }
  if (value >= 0) {
    return {
      hi: Math.floor(value / 4294967296) >>> 0,
      lo: (value % 4294967296) >>> 0
    };
  }
  const magnitude = -value;
  const magnitudeLo = magnitude % 4294967296;
  const magnitudeHi = Math.floor(magnitude / 4294967296);
  return negateWords(magnitudeHi >>> 0, magnitudeLo >>> 0);
}

/** Converts a 64-bit two's-complement value into a JavaScript number. */
export function longBitsToNumber(bits: LongBits): number {
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  const signedHi = hi >= 2147483648 ? hi - 4294967296 : hi;
  return signedHi * 4294967296 + lo;
}

/** Converts an integer-valued double into exact 64-bit two's-complement bits. */
export function integerDoubleToLongBits(value: number): LongBits {
  if (value === 0) return { hi: 0, lo: 0 };
  const negative = value < 0;
  const magnitude = Math.abs(value);
  view.setFloat64(0, magnitude);
  const rawHi = view.getUint32(0);
  const rawLo = view.getUint32(4);
  const exponentBits = (rawHi >>> 20) & 0x7ff;
  if (exponentBits === 0) return { hi: 0, lo: 0 };
  const exponent = exponentBits - 1023;
  const fractionHigh = rawHi & 0xfffff;
  const fraction = fractionHigh * 4294967296 + rawLo;
  const significand = 4503599627370496 + fraction;
  let magnitudeHi = 0;
  let magnitudeLo = 0;
  if (exponent >= 52) {
    const shift = exponent - 52;
    const significandLo = significand % 4294967296;
    const significandHi = Math.floor(significand / 4294967296);
    const factor = Math.pow(2, shift);
    const lowProduct = significandLo * factor;
    magnitudeLo = lowProduct % 4294967296;
    const carry = Math.floor(lowProduct / 4294967296);
    magnitudeHi = (significandHi * factor + carry) % 4294967296;
  } else {
    const shift = 52 - exponent;
    const rounded = significand / Math.pow(2, shift);
    magnitudeLo = rounded % 4294967296;
    magnitudeHi = Math.floor(rounded / 4294967296);
  }
  if (!negative) {
    return { hi: magnitudeHi >>> 0, lo: magnitudeLo >>> 0 };
  }
  return negateWords(magnitudeHi >>> 0, magnitudeLo >>> 0);
}

/** Applies Java's 64-bit ZigZag encoding to a raw 64-bit value. */
export function zigzagEncodeLongBits(bits: LongBits): LongBits {
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  const shiftedLo = (lo << 1) >>> 0;
  const shiftedHi = ((hi << 1) | (lo >>> 31)) >>> 0;
  const mask = (hi & 0x80000000) !== 0 ? 0xffffffff : 0;
  return { hi: (shiftedHi ^ mask) >>> 0, lo: (shiftedLo ^ mask) >>> 0 };
}

/** Applies Java's 64-bit ZigZag decoding to a raw 64-bit value. */
export function zigzagDecodeLongBits(bits: LongBits): LongBits {
  const hi = bits.hi >>> 0;
  const lo = bits.lo >>> 0;
  const shiftedHi = hi >>> 1;
  const shiftedLo = ((lo >>> 1) | ((hi & 1) << 31)) >>> 0;
  const mask = (lo & 1) !== 0 ? 0xffffffff : 0;
  return { hi: (shiftedHi ^ mask) >>> 0, lo: (shiftedLo ^ mask) >>> 0 };
}

/** Writes raw 64 bits (high word then low word) to the output stream. */
export function writeLongBits(output: BitOutputStream, bits: LongBits): void {
  writeUnsignedLong(output, bits.hi >>> 0, 32);
  writeUnsignedLong(output, bits.lo >>> 0, 32);
}

/** Reads raw 64 bits (high word then low word) from the input stream. */
export function readLongBits(input: BitInputStream): LongBits {
  const hi = readUnsignedLong(input, 32);
  const lo = readUnsignedLong(input, 32);
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

/** Writes an unsigned 32-bit value exactly. */
export function writeUint32Bits(output: BitOutputStream, value: number): void {
  writeUnsignedLong(output, value >>> 0, 32);
}

/** Reads an unsigned 32-bit value exactly. */
export function readUint32Bits(input: BitInputStream): number {
  return readUnsignedLong(input, 32) >>> 0;
}

/** Reports whether two doubles have identical raw IEEE-754 bits. */
export function doubleBitsEqual(first: number, second: number): boolean {
  const firstBits = doubleToRawWords(first);
  const secondBits = doubleToRawWords(second);
  return firstBits.hi === secondBits.hi && firstBits.lo === secondBits.lo;
}
