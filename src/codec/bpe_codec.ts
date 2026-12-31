import { BITS_IN_A_BYTE, BITS_IN_A_SHORT, SYMBOL_COUNT } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import {
  checkedIntLength,
  readBytes,
  readUnsigned,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const BASE_TOKEN_COUNT = SYMBOL_COUNT;
const SMALL_TOKEN_BITS = BITS_IN_A_BYTE;
const LARGE_TOKEN_BITS = BITS_IN_A_SHORT;
const SMALL_TOKEN_CAPACITY = 1 << SMALL_TOKEN_BITS;
const LARGE_TOKEN_CAPACITY = 1 << LARGE_TOKEN_BITS;
const TUNED_MAXIMUM_MERGES = 256;
const MAXIMUM_MERGES = Math.min(TUNED_MAXIMUM_MERGES, LARGE_TOKEN_CAPACITY - BASE_TOKEN_COUNT);
const MAXIMUM_EXPANSION_BYTES = 4 * 1024 * 1024;
const PAIR_BASE = 65536;

/** Byte-level Byte Pair Encoding (BPE) codec for byte arrays. */
export class BpeCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes bytes by iteratively merging the most frequent adjacent token pairs. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "BPE");
    if (length === 0) {
      writeUnsigned(output, 0, 32);
      return;
    }
    const bytes = readBytes(input, length);
    let sequence: number[] = [];
    for (let index = 0; index < bytes.length; index++) sequence.push(bytes[index] & 0xff);
    const merges: number[][] = [];
    while (merges.length < MAXIMUM_MERGES) {
      const pairCounts: { [key: string]: number } = Object.create(null) as { [key: string]: number };
      let bestPairKey = -1;
      let bestCount = 0;
      for (let index = 0; index + 1 < sequence.length; index++) {
        const pairKey = sequence[index] * PAIR_BASE + sequence[index + 1];
        const keyText = String(pairKey);
        const count = (pairCounts[keyText] || 0) + 1;
        pairCounts[keyText] = count;
        if (count > bestCount || (count === bestCount && (bestPairKey === -1 || pairKey < bestPairKey))) {
          bestCount = count;
          bestPairKey = pairKey;
        }
      }
      if (bestCount < 2) break;
      const left = Math.floor(bestPairKey / PAIR_BASE);
      const right = bestPairKey % PAIR_BASE;
      const newToken = BASE_TOKEN_COUNT + merges.length;
      merges.push([left, right]);
      const nextSequence: number[] = [];
      for (let index = 0; index < sequence.length;) {
        if (index + 1 < sequence.length && sequence[index] === left && sequence[index + 1] === right) {
          nextSequence.push(newToken);
          index += 2;
        } else {
          nextSequence.push(sequence[index]);
          index++;
        }
      }
      sequence = nextSequence;
    }
    writeUnsigned(output, sequence.length, 32);
    const tokenBits = BASE_TOKEN_COUNT + merges.length > SMALL_TOKEN_CAPACITY
      ? LARGE_TOKEN_BITS
      : SMALL_TOKEN_BITS;
    writeUnsigned(output, tokenBits, BITS_IN_A_BYTE);
    writeUnsigned(output, merges.length, BITS_IN_A_SHORT);
    for (let index = 0; index < merges.length; index++) {
      writeUnsigned(output, merges[index][0], BITS_IN_A_SHORT);
      writeUnsigned(output, merges[index][1], BITS_IN_A_SHORT);
    }
    for (let index = 0; index < sequence.length; index++) {
      writeUnsigned(output, sequence[index], tokenBits);
    }
  }

  /** Decodes a BPE header, merge table and token stream back into bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, _hint: number | null): void {
    const tokenCount = readUnsigned(input, 32);
    if (tokenCount < 0 || tokenCount > 2147483647) {
      throw new InvalidArgumentError("Encoded token count out of range. Count: " + tokenCount);
    }
    if (tokenCount === 0) return;
    const tokenBits = readUnsigned(input, BITS_IN_A_BYTE);
    if (tokenBits !== SMALL_TOKEN_BITS && tokenBits !== LARGE_TOKEN_BITS) {
      throw new InvalidArgumentError("Unsupported token width: " + tokenBits);
    }
    const mergeCount = readUnsigned(input, BITS_IN_A_SHORT);
    const merges: number[][] = [];
    for (let mergeIter = 0; mergeIter < mergeCount; mergeIter++) {
      const left = readUnsigned(input, BITS_IN_A_SHORT);
      const right = readUnsigned(input, BITS_IN_A_SHORT);
      merges.push([left, right]);
    }
    const totalTokens = BASE_TOKEN_COUNT + mergeCount;
    const expansions: Array<Uint8Array | null> = [];
    for (let index = 0; index < totalTokens; index++) expansions.push(null);
    for (let symbol = 0; symbol < BASE_TOKEN_COUNT; symbol++) {
      expansions[symbol] = new Uint8Array([symbol]);
    }
    for (let mergeIter = 0; mergeIter < mergeCount; mergeIter++) {
      const leftToken = merges[mergeIter][0];
      const rightToken = merges[mergeIter][1];
      const newToken = BASE_TOKEN_COUNT + mergeIter;
      if (leftToken < 0 || leftToken >= newToken || rightToken < 0 || rightToken >= newToken) {
        throw new InvalidArgumentError("BPE merge references invalid token.");
      }
      const left = expansions[leftToken];
      const right = expansions[rightToken];
      if (left === null || right === null) {
        throw new InvalidArgumentError("BPE merge references invalid token.");
      }
      const combined = new Uint8Array(left.length + right.length);
      combined.set(left, 0);
      combined.set(right, left.length);
      expansions[newToken] = combined;
      if (combined.length > MAXIMUM_EXPANSION_BYTES) {
        throw new InvalidArgumentError("BPE expansion too large.");
      }
    }
    let expandedSize = 0;
    for (let tokenIter = 0; tokenIter < tokenCount; tokenIter++) {
      const token = readUnsigned(input, tokenBits);
      if (token < 0 || token >= totalTokens) {
        throw new InvalidArgumentError("Token out of range. Token: " + token);
      }
      const expansion = expansions[token];
      if (expansion === null || expansion === undefined) {
        throw new InvalidArgumentError("Token has no BPE expansion.");
      }
      expandedSize += expansion.length;
      if (expandedSize > 2147483647 - 8) {
        throw new InvalidArgumentError("BPE decoded output too large.");
      }
      output.writeBytes(expansion, 0, expansion.length);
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

  /** Decodes a self-describing BPE stream. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(
      new ByteArrayBitInputStream(bytes),
      output,
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }
}

export default BpeCodec;
