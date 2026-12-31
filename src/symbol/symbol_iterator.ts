import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { Symbol } from "./symbol.js";
import type { SymbolMultiton } from "./symbol_multiton.js";
import type { IteratorLike } from "../iterator/interleaving_iterator.js";

/** Lazily interns a key iterator through a SymbolMultiton. */
export class SymbolIterator<K, S extends Symbol> implements IteratorLike<S> {
  private readonly multiton: SymbolMultiton<K, S>;
  private readonly keys: IteratorLike<K>;

  constructor(multiton: SymbolMultiton<K, S>, keys: unknown) {
    if (multiton === null || multiton === undefined) {
      throw new InvalidArgumentError("Multiton and key iterator must not be null.");
    }
    if (keys === null || keys === undefined) {
      throw new InvalidArgumentError("Multiton and key iterator must not be null.");
    }
    this.multiton = multiton;
    this.keys = SymbolIterator.normalizeKeys<K>(keys);
  }

  private static normalizeKeys<K>(keys: unknown): IteratorLike<K> {
    if (keys === null || keys === undefined) {
      throw new InvalidArgumentError("Key iterator must not be null.");
    }
    const candidate = keys as {
      iterator?: () => IteratorLike<K>;
      hasNext?: () => boolean;
      next?: () => K;
      length?: number;
    };
    if (typeof candidate.hasNext === "function" && typeof candidate.next === "function") {
      return candidate as IteratorLike<K>;
    }
    if (typeof candidate.iterator === "function") {
      return candidate.iterator();
    }
    if (typeof candidate.length === "number") {
      const sequence = keys as ArrayLike<K>;
      let position = 0;
      return {
        hasNext: function (): boolean {
          return position < sequence.length;
        },
        next: function (): K {
          if (position >= sequence.length) {
            throw new InvalidStateError("Key iterator exhausted.");
          }
          return sequence[position++];
        }
      };
    }
    throw new InvalidArgumentError("Keys must be an iterator or iterable.");
  }

  /** Reports whether more keys remain. */
  public hasNext(): boolean {
    return this.keys.hasNext();
  }

  /** Returns the interned symbol for the next key. */
  public next(): S {
    return this.multiton.intern(this.keys.next());
  }
}

export default SymbolIterator;
