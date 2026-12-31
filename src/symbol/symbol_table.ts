import { INTEGER_MAX_VALUE } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { BigUnsignedInteger } from "../primitives/big_unsigned_integer.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger } from "../util/numeric.js";
import { decodeUtf8, encodeUtf8 } from "../object/text_codec.js";

/** Symbol table mapping strings to dense numeric codes with occurrence statistics and SerDe. */
export class SymbolTable implements BitStreamSerializable<SymbolTable> {
  private readonly codeBySymbol: { [key: string]: number } = Object.create(null) as {
    [key: string]: number;
  };
  private readonly symbolByCode: string[] = [];
  private readonly occurrences: number[] = [];

  constructor() {}

  private hasCode(symbol: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.codeBySymbol, symbol);
  }

  /** Adds an occurrence of a symbol and returns its dense code. */
  public add(symbol: string): number {
    if (symbol === null || symbol === undefined) {
      throw new InvalidArgumentError("Symbol must not be null.");
    }
    if (typeof symbol !== "string") {
      throw new InvalidArgumentError("Symbol must be a string.");
    }
    let code: number;
    if (this.hasCode(symbol)) {
      code = this.codeBySymbol[symbol];
    } else {
      code = this.symbolByCode.length;
      if (code > 2147483647) {
        throw new InvalidArgumentError("Symbol table capacity exceeded.");
      }
      this.codeBySymbol[symbol] = code;
      this.symbolByCode.push(symbol);
      this.occurrences.push(0);
    }
    this.occurrences[code] = this.occurrences[code] + 1;
    return code;
  }

  /** Returns the code for a symbol or null when absent. */
  public getCode(symbol: string | null | undefined): number | null {
    if (symbol === null || symbol === undefined || typeof symbol !== "string") return null;
    if (!this.hasCode(symbol)) return null;
    return this.codeBySymbol[symbol];
  }

  /** Returns the symbol for a code. */
  public getSymbol(code: number): string {
    if (!isInteger(code) || code < 0 || code >= this.symbolByCode.length) {
      throw new IndexOutOfBoundsError("Symbol code out of range: " + code);
    }
    return this.symbolByCode[code];
  }

  /** Returns the occurrence count for a code. */
  public getOccurrences(code: number): number {
    if (!isInteger(code) || code < 0 || code >= this.occurrences.length) {
      throw new IndexOutOfBoundsError("Symbol code out of range: " + code);
    }
    return this.occurrences[code];
  }

  /** Returns the number of distinct symbols. */
  public size(): number {
    return this.symbolByCode.length;
  }

  /** Returns a copy of symbols ordered by code. */
  public symbols(): string[] {
    return this.symbolByCode.slice();
  }

  /** Reads count-prefixed UTF-8 symbols and 64-bit occurrence counts. */
  public readFrom(bitInputStream: BitInputStream): SymbolTable {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(bitInputStream).value();
    if (count < 0 || count > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Symbol count out of range: " + count);
    }
    const table = new SymbolTable();
    for (let index = 0; index < count; index++) {
      const byteLength = new UnsignedInteger(32).readFrom(bitInputStream).value();
      if (byteLength < 0 || byteLength > INTEGER_MAX_VALUE) {
        throw new InvalidArgumentError("Symbol byte length out of range: " + byteLength);
      }
      const bytes = new Uint8Array(byteLength);
      for (let byteIter = 0; byteIter < bytes.length; byteIter++) {
        bytes[byteIter] = new UnsignedInteger(8).readFrom(bitInputStream).value();
      }
      const occurrenceBig = new BigUnsignedInteger(64).readFrom(bitInputStream);
      const occurrenceCount = occurrenceBig.toNumber();
      const symbol = decodeUtf8(bytes);
      const code = table.add(symbol);
      table.occurrences[code] = occurrenceCount;
    }
    return table;
  }

  /** Writes count-prefixed UTF-8 symbols and 64-bit occurrence counts. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    new UnsignedInteger(this.symbolByCode.length, 32).writeTo(bitOutputStream);
    for (let code = 0; code < this.symbolByCode.length; code++) {
      const bytes = encodeUtf8(this.symbolByCode[code]);
      new UnsignedInteger(bytes.length, 32).writeTo(bitOutputStream);
      for (let byteIter = 0; byteIter < bytes.length; byteIter++) {
        new UnsignedInteger(bytes[byteIter] & 0xff, 8).writeTo(bitOutputStream);
      }
      new BigUnsignedInteger(this.occurrences[code], 64).writeTo(bitOutputStream);
    }
  }
}

export default SymbolTable;
