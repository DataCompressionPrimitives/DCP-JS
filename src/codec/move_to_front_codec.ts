import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Move-to-front transform and inverse for byte arrays. */
export class MoveToFrontCodec implements BitStreamCodec<number | null> {
  /** Encodes bytes as current move-to-front table positions. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "MTF");
    const list = MoveToFrontCodec.initialList();
    for (let index = 0; index < length; index++) {
      const symbol = new UnsignedInteger(8).readFrom(input).value();
      const position = MoveToFrontCodec.findPosition(list, symbol);
      new UnsignedInteger(position, 8).writeTo(output);
      MoveToFrontCodec.moveToFront(list, position);
    }
  }

  /** Decodes move-to-front positions back into bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "MTF");
    const list = MoveToFrontCodec.initialList();
    for (let index = 0; index < length; index++) {
      const position = new UnsignedInteger(8).readFrom(input).value();
      const symbol = list[position];
      new UnsignedInteger(symbol, 8).writeTo(output);
      MoveToFrontCodec.moveToFront(list, position);
    }
  }

  /** Encodes bytes, defaulting the length hint to the input length. */
  public encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const resolvedHint = hint === undefined || hint === null ? bytes.length : hint;
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), resolvedHint);
    return output.toBytes();
  }

  /** Decodes bytes of the hinted original length. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint === undefined ? null : hint);
    return output.toBytes();
  }

  private static initialList(): number[] {
    const list: number[] = [];
    for (let index = 0; index < 256; index++) list.push(index);
    return list;
  }

  private static findPosition(list: number[], symbol: number): number {
    for (let index = 0; index < list.length; index++) {
      if (list[index] === symbol) return index;
    }
    throw new InvalidArgumentError("Symbol not found in table. Symbol: " + symbol);
  }

  private static moveToFront(list: number[], position: number): void {
    const symbol = list[position];
    for (let index = position; index > 0; index--) {
      list[index] = list[index - 1];
    }
    list[0] = symbol;
  }
}

export default MoveToFrontCodec;
