import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { Symbol } from "./symbol.js";
import { SymbolIterator } from "./symbol_iterator.js";
import type { IteratorLike } from "../iterator/interleaving_iterator.js";

function keysEqual(first: unknown, second: unknown): boolean {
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

/** Multiton registry for unique Symbol instances. */
export class SymbolMultiton<K, S extends Symbol> {
  private readonly creator: (key: K) => S;
  private readonly keys: K[] = [];
  private readonly symbolsList: S[] = [];

  constructor(creator: (key: K) => S) {
    if (creator === null || creator === undefined) {
      throw new InvalidArgumentError("Symbol creator must not be null.");
    }
    this.creator = creator;
  }

  private indexOfKey(key: K): number {
    for (let index = 0; index < this.keys.length; index++) {
      if (keysEqual(this.keys[index], key)) return index;
    }
    return -1;
  }

  private indexOfSymbol(symbol: S): number {
    for (let index = 0; index < this.symbolsList.length; index++) {
      if (this.symbolsList[index] === symbol) return index;
    }
    return -1;
  }

  /** Returns the existing symbol for a key or creates and registers a new one. */
  public intern(key: K): S {
    if (key === null || key === undefined) {
      throw new InvalidArgumentError("Symbol key must not be null.");
    }
    const existingIndex = this.indexOfKey(key);
    if (existingIndex >= 0) {
      return this.symbolsList[existingIndex];
    }
    const created = this.creator(key);
    if (created === null || created === undefined) {
      throw new InvalidArgumentError("Symbol creator returned null.");
    }
    if (this.indexOfSymbol(created) >= 0) {
      throw new InvalidArgumentError("Symbol creator reused an existing symbol.");
    }
    this.keys.push(key);
    this.symbolsList.push(created);
    return created;
  }

  /** Returns the symbol registered for a key, or null when absent. */
  public get(key: K): S | null {
    const index = this.indexOfKey(key);
    return index < 0 ? null : this.symbolsList[index];
  }

  /** Returns the key associated with a registered symbol instance. */
  public keyOf(symbol: S): K {
    const index = this.indexOfSymbol(symbol);
    if (index < 0) {
      throw new InvalidArgumentError("Symbol is not registered in this multiton.");
    }
    return this.keys[index];
  }

  /** Reports whether this exact symbol instance is registered. */
  public contains(symbol: S): boolean {
    return this.indexOfSymbol(symbol) >= 0;
  }

  /** Reports whether a key is registered. */
  public containsKey(key: K): boolean {
    return this.indexOfKey(key) >= 0;
  }

  /** Returns the number of registered symbols. */
  public size(): number {
    return this.symbolsList.length;
  }

  /** Returns a copy of the registered symbols in insertion order. */
  public symbols(): S[] {
    return this.symbolsList.slice();
  }

  /** Returns an iterator over registered symbols or over keys interned in order. */
  public iterator(keys?: unknown): IteratorLike<S> {
    if (keys === undefined) {
      const snapshot = this.symbolsList.slice();
      let position = 0;
      return {
        hasNext: function (): boolean {
          return position < snapshot.length;
        },
        next: function (): S {
          if (position >= snapshot.length) {
            throw new InvalidStateError("Symbol multiton iterator exhausted.");
          }
          return snapshot[position++];
        }
      };
    }
    return new SymbolIterator<K, S>(this, keys);
  }
}

export default SymbolMultiton;
