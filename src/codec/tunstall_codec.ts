import {
  checkedIntLength,
  readBytes,
  readUnsigned,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";
import { Bit } from "../bit/bit.js";
import { InvalidArgumentError } from "../errors.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { normalizeBytes } from "./huffman_codec.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Internal phrase-tree node for the Tunstall codec. */
class TunstallNode {
  public readonly symbol: number;
  public readonly children: TunstallNode[] | null;
  public readonly probability: number;
  public readonly sequence: number;
  public codeIndex = -1;

  constructor(
    symbol: number,
    children: TunstallNode[] | null,
    probability: number,
    sequence: number
  ) {
    this.symbol = symbol;
    this.children = children;
    this.probability = probability;
    this.sequence = sequence;
  }

  public isLeaf(): boolean {
    return this.children === null;
  }
}

/** Tunstall variable-to-fixed codec for byte arrays. */
export class TunstallCodec implements BitStreamCodec<number | null> {
  private static readonly PADDING_SYMBOL = 0;
  private readonly codeBits: number;

  /** Creates a Tunstall codec with the given fixed codeword width (1-16 bits). */
  constructor(codeBits: number = 8) {
    if (
      codeBits < 1 ||
      codeBits > 16 ||
      Math.floor(codeBits) !== codeBits
    ) {
      throw new InvalidArgumentError(
        "Code width must be in range 1-16. Width: " + codeBits
      );
    }
    this.codeBits = codeBits;
  }

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes with a Tunstall phrase dictionary. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Tunstall");
    if (length === 0) return;
    const bytes = readBytes(input, length);

    const frequencies: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) frequencies.push(0);
    for (let index = 0; index < bytes.length; index++) {
      frequencies[bytes[index] & 0xff]++;
    }
    if (frequencies[TunstallCodec.PADDING_SYMBOL] === 0) {
      frequencies[TunstallCodec.PADDING_SYMBOL] = 1;
    }
    const alphabet: number[] = [];
    let alphabetSize = 0;
    let totalFrequency = 0;
    for (let symbol = 0; symbol < 256; symbol++) {
      if (frequencies[symbol] > 0) {
        alphabet.push(symbol);
        alphabetSize++;
        totalFrequency += frequencies[symbol];
      }
    }
    const maximumLeaves = 1 << this.codeBits;
    if (alphabetSize > maximumLeaves) {
      throw new InvalidArgumentError(
        "Alphabet size " +
          alphabetSize +
          " exceeds codeword capacity " +
          maximumLeaves +
          ". codeBits: " +
          this.codeBits
      );
    }
    const symbolProbabilities: number[] = [];
    for (let index = 0; index < alphabetSize; index++) {
      symbolProbabilities.push(frequencies[alphabet[index]] / totalFrequency);
    }

    let sequenceCounter = 0;
    const rootChildren: TunstallNode[] = [];
    const leafQueue = new TunstallLeafQueue();
    for (let index = 0; index < alphabetSize; index++) {
      const leaf = new TunstallNode(
        alphabet[index],
        null,
        symbolProbabilities[index],
        sequenceCounter++
      );
      rootChildren.push(leaf);
      leafQueue.push(leaf);
    }
    const root = new TunstallNode(-1, rootChildren, 1.0, sequenceCounter++);
    let leafCount = alphabetSize;
    while (alphabetSize > 1 && !leafQueue.isEmpty()) {
      const bestLeaf = leafQueue.peek() as TunstallNode;
      if (bestLeaf.probability <= 0.0) break;
      if (leafCount + (alphabetSize - 1) > maximumLeaves) break;
      leafQueue.poll();
      const newChildren: TunstallNode[] = [];
      const baseProbability = bestLeaf.probability;
      for (let index = 0; index < alphabetSize; index++) {
        const child = new TunstallNode(
          alphabet[index],
          null,
          baseProbability * symbolProbabilities[index],
          sequenceCounter++
        );
        newChildren.push(child);
        leafQueue.push(child);
      }
      const expanded = new TunstallNode(
        -1,
        newChildren,
        bestLeaf.probability,
        bestLeaf.sequence
      );
      TunstallCodec.replaceChild(root, bestLeaf, expanded);
      leafCount += alphabetSize - 1;
    }

    const leaves: TunstallNode[] = [];
    TunstallCodec.assignCodes(root, leaves);

    writeUnsigned(output, this.codeBits, 8);
    writeUnsigned(output, alphabetSize, 16);
    for (let index = 0; index < alphabetSize; index++) {
      writeUnsigned(output, alphabet[index], 8);
    }
    TunstallCodec.writeTree(output, root, 0);

    let currentNode: TunstallNode | null = root;
    for (let index = 0; index < bytes.length; index++) {
      const symbol = bytes[index] & 0xff;
      currentNode = TunstallCodec.findChild(
        currentNode,
        symbol,
        alphabet,
        alphabetSize
      );
      if (currentNode === null) {
        throw new InvalidArgumentError(
          "Symbol cannot be encoded by Tunstall tree. Symbol: " + symbol
        );
      }
      if (currentNode.isLeaf()) {
        writeUnsigned(output, currentNode.codeIndex, this.codeBits);
        currentNode = root;
      }
    }
    if (currentNode !== root) {
      while (!currentNode.isLeaf()) {
        const paddedChild = TunstallCodec.findChild(
          currentNode,
          TunstallCodec.PADDING_SYMBOL,
          alphabet,
          alphabetSize
        );
        if (paddedChild === null) {
          throw new InvalidArgumentError("Unable to pad partial Tunstall phrase.");
        }
        currentNode = paddedChild;
      }
      writeUnsigned(output, currentNode.codeIndex, this.codeBits);
    }
  }

  /** Decodes the hinted number of bytes from a Tunstall payload. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    if (hint === null || hint === undefined || hint < 0) {
      throw new InvalidArgumentError("Tunstall length hint must be non-negative.");
    }
    const length = checkedIntLength(hint, "Tunstall");
    if (length === 0) return;
    const streamCodeBits = readUnsigned(input, 8);
    if (streamCodeBits < 1 || streamCodeBits > 16) {
      throw new InvalidArgumentError("Code width out of range. Width: " + streamCodeBits);
    }
    const alphabetSize = readUnsigned(input, 16);
    if (alphabetSize < 1 || alphabetSize > 256) {
      throw new InvalidArgumentError("Alphabet size out of range. Size: " + alphabetSize);
    }
    const alphabet: number[] = [];
    for (let index = 0; index < alphabetSize; index++) {
      alphabet.push(readUnsigned(input, 8));
    }
    const root = TunstallCodec.readTree(input, alphabetSize, 0);
    const leafPhrases: number[][] = [];
    const nextCode = { value: 0 };
    TunstallCodec.collectPhrases(root, alphabet, [], leafPhrases, nextCode);
    if (nextCode.value > 1 << streamCodeBits) {
      throw new InvalidArgumentError("Tunstall dictionary exceeds code capacity.");
    }

    let decodedCount = 0;
    while (decodedCount < length) {
      const codeIndex = readUnsigned(input, streamCodeBits);
      if (codeIndex < 0 || codeIndex >= leafPhrases.length) {
        throw new InvalidArgumentError("Tunstall code index out of range. Index: " + codeIndex);
      }
      const phrase = leafPhrases[codeIndex];
      for (let index = 0; index < phrase.length; index++) {
        if (decodedCount >= length) break;
        output.writeByte(phrase[index]);
        decodedCount++;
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
    this.decodeFrom(
      new ByteArrayBitInputStream(bytes),
      output,
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }

  private static replaceChild(
    node: TunstallNode,
    oldChild: TunstallNode,
    newChild: TunstallNode
  ): void {
    if (node.children === null) return;
    for (let index = 0; index < node.children.length; index++) {
      if (node.children[index] === oldChild) {
        node.children[index] = newChild;
        return;
      }
      TunstallCodec.replaceChild(node.children[index], oldChild, newChild);
    }
  }

  private static findChild(
    node: TunstallNode | null,
    symbol: number,
    alphabet: number[],
    alphabetSize: number
  ): TunstallNode | null {
    if (node === null || node.children === null) return null;
    for (let index = 0; index < alphabetSize; index++) {
      if (alphabet[index] === symbol) {
        return node.children[index];
      }
    }
    return null;
  }

  private static assignCodes(node: TunstallNode, leaves: TunstallNode[]): void {
    if (node.isLeaf()) {
      node.codeIndex = leaves.length;
      leaves.push(node);
      return;
    }
    const children = node.children as TunstallNode[];
    for (let index = 0; index < children.length; index++) {
      TunstallCodec.assignCodes(children[index], leaves);
    }
  }

  private static writeTree(
    output: BitOutputStream,
    node: TunstallNode,
    depth: number
  ): void {
    if (depth > 1024) {
      throw new InvalidArgumentError("Tunstall tree is too deep.");
    }
    if (node.isLeaf()) {
      output.writeBit(Bit.FALSE);
      writeUnsigned(output, node.symbol, 8);
      return;
    }
    output.writeBit(Bit.TRUE);
    const children = node.children as TunstallNode[];
    for (let index = 0; index < children.length; index++) {
      TunstallCodec.writeTree(output, children[index], depth + 1);
    }
  }

  private static readTree(
    input: BitInputStream,
    alphabetSize: number,
    depth: number
  ): TunstallNode {
    if (depth > 1024) {
      throw new InvalidArgumentError("Tunstall tree is too deep.");
    }
    const isInternal = input.readBit().value();
    if (!isInternal) {
      const symbol = readUnsigned(input, 8);
      return new TunstallNode(symbol, null, 0.0, 0);
    }
    const children: TunstallNode[] = [];
    for (let index = 0; index < alphabetSize; index++) {
      children.push(TunstallCodec.readTree(input, alphabetSize, depth + 1));
    }
    return new TunstallNode(-1, children, 0.0, 0);
  }

  private static collectPhrases(
    node: TunstallNode,
    alphabet: number[],
    currentPhrase: number[],
    leafPhrases: number[][],
    nextCode: { value: number }
  ): void {
    if (node.isLeaf()) {
      leafPhrases.push(currentPhrase.slice());
      nextCode.value++;
      return;
    }
    const children = node.children as TunstallNode[];
    for (let index = 0; index < children.length; index++) {
      currentPhrase.push(alphabet[index]);
      TunstallCodec.collectPhrases(
        children[index],
        alphabet,
        currentPhrase,
        leafPhrases,
        nextCode
      );
      currentPhrase.pop();
    }
  }
}

/** Priority queue ordering Tunstall leaves by probability then sequence. */
class TunstallLeafQueue {
  private readonly items: TunstallNode[] = [];

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public peek(): TunstallNode | null {
    return this.items.length > 0 ? this.items[0] : null;
  }

  public push(node: TunstallNode): void {
    this.items.push(node);
    let child = this.items.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (TunstallLeafQueue.before(this.items[parent], this.items[child])) break;
      const temp = this.items[parent];
      this.items[parent] = this.items[child];
      this.items[child] = temp;
      child = parent;
    }
  }

  public poll(): TunstallNode | null {
    if (this.items.length === 0) return null;
    const root = this.items[0];
    const last = this.items.pop() as TunstallNode;
    if (this.items.length > 0) {
      this.items[0] = last;
      let parent = 0;
      const size = this.items.length;
      for (;;) {
        const left = parent * 2 + 1;
        if (left >= size) break;
        const right = left + 1;
        let best = left;
        if (
          right < size &&
          TunstallLeafQueue.before(this.items[right], this.items[left])
        ) {
          best = right;
        }
        if (TunstallLeafQueue.before(this.items[parent], this.items[best])) break;
        const temp = this.items[parent];
        this.items[parent] = this.items[best];
        this.items[best] = temp;
        parent = best;
      }
    }
    return root;
  }

  private static before(first: TunstallNode, second: TunstallNode): boolean {
    if (first.probability !== second.probability) {
      return first.probability > second.probability;
    }
    return first.sequence < second.sequence;
  }
}

export default TunstallCodec;
