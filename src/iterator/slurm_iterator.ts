import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { isInteger } from "../util/numeric.js";
import { IteratorLike } from "./interleaving_iterator.js";

function gcd(first: number, second: number): number {
  let a = Math.abs(first);
  let b = Math.abs(second);
  while (b !== 0) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

function defaultStride(size: number): number {
  if (size <= 1) return 1;
  let candidate = Math.max(1, Math.floor(size / 2));
  while (gcd(size, candidate) !== 1) {
    candidate++;
  }
  return candidate;
}

/** Strided permutation ("slurm") iterator over the index range [0, size). */
export class SlurmIterator implements IteratorLike<number> {
  private readonly size: number;
  private readonly stride: number;
  private count = 0;
  private current = 0;

  constructor(size: number, stride?: number) {
    if (!isInteger(size) || size < 0) {
      throw new InvalidArgumentError("Size cannot be negative. Size: " + size);
    }
    const resolvedStride = stride === undefined ? defaultStride(size) : stride;
    if (!isInteger(resolvedStride) || (size > 0 && (resolvedStride < 1 || gcd(size, resolvedStride) !== 1))) {
      throw new InvalidArgumentError(
        "Stride must be positive and coprime to size. Size: " +
          size +
          " Stride: " +
          resolvedStride
      );
    }
    this.size = size;
    this.stride = resolvedStride;
  }

  /** Reports whether another index remains. */
  public hasNext(): boolean {
    return this.count < this.size;
  }

  /** Returns the next permuted index. */
  public next(): number {
    if (!this.hasNext()) {
      throw new InvalidStateError("Slurm iterator exhausted.");
    }
    const value = this.current;
    this.current = (this.current + this.stride) % this.size;
    this.count++;
    return value;
  }
}

export default SlurmIterator;
