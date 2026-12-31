import { Bit } from "../bit/bit.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import {
  doubleBitsEqual,
  doubleFromRawWords,
  doubleToRawWords,
  floatFromRaw32,
  floatToRaw32,
  integerDoubleToLongBits,
  longBitsToNumber,
  normalizeFloat,
  readLongBits,
  writeLongBits,
  writeUint32Bits,
  readUint32Bits,
  zigzagDecodeLongBits,
  zigzagEncodeLongBits
} from "./int64.js";

const MAXIMUM_DECIMAL_EXPONENT = 18;

/** Educational Adaptive Lossless floating-Point (ALP) codec. */
export class AlpCodec {
  private constructor() {}

  /** Writes doubles using an adaptive decimal exponent with raw-bit fallback. */
  public static writeDoubles(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    const exponent = AlpCodec.chooseExponentDoubles(values);
    const scale = Math.pow(10, exponent);
    writeUnsigned(output, values.length, 32);
    writeUnsigned(output, exponent, 8);
    for (let index = 0; index < values.length; index++) {
      const value = values[index];
      const fits = AlpCodec.fitsDouble(value, scale);
      output.writeBit(fits ? Bit.TRUE : Bit.FALSE);
      if (fits) {
        const rawRounded = Math.round(value * scale);
        const rounded = rawRounded === 0 ? 0 : rawRounded;
        writeLongBits(output, zigzagEncodeLongBits(integerDoubleToLongBits(rounded)));
      } else {
        writeLongBits(output, doubleToRawWords(value));
      }
    }
  }

  /** Reads doubles written by writeDoubles. */
  public static readDoubles(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    if (count < 0) throw new InvalidArgumentError("Invalid ALP count.");
    const exponent = readUnsigned(input, 8);
    if (exponent > MAXIMUM_DECIMAL_EXPONENT) {
      throw new InvalidArgumentError("ALP exponent out of range: " + exponent);
    }
    const scale = Math.pow(10, exponent);
    const values: number[] = [];
    for (let index = 0; index < count; index++) {
      if (input.readBit().value()) {
        const scaled = zigzagDecodeLongBits(readLongBits(input));
        values.push(longBitsToNumber(scaled) / scale);
      } else {
        const raw = readLongBits(input);
        values.push(doubleFromRawWords(raw.hi, raw.lo));
      }
    }
    return values;
  }

  /** Writes floats using an adaptive decimal exponent with raw-bit fallback. */
  public static writeFloats(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    const exponent = AlpCodec.chooseExponentFloats(values);
    const scale = Math.pow(10, exponent);
    writeUnsigned(output, values.length, 32);
    writeUnsigned(output, exponent, 8);
    for (let index = 0; index < values.length; index++) {
      const value = normalizeFloat(values[index]);
      const fits = AlpCodec.fitsFloat(value, scale);
      output.writeBit(fits ? Bit.TRUE : Bit.FALSE);
      if (fits) {
        const rawRounded = Math.round(value * scale);
        const rounded = rawRounded === 0 ? 0 : rawRounded;
        writeLongBits(output, zigzagEncodeLongBits(integerDoubleToLongBits(rounded)));
      } else {
        writeUint32Bits(output, floatToRaw32(value));
      }
    }
  }

  /** Reads floats written by writeFloats. */
  public static readFloats(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    if (count < 0) throw new InvalidArgumentError("Invalid ALP count.");
    const exponent = readUnsigned(input, 8);
    if (exponent > MAXIMUM_DECIMAL_EXPONENT) {
      throw new InvalidArgumentError("ALP exponent out of range: " + exponent);
    }
    const scale = Math.pow(10, exponent);
    const values: number[] = [];
    for (let index = 0; index < count; index++) {
      if (input.readBit().value()) {
        const scaled = zigzagDecodeLongBits(readLongBits(input));
        const value = longBitsToNumber(scaled) / scale;
        values.push(floatFromRaw32(floatToRaw32(value)));
      } else {
        values.push(floatFromRaw32(readUint32Bits(input)));
      }
    }
    return values;
  }

  private static chooseExponentDoubles(values: ArrayLike<number>): number {
    let bestExponent = 0;
    let bestFits = -1;
    for (let exponent = 0; exponent <= MAXIMUM_DECIMAL_EXPONENT; exponent++) {
      const scale = Math.pow(10, exponent);
      let fits = 0;
      for (let index = 0; index < values.length; index++) {
        if (AlpCodec.fitsDouble(values[index], scale)) fits++;
      }
      if (fits > bestFits) {
        bestFits = fits;
        bestExponent = exponent;
      }
    }
    return bestExponent;
  }

  private static chooseExponentFloats(values: ArrayLike<number>): number {
    const normalized: number[] = [];
    for (let index = 0; index < values.length; index++) {
      normalized.push(normalizeFloat(values[index]));
    }
    let bestExponent = 0;
    let bestFits = -1;
    for (let exponent = 0; exponent <= MAXIMUM_DECIMAL_EXPONENT; exponent++) {
      const scale = Math.pow(10, exponent);
      let fits = 0;
      for (let index = 0; index < normalized.length; index++) {
        if (AlpCodec.fitsFloat(normalized[index], scale)) fits++;
      }
      if (fits > bestFits) {
        bestFits = fits;
        bestExponent = exponent;
      }
    }
    return bestExponent;
  }

  private static fitsDouble(value: number, scale: number): boolean {
    if (!isFinite(value)) return false;
    const scaled = value * scale;
    if (!isFinite(scaled) || Math.abs(scaled) >= 9.0e18) return false;
    const rawRounded = Math.round(scaled);
    const rounded = rawRounded === 0 ? 0 : rawRounded;
    return doubleBitsEqual(rounded / scale, value);
  }

  private static fitsFloat(value: number, scale: number): boolean {
    if (!isFinite(value)) return false;
    const scaled = value * scale;
    if (!isFinite(scaled) || Math.abs(scaled) >= 9.0e18) return false;
    const rawRounded = Math.round(scaled);
    const rounded = rawRounded === 0 ? 0 : rawRounded;
    return floatToRaw32(rounded / scale) === floatToRaw32(value);
  }
}

export default AlpCodec;

