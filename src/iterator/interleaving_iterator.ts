import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { isInteger } from "../util/numeric.js";

/** Minimal iterator contract used by container iterators. */
export interface IteratorLike<T> {
  hasNext(): boolean;
  next(): T;
}

/** An object exposing an iterator() factory. */
export interface IterableLike<T> {
  iterator(): IteratorLike<T>;
}

/** Accepted source shape for interleaving. */
export type InterleavingSource<T> = ArrayLike<T> | IteratorLike<T> | IterableLike<T>;

function isSourceListElement(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Object.prototype.toString.call(value) === "[object Array]") return true;
  if (typeof value !== "object") return false;
  const candidate = value as {
    iterator?: unknown;
    hasNext?: unknown;
    length?: unknown;
  };
  return (
    typeof candidate.iterator === "function" ||
    typeof candidate.hasNext === "function" ||
    typeof candidate.length === "number"
  );
}

function createIterator<T>(source: unknown): IteratorLike<T> {
  if (source === null || source === undefined) {
    throw new InvalidArgumentError("Source must not be null.");
  }
  if (typeof source === "object" || typeof source === "string") {
    const iterable = source as {
      iterator?: () => IteratorLike<T>;
      hasNext?: () => boolean;
      next?: () => T;
      length?: number;
    };
    if (typeof iterable.iterator === "function") {
      const created = iterable.iterator();
      if (created === null || created === undefined) {
        throw new InvalidArgumentError("Source iterator must not be null.");
      }
      return created;
    }
    if (typeof iterable.hasNext === "function" && typeof iterable.next === "function") {
      return iterable as IteratorLike<T>;
    }
    if (typeof iterable.length === "number") {
      const sequence = source as ArrayLike<T>;
      let position = 0;
      return {
        hasNext: function (): boolean {
          return position < sequence.length;
        },
        next: function (): T {
          if (position >= sequence.length) {
            throw new InvalidStateError("Source iterator exhausted.");
          }
          return sequence[position++];
        }
      };
    }
  }
  throw new InvalidArgumentError("Source is not iterable.");
}

/** Interleaves multiple iterables in round-robin chunks of a configurable size. */
export class InterleavingIterator<T> implements IteratorLike<T> {
  private readonly iterators: IteratorLike<T>[] = [];
  private readonly chunkSize: number;
  private currentSource = -1;
  private remainingInChunk = 0;

  constructor(chunkSize: number, ...sources: unknown[]) {
    if (!isInteger(chunkSize) || chunkSize < 1) {
      throw new InvalidArgumentError(
        "Chunk size must be >= 1. ChunkSize: " + chunkSize
      );
    }
    if (sources === null || sources === undefined) {
      throw new InvalidArgumentError("Sources must not be null.");
    }
    let sourceList: unknown[];
    if (
      sources.length === 1 &&
      Object.prototype.toString.call(sources[0]) === "[object Array]" &&
      ((sources[0] as unknown[]).length === 0 ||
        isSourceListElement((sources[0] as unknown[])[0]))
    ) {
      sourceList = sources[0] as unknown[];
    } else {
      sourceList = sources;
    }
    for (let index = 0; index < sourceList.length; index++) {
      const source = sourceList[index];
      if (source === null || source === undefined) {
        throw new InvalidArgumentError("Source must not be null.");
      }
      this.iterators.push(createIterator<T>(source));
    }
    this.chunkSize = chunkSize;
  }

  private advanceToAvailable(): boolean {
    if (this.iterators.length === 0) return false;
    if (this.remainingInChunk > 0 && this.iterators[this.currentSource].hasNext()) {
      return true;
    }
    for (let attempt = 0; attempt < this.iterators.length; attempt++) {
      this.currentSource = (this.currentSource + 1) % this.iterators.length;
      if (this.iterators[this.currentSource].hasNext()) {
        this.remainingInChunk = this.chunkSize;
        return true;
      }
    }
    return false;
  }

  /** Reports whether an element is available. */
  public hasNext(): boolean {
    return this.advanceToAvailable();
  }

  /** Returns the next interleaved element. */
  public next(): T {
    if (!this.advanceToAvailable()) {
      throw new InvalidStateError("Interleaving iterator exhausted.");
    }
    this.remainingInChunk--;
    return this.iterators[this.currentSource].next();
  }
}

export default InterleavingIterator;
