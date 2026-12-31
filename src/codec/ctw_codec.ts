import { checkedIntLength, readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const PROBABILITY_SCALE = 65536.0;
const BINARY_TOTAL = 65536;

class CtwNode {
  public zeroCount = 0;
  public oneCount = 0;
  public logKt = 0.0;
  public logPw = 0.0;
  public childZero: CtwNode | null = null;
  public childOne: CtwNode | null = null;
}

const mathWithLog1p = Math as { log1p?: (value: number) => number };

function log1p(x: number): number {
  if (mathWithLog1p.log1p !== undefined) return mathWithLog1p.log1p(x);
  if (x === 0) return 0;
  const u = 1 + x;
  if (u === 1) return x;
  return (Math.log(u) * x) / (u - 1);
}

function logAddExp(first: number, second: number): number {
  if (first === -Infinity) return second;
  if (second === -Infinity) return first;
  const maximum = Math.max(first, second);
  return maximum + log1p(Math.exp(-Math.abs(first - second)));
}

function scaledZeroProbability(beforeLogPw: number, zeroLogPw: number): number {
  let probabilityZero = Math.exp(zeroLogPw - beforeLogPw);
  if (isNaN(probabilityZero) || probabilityZero <= 0.0) {
    probabilityZero = 1.0 / PROBABILITY_SCALE;
  } else if (probabilityZero >= 1.0) {
    probabilityZero = 1.0 - 1.0 / PROBABILITY_SCALE;
  }
  let scaled = Math.round(probabilityZero * PROBABILITY_SCALE);
  if (scaled < 1) scaled = 1;
  if (scaled >= BINARY_TOTAL) scaled = BINARY_TOTAL - 1;
  return scaled;
}

class CtwModel {
  private readonly depth: number;
  public readonly root = new CtwNode();
  private readonly path: CtwNode[] = [];
  private readonly savedZero: number[] = [];
  private readonly savedOne: number[] = [];
  private readonly savedLogKt: number[] = [];
  private readonly savedLogPw: number[] = [];

  constructor(depth: number) {
    this.depth = depth;
    for (let index = 0; index <= depth; index++) {
      this.path.push(new CtwNode());
      this.savedZero.push(0);
      this.savedOne.push(0);
      this.savedLogKt.push(0.0);
      this.savedLogPw.push(0.0);
    }
  }

  public preparePath(history: number): void {
    this.path[0] = this.root;
    let node = this.root;
    for (let depthIndex = 1; depthIndex <= this.depth; depthIndex++) {
      const branch = Math.floor(history / Math.pow(2, depthIndex - 1)) & 1;
      let child = branch === 0 ? node.childZero : node.childOne;
      if (child === null) {
        child = new CtwNode();
        if (branch === 0) {
          node.childZero = child;
        } else {
          node.childOne = child;
        }
      }
      this.path[depthIndex] = child;
      node = child;
    }
  }

  public candidateLogPw(bit: number): number {
    this.savePath();
    this.applyUpdate(bit);
    const result = this.root.logPw;
    this.restorePath();
    return result;
  }

  public commit(bit: number): void {
    this.applyUpdate(bit);
  }

  private savePath(): void {
    for (let depthIndex = 0; depthIndex <= this.depth; depthIndex++) {
      const node = this.path[depthIndex];
      this.savedZero[depthIndex] = node.zeroCount;
      this.savedOne[depthIndex] = node.oneCount;
      this.savedLogKt[depthIndex] = node.logKt;
      this.savedLogPw[depthIndex] = node.logPw;
    }
  }

  private restorePath(): void {
    for (let depthIndex = 0; depthIndex <= this.depth; depthIndex++) {
      const node = this.path[depthIndex];
      node.zeroCount = this.savedZero[depthIndex];
      node.oneCount = this.savedOne[depthIndex];
      node.logKt = this.savedLogKt[depthIndex];
      node.logPw = this.savedLogPw[depthIndex];
    }
  }

  private applyUpdate(bit: number): void {
    for (let depthIndex = 0; depthIndex <= this.depth; depthIndex++) {
      const node = this.path[depthIndex];
      const total = node.zeroCount + node.oneCount;
      const oldCount = bit === 0 ? node.zeroCount : node.oneCount;
      node.logKt += Math.log(oldCount + 0.5) - Math.log(total + 1.0);
      if (bit === 0) {
        node.zeroCount++;
      } else {
        node.oneCount++;
      }
    }
    for (let depthIndex = this.depth; depthIndex >= 0; depthIndex--) {
      const node = this.path[depthIndex];
      if (depthIndex === this.depth) {
        node.logPw = node.logKt;
      } else {
        const childZeroLogPw = node.childZero === null ? 0.0 : node.childZero.logPw;
        const childOneLogPw = node.childOne === null ? 0.0 : node.childOne.logPw;
        node.logPw = logAddExp(
          Math.log(0.5) + node.logKt,
          Math.log(0.5) + childZeroLogPw + childOneLogPw
        );
      }
    }
  }
}

/**
 * Context Tree Weighting (CTW) style codec for byte arrays.
 *
 * Bits are coded MSB-first using an adaptive binary context tree of depth 1-12. Each node mixes a
 * Krichevsky-Trofimov estimator with the weighted probability of its two children.
 */
export class CtwCodec implements BitStreamCodec<number | null> {
  private readonly treeDepth: number;

  /** Creates a CTW codec with the given context tree depth (default 8). */
  constructor(depth: number = 8) {
    if (depth < 1 || depth > 12 || Math.floor(depth) !== depth) {
      throw new InvalidArgumentError("CTW depth must be in range 1-12. Depth: " + depth);
    }
    this.treeDepth = depth;
  }

  /** Returns the configured context tree depth. */
  public depth(): number {
    return this.treeDepth;
  }

  /** Encodes the hinted number of bytes with CTW bit probabilities. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "CTW");
    if (length === 0) return;
    writeUnsigned(output, this.treeDepth, 8);
    const model = new CtwModel(this.treeDepth);
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    const historyMask = Math.pow(2, this.treeDepth) - 1;
    let history = 0;
    for (let index = 0; index < length; index++) {
      const inputByte = input.readByte() & 0xff;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        const bit = Math.floor(inputByte / Math.pow(2, bitIndex)) & 1;
        model.preparePath(history);
        const before = model.root.logPw;
        const zeroAfter = model.candidateLogPw(0);
        model.candidateLogPw(1);
        const zeroWeight = scaledZeroProbability(before, zeroAfter);
        if (bit === 0) {
          encoder.encode(0, zeroWeight, BINARY_TOTAL);
        } else {
          encoder.encode(zeroWeight, BINARY_TOTAL, BINARY_TOTAL);
        }
        model.commit(bit);
        history = ((history * 2) + bit) % (historyMask + 1);
      }
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from a CTW stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "CTW");
    if (length === 0) return;
    const streamDepth = readUnsigned(input, 8);
    if (streamDepth < 1 || streamDepth > 12) {
      throw new InvalidArgumentError("CTW depth out of range. Depth: " + streamDepth);
    }
    const model = new CtwModel(streamDepth);
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    const historyMask = Math.pow(2, streamDepth) - 1;
    let history = 0;
    for (let byteIndex = 0; byteIndex < length; byteIndex++) {
      let value = 0;
      for (let bitIndex = 7; bitIndex >= 0; bitIndex--) {
        model.preparePath(history);
        const before = model.root.logPw;
        const zeroAfter = model.candidateLogPw(0);
        model.candidateLogPw(1);
        const zeroWeight = scaledZeroProbability(before, zeroAfter);
        const symbolValue = decoder.value(BINARY_TOTAL);
        let bit: number;
        if (symbolValue < zeroWeight) {
          bit = 0;
          decoder.update(0, zeroWeight, BINARY_TOTAL);
        } else {
          bit = 1;
          decoder.update(zeroWeight, BINARY_TOTAL, BINARY_TOTAL);
        }
        model.commit(bit);
        history = ((history * 2) + bit) % (historyMask + 1);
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

export default CtwCodec;
