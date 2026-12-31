import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { AnsFrequencyTable } from "../entropy/ans_frequency_table.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const RANS_L = 8388608;
const TOTAL_FREQUENCY = 4096;
const MAXIMUM_LANES = 8;

/**
 * Interleaved multi-state rANS codec sharing the single-state frequency header format.
 */
export class InterleavedAnsCodec implements BitStreamCodec<number | null> {
  private readonly laneCount: number;

  /** Creates an interleaved rANS codec with two lanes by default. */
  constructor(lanes: number = 2) {
    if (lanes < 1 || lanes > MAXIMUM_LANES || Math.floor(lanes) !== lanes) {
      throw new InvalidArgumentError("ANS lanes must be in range 1-" + MAXIMUM_LANES);
    }
    this.laneCount = lanes;
  }

  /** Returns the number of interleaved rANS lanes. */
  public lanes(): number {
    return this.laneCount;
  }

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes using interleaved rANS states. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Interleaved ANS");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    const counts: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) counts.push(0);
    for (let index = 0; index < bytes.length; index++) counts[bytes[index] & 0xff]++;
    const frequencies = AnsFrequencyTable.normalize(counts, bytes.length);
    const cumulative = new Array<number>(256);
    const presentSymbols: number[] = [];
    let cumulativeSum = 0;
    for (let symbol = 0; symbol < 256; symbol++) {
      cumulative[symbol] = cumulativeSum;
      if (frequencies[symbol] > 0) presentSymbols.push(symbol);
      cumulativeSum += frequencies[symbol];
    }
    if (cumulativeSum !== TOTAL_FREQUENCY) {
      throw new InvalidStateError("ANS frequency table does not sum to total.");
    }
    output.writeByte((presentSymbols.length >>> 8) & 0xff);
    output.writeByte(presentSymbols.length & 0xff);
    for (let index = 0; index < presentSymbols.length; index++) {
      const symbol = presentSymbols[index];
      output.writeByte(symbol & 0xff);
      output.writeByte((frequencies[symbol] >>> 8) & 0xff);
      output.writeByte(frequencies[symbol] & 0xff);
    }
    const states: number[] = [];
    for (let lane = 0; lane < this.laneCount; lane++) states.push(RANS_L);
    const emitted: number[] = [];
    for (let index = bytes.length - 1; index >= 0; index--) {
      const lane = index % this.laneCount;
      const symbol = bytes[index] & 0xff;
      const frequency = frequencies[symbol];
      const cumulativeFrequency = cumulative[symbol];
      const maximumState = (RANS_L / TOTAL_FREQUENCY) * 256 * frequency;
      let state = states[lane];
      while (state >= maximumState) {
        emitted.push(state % 256);
        state = Math.floor(state / 256);
      }
      state =
        Math.floor(state / frequency) * TOTAL_FREQUENCY +
        (state % frequency) +
        cumulativeFrequency;
      states[lane] = state;
    }
    for (let lane = 0; lane < this.laneCount; lane++) {
      const state = states[lane];
      for (let shift = 24; shift >= 0; shift -= 8) {
        output.writeByte(Math.floor(state / Math.pow(2, shift)) & 0xff);
      }
    }
    for (let index = emitted.length - 1; index >= 0; index--) {
      output.writeByte(emitted[index] & 0xff);
    }
  }

  /** Decodes the hinted number of bytes from an interleaved rANS stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Interleaved ANS");
    if (length === 0) return;
    const presentCount = ((input.readByte() & 0xff) << 8) | (input.readByte() & 0xff);
    if (presentCount < 1 || presentCount > 256) {
      throw new InvalidArgumentError("Frequency symbol count out of range. Count: " + presentCount);
    }
    const frequencies: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) frequencies.push(0);
    for (let index = 0; index < presentCount; index++) {
      const symbol = input.readByte() & 0xff;
      const frequency = ((input.readByte() & 0xff) << 8) | (input.readByte() & 0xff);
      if (frequency < 1 || frequency > TOTAL_FREQUENCY) {
        throw new InvalidArgumentError(
          "Frequency out of range for symbol " + symbol + ": " + frequency
        );
      }
      frequencies[symbol] = frequency;
    }
    const cumulative: number[] = [];
    let cumulativeSum = 0;
    for (let symbol = 0; symbol < 256; symbol++) {
      cumulative.push(cumulativeSum);
      cumulativeSum += frequencies[symbol];
    }
    if (cumulativeSum !== TOTAL_FREQUENCY) {
      throw new InvalidArgumentError("Serialized frequency table is invalid.");
    }
    const states: number[] = [];
    for (let lane = 0; lane < this.laneCount; lane++) {
      let state = 0;
      for (let byteIter = 0; byteIter < 4; byteIter++) {
        state = state * 256 + (input.readByte() & 0xff);
      }
      if (state < RANS_L) {
        throw new InvalidArgumentError("ANS initial state is invalid.");
      }
      states.push(state);
    }
    for (let index = 0; index < length; index++) {
      const lane = index % this.laneCount;
      let state = states[lane];
      const slot = state % TOTAL_FREQUENCY;
      let symbol = 0;
      while (symbol < 256 && slot >= cumulative[symbol] + frequencies[symbol]) symbol++;
      if (symbol >= 256 || frequencies[symbol] === 0) {
        throw new InvalidArgumentError("ANS slot has no symbol. Slot: " + slot);
      }
      output.writeByte(symbol);
      state = frequencies[symbol] * Math.floor(state / TOTAL_FREQUENCY) + (slot - cumulative[symbol]);
      while (state < RANS_L) {
        state = state * 256 + (input.readByte() & 0xff);
      }
      states[lane] = state;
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

export default InterleavedAnsCodec;
