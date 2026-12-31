import {
  BitInputStream,
  BitOutputStream,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  SymbolValue,
  SymbolMultiton,
  SymbolSequenceCodec,
  UnsignedInteger
} from "dcp-js";
import { ByteData, toBytes } from "./support.js";

export const TP53_FRAGMENT =
  "CTCAAAAGTCTAGAGCCACCGTCCAGGGAGCAGGTAGCTGCTGGGCTCCGGGGACACTTTGCGTTCGGGC" +
  "TGGGAGCGTGCTTTCCACGACGGTGACACGCTTCCCTGGATTGGCAGCCAGACTGCCTTCCGGGTCACTG" +
  "CCATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGACCTATG" +
  "GAAACTACTTCCTGAAAACAACGTTCTGTCCCCCTTGCCGTCCCAAGCAATGGATGATTTGATGCTGTCC" +
  "CCGGACGATATTGAACAATGGTTCACTGAAGACCCAGGTCCAGATGAAGCTCCCAGAATGCCAGAGGCTG" +
  "CTCCCCCCGTGGCCCCTGCACCAGCAGCTCCTACACCGGCGGCCCCTGCACCAGCCCCCTCCTGGCCCCT" +
  "GTCATCTTCTGTCCCTTCCCAGAAAACCTACCAGGGCAGCTACGGTTTCCGTCTGGGCTTCTTGCATTCT" +
  "GGGACAGCCA";

/**
 * Unique DNA base symbols: one singleton instance per A, C, G and T.
 *
 * All bases deliberately use the same indexValue (0) to demonstrate that
 * uniqueness comes from the multiton key, not the index.
 */
export class DNASymbol extends SymbolValue {
  private static readonly SYMBOLS = new SymbolMultiton<string, DNASymbol>(
    function (base: string): DNASymbol {
      return DNASymbol.create(base);
    }
  );

  public static readonly A: DNASymbol = DNASymbol.SYMBOLS.intern("A");
  public static readonly C: DNASymbol = DNASymbol.SYMBOLS.intern("C");
  public static readonly G: DNASymbol = DNASymbol.SYMBOLS.intern("G");
  public static readonly T: DNASymbol = DNASymbol.SYMBOLS.intern("T");

  private readonly baseValue: string;
  private readonly keyValue: number;

  private constructor(base: string, key: number) {
    super(0);
    this.baseValue = base;
    this.keyValue = key;
  }

  private static create(base: string): DNASymbol {
    return new DNASymbol(base, DNASymbol.keyForBase(base));
  }

  private static keyForBase(base: string): number {
    switch (base) {
      case "A":
        return 0;
      case "C":
        return 1;
      case "G":
        return 2;
      case "T":
        return 3;
      default:
        throw new InvalidArgumentError("Unknown DNA base: " + base);
    }
  }

  /** Returns the DNA base symbol multiton. */
  public static alphabet(): SymbolMultiton<string, DNASymbol> {
    return DNASymbol.SYMBOLS;
  }

  /** Returns the DNA symbol for a base index. */
  public static fromIndex(index: number): DNASymbol {
    return DNASymbol.fromKey(index);
  }

  /** Returns the DNA symbol for base key 0..3. */
  public static fromKey(key: number): DNASymbol {
    switch (key) {
      case 0:
        return DNASymbol.A;
      case 1:
        return DNASymbol.C;
      case 2:
        return DNASymbol.G;
      case 3:
        return DNASymbol.T;
      default:
        throw new InvalidArgumentError("Unknown DNA symbol key: " + key);
    }
  }

  /** Returns the interned DNA symbol for a base character. */
  public static fromBase(base: string): DNASymbol {
    return DNASymbol.SYMBOLS.intern(base);
  }

  /** Reads a two-bit DNA base symbol. */
  public static readSymbol(bitInputStream: BitInputStream | null | undefined): DNASymbol {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("Bit input stream must not be null.");
    }
    const unsigned = new UnsignedInteger(2).readFrom(bitInputStream);
    return DNASymbol.fromKey(unsigned.value());
  }

  /** Writes the two-bit DNA base key. */
  public writeSymbol(bitOutputStream: BitOutputStream | null | undefined): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("Bit output stream must not be null.");
    }
    if (this.keyValue < 0 || this.keyValue > 3) {
      throw new InvalidArgumentError("Unknown DNA symbol key: " + this.keyValue);
    }
    new UnsignedInteger(this.keyValue, 2).writeTo(bitOutputStream);
  }

  /** Returns the DNA base character. */
  public base(): string {
    return this.baseValue;
  }

  /** Returns the symbol's distinct base key (0..3). */
  public override key(): number {
    return this.keyValue;
  }

  /** Reads a two-bit DNA base symbol. */
  public override readFrom(bitInputStream: BitInputStream): DNASymbol {
    return DNASymbol.readSymbol(bitInputStream);
  }

  /** Writes the two-bit DNA base key. */
  public override writeTo(bitOutputStream: BitOutputStream): void {
    this.writeSymbol(bitOutputStream);
  }

  public override toString(): string {
    return this.baseValue;
  }
}

export interface DNACompressionSummary {
  bases: number;
  encodedBytes: number;
  roundTrip: boolean;
}

/** Compresses and reconstructs a real TP53 DNA fragment as unique DNA symbols. */
export class DnaCompressionExample {
  public static readonly TP53_FRAGMENT = TP53_FRAGMENT;

  private constructor() {}

  /** Converts a DNA string into its sequence of unique base symbols. */
  public static strand(dna: string): DNASymbol[] {
    if (typeof dna !== "string") {
      throw new InvalidArgumentError("DNA string must not be null.");
    }
    const symbols: DNASymbol[] = [];
    for (let position = 0; position < dna.length; position++) {
      symbols.push(DNASymbol.fromBase(dna.charAt(position)));
    }
    return symbols;
  }

  /** Converts a sequence of DNA symbols back into a base string. */
  public static bases(symbols: ArrayLike<DNASymbol> | null | undefined): string {
    if (symbols === null || symbols === undefined) {
      throw new InvalidArgumentError("Symbols must not be null.");
    }
    let text = "";
    for (let index = 0; index < symbols.length; index++) {
      const symbol = symbols[index];
      if (symbol === null || symbol === undefined) {
        throw new InvalidArgumentError("Symbol sequence must not contain null.");
      }
      text += symbol.base();
    }
    return text;
  }

  private static codec(): SymbolSequenceCodec<DNASymbol> {
    return new SymbolSequenceCodec<DNASymbol>(function (key: number): DNASymbol {
      return DNASymbol.fromKey(key);
    });
  }

  /** Encodes a DNA string as a canonical Huffman symbol sequence. */
  public static encode(dna: string): Uint8Array {
    const symbols = DnaCompressionExample.strand(dna);
    const output = new ByteArrayBitOutputStream();
    DnaCompressionExample.codec().writeTo(output, symbols);
    return output.toByteArray();
  }

  /** Decodes a canonical Huffman DNA symbol sequence back to bases. */
  public static decode(encoded: ByteData | null | undefined): string {
    if (encoded === null || encoded === undefined) {
      throw new InvalidArgumentError("Encoded data must not be null.");
    }
    const bytes = toBytes(encoded, "Encoded data");
    const symbols = DnaCompressionExample.codec().readFrom(new ByteArrayBitInputStream(bytes));
    return DnaCompressionExample.bases(symbols);
  }

  /** Runs the TP53 DNA compression demo and returns its summary. */
  public static run(): DNACompressionSummary {
    const encoded = DnaCompressionExample.encode(TP53_FRAGMENT);
    const decoded = DnaCompressionExample.decode(encoded);
    return {
      bases: TP53_FRAGMENT.length,
      encodedBytes: encoded.length,
      roundTrip: decoded === TP53_FRAGMENT
    };
  }

  public static main(_args?: string[]): void {
    const encoded = DnaCompressionExample.encode(TP53_FRAGMENT);
    const decoded = DnaCompressionExample.decode(encoded);
    console.log(
      "DNA TP53 fragment: " + TP53_FRAGMENT.length + " bases -> " + encoded.length +
        " bytes (" + (100.0 * encoded.length / TP53_FRAGMENT.length).toFixed(1) +
        "% of raw bases), roundtrip=" + (TP53_FRAGMENT === decoded)
    );
  }
}

export const DNASymbolA = DNASymbol.A;
export const DNASymbolC = DNASymbol.C;
export const DNASymbolG = DNASymbol.G;
export const DNASymbolT = DNASymbol.T;

export function dnaStrand(dna: string): DNASymbol[] {
  return DnaCompressionExample.strand(dna);
}

export function dnaBases(symbols: ArrayLike<DNASymbol> | null | undefined): string {
  return DnaCompressionExample.bases(symbols);
}

export function dnaEncode(dna: string): Uint8Array {
  return DnaCompressionExample.encode(dna);
}

export function dnaDecode(encoded: ByteData | null | undefined): string {
  return DnaCompressionExample.decode(encoded);
}

export function runDNACompression(): DNACompressionSummary {
  return DnaCompressionExample.run();
}

export default DnaCompressionExample;
