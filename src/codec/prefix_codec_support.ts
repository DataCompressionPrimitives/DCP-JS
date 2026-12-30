import { BITS_IN_A_BYTE, MAXIMUM_SYMBOL_VALUE, SYMBOL_COUNT } from "../constants.js";
import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";

const MAXIMUM_TREE_DEPTH = SYMBOL_COUNT;

/** A node of a serialized prefix-code tree. */
export class PrefixNode {
  public readonly symbol: number;
  public readonly weight: number;
  public readonly minSymbol: number;
  public readonly left: PrefixNode | null;
  public readonly right: PrefixNode | null;

  constructor(symbol: number, weight: number, minSymbol: number, left: PrefixNode | null, right: PrefixNode | null) {
    this.symbol = symbol;
    this.weight = weight;
    this.minSymbol = minSymbol;
    this.left = left;
    this.right = right;
  }

/** Provides the leaf operation. */
  public static leaf(symbol: number, weight: number): PrefixNode {
    return new PrefixNode(symbol, weight, symbol, null, null);
  }

/** Provides the internal operation. */
  public static internal(left: PrefixNode, right: PrefixNode): PrefixNode {
    return new PrefixNode(-1, left.weight + right.weight, Math.min(left.minSymbol, right.minSymbol), left, right);
  }

/** Reports whether the leaf condition holds. */
  public isLeaf(): boolean {
    return this.left === null && this.right === null;
  }
}

/** Shared prefix-code tree serialization and payload helpers. */
export class PrefixCodecSupport {
/** Encodes the input using this codec or helper. */
  public encodePrefixPayload(bitOutputStream: BitOutputStream, data: Uint8Array, root: PrefixNode | null): void {
    if (data.length === 0) return;
    if (root === null) {
      throw new InvalidArgumentError("Tree must not be null for non-empty input.");
    }
    this.writeTree(bitOutputStream, root, 0);
    const codePaths = this.buildCodePaths(root);
    for (let index = 0; index < data.length; index++) {
      const symbol = data[index] & 0xff;
      const codePath = codePaths[symbol];
      if (codePath === null || codePath === undefined) {
        throw new InvalidArgumentError("Symbol not present in code table. Symbol: " + symbol);
      }
      for (let pathIter = 0; pathIter < codePath.length; pathIter++) {
        bitOutputStream.writeBit(codePath.charAt(pathIter) === "1" ? Bit.TRUE : Bit.FALSE);
      }
    }
  }

/** Decodes the input using this codec or helper. */
  public decodePrefixPayload(bitInputStream: BitInputStream, bitOutputStream: BitOutputStream, length: number): void {
    if (length === 0) return;
    const root = this.readTree(bitInputStream, 0);
    for (let index = 0; index < length; index++) {
      bitOutputStream.writeByte(this.decodeSymbol(bitInputStream, root));
    }
  }

/** Builds the tree from frequencies. */
  public static buildTreeFromFrequencies(frequencies: ArrayLike<number>): PrefixNode | null {
    const queue: PrefixNode[] = [];
    const push = (node: PrefixNode): void => {
      queue.push(node);
      let child = queue.length - 1;
      while (child > 0) {
        const parent = (child - 1) >> 1;
        if (PrefixCodecSupport.compare(queue[parent], queue[child]) <= 0) break;
        const temp = queue[parent];
        queue[parent] = queue[child];
        queue[child] = temp;
        child = parent;
      }
    };
    const pop = (): PrefixNode => {
      const root = queue[0];
      const last = queue.pop() as PrefixNode;
      if (queue.length > 0) {
        queue[0] = last;
        let parent = 0;
        const size = queue.length;
        for (;;) {
          const left = parent * 2 + 1;
          if (left >= size) break;
          const right = left + 1;
          let best = left;
          if (right < size && PrefixCodecSupport.compare(queue[right], queue[left]) < 0) best = right;
          if (PrefixCodecSupport.compare(queue[parent], queue[best]) <= 0) break;
          const temp = queue[parent];
          queue[parent] = queue[best];
          queue[best] = temp;
          parent = best;
        }
      }
      return root;
    };
    for (let symbol = 0; symbol < SYMBOL_COUNT; symbol++) {
      const weight = frequencies[symbol] || 0;
      if (weight > 0) push(PrefixNode.leaf(symbol, weight));
    }
    while (queue.length > 1) {
      const first = pop();
      const second = pop();
      push(PrefixNode.internal(first, second));
    }
    return queue.length > 0 ? pop() : null;
  }

/** Provides the compare operation. */
  public static compare(first: PrefixNode, second: PrefixNode): number {
    if (first.weight !== second.weight) return first.weight < second.weight ? -1 : 1;
    if (first.minSymbol !== second.minSymbol) return first.minSymbol < second.minSymbol ? -1 : 1;
    return 0;
  }

  private writeTree(bitOutputStream: BitOutputStream, node: PrefixNode, depth: number): void {
    if (depth > MAXIMUM_TREE_DEPTH) {
      throw new InvalidArgumentError("Prefix tree is too deep.");
    }
    if (node.isLeaf()) {
      bitOutputStream.writeBit(Bit.FALSE);
      new UnsignedInteger(node.symbol, BITS_IN_A_BYTE).writeTo(bitOutputStream);
    } else {
      bitOutputStream.writeBit(Bit.TRUE);
      this.writeTree(bitOutputStream, node.left as PrefixNode, depth + 1);
      this.writeTree(bitOutputStream, node.right as PrefixNode, depth + 1);
    }
  }

  private readTree(bitInputStream: BitInputStream, depth: number): PrefixNode {
    if (depth > MAXIMUM_TREE_DEPTH) {
      throw new InvalidArgumentError("Prefix tree is too deep.");
    }
    const isInternal = bitInputStream.readBit().value();
    if (!isInternal) {
      const symbol = new UnsignedInteger(BITS_IN_A_BYTE).readFrom(bitInputStream).value();
      return PrefixNode.leaf(symbol, 0);
    }
    const left = this.readTree(bitInputStream, depth + 1);
    const right = this.readTree(bitInputStream, depth + 1);
    return PrefixNode.internal(left, right);
  }

  private buildCodePaths(root: PrefixNode): Array<string | null> {
    const codePaths: Array<string | null> = [];
    for (let index = 0; index < SYMBOL_COUNT; index++) codePaths.push(null);
    this.fillCodePaths(root, "", codePaths);
    return codePaths;
  }

  private fillCodePaths(node: PrefixNode, prefix: string, codePaths: Array<string | null>): void {
    if (node.isLeaf()) {
      if (node.symbol < 0 || node.symbol > MAXIMUM_SYMBOL_VALUE) {
        throw new InvalidArgumentError("Symbol out of range. Symbol: " + node.symbol);
      }
      codePaths[node.symbol] = prefix;
      return;
    }
    this.fillCodePaths(node.left as PrefixNode, prefix + "0", codePaths);
    this.fillCodePaths(node.right as PrefixNode, prefix + "1", codePaths);
  }

  private decodeSymbol(bitInputStream: BitInputStream, root: PrefixNode): number {
    let node: PrefixNode | null = root;
    while (!node.isLeaf()) {
      node = bitInputStream.readBit().value() ? node.right : node.left;
      if (node === null) {
        throw new InvalidStateError("Invalid prefix code in stream.");
      }
    }
    return node.symbol;
  }
}

export default PrefixCodecSupport;
