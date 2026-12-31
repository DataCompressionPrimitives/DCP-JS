import { INTEGER_MAX_VALUE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { Trie } from "./trie.js";
import { decodeUtf8, encodeUtf8 } from "../object/text_codec.js";

function toCharacters(value: string): string[] {
  const characters: string[] = [];
  for (let index = 0; index < value.length; index++) {
    characters.push(value.charAt(index));
  }
  return characters;
}

/** String trie built on Trie<string> with insertion-order binary SerDe. */
export class StringTrie extends Trie<string> implements BitStreamSerializable<StringTrie> {
  private readonly words: string[] = [];

  constructor() {
    super();
  }

  /** Inserts a string or inherited token sequence. */
  public override insert(
    value: string | ArrayLike<string> | null | undefined,
    length?: number,
    code?: number
  ): void {
    if (typeof value === "string") {
      super.insert(toCharacters(value), value.length, code);
      if (this.words.indexOf(value) < 0) {
        this.words.push(value);
      }
      return;
    }
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    super.insert(value, length, code);
  }

  /** Reports whether the exact word is present. */
  public override contains(value: string | ArrayLike<string> | null | undefined): boolean {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") {
      return super.contains(toCharacters(value));
    }
    return super.contains(value);
  }

  /** Reports whether any word begins with the prefix. */
  public override startsWith(prefix: string | ArrayLike<string> | null | undefined): boolean {
    if (prefix === null || prefix === undefined) return false;
    if (typeof prefix === "string") {
      return super.startsWith(toCharacters(prefix));
    }
    return super.startsWith(prefix);
  }

  /** Clears trie entries and the serialization word list. */
  public override clear(): void {
    super.clear();
    this.words.length = 0;
  }

  /** Reads the word count and UTF-8 word bytes from the stream. */
  public readFrom(bitInputStream: BitInputStream): StringTrie {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(bitInputStream).value();
    if (count < 0 || count > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Trie word count out of range: " + count);
    }
    const trie = new StringTrie();
    for (let wordIter = 0; wordIter < count; wordIter++) {
      const byteLength = new UnsignedInteger(32).readFrom(bitInputStream).value();
      if (byteLength < 0 || byteLength > INTEGER_MAX_VALUE) {
        throw new InvalidArgumentError("Trie word byte length out of range: " + byteLength);
      }
      const bytes = new Uint8Array(byteLength);
      for (let byteIter = 0; byteIter < bytes.length; byteIter++) {
        bytes[byteIter] = new UnsignedInteger(8).readFrom(bitInputStream).value();
      }
      trie.insert(decodeUtf8(bytes));
    }
    return trie;
  }

  /** Writes the word count and UTF-8 word bytes in insertion order. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    new UnsignedInteger(this.words.length, 32).writeTo(bitOutputStream);
    for (let wordIter = 0; wordIter < this.words.length; wordIter++) {
      const bytes = encodeUtf8(this.words[wordIter]);
      new UnsignedInteger(bytes.length, 32).writeTo(bitOutputStream);
      for (let byteIter = 0; byteIter < bytes.length; byteIter++) {
        new UnsignedInteger(bytes[byteIter] & 0xff, 8).writeTo(bitOutputStream);
      }
    }
  }
}

export default StringTrie;
