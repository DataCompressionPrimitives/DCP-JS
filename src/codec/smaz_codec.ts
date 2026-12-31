import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes, writeBytes } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { normalizeBytes, requireNonNegativeIntegerHint, utf8Encode } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const LITERAL_ESCAPE = 254;
const MAXIMUM_LITERAL_RUN = 255;

function buildDictionary(): Uint8Array[] {
  const entries = [
    "the ",
    "and ",
    "ing",
    "ion",
    "tion",
    " that",
    " of",
    " to",
    " in",
    " a",
    " is",
    " for",
    " on",
    " with",
    " as",
    " by",
    " at",
    "this",
    "be",
    "or",
    "an",
    "er",
    "in",
    "re",
    "on",
    "at",
    "en",
    "nd",
    "ti",
    "es",
    "te",
    "al",
    "ar",
    "st",
    "it",
    "le",
    "is",
    "ou",
    "it",
    "he",
    "se",
    "ha",
    "as",
    "to",
    "of",
    "th",
    "e ",
    "s ",
    "d ",
    "n ",
    "r ",
    "t ",
    "y ",
    "data",
    "compress",
    "primitive",
    "string",
    "code",
    "common",
    "shared",
    "header"
  ];
  const result: Uint8Array[] = [];
  for (let index = 0; index < entries.length; index++) {
    result.push(utf8Encode(entries[index]));
  }
  return result;
}

const DICTIONARY: Uint8Array[] = buildDictionary();

function matches(input: Uint8Array, position: number, entry: Uint8Array): boolean {
  if (position + entry.length > input.length) return false;
  for (let index = 0; index < entry.length; index++) {
    if (input[position + index] !== entry[index]) return false;
  }
  return true;
}

function encodeRecords(bitOutputStream: BitOutputStream, input: Uint8Array): void {
  let position = 0;
  while (position < input.length) {
    let bestCode = -1;
    let bestLength = 0;
    for (let code = 0; code < DICTIONARY.length; code++) {
      const entry = DICTIONARY[code];
      if (entry.length > bestLength && matches(input, position, entry)) {
        bestCode = code;
        bestLength = entry.length;
      }
    }
    if (bestCode >= 0) {
      new UnsignedInteger(bestCode, 8).writeTo(bitOutputStream);
      position += bestLength;
    } else {
      const runStart = position;
      let runLength = 0;
      while (position < input.length && runLength < MAXIMUM_LITERAL_RUN) {
        let dictionaryHit = false;
        for (let entryIter = 0; entryIter < DICTIONARY.length; entryIter++) {
          if (matches(input, position, DICTIONARY[entryIter])) {
            dictionaryHit = true;
            break;
          }
        }
        if (dictionaryHit) break;
        position++;
        runLength++;
      }
      if (runLength === 0) {
        runLength = 1;
        position++;
      }
      new UnsignedInteger(LITERAL_ESCAPE, 8).writeTo(bitOutputStream);
      new UnsignedInteger(runLength, 8).writeTo(bitOutputStream);
      bitOutputStream.writeBytes(input, runStart, runLength);
    }
  }
}

/**
 * Smaz-style dictionary codec for short text strings.
 *
 * Uses a small built-in dictionary of common byte substrings (codes below 254). Code 254 is
 * followed by a one-byte literal run length and the raw literal bytes.
 */
export class SmazCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes using dictionary entries and literal runs. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Smaz");
    encodeRecords(output, readBytes(input, length));
  }

  /** Decodes dictionary codes and literal runs into the hinted byte count. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Smaz");
    let produced = 0;
    while (produced < length) {
      const code = new UnsignedInteger(8).readFrom(input).value();
      if (code < DICTIONARY.length) {
        const entry = DICTIONARY[code];
        if (produced + entry.length > length) {
          throw new InvalidArgumentError("Smaz dictionary entry exceeds hinted output.");
        }
        output.writeBytes(entry, 0, entry.length);
        produced += entry.length;
      } else if (code === LITERAL_ESCAPE) {
        const literalLength = new UnsignedInteger(8).readFrom(input).value();
        if (produced + literalLength > length) {
          throw new InvalidArgumentError("Smaz literal exceeds hinted output.");
        }
        const literal = readBytes(input, literalLength);
        writeBytes(output, literal);
        produced += literalLength;
      } else {
        throw new InvalidArgumentError("Unknown Smaz code: " + code);
      }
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

export default SmazCodec;
