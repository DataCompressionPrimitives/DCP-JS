import { InvalidArgumentError } from "../errors.js";

class TrieNode<T> {
  public readonly children: { [key: string]: TrieNode<T> };
  public terminal = false;
  public value = -1;

  constructor() {
    this.children = Object.create(null) as { [key: string]: TrieNode<T> };
  }
}

function tokenKey(token: unknown): string {
  if (token === null || token === undefined) {
    throw new InvalidArgumentError("Trie tokens must not be null.");
  }
  return typeof token + ":" + String(token);
}

/** Generic token trie supporting exact, prefix and longest-prefix lookups. */
export class Trie<T> {
  private readonly root = new TrieNode<T>();
  private itemCount = 0;

  /** Inserts a token sequence, optionally truncated to length and carrying a code. */
  public insert(value: ArrayLike<T> | null | undefined, length?: number, code?: number): void {
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    const count = length === undefined ? value.length : length;
    if (count < 0 || count > value.length) {
      throw new InvalidArgumentError("Invalid sequence length: " + count);
    }
    let node = this.root;
    for (let index = 0; index < count; index++) {
      const key = tokenKey(value[index]);
      let child = node.children[key];
      if (child === undefined) {
        child = new TrieNode<T>();
        node.children[key] = child;
      }
      node = child;
    }
    if (!node.terminal) {
      node.terminal = true;
      this.itemCount++;
    }
    node.value = code === undefined ? -1 : code;
  }

  /** Reports whether the exact token sequence exists in the trie. */
  public contains(value: ArrayLike<T> | null | undefined): boolean {
    if (value === null || value === undefined) return false;
    const node = this.findNode(value, value.length);
    return node !== null && node.terminal;
  }

  /** Reports whether the token sequence is a prefix in the trie. */
  public startsWith(prefix: ArrayLike<T> | null | undefined): boolean {
    if (prefix === null || prefix === undefined) return false;
    return this.findNode(prefix, prefix.length) !== null;
  }

  /** Returns the stored code for a token sequence, or -1 when absent. */
  public codeFor(value: ArrayLike<T> | null | undefined, length: number): number {
    if (value === null || value === undefined) return -1;
    const node = this.findNode(value, length);
    return node !== null && node.terminal ? node.value : -1;
  }

  /** Returns the longest prefix length present in the trie from an offset. */
  public longestPrefixLength(input: ArrayLike<T> | null | undefined, offset: number): number {
    if (input === null || input === undefined || offset < 0 || offset > input.length) {
      throw new InvalidArgumentError("Invalid input or offset.");
    }
    let node: TrieNode<T> | undefined = this.root;
    let length = 0;
    while (offset + length < input.length) {
      const token = input[offset + length];
      if (token === null || token === undefined) break;
      node = node.children[tokenKey(token)];
      if (node === undefined) break;
      length++;
    }
    return length;
  }

  /** Removes every token sequence from the trie. */
  public clear(): void {
    const root = this.root as unknown as { children: { [key: string]: TrieNode<T> } };
    root.children = Object.create(null) as { [key: string]: TrieNode<T> };
    this.itemCount = 0;
  }

  /** Returns the number of terminal token sequences. */
  public size(): number {
    return this.itemCount;
  }

  private findNode(value: ArrayLike<T>, length: number): TrieNode<T> | null {
    if (value === null || value === undefined || length < 0 || length > value.length) return null;
    let node: TrieNode<T> = this.root;
    for (let index = 0; index < length; index++) {
      const token = value[index];
      if (token === null || token === undefined) return null;
      const child: TrieNode<T> | undefined = node.children[tokenKey(token)];
      if (child === undefined) return null;
      node = child;
    }
    return node;
  }
}

export default Trie;
