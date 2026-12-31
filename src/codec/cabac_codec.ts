import { checkedIntLength, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const CONTEXT_COUNT = 16;
const RESCALE_THRESHOLD = 32768;

class BinaryModel {
  private readonly zeroCounts: number[] = [];
  private readonly oneCounts: number[] = [];

  constructor() {
    for (let context = 0; context < CONTEXT_COUNT; context++) {
      this.zeroCounts.push(1);
      this.oneCounts.push(1);
    }
  }

  public zeroCount(context: number): number {
    return this.zeroCounts[context];
  }

  public totalCount(context: number): number {
    return this.zeroCounts[context] + this.oneCounts[context];
  }

  public update(context: number, bit: number): void {
    if (bit === 0) {
      this.zeroCounts[context]++;
    } else {
      this.oneCounts[context]++;
    }
    if (this.zeroCounts[context] + this.oneCounts[context] >= RESCALE_THRESHOLD) {
      this.zeroCounts[context] = Math.floor((this.zeroCounts[context] + 1) / 2);
      this.oneCounts[context] = Math.floor((this.oneCounts[context] + 1) / 2);
    }
  }
}

/**
 * Context-Adaptive Binary Arithmetic Coding (CABAC) style codec for byte arrays.
 *
 * Each byte is binarized as eight bits MSB-first. Every bit uses an adaptive binary context
 * indexed by its bit position within the byte and the previously coded bit.
 */
export class CabacCodec implements BitStreamCodec<number | null> {
  /** Creates a CABAC-style byte codec. */
  constructor() {}

  /** Encodes the hinted number of bytes with adaptive binary arithmetic contexts. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "CABAC");
    if (length === 0) return;
    const model = new BinaryModel();
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    for (let index = 0; index < length; index++) {
      const inputByte = input.readByte() & 0xff;
      let previousBit = 0;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        const bit = Math.floor(inputByte / Math.pow(2, bitIndex)) & 1;
        const context = (bitIndex << 1) | previousBit;
        const zeroCount = model.zeroCount(context);
        const total = model.totalCount(context);
        if (bit === 0) {
          encoder.encode(0, zeroCount, total);
        } else {
          encoder.encode(zeroCount, total, total);
        }
        model.update(context, bit);
        previousBit = bit;
      }
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from a CABAC-style stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "CABAC");
    if (length === 0) return;
    const model = new BinaryModel();
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    for (let byteIndex = 0; byteIndex < length; byteIndex++) {
      let previousBit = 0;
      let value = 0;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        const context = (bitIndex << 1) | previousBit;
        const zeroCount = model.zeroCount(context);
        const total = model.totalCount(context);
        const symbolValue = decoder.value(total);
        let bit: number;
        if (symbolValue < zeroCount) {
          bit = 0;
          decoder.update(0, zeroCount, total);
        } else {
          bit = 1;
          decoder.update(zeroCount, total, total);
        }
        model.update(context, bit);
        previousBit = bit;
        value = (value << 1) | bit;
      }
      output.writeByte(value);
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

export default CabacCodec;
