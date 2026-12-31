import { InvalidArgumentError } from "../errors.js";
import { floatFromRaw32, floatToRaw32 } from "../codec/int64.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { isIntegerNumber } from "./graphics_support.js";

/** Shared big-endian stream helpers for packed graphics transforms. */
export class GraphicsTransformStreamSupport {
  private constructor() {}

  /** Validates transform streams and returns the non-negative count hint. */
  public static checkedCount(
    hint: number | null | undefined,
    output: BitOutputStream | null | undefined,
    input: BitInputStream | null | undefined
  ): number {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    if (
      hint === null ||
      hint === undefined ||
      !isIntegerNumber(hint) ||
      hint < 0
    ) {
      throw new InvalidArgumentError("Transform count hint must be non-negative.");
    }
    return hint;
  }

  /** Reads a big-endian 32-bit integer from the stream. */
  public static readInt(input: BitInputStream): number {
    let value = 0;
    for (let index = 0; index < 4; index++) {
      value = (value << 8) | (input.readByte() & 0xff);
    }
    return value | 0;
  }

  /** Writes a big-endian 32-bit integer to the stream. */
  public static writeInt(output: BitOutputStream, value: number): void {
    for (let index = 0; index < 4; index++) {
      output.writeByte((value >>> (8 * (3 - index))) & 0xff);
    }
  }

  /** Reads a big-endian 32-bit IEEE-754 float from the stream. */
  public static readFloat(input: BitInputStream): number {
    return floatFromRaw32(GraphicsTransformStreamSupport.readInt(input));
  }

  /** Writes a big-endian 32-bit IEEE-754 float to the stream. */
  public static writeFloat(output: BitOutputStream, value: number): void {
    GraphicsTransformStreamSupport.writeInt(output, floatToRaw32(value));
  }
}
