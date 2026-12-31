import {
  checkedIntLength,
  readBytes,
  readFixedWidth,
  writeFixedWidth
} from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { AnsFrequencyTable } from "../entropy/ans_frequency_table.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const TABLE_LOG = 12;
const TABLE_SIZE = 4096;
const TABLE_MASK = 4095;
const BYTE_MASK = 255;

/** Symbol placement strategy for the tANS state table. */
export type TansSpreadMode = "FAST" | "CONTIGUOUS";

interface DecodeTable {
  symbol: number[];
  bits: number[];
  base: number[];
}

interface EncodeEntry {
  base: number;
  bits: number;
  state: number;
}

interface BitGroup {
  value: number;
  bits: number;
}

function floorLog2(value: number): number {
  let current = value;
  let result = 0;
  while (current > 1) {
    current = Math.floor(current / 2);
    result++;
  }
  return result;
}

/**
 * Tabled asymmetric numeral systems (tANS) codec for byte arrays.
 *
 * Normalizes an order-0 frequency table over a 4096-entry state table, spreads symbols with a
 * selectable placement strategy, and precomputes decode transitions.
 */
export class TansCodec implements BitStreamCodec<number | null> {
  /** Named spread mode constants mirroring the Java enum. */
  public static readonly SpreadMode = {
    FAST: "FAST" as TansSpreadMode,
    CONTIGUOUS: "CONTIGUOUS" as TansSpreadMode
  };

  private readonly mode: TansSpreadMode;

  /** Creates a tANS codec using the FAST spread mode by default. */
  constructor(spreadMode: TansSpreadMode | null = "FAST") {
    if (spreadMode === null || spreadMode === undefined) {
      throw new InvalidArgumentError("Spread mode must not be null.");
    }
    if (spreadMode !== "FAST" && spreadMode !== "CONTIGUOUS") {
      throw new InvalidArgumentError("Invalid tANS spread mode. Mode: " + spreadMode);
    }
    this.mode = spreadMode;
  }

  /** Returns the configured symbol placement strategy. */
  public spreadMode(): TansSpreadMode {
    return this.mode;
  }

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes with tabled ANS transitions. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "tANS");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    const counts: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) counts.push(0);
    for (let index = 0; index < bytes.length; index++) {
      counts[bytes[index] & BYTE_MASK]++;
    }
    const frequencies = AnsFrequencyTable.normalize(counts, bytes.length);
    const presentSymbols: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) {
      if (frequencies[symbol] > 0) presentSymbols.push(symbol);
    }
    TansCodec.writeFrequencyTable(output, frequencies, presentSymbols);
    const symbolTable = TansCodec.buildSymbolTable(frequencies, this.mode);
    const decodeTable = TansCodec.buildDecodeTable(frequencies, symbolTable);
    const encodeEntries = TansCodec.buildEncodeTable(decodeTable);
    let state = 0;
    const groups: BitGroup[] = [];
    for (let index = bytes.length - 1; index >= 0; index--) {
      const symbol = bytes[index] & BYTE_MASK;
      const entry = TansCodec.findEncodeEntry(encodeEntries[symbol], state);
      groups.push({ value: state - entry.base, bits: entry.bits });
      state = entry.state;
    }
    writeFixedWidth(output, state, TABLE_LOG);
    for (let index = groups.length - 1; index >= 0; index--) {
      const group = groups[index];
      writeFixedWidth(output, group.value, group.bits);
    }
  }

  /** Decodes the hinted number of bytes from a tANS stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "tANS");
    if (length === 0) return;
    const presentCount = ((input.readByte() & BYTE_MASK) << 8) | (input.readByte() & BYTE_MASK);
    if (presentCount < 1 || presentCount > 256) {
      throw new InvalidArgumentError("Frequency symbol count out of range. Count: " + presentCount);
    }
    const frequencies: number[] = [];
    const seen: boolean[] = [];
    for (let symbol = 0; symbol < 256; symbol++) {
      frequencies.push(0);
      seen.push(false);
    }
    for (let index = 0; index < presentCount; index++) {
      const symbol = input.readByte() & BYTE_MASK;
      const frequency = ((input.readByte() & BYTE_MASK) << 8) | (input.readByte() & BYTE_MASK);
      if (frequency < 1 || frequency > TABLE_SIZE) {
        throw new InvalidArgumentError(
          "Frequency out of range for symbol " + symbol + ": " + frequency
        );
      }
      if (seen[symbol]) {
        throw new InvalidArgumentError("Duplicate symbol in tANS frequency table: " + symbol);
      }
      seen[symbol] = true;
      frequencies[symbol] = frequency;
    }
    let total = 0;
    for (let symbol = 0; symbol < 256; symbol++) total += frequencies[symbol];
    if (total !== TABLE_SIZE) {
      throw new InvalidArgumentError("Serialized tANS frequency table is invalid.");
    }
    const symbolTable = TansCodec.buildSymbolTable(frequencies, this.mode);
    const table = TansCodec.buildDecodeTable(frequencies, symbolTable);
    const initialState = readFixedWidth(input, TABLE_LOG);
    if (initialState < 0 || initialState >= TABLE_SIZE) {
      throw new InvalidArgumentError("tANS initial state is out of range.");
    }
    let state = initialState;
    for (let index = 0; index < length; index++) {
      const symbol = table.symbol[state];
      output.writeByte(symbol);
      const bits = table.bits[state];
      const bitsValue = readFixedWidth(input, bits);
      state = table.base[state] + bitsValue;
      if (state < 0 || state >= TABLE_SIZE) {
        throw new InvalidArgumentError("tANS transition state is out of range.");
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

  private static writeFrequencyTable(
    output: BitOutputStream,
    frequencies: number[],
    presentSymbols: number[]
  ): void {
    output.writeByte((presentSymbols.length >>> 8) & BYTE_MASK);
    output.writeByte(presentSymbols.length & BYTE_MASK);
    for (let index = 0; index < presentSymbols.length; index++) {
      const symbol = presentSymbols[index];
      output.writeByte(symbol & BYTE_MASK);
      output.writeByte((frequencies[symbol] >>> 8) & BYTE_MASK);
      output.writeByte(frequencies[symbol] & BYTE_MASK);
    }
  }

  private static buildSymbolTable(frequencies: number[], mode: TansSpreadMode): number[] {
    const table: number[] = [];
    for (let index = 0; index < TABLE_SIZE; index++) table.push(0);
    let position = 0;
    if (mode === "CONTIGUOUS") {
      for (let symbol = 0; symbol < frequencies.length; symbol++) {
        for (let occurrence = 0; occurrence < frequencies[symbol]; occurrence++) {
          table[position++] = symbol;
        }
      }
      return table;
    }
    const step = (TABLE_SIZE >> 1) + (TABLE_SIZE >> 3) + 3;
    for (let symbol = 0; symbol < frequencies.length; symbol++) {
      for (let occurrence = 0; occurrence < frequencies[symbol]; occurrence++) {
        table[position] = symbol;
        position = (position + step) & TABLE_MASK;
      }
    }
    return table;
  }

  private static buildDecodeTable(frequencies: number[], symbolTable: number[]): DecodeTable {
    const nextState = frequencies.slice();
    const symbol: number[] = [];
    const bits: number[] = [];
    const base: number[] = [];
    for (let state = 0; state < TABLE_SIZE; state++) {
      const currentSymbol = symbolTable[state];
      const next = nextState[currentSymbol]++;
      if (next <= 0 || next > (TABLE_SIZE << 1) - 1) {
        throw new InvalidStateError("Invalid tANS transition construction.");
      }
      const nbBits = TABLE_LOG - floorLog2(next);
      if (nbBits < 0 || nbBits > TABLE_LOG) {
        throw new InvalidStateError("Invalid tANS bit count.");
      }
      const newBase = next * Math.pow(2, nbBits) - TABLE_SIZE;
      if (newBase < 0 || newBase + Math.pow(2, nbBits) > TABLE_SIZE) {
        throw new InvalidStateError("Invalid tANS decode range.");
      }
      symbol.push(currentSymbol);
      bits.push(nbBits);
      base.push(newBase);
    }
    return { symbol, bits, base };
  }

  private static buildEncodeTable(decodeTable: DecodeTable): EncodeEntry[][] {
    const buckets: EncodeEntry[][] = [];
    for (let symbol = 0; symbol < 256; symbol++) buckets.push([]);
    for (let state = 0; state < TABLE_SIZE; state++) {
      buckets[decodeTable.symbol[state]].push({
        base: decodeTable.base[state],
        bits: decodeTable.bits[state],
        state
      });
    }
    for (let symbol = 0; symbol < 256; symbol++) {
      const bucket = buckets[symbol];
      bucket.sort((first, second) => first.base - second.base);
      let expected = 0;
      for (let index = 0; index < bucket.length; index++) {
        const entry = bucket[index];
        if (entry.base !== expected) {
          throw new InvalidStateError("tANS encode ranges do not partition the state table.");
        }
        expected += Math.pow(2, entry.bits);
      }
    }
    return buckets;
  }

  private static findEncodeEntry(entries: EncodeEntry[], state: number): EncodeEntry {
    if (entries.length === 0) {
      throw new InvalidArgumentError("Symbol is absent from tANS table.");
    }
    let low = 0;
    let high = entries.length - 1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      const entry = entries[middle];
      if (state < entry.base) {
        high = middle - 1;
      } else if (state >= entry.base + Math.pow(2, entry.bits)) {
        low = middle + 1;
      } else {
        return entry;
      }
    }
    throw new InvalidArgumentError("tANS encode state is not covered by the symbol table.");
  }
}

export default TansCodec;
