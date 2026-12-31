import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";

/** Internal node of a canonical Huffman decoding tree. */
export class CanonicalHuffmanNode {
  public symbol: number;
  public zero: CanonicalHuffmanNode | null;
  public one: CanonicalHuffmanNode | null;

  constructor() {
    this.symbol = -1;
    this.zero = null;
    this.one = null;
  }

  public isLeaf(): boolean {
    return this.symbol >= 0;
  }
}

/** Internal priority-queue node used while building code lengths. */
class HuffmanTreeNode {
  public readonly weight: number;
  public readonly minimumSymbol: number;
  public readonly node: CanonicalHuffmanNode;
  public readonly zero: HuffmanTreeNode | null;
  public readonly one: HuffmanTreeNode | null;

  constructor(
    weight: number,
    minimumSymbol: number,
    node: CanonicalHuffmanNode,
    zero: HuffmanTreeNode | null,
    one: HuffmanTreeNode | null
  ) {
    this.weight = weight;
    this.minimumSymbol = minimumSymbol;
    this.node = node;
    this.zero = zero;
    this.one = one;
  }
}

/** Canonical Huffman table mapping symbols to canonical bit codes. */
export class CanonicalHuffmanTable {
  private readonly symbols: number[];
  private readonly lengths: number[];
  private readonly codes: string[];
  private readonly indexBySymbol: { [symbol: number]: number };
  private readonly root: CanonicalHuffmanNode;
  private readonly maximumLengthValue: number;

  /** Creates a table from already sorted symbols, lengths, codes and root. */
  constructor(
    symbols: number[],
    lengths: number[],
    codes: string[],
    root: CanonicalHuffmanNode,
    maximumLength: number
  ) {
    this.symbols = symbols;
    this.lengths = lengths;
    this.codes = codes;
    this.indexBySymbol = {};
    for (let index = 0; index < symbols.length; index++) {
      this.indexBySymbol[symbols[index]] = index;
    }
    this.root = root;
    this.maximumLengthValue = maximumLength;
  }

  /** Returns the number of symbols in this table. */
  public symbolCount(): number {
    return this.symbols.length;
  }

  /** Returns the symbol at the given canonical order index. */
  public symbolAt(index: number): number {
    return this.symbols[index];
  }

  /** Returns the code length at the given canonical order index. */
  public lengthAt(index: number): number {
    return this.lengths[index];
  }

  /** Returns the code length for a symbol. */
  public codeLength(symbol: number): number {
    const index = this.lookupIndex(symbol);
    if (index < 0) {
      throw new InvalidArgumentError("Unknown Huffman symbol: " + symbol);
    }
    return this.lengths[index];
  }

  /** Returns the maximum code length in this table. */
  public maximumLength(): number {
    return this.maximumLengthValue;
  }

  /** Writes a symbol's canonical code to the output stream. */
  public writeSymbol(output: BitOutputStream, symbol: number): void {
    const index = this.lookupIndex(symbol);
    if (index < 0) {
      throw new InvalidArgumentError("Unknown Huffman symbol: " + symbol);
    }
    const code = this.codes[index];
    for (let bit = 0; bit < code.length; bit++) {
      output.writeBit(code.charAt(bit) === "1" ? Bit.TRUE : Bit.FALSE);
    }
  }

  /** Reads one symbol from the input stream using the canonical tree. */
  public readSymbol(input: BitInputStream): number {
    let node: CanonicalHuffmanNode | null = this.root;
    while (node !== null && !node.isLeaf()) {
      node = input.readBit().value() ? node.one : node.zero;
      if (node === null) {
        throw new InvalidArgumentError("Invalid canonical Huffman code in stream.");
      }
    }
    if (node === null) {
      throw new InvalidArgumentError("Invalid canonical Huffman code in stream.");
    }
    return node.symbol;
  }

  private lookupIndex(symbol: number): number {
    if (!Object.prototype.hasOwnProperty.call(this.indexBySymbol, String(symbol))) {
      return -1;
    }
    return this.indexBySymbol[symbol];
  }
}

/** Shared canonical Huffman code builder for dense byte and sparse symbol alphabets. */
export class CanonicalHuffman {
  public static readonly MAXIMUM_CODE_BITS = 62;

  private constructor() {}

  /** Builds a canonical table from symbols and positive weights. */
  public static build(
    symbols: number[],
    weights: number[],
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
      throw new InvalidArgumentError(
        "Huffman symbols and weights must be non-empty and equal."
      );
    }
    if (
      maximumCodeBits < 1 ||
      maximumCodeBits > CanonicalHuffman.MAXIMUM_CODE_BITS ||
      Math.floor(maximumCodeBits) !== maximumCodeBits
    ) {
      throw new InvalidArgumentError("Invalid maximum Huffman code length.");
    }
    const positionBySymbol: { [symbol: number]: number } = {};
    const queue: HuffmanTreeNode[] = [];
    const compare = (first: HuffmanTreeNode, second: HuffmanTreeNode): number => {
      if (first.weight !== second.weight) return first.weight < second.weight ? -1 : 1;
      if (first.minimumSymbol !== second.minimumSymbol) {
        return first.minimumSymbol < second.minimumSymbol ? -1 : 1;
      }
      return 0;
    };
    const push = (node: HuffmanTreeNode): void => {
      queue.push(node);
      let child = queue.length - 1;
      while (child > 0) {
        const parent = (child - 1) >> 1;
        if (compare(queue[parent], queue[child]) <= 0) break;
        const temp = queue[parent];
        queue[parent] = queue[child];
        queue[child] = temp;
        child = parent;
      }
    };
    const poll = (): HuffmanTreeNode => {
      const root = queue[0];
      const last = queue.pop() as HuffmanTreeNode;
      if (queue.length > 0) {
        queue[0] = last;
        let parent = 0;
        const size = queue.length;
        for (;;) {
          const left = parent * 2 + 1;
          if (left >= size) break;
          const right = left + 1;
          let best = left;
          if (right < size && compare(queue[right], queue[left]) < 0) best = right;
          if (compare(queue[parent], queue[best]) <= 0) break;
          const temp = queue[parent];
          queue[parent] = queue[best];
          queue[best] = temp;
          parent = best;
        }
      }
      return root;
    };
    for (let index = 0; index < symbols.length; index++) {
      if (weights[index] <= 0) {
        throw new InvalidArgumentError("Huffman symbol weights must be positive.");
      }
      if (Object.prototype.hasOwnProperty.call(positionBySymbol, String(symbols[index]))) {
        throw new InvalidArgumentError("Duplicate Huffman symbol: " + symbols[index]);
      }
      positionBySymbol[symbols[index]] = index;
      const leaf = new CanonicalHuffmanNode();
      leaf.symbol = symbols[index];
      push(new HuffmanTreeNode(weights[index], symbols[index], leaf, null, null));
    }
    while (queue.length > 1) {
      const zero = poll();
      const one = poll();
      const parentNode = new CanonicalHuffmanNode();
      parentNode.zero = zero.node;
      parentNode.one = one.node;
      push(
        new HuffmanTreeNode(
          zero.weight + one.weight,
          Math.min(zero.minimumSymbol, one.minimumSymbol),
          parentNode,
          zero,
          one
        )
      );
    }
    const lengths: number[] = [];
    for (let index = 0; index < symbols.length; index++) lengths.push(0);
    CanonicalHuffman.assignLengths(queue[0], 0, lengths, positionBySymbol);
    for (let index = 0; index < lengths.length; index++) {
      const length = lengths[index];
      if (length < 1 || length > maximumCodeBits) {
        throw new InvalidArgumentError("Huffman code length out of range: " + length);
      }
    }
    const order: number[] = [];
    for (let index = 0; index < symbols.length; index++) order.push(index);
    order.sort((first: number, second: number): number => {
      if (lengths[first] !== lengths[second]) return lengths[first] - lengths[second];
      if (symbols[first] !== symbols[second]) return symbols[first] - symbols[second];
      return 0;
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
  public static fromCodeLengths(symbols: number[], lengths: number[]): CanonicalHuffmanTable {
    if (
      symbols === null ||
      symbols === undefined ||
      lengths === null ||
      lengths === undefined ||
      symbols.length === 0 ||
      symbols.length !== lengths.length
    ) {
      throw new InvalidArgumentError(
        "Huffman symbols and lengths must be non-empty and equal."
      );
    }
    const order: number[] = [];
    for (let index = 0; index < symbols.length; index++) order.push(index);
    order.sort((first: number, second: number): number => {
      if (lengths[first] !== lengths[second]) return lengths[first] - lengths[second];
      if (symbols[first] !== symbols[second]) return symbols[first] - symbols[second];
      return 0;
    });
    const sortedSymbols: number[] = [];
    const sortedLengths: number[] = [];
    for (let position = 0; position < order.length; position++) {
      const original = order[position];
      if (
        lengths[original] < 1 ||
        lengths[original] > CanonicalHuffman.MAXIMUM_CODE_BITS ||
        Math.floor(lengths[original]) !== lengths[original]
      ) {
        throw new InvalidArgumentError("Invalid Huffman code length: " + lengths[original]);
      }
      sortedSymbols.push(symbols[original]);
      sortedLengths.push(lengths[original]);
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
    const codes: string[] = [];
    let nextCode = "0";
    let previousLength = 0;
    let maximumLength = 1;
    for (let index = 0; index < symbols.length; index++) {
      const length = lengths[index];
      if (
        length < 1 ||
        length > maximumCodeBits ||
        Math.floor(length) !== length
      ) {
        throw new InvalidArgumentError("Huffman code length out of range: " + length);
      }
      const shift = length - previousLength;
      if (nextCode !== "0" && shift > 0) {
        nextCode = nextCode + CanonicalHuffman.zeros(shift);
      }
      if (length < CanonicalHuffman.MAXIMUM_CODE_BITS) {
        const normalizedLength = nextCode === "0" ? 0 : nextCode.length;
        if (normalizedLength > length) {
          throw new InvalidArgumentError("Canonical Huffman table overflows.");
        }
      }
      let bits: string;
      if (nextCode.length > length) {
        bits = nextCode.substring(nextCode.length - length);
      } else {
        bits = CanonicalHuffman.padLeft(nextCode, length);
      }
      codes.push(bits);
      nextCode = CanonicalHuffman.incrementBinary(nextCode);
      previousLength = length;
      if (length > maximumLength) maximumLength = length;
    }
    const root = new CanonicalHuffmanNode();
    for (let index = 0; index < symbols.length; index++) {
      let node = root;
      const bits = codes[index];
      const length = lengths[index];
      for (let bit = 0; bit < length; bit++) {
        const one = bits.charAt(bit) === "1";
        if (node.isLeaf()) {
          throw new InvalidArgumentError("Huffman table has a prefix conflict.");
        }
        if (one) {
          if (node.one === null) node.one = new CanonicalHuffmanNode();
          node = node.one;
        } else {
          if (node.zero === null) node.zero = new CanonicalHuffmanNode();
          node = node.zero;
        }
      }
      if (node.isLeaf() || node.zero !== null || node.one !== null) {
        throw new InvalidArgumentError("Huffman table has duplicate codes.");
      }
      node.symbol = symbols[index];
    }
    return new CanonicalHuffmanTable(symbols, lengths, codes, root, maximumLength);
  }

  private static assignLengths(
    node: HuffmanTreeNode | null,
    depth: number,
    lengths: number[],
    positionBySymbol: { [symbol: number]: number }
  ): void {
    if (node === null || node === undefined) return;
    if (node.node.isLeaf()) {
      const position = positionBySymbol[node.node.symbol];
      if (position === undefined) {
        throw new InvalidArgumentError("Missing Huffman symbol position.");
      }
      lengths[position] = Math.max(1, depth);
      return;
    }
    CanonicalHuffman.assignLengths(node.zero, depth + 1, lengths, positionBySymbol);
    CanonicalHuffman.assignLengths(node.one, depth + 1, lengths, positionBySymbol);
  }

  private static zeros(count: number): string {
    let result = "";
    for (let index = 0; index < count; index++) result += "0";
    return result;
  }

  private static padLeft(value: string, length: number): string {
    let result = value;
    while (result.length < length) result = "0" + result;
    return result;
  }

  private static incrementBinary(value: string): string {
    const chars = value.split("");
    let index = chars.length - 1;
    while (index >= 0) {
      if (chars[index] === "0") {
        chars[index] = "1";
        return chars.join("");
      }
      chars[index] = "0";
      index--;
    }
    return "1" + chars.join("");
  }
}

export default CanonicalHuffman;
