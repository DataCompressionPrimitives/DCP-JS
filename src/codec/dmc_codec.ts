import { checkedIntLength, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const CLONE_THRESHOLD = 512;
const MAXIMUM_STATES = 65536;

class DmcState {
  public zeroCount = 1;
  public oneCount = 1;
  public nextZero = 0;
  public nextOne = 0;
}

class DmcModel {
  private readonly states: DmcState[] = [];
  private currentState = 0;
  private totalStates = 1;

  constructor() {
    this.states.push(new DmcState());
  }

  public current(): DmcState {
    return this.states[this.currentState];
  }

  public afterBit(bit: number): void {
    const state = this.states[this.currentState];
    if (bit === 0) {
      state.zeroCount++;
    } else {
      state.oneCount++;
    }
    const previousState = this.currentState;
    const nextStateIndex = bit === 0 ? state.nextZero : state.nextOne;
    this.currentState = nextStateIndex;
    const nextState = this.states[this.currentState];
    if (nextState.zeroCount + nextState.oneCount >= CLONE_THRESHOLD) {
      if (this.totalStates < MAXIMUM_STATES) {
        const clone = new DmcState();
        clone.zeroCount = Math.max(1, Math.floor(nextState.zeroCount / 2));
        clone.oneCount = Math.max(1, Math.floor(nextState.oneCount / 2));
        clone.nextZero = nextState.nextZero;
        clone.nextOne = nextState.nextOne;
        nextState.zeroCount = Math.max(1, nextState.zeroCount - clone.zeroCount);
        nextState.oneCount = Math.max(1, nextState.oneCount - clone.oneCount);
        this.states.push(clone);
        const cloneIndex = this.states.length - 1;
        this.totalStates++;
        if (bit === 0) {
          this.states[previousState].nextZero = cloneIndex;
        } else {
          this.states[previousState].nextOne = cloneIndex;
        }
        this.currentState = cloneIndex;
      } else {
        nextState.zeroCount = Math.floor((nextState.zeroCount + 1) / 2);
        nextState.oneCount = Math.floor((nextState.oneCount + 1) / 2);
      }
    }
  }
}

/**
 * Dynamic Markov Compression (DMC) codec for byte arrays.
 *
 * An adaptive finite-state bit model is cloned when a state becomes sufficiently frequent, and
 * bits are arithmetic coded using the state's zero/one counts.
 */
export class DmcCodec implements BitStreamCodec<number | null> {
  /** Creates a DMC byte codec. */
  constructor() {}

  /** Encodes the hinted number of bytes with dynamic Markov bit prediction. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "DMC");
    if (length === 0) return;
    const model = new DmcModel();
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    for (let index = 0; index < length; index++) {
      const inputByte = input.readByte() & 0xff;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        const bit = Math.floor(inputByte / Math.pow(2, bitIndex)) & 1;
        const state = model.current();
        const zeroCount = state.zeroCount;
        const total = state.zeroCount + state.oneCount;
        if (bit === 0) {
          encoder.encode(0, zeroCount, total);
        } else {
          encoder.encode(zeroCount, total, total);
        }
        model.afterBit(bit);
      }
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from a DMC stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "DMC");
    if (length === 0) return;
    const model = new DmcModel();
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    for (let byteIndex = 0; byteIndex < length; byteIndex++) {
      let value = 0;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        const state = model.current();
        const zeroCount = state.zeroCount;
        const total = state.zeroCount + state.oneCount;
        const symbolValue = decoder.value(total);
        let bit: number;
        if (symbolValue < zeroCount) {
          bit = 0;
          decoder.update(0, zeroCount, total);
        } else {
          bit = 1;
          decoder.update(zeroCount, total, total);
        }
        model.afterBit(bit);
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

export default DmcCodec;
