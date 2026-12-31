import { InvalidArgumentError } from "../errors.js";
import { isInteger } from "../util/numeric.js";

class TrieChild<T> {
  public readonly token: T;
  public readonly node: TrieNode<T>;

  constructor(token: T, node: TrieNode<T>) {
    this.token = token;
    this.node = node;
  }
}

class TrieNode<T> {
  public readonly children: TrieChild<T>[] = [];
  public terminal = false;
  public value = -1;
}

function tokensEqual<T>(first: T, second: T): boolean {
  if (first === second) return true;
  if (first === null || first === undefined || second === null || second === undefined) {
    return false;
  }
  const candidate = first as { equals?: (other: unknown) => boolean };
  if (typeof candidate.equals === "function") {
    return candidate.equals(second);
  }
  return false;
}

/** Generic token trie supporting insertion, lookup, prefix lookup and longest-prefix search. */
export class Trie<T> {
  private readonly root = new TrieNode<T>();
  private sizeValue = 0;

  constructor() {}

  private findChild(node: TrieNode<T>, token: T): TrieNode<T> | null {
    for (let index = 0; index < node.children.length; index++) {
      if (tokensEqual(node.children[index].token, token)) {
        return node.children[index].node;
      }
    }
    return null;
  }

  /** Inserts a token sequence with an optional length and terminal code. */
  public insert(value: ArrayLike<T> | null | undefined, length?: number, code?: number): void {
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    const resolvedLength = length === undefined ? value.length : length;
    const resolvedCode = code === undefined ? -1 : code;
    if (!isInteger(resolvedLength) || resolvedLength < 0 || resolvedLength > value.length) {
      throw new InvalidArgumentError("Invalid sequence length: " + resolvedLength);
    }
    let node = this.root;
    for (let index = 0; index < resolvedLength; index++) {
      const token = value[index];
      if (token === null || token === undefined) {
        throw new InvalidArgumentError("Trie tokens must not be null.");
      }
      let child = this.findChild(node, token);
      if (child === null) {
        child = new TrieNode<T>();
        node.children.push(new TrieChild<T>(token, child));
      }
      node = child;
    }
    if (!node.terminal) {
      node.terminal = true;
      this.sizeValue++;
    }
    node.value = resolvedCode;
  }

  /** Reports whether the exact sequence is a terminal entry. */
  public contains(value: ArrayLike<T> | null | undefined): boolean {
    if (value === null || value === undefined) return false;
    const node = this.findNode(value, value.length);
    return node !== null && node.terminal;
  }

  /** Reports whether any entry begins with the sequence. */
  public startsWith(prefix: ArrayLike<T> | null | undefined): boolean {
    if (prefix === null || prefix === undefined) return false;
    return this.findNode(prefix, prefix.length) !== null;
  }

  /** Returns the terminal code for a sequence, or -1 when absent. */
  public codeFor(value: ArrayLike<T> | null | undefined, length?: number): number {
    if (value === null || value === undefined) return -1;
    const resolvedLength = length === undefined ? value.length : length;
    const node = this.findNode(value, resolvedLength);
    return node !== null && node.terminal ? node.value : -1;
  }

  /** Returns the longest prefix length found in the trie starting at offset. */
  public longestPrefixLength(input: ArrayLike<T> | null | undefined, offset: number): number {
    if (
      input === null ||
      input === undefined ||
      !isInteger(offset) ||
      offset < 0 ||
      offset > input.length
    ) {
      throw new InvalidArgumentError("Invalid input or offset.");
    }
    let node: TrieNode<T> | null = this.root;
    let matchedLength = 0;
    while (offset + matchedLength < input.length) {
      const token = input[offset + matchedLength];
      if (token === null || token === undefined) break;
      node = this.findChild(node, token);
      if (node === null) break;
      matchedLength++;
    }
    return matchedLength;
  }

  private findNode(value: ArrayLike<T> | null | undefined, length: number): TrieNode<T> | null {
    if (
      value === null ||
      value === undefined ||
      !isInteger(length) ||
      length < 0 ||
      length > value.length
    ) {
      return null;
    }
    let node: TrieNode<T> = this.root;
    for (let index = 0; index < length; index++) {
      const token = value[index];
      if (token === null || token === undefined) return null;
      const child = this.findChild(node, token);
      if (child === null) return null;
      node = child;
    }
    return node;
  }

  /** Removes all entries from the trie. */
  public clear(): void {
    this.root.children.length = 0;
    this.root.terminal = false;
    this.root.value = -1;
    this.sizeValue = 0;
  }

  /** Returns the number of terminal entries. */
  public size(): number {
    return this.sizeValue;
  }
}

export default Trie;
