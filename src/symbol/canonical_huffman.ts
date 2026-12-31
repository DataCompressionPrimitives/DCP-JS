import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { isInteger } from "../util/numeric.js";

class HuffmanNode {
  public symbol = -1;
  public leaf = false;
  public zero: HuffmanNode | null = null;
  public one: HuffmanNode | null = null;
}

class BuildNode {
  public readonly weight: number;
  public readonly minimumSymbol: number;
  public readonly node: HuffmanNode;
  public readonly zero: BuildNode | null;
  public readonly one: BuildNode | null;

  constructor(
    weight: number,
    minimumSymbol: number,
    node: HuffmanNode,
    zero: BuildNode | null,
    one: BuildNode | null
  ) {
    this.weight = weight;
    this.minimumSymbol = minimumSymbol;
    this.node = node;
    this.zero = zero;
    this.one = one;
  }
}

function compareBuild(first: BuildNode, second: BuildNode): number {
  if (first.weight !== second.weight) {
    return first.weight < second.weight ? -1 : 1;
  }
  if (first.minimumSymbol !== second.minimumSymbol) {
    return first.minimumSymbol < second.minimumSymbol ? -1 : 1;
  }
  return 0;
}

function insertSorted(queue: BuildNode[], node: BuildNode): void {
  let position = queue.length;
  while (position > 0 && compareBuild(queue[position - 1], node) > 0) {
    position--;
  }
  queue.splice(position, 0, node);
}

function shiftLeftBits(value: number[], amount: number): number[] {
  if (value.length === 0) return [];
  const result: number[] = [];
  for (let index = 0; index < amount; index++) result.push(0);
  for (let index = 0; index < value.length; index++) result.push(value[index]);
  return result;
}

function incrementBits(value: number[]): void {
  let index = 0;
  while (index < value.length && value[index] === 1) {
    value[index] = 0;
    index++;
  }
  if (index < value.length) {
    value[index] = 1;
  } else {
    value.push(1);
  }
}

function hasOwn(map: { [key: string]: number }, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}

/** Canonical Huffman table shared by symbol sequence encoding. */
export class CanonicalHuffmanTable {
  private readonly symbols: number[];
  private readonly lengths: number[];
  private readonly codes: number[][];
  private readonly indexBySymbol: { [key: string]: number };
  private readonly root: HuffmanNode;
  private readonly maximumLengthValue: number;

  constructor(
    symbols: number[],
    lengths: number[],
    codes: number[][],
    root: HuffmanNode,
    maximumLength: number
  ) {
    this.symbols = symbols;
    this.lengths = lengths;
    this.codes = codes;
    this.root = root;
    this.maximumLengthValue = maximumLength;
    this.indexBySymbol = Object.create(null) as { [key: string]: number };
    for (let index = 0; index < symbols.length; index++) {
      this.indexBySymbol[String(symbols[index])] = index;
    }
  }

  /** Returns the number of table entries. */
  public symbolCount(): number {
    return this.symbols.length;
  }

  /** Returns the symbol at a table index. */
  public symbolAt(index: number): number {
    if (!isInteger(index) || index < 0 || index >= this.symbols.length) {
      throw new InvalidArgumentError("Huffman table index out of range: " + index);
    }
    return this.symbols[index];
  }

  /** Returns the code length at a table index. */
  public lengthAt(index: number): number {
    if (!isInteger(index) || index < 0 || index >= this.lengths.length) {
      throw new InvalidArgumentError("Huffman table index out of range: " + index);
    }
    return this.lengths[index];
  }

  /** Returns the code length for a symbol. */
  public codeLength(symbol: number): number {
    const key = String(symbol);
    if (!hasOwn(this.indexBySymbol, key)) {
      throw new InvalidArgumentError("Unknown Huffman symbol: " + symbol);
    }
    return this.lengths[this.indexBySymbol[key]];
  }

  /** Returns the maximum code length in the table. */
  public maximumLength(): number {
    return this.maximumLengthValue;
  }

  /** Writes the canonical code for a symbol. */
  public writeSymbol(output: BitOutputStream, symbol: number): void {
    const key = String(symbol);
    if (!hasOwn(this.indexBySymbol, key)) {
      throw new InvalidArgumentError("Unknown Huffman symbol: " + symbol);
    }
    const bits = this.codes[this.indexBySymbol[key]];
    for (let index = 0; index < bits.length; index++) {
      output.writeBit(bits[index] !== 0 ? Bit.TRUE : Bit.FALSE);
    }
  }

  /** Reads one canonical code and returns its symbol. */
  public readSymbol(input: BitInputStream): number {
    let node: HuffmanNode | null = this.root;
    while (node !== null && !node.leaf) {
      const next: HuffmanNode | null = input.readBit().value() ? node.one : node.zero;
      if (next === null) {
        throw new InvalidArgumentError("Invalid canonical Huffman code in stream.");
      }
      node = next;
    }
    if (node === null) {
      throw new InvalidArgumentError("Invalid canonical Huffman code in stream.");
    }
    return node.symbol;
  }
}

function assignLengths(
  node: BuildNode | null,
  depth: number,
  lengths: number[],
  positionBySymbol: { [key: string]: number }
): void {
  if (node === null) return;
  if (node.node.leaf) {
    const key = String(node.node.symbol);
    if (!hasOwn(positionBySymbol, key)) {
      throw new InvalidArgumentError("Missing Huffman symbol position.");
    }
    lengths[positionBySymbol[key]] = Math.max(1, depth);
    return;
  }
  assignLengths(node.zero, depth + 1, lengths, positionBySymbol);
  assignLengths(node.one, depth + 1, lengths, positionBySymbol);
}

/** Canonical Huffman code builder for sparse symbol alphabets. */
export class CanonicalHuffman {
  public static readonly MAXIMUM_CODE_BITS = 62;

  private constructor() {}

  /** Builds a canonical table from symbols and positive weights. */
  public static build(
    symbols: number[] | null | undefined,
    weights: number[] | null | undefined,
    maximumCodeBits: number
  ): CanonicalHuffmanTable {
    if (
      symbols === null ||
      symbols === undefined ||
      weights === null ||
      weights === undefined ||
      symbols.length === 0 ||
      symbols.length !== weights.length
    ) {
      throw new InvalidArgumentError("Huffman symbols and weights must be non-empty and equal.");
    }
    if (
      !isInteger(maximumCodeBits) ||
      maximumCodeBits < 1 ||
      maximumCodeBits > CanonicalHuffman.MAXIMUM_CODE_BITS
    ) {
      throw new InvalidArgumentError("Invalid maximum Huffman code length.");
    }
    const positionBySymbol = Object.create(null) as { [key: string]: number };
    const queue: BuildNode[] = [];
    for (let index = 0; index < symbols.length; index++) {
      const symbol = symbols[index];
      if (!isInteger(symbol) || symbol < -2147483648 || symbol > 2147483647) {
        throw new InvalidArgumentError("Huffman symbol out of range: " + symbol);
      }
      if (!isInteger(weights[index]) || weights[index] <= 0) {
        throw new InvalidArgumentError("Huffman symbol weights must be positive.");
      }
      const key = String(symbol);
      if (hasOwn(positionBySymbol, key)) {
        throw new InvalidArgumentError("Duplicate Huffman symbol: " + symbol);
      }
      positionBySymbol[key] = index;
      const leaf = new HuffmanNode();
      leaf.symbol = symbol;
      leaf.leaf = true;
      insertSorted(queue, new BuildNode(weights[index], symbol, leaf, null, null));
    }
    while (queue.length > 1) {
      const zero = queue.shift() as BuildNode;
      const one = queue.shift() as BuildNode;
      const parentNode = new HuffmanNode();
      parentNode.zero = zero.node;
      parentNode.one = one.node;
      const parent = new BuildNode(
        zero.weight + one.weight,
        Math.min(zero.minimumSymbol, one.minimumSymbol),
        parentNode,
        zero,
        one
      );
      insertSorted(queue, parent);
    }
    const lengths: number[] = [];
    for (let index = 0; index < symbols.length; index++) lengths.push(0);
    assignLengths(queue[0], 0, lengths, positionBySymbol);
    for (let index = 0; index < lengths.length; index++) {
      const length = lengths[index];
      if (length < 1 || length > maximumCodeBits) {
        throw new InvalidArgumentError("Huffman code length out of range: " + length);
      }
    }
    const order: number[] = [];
    for (let index = 0; index < symbols.length; index++) order.push(index);
    order.sort(function (first: number, second: number): number {
      if (lengths[first] !== lengths[second]) return lengths[first] - lengths[second];
      return symbols[first] - symbols[second];
    });
    const sortedSymbols: number[] = [];
    const sortedLengths: number[] = [];
    for (let position = 0; position < order.length; position++) {
      const original = order[position];
      sortedSymbols.push(symbols[original]);
      sortedLengths.push(lengths[original]);
    }
    return CanonicalHuffman.buildFromLengths(sortedSymbols, sortedLengths, maximumCodeBits);
  }

  /** Builds a canonical table from symbols and explicit code lengths. */
  public static fromCodeLengths(
    symbols: number[] | null | undefined,
    lengths: number[] | null | undefined
  ): CanonicalHuffmanTable {
    if (
      symbols === null ||
      symbols === undefined ||
      lengths === null ||
      lengths === undefined ||
      symbols.length === 0 ||
      symbols.length !== lengths.length
    ) {
      throw new InvalidArgumentError("Huffman symbols and lengths must be non-empty and equal.");
    }
    const order: number[] = [];
    for (let index = 0; index < symbols.length; index++) order.push(index);
    order.sort(function (first: number, second: number): number {
      if (lengths[first] !== lengths[second]) return lengths[first] - lengths[second];
      return symbols[first] - symbols[second];
    });
    const sortedSymbols: number[] = [];
    const sortedLengths: number[] = [];
    for (let position = 0; position < order.length; position++) {
      const original = order[position];
      const length = lengths[original];
      if (
        !isInteger(length) ||
        length < 1 ||
        length > CanonicalHuffman.MAXIMUM_CODE_BITS
      ) {
        throw new InvalidArgumentError("Invalid Huffman code length: " + length);
      }
      sortedSymbols.push(symbols[original]);
      sortedLengths.push(length);
    }
    return CanonicalHuffman.buildFromLengths(
      sortedSymbols,
      sortedLengths,
      CanonicalHuffman.MAXIMUM_CODE_BITS
    );
  }

  private static buildFromLengths(
    symbols: number[],
    lengths: number[],
    maximumCodeBits: number
  ): CanonicalHuffmanTable {
    const codes: number[][] = [];
    let nextCode: number[] = [];
    let previousLength = 0;
    let maximumLength = 1;
    for (let index = 0; index < symbols.length; index++) {
      const length = lengths[index];
      if (length < 1 || length > maximumCodeBits) {
        throw new InvalidArgumentError("Huffman code length out of range: " + length);
      }
      nextCode = shiftLeftBits(nextCode, length - previousLength);
      if (
        length < CanonicalHuffman.MAXIMUM_CODE_BITS &&
        nextCode.length > length
      ) {
        throw new InvalidArgumentError("Canonical Huffman table overflows.");
      }
      const padded: number[] = [];
      for (let bit = length - 1; bit >= 0; bit--) {
        padded.push(bit < nextCode.length ? nextCode[bit] : 0);
      }
      codes.push(padded);
      incrementBits(nextCode);
      previousLength = length;
      maximumLength = Math.max(maximumLength, length);
    }
    const root = new HuffmanNode();
    for (let index = 0; index < codes.length; index++) {
      let node: HuffmanNode = root;
      const code = codes[index];
      for (let bitIndex = 0; bitIndex < code.length; bitIndex++) {
        const one = code[bitIndex] !== 0;
        if (node.leaf) {
          throw new InvalidArgumentError("Huffman table has a prefix conflict.");
        }
        if (one) {
          if (node.one === null) node.one = new HuffmanNode();
          node = node.one;
        } else {
          if (node.zero === null) node.zero = new HuffmanNode();
          node = node.zero;
        }
      }
      if (node.leaf || node.zero !== null || node.one !== null) {
        throw new InvalidArgumentError("Huffman table has duplicate codes.");
      }
      node.leaf = true;
      node.symbol = symbols[index];
    }
    return new CanonicalHuffmanTable(symbols, lengths, codes, root, maximumLength);
  }
}

export default CanonicalHuffman;

