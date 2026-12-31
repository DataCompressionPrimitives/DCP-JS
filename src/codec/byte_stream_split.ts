import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import {
  doubleFromRawWords,
  doubleToRawWords,
  floatFromRaw32,
  floatToRaw32
} from "./int64.js";

/** Byte Stream Split (Parquet/Arrow style) for IEEE-754 32-bit and 64-bit values. */
export class ByteStreamSplit {
  private constructor() {}

  /** Writes floats lane by lane into four byte streams. */
  public static writeFloats(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    writeUnsigned(output, values.length, 32);
    for (let lane = 0; lane < 4; lane++) {
      const shift = lane * 8;
      for (let index = 0; index < values.length; index++) {
        output.writeByte((floatToRaw32(values[index]) >>> shift) & 0xff);
      }
    }
  }

  /** Reads floats from four lane-separated byte streams. */
  public static readFloats(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    if (count < 0) {
      throw new InvalidArgumentError("Invalid byte-stream-split count.");
    }
    const rawBits: number[] = [];
    for (let index = 0; index < count; index++) rawBits.push(0);
    for (let lane = 0; lane < 4; lane++) {
      const shift = lane * 8;
      for (let index = 0; index < count; index++) {
        const byteValue = input.readByte() & 0xff;
        rawBits[index] = (rawBits[index] | (byteValue << shift)) >>> 0;
      }
    }
    const values: number[] = [];
    for (let index = 0; index < count; index++) {
      values.push(floatFromRaw32(rawBits[index]));
    }
    return values;
  }

  /** Writes doubles lane by lane into eight byte streams. */
  public static writeDoubles(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    writeUnsigned(output, values.length, 32);
    for (let lane = 0; lane < 8; lane++) {
      const shift = (lane & 3) * 8;
      for (let index = 0; index < values.length; index++) {
        const words = doubleToRawWords(values[index]);
        const word = lane < 4 ? words.lo : words.hi;
        output.writeByte((word >>> shift) & 0xff);
      }
    }
  }

  /** Reads doubles from eight lane-separated byte streams. */
  public static readDoubles(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    if (count < 0) {
      throw new InvalidArgumentError("Invalid byte-stream-split count.");
    }
    const lows: number[] = [];
    const highs: number[] = [];
    for (let index = 0; index < count; index++) {
      lows.push(0);
      highs.push(0);
    }
    for (let lane = 0; lane < 8; lane++) {
      const shift = (lane & 3) * 8;
      for (let index = 0; index < count; index++) {
        const byteValue = input.readByte() & 0xff;
        if (lane < 4) {
          lows[index] = (lows[index] | (byteValue << shift)) >>> 0;
        } else {
          highs[index] = (highs[index] | (byteValue << shift)) >>> 0;
        }
      }
    }
    const values: number[] = [];
    for (let index = 0; index < count; index++) {
      values.push(doubleFromRawWords(highs[index], lows[index]));
    }
    return values;
  }
}

export default ByteStreamSplit;
