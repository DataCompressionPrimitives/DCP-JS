import { BITS_IN_AN_INT, BITS_IN_A_SHORT, INTEGER_MAX_VALUE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger } from "../util/numeric.js";
import { Symbol } from "./symbol.js";
import { CanonicalHuffman } from "./canonical_huffman.js";
import type { CanonicalHuffmanTable } from "./canonical_huffman.js";

function collectSymbols<T>(symbols: unknown): T[] {
  if (symbols === null || symbols === undefined) {
    throw new InvalidArgumentError("Symbol sequence must not be null.");
  }
  const collected: T[] = [];
  const candidate = symbols as {
    iterator?: () => { hasNext(): boolean; next(): T };
    hasNext?: () => boolean;
    next?: () => T;
    length?: number;
  };
  if (typeof candidate.hasNext === "function" && typeof candidate.next === "function") {
    while (candidate.hasNext()) {
      collected.push(candidate.next());
    }
    return collected;
  }
  if (typeof candidate.iterator === "function") {
    const iterator = candidate.iterator();
    if (iterator === null || iterator === undefined) {
      throw new InvalidArgumentError("Symbol sequence iterator must not be null.");
    }
    while (iterator.hasNext()) {
      collected.push(iterator.next());
    }
    return collected;
  }
  if (typeof candidate.length === "number") {
    const array = symbols as ArrayLike<T>;
    for (let index = 0; index < array.length; index++) {
      collected.push(array[index]);
    }
    return collected;
  }
  throw new InvalidArgumentError("Symbol sequence must be iterable.");
}

/** Canonical Huffman codec for sequences of unique Symbol instances. */
export class SymbolSequenceCodec<T extends Symbol> {
  private readonly symbolFactory: (key: number) => T;
  private readonly symbolKey: (symbol: T) => number;

  constructor(
    symbolFactory: (key: number) => T,
    symbolKey?: (symbol: T) => number
  ) {
    if (symbolFactory === null || symbolFactory === undefined) {
      throw new InvalidArgumentError("Symbol factory and key must not be null.");
    }
    if (symbolKey === null || (symbolKey !== undefined && typeof symbolKey !== "function")) {
      throw new InvalidArgumentError("Symbol factory and key must not be null.");
    }
    this.symbolFactory = symbolFactory;
    this.symbolKey =
      symbolKey === undefined
        ? function (symbol: T): number {
            return symbol.key();
          }
        : symbolKey;
  }

  /** Encodes a sequence of symbols using a canonical Huffman table. */
  public writeTo(output: BitOutputStream, symbols: unknown): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    const values = collectSymbols<T>(symbols);
    const frequencyByKey = Object.create(null) as { [key: string]: number };
    const frequencyKeys: number[] = [];
    for (let index = 0; index < values.length; index++) {
      const symbol = values[index];
      if (symbol === null || symbol === undefined) {
        throw new InvalidArgumentError("Symbol sequence must not contain null.");
      }
      const key = this.symbolKey(symbol);
      if (!isInteger(key) || key < -2147483648 || key > 2147483647) {
        throw new InvalidArgumentError("Symbol key out of range: " + key);
      }
      const mapKey = String(key);
      if (Object.prototype.hasOwnProperty.call(frequencyByKey, mapKey)) {
        frequencyByKey[mapKey] = frequencyByKey[mapKey] + 1;
      } else {
        frequencyByKey[mapKey] = 1;
        frequencyKeys.push(key);
      }
    }
    new UnsignedInteger(values.length, BITS_IN_AN_INT).writeTo(output);
    if (values.length === 0) return;

    frequencyKeys.sort(function (first: number, second: number): number {
      return first - second;
    });
    const symbolsByKey: number[] = [];
    const weights: number[] = [];
    for (let index = 0; index < frequencyKeys.length; index++) {
      const key = frequencyKeys[index];
      symbolsByKey.push(key);
      weights.push(frequencyByKey[String(key)]);
    }
    const table = CanonicalHuffman.build(
      symbolsByKey,
      weights,
      CanonicalHuffman.MAXIMUM_CODE_BITS
    );
    new UnsignedInteger(table.symbolCount(), BITS_IN_AN_INT).writeTo(output);
    for (let entry = 0; entry < table.symbolCount(); entry++) {
      const key = table.symbolAt(entry);
      const unsignedKey = key < 0 ? key + 4294967296 : key;
      new UnsignedInteger(unsignedKey, BITS_IN_AN_INT).writeTo(output);
      new UnsignedInteger(table.lengthAt(entry), BITS_IN_A_SHORT).writeTo(output);
    }
    for (let index = 0; index < values.length; index++) {
      table.writeSymbol(output, this.symbolKey(values[index]));
    }
  }

  /** Decodes a canonical Huffman symbol sequence and reconstructs symbols with the factory. */
  public readFrom(input: BitInputStream): T[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const symbolCountLong = new UnsignedInteger(BITS_IN_AN_INT).readFrom(input).value();
    if (symbolCountLong < 0 || symbolCountLong > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError(
        "Symbol count out of range: " + symbolCountLong
      );
    }
    const symbolCount = symbolCountLong;
    const result: T[] = [];
    if (symbolCount === 0) return result;

    const alphabetSizeLong = new UnsignedInteger(BITS_IN_AN_INT).readFrom(input).value();
    if (alphabetSizeLong < 1 || alphabetSizeLong > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError(
        "Symbol alphabet size out of range: " + alphabetSizeLong
      );
    }
    const alphabetSize = alphabetSizeLong;
    const symbolsByKey: number[] = [];
    const lengths: number[] = [];
    for (let entry = 0; entry < alphabetSize; entry++) {
      const rawKey = new UnsignedInteger(BITS_IN_AN_INT).readFrom(input).value();
      const key = rawKey >= 2147483648 ? rawKey - 4294967296 : rawKey;
      const length = new UnsignedInteger(BITS_IN_A_SHORT).readFrom(input).value();
      symbolsByKey.push(key);
      lengths.push(length);
    }
    const table: CanonicalHuffmanTable = CanonicalHuffman.fromCodeLengths(
      symbolsByKey,
      lengths
    );
    for (let index = 0; index < symbolCount; index++) {
      const key = table.readSymbol(input);
      const symbol = this.symbolFactory(key);
      if (symbol === null || symbol === undefined) {
        throw new InvalidArgumentError(
          "Symbol factory returned null for key: " + key
        );
      }
      result.push(symbol);
    }
    return result;
  }
}

export default SymbolSequenceCodec;
