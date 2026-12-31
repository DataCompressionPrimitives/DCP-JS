import { checkedIntLength } from "../bit/bit_stream_codec_support.js";
import { Bit } from "../bit/bit.js";
import { InvalidArgumentError } from "../errors.js";
import { UnaryInteger } from "../primitives/unary_integer.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const CONTEXT_ORDER = 4;
const CONTEXT_MODULUS = 4294967296;

function contextKey(history: number, historyLength: number): string {
  const boundedLength = Math.min(CONTEXT_ORDER, historyLength);
  return boundedLength + ":" + history;
}

/**
 * Associative context coder (ACB style) for byte arrays.
 *
 * The previous four bytes form a context. Each context stores a move-to-front list of following
 * symbols; a hit codes the list index with unary code and a miss codes an escape bit plus the byte.
 */
export class AcbCodec implements BitStreamCodec<number | null> {
  /** Creates an associative context codec. */
  constructor() {}

  /** Encodes the hinted number of bytes with order-4 move-to-front prediction contexts. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "ACB");
    if (length === 0) return;
    const contexts: { [key: string]: number[] } = Object.create(null);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      const key = contextKey(history, historyLength);
      let predictions = contexts[key];
      let position = -1;
      if (predictions !== undefined) {
        position = predictions.indexOf(symbol);
      }
      if (position >= 0) {
        output.writeBit(Bit.TRUE);
        new UnaryInteger(position).writeTo(output);
        predictions.splice(position, 1);
        predictions.unshift(symbol);
      } else {
        output.writeBit(Bit.FALSE);
        new UnsignedInteger(symbol, 8).writeTo(output);
        if (predictions === undefined) {
          predictions = [];
          contexts[key] = predictions;
        }
        if (predictions.indexOf(symbol) < 0) {
          predictions.unshift(symbol);
        }
      }
      history = ((history * 256) + symbol) % CONTEXT_MODULUS;
      historyLength++;
    }
  }

  /** Decodes the hinted number of bytes from an associative context bitstream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "ACB");
    if (length === 0) return;
    const contexts: { [key: string]: number[] } = Object.create(null);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      const key = contextKey(history, historyLength);
      let predictions = contexts[key];
      let symbol: number;
      if (input.readBit().value()) {
        if (predictions === undefined || predictions.length === 0) {
          throw new InvalidArgumentError("ACB hit in empty prediction list.");
        }
        const position = new UnaryInteger().readFrom(input).value();
        if (position < 0 || position >= predictions.length) {
          throw new InvalidArgumentError("ACB index out of range. Index: " + position);
        }
        symbol = predictions.splice(position, 1)[0];
        predictions.unshift(symbol);
      } else {
        symbol = new UnsignedInteger(8).readFrom(input).value();
        if (predictions === undefined) {
          predictions = [];
          contexts[key] = predictions;
        }
        if (predictions.indexOf(symbol) < 0) {
          predictions.unshift(symbol);
        }
      }
      output.writeByte(symbol);
      history = ((history * 256) + symbol) % CONTEXT_MODULUS;
      historyLength++;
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
}

export default AcbCodec;
