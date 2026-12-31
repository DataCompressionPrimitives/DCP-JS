import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAXIMUM_SYMBOL_LENGTH = 4;
const MAXIMUM_DICTIONARY_SIZE = 255;
const ESCAPE_CODE = 255;

interface SymbolEntry {
  length: number;
  value: number;
}

function symbolKeyAt(input: ArrayLike<number>, position: number, length: number): number {
  let value = 0;
  for (let index = 0; index < length; index++) {
    value = value * 256 + (input[position + index] & 0xff);
  }
  return length * 4294967296 + value;
}

function decodeKey(key: number): SymbolEntry {
  const length = Math.floor(key / 4294967296);
  const value = key % 4294967296;
  return { length, value };
}

function symbolForKey(key: number): Uint8Array {
  const entry = decodeKey(key);
  const symbol = new Uint8Array(entry.length);
  for (let index = 0; index < entry.length; index++) {
    symbol[index] = Math.floor(entry.value / Math.pow(256, entry.length - 1 - index)) % 256;
  }
  return symbol;
}

/** Small educational FSST-style static symbol-table codec for byte columns. */
export class FsstCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Trains a symbol table and substitutes longest matching symbols. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const inputLength = checkedIntLength(hint, "FSST");
    if (inputLength === 0) return;
    const bytes = readBytes(input, inputLength);
    const dictionary = FsstCodec.train(bytes);
    const codeBySymbol: { [key: string]: number } = Object.create(null) as { [key: string]: number };
    output.writeByte(dictionary.length);
    for (let code = 0; code < dictionary.length; code++) {
      const symbol = dictionary[code];
      codeBySymbol[String(symbolKeyAt(symbol, 0, symbol.length))] = code;
      output.writeByte(symbol.length);
      output.writeBytes(symbol, 0, symbol.length);
    }
    let position = 0;
    while (position < bytes.length) {
      let bestLength = 0;
      let bestCode = -1;
      const maximumLength = Math.min(MAXIMUM_SYMBOL_LENGTH, bytes.length - position);
      for (let length = maximumLength; length >= 1; length--) {
        const key = symbolKeyAt(bytes, position, length);
        const code = codeBySymbol[String(key)];
        if (code !== undefined) {
          bestLength = length;
          bestCode = code;
          break;
        }
      }
      if (bestCode >= 0) {
        output.writeByte(bestCode);
        position += bestLength;
      } else {
        output.writeByte(ESCAPE_CODE);
        output.writeByte(bytes[position] & 0xff);
        position++;
      }
    }
  }

  /** Decodes FSST symbol codes and escapes into the hinted number of bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "FSST");
    if (length === 0) return;
    const dictionarySize = input.readByte() & 0xff;
    const dictionary: Uint8Array[] = [];
    for (let code = 0; code < dictionarySize; code++) {
      const symbolLength = input.readByte() & 0xff;
      if (symbolLength < 1 || symbolLength > MAXIMUM_SYMBOL_LENGTH) {
        throw new InvalidArgumentError("Invalid FSST symbol length: " + symbolLength);
      }
      const symbol = new Uint8Array(symbolLength);
      input.readBytes(symbol, 0, symbolLength);
      dictionary.push(symbol);
    }
    let produced = 0;
    while (produced < length) {
      const code = input.readByte() & 0xff;
      if (code === ESCAPE_CODE) {
        const literal = input.readByte() & 0xff;
        output.writeByte(literal);
        produced++;
      } else if (code < dictionarySize) {
        const symbol = dictionary[code];
        if (produced + symbol.length > length) {
          throw new InvalidArgumentError("FSST symbol exceeds hinted output.");
        }
        output.writeBytes(symbol, 0, symbol.length);
        produced += symbol.length;
      } else {
        throw new InvalidArgumentError("Invalid FSST symbol code: " + code);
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

  private static train(input: Uint8Array): Uint8Array[] {
    const counts: { [key: string]: number } = Object.create(null) as { [key: string]: number };
    for (let position = 0; position < input.length; position++) {
      const maximumLength = Math.min(MAXIMUM_SYMBOL_LENGTH, input.length - position);
      for (let length = 1; length <= maximumLength; length++) {
        const key = symbolKeyAt(input, position, length);
        const keyText = String(key);
        counts[keyText] = (counts[keyText] || 0) + 1;
      }
    }
    const candidates: number[] = [];
    for (const keyText in counts) {
      if (Object.prototype.hasOwnProperty.call(counts, keyText)) {
        candidates.push(Number(keyText));
      }
    }
    candidates.sort(function (first: number, second: number): number {
      const firstCount = counts[String(first)] || 0;
      const secondCount = counts[String(second)] || 0;
      const firstLength = decodeKey(first).length;
      const secondLength = decodeKey(second).length;
      const firstScore = firstCount * firstLength;
      const secondScore = secondCount * secondLength;
      if (firstScore !== secondScore) return secondScore - firstScore;
      if (first !== second) return second - first;
      return 0;
    });
    const limit = Math.min(MAXIMUM_DICTIONARY_SIZE, candidates.length);
    const dictionary: Uint8Array[] = [];
    for (let index = 0; index < limit; index++) {
      dictionary.push(symbolForKey(candidates[index]));
    }
    return dictionary;
  }
}

export default FsstCodec;
