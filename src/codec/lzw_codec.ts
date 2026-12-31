import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { Trie } from "./trie.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const CODE_BITS = 12;
const CLEAR_CODE = 256;
const END_CODE = 257;
const FIRST_CODE = 258;
const MAXIMUM_CODE = 1 << CODE_BITS;

/** Lempel-Ziv-Welch (LZW) codec for byte streams using a trie dictionary. */
export class LzwCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes bytes into fixed 12-bit LZW codes. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "LZW");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    const dictionary = new Trie<number>();
    LzwCodec.initializeDictionary(dictionary);
    let nextCode = FIRST_CODE;
    let currentCode = -1;
    let phraseLength = 0;
    const phrase: number[] = [];
    for (let index = 0; index < length; index++) phrase.push(0);
    for (let byteIter = 0; byteIter < bytes.length; byteIter++) {
      const nextByte = bytes[byteIter] & 0xff;
      phrase[phraseLength] = nextByte;
      const found = dictionary.codeFor(phrase, phraseLength + 1);
      if (found >= 0) {
        phraseLength++;
        currentCode = found;
        continue;
      }
      LzwCodec.writeCode(output, currentCode);
      if (nextCode < MAXIMUM_CODE) {
        dictionary.insert(phrase, phraseLength + 1, nextCode);
        nextCode++;
      } else {
        LzwCodec.writeCode(output, CLEAR_CODE);
        dictionary.clear();
        LzwCodec.initializeDictionary(dictionary);
        nextCode = FIRST_CODE;
      }
      phrase[0] = nextByte;
      phraseLength = 1;
      currentCode = nextByte;
    }
    if (phraseLength > 0) {
      LzwCodec.writeCode(output, currentCode);
    }
    LzwCodec.writeCode(output, END_CODE);
  }

  /** Decodes fixed 12-bit LZW codes into the hinted number of bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "LZW");
    if (length === 0) return;
    let dictionary = LzwCodec.initializeDecodeDictionary();
    let nextCode = FIRST_CODE;
    let previousCode = -1;
    let produced = 0;
    for (;;) {
      const code = LzwCodec.readCode(input);
      if (code === CLEAR_CODE) {
        dictionary = LzwCodec.initializeDecodeDictionary();
        nextCode = FIRST_CODE;
        previousCode = -1;
        continue;
      }
      if (code === END_CODE) break;
      if (code < 0 || code > nextCode) {
        throw new InvalidArgumentError("Invalid LZW code: " + code);
      }
      let entry: Uint8Array;
      const existing = code < dictionary.length ? dictionary[code] : null;
      if (existing !== null && existing !== undefined) {
        entry = existing;
      } else if (code === nextCode && previousCode >= 0) {
        const previous = dictionary[previousCode];
        if (previous === null || previous === undefined) {
          throw new InvalidArgumentError("Invalid LZW dictionary code: " + code);
        }
        entry = new Uint8Array(previous.length + 1);
        entry.set(previous, 0);
        entry[previous.length] = previous[0];
      } else {
        throw new InvalidArgumentError("Invalid LZW dictionary code: " + code);
      }
      if (produced + entry.length > length) {
        throw new InvalidArgumentError("LZW output exceeds hinted length.");
      }
      output.writeBytes(entry, 0, entry.length);
      produced += entry.length;
      if (previousCode >= 0 && nextCode < MAXIMUM_CODE) {
        const previous = dictionary[previousCode];
        if (previous === null || previous === undefined) {
          throw new InvalidArgumentError("Invalid LZW dictionary code: " + code);
        }
        const added = new Uint8Array(previous.length + 1);
        added.set(previous, 0);
        added[previous.length] = entry[0];
        dictionary[nextCode] = added;
        if (dictionary.length <= nextCode) dictionary.length = nextCode + 1;
        nextCode++;
      }
      previousCode = code;
    }
    if (produced !== length) {
      throw new InvalidArgumentError(
        "LZW length mismatch. Hint: " + length + " Actual: " + produced);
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

  private static initializeDictionary(dictionary: Trie<number>): void {
    for (let value = 0; value < 256; value++) {
      dictionary.insert([value], 1, value);
    }
  }

  private static initializeDecodeDictionary(): Array<Uint8Array | null> {
    const dictionary: Array<Uint8Array | null> = [];
    for (let value = 0; value < 256; value++) dictionary.push(new Uint8Array([value]));
    dictionary.push(null);
    dictionary.push(null);
    return dictionary;
  }

  private static writeCode(output: BitOutputStream, code: number): void {
    new UnsignedInteger(code, CODE_BITS).writeTo(output);
  }

  private static readCode(input: BitInputStream): number {
    return new UnsignedInteger(CODE_BITS).readFrom(input).value();
  }
}

export default LzwCodec;
