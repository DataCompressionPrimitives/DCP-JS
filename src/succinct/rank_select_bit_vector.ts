import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { isInteger } from "../util/numeric.js";

function popcount32(value: number): number {
  let v = value >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  v = (v + (v >>> 4)) & 0x0f0f0f0f;
  return (v * 0x01010101) >>> 24;
}

function trailingZeros32(value: number): number {
  let v = value >>> 0;
  if (v === 0) return 32;
  let count = 0;
  if ((v & 0xffff) === 0) {
    count += 16;
    v = v >>> 16;
  }
  if ((v & 0xff) === 0) {
    count += 8;
    v = v >>> 8;
  }
  if ((v & 0xf) === 0) {
    count += 4;
    v = v >>> 4;
  }
  if ((v & 0x3) === 0) {
    count += 2;
    v = v >>> 2;
  }
  if ((v & 0x1) === 0) {
    count += 1;
  }
  return count;
}

/** Bit vector with rank (1s before a position) and select (position of the k-th 1 or 0). */
export class RankSelectBitVector {
  private readonly lengthValue: number;
  private readonly words: Uint32Array;
  private readonly wordRanks: number[];

  constructor(bits: ArrayLike<boolean> | null | undefined) {
    if (bits === null || bits === undefined) {
      throw new InvalidArgumentError("Bits must not be null.");
    }
    const count = bits.length;
    if (!isInteger(count) || count < 0) {
      throw new InvalidArgumentError("Invalid bit vector length: " + count);
    }
    this.lengthValue = count;
    const wordCount = Math.ceil(count / 32);
    this.words = new Uint32Array(wordCount);
    for (let index = 0; index < count; index++) {
      if (bits[index]) {
        const word = index >>> 5;
        const bit = index & 31;
        this.words[word] = (this.words[word] | (1 << bit)) >>> 0;
      }
    }
    this.wordRanks = [0];
    for (let word = 0; word < this.words.length; word++) {
      this.wordRanks.push(this.wordRanks[word] + popcount32(this.words[word]));
    }
  }

  /** Returns the bit vector length. */
  public length(): number {
    return this.lengthValue;
  }

  /** Returns the number of set bits. */
  public cardinality(): number {
    return this.wordRanks[this.wordRanks.length - 1];
  }

  /** Returns the bit at an index. */
  public get(index: number): boolean {
    this.validateIndex(index);
    const word = index >>> 5;
    const bit = index & 31;
    return ((this.words[word] >>> bit) & 1) !== 0;
  }

  /** Counts one bits in positions [0, position). */
  public rank1(position: number): number {
    this.validatePosition(position);
    if (position === 0) return 0;
    const word = (position - 1) >>> 5;
    const used = position - word * 32;
    const mask = Math.pow(2, used) - 1;
    return this.wordRanks[word] + popcount32((this.words[word] & mask) >>> 0);
  }

  /** Counts zero bits in positions [0, position). */
  public rank0(position: number): number {
    const ones = this.rank1(position);
    return position - ones;
  }

  /** Returns the zero-based position of the given 1-based one occurrence. */
  public select1(occurrence: number): number {
    return this.select(true, occurrence);
  }

  /** Returns the zero-based position of the given 1-based zero occurrence. */
  public select0(occurrence: number): number {
    return this.select(false, occurrence);
  }

  private select(one: boolean, occurrence: number): number {
    const totalOnes = this.rank1(this.lengthValue);
    const total = one ? totalOnes : this.lengthValue - totalOnes;
    if (!isInteger(occurrence) || occurrence < 1 || occurrence > total) {
      throw new InvalidArgumentError(
        "Select occurrence out of range: " + occurrence + " Total: " + total
      );
    }
    let low = 0;
    let high = this.words.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.countUpToWord(one, middle) >= occurrence) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    const wordIndex = low;
    let remaining = occurrence - this.countUpToWord(one, wordIndex - 1);
    let word = one ? this.words[wordIndex] >>> 0 : (~this.words[wordIndex]) >>> 0;
    if (!one && wordIndex === this.words.length - 1 && (this.lengthValue & 31) !== 0) {
      const validBits = this.lengthValue & 31;
      const mask = Math.pow(2, validBits) - 1;
      word = (word & mask) >>> 0;
    }
    for (let count = 1; count < remaining; count++) {
      word = (word & (word - 1)) >>> 0;
    }
    return wordIndex * 32 + trailingZeros32(word);
  }

  private countUpToWord(one: boolean, wordIndex: number): number {
    if (wordIndex < 0) return 0;
    const ones = this.wordRanks[wordIndex + 1];
    const bits = Math.min(this.lengthValue, (wordIndex + 1) * 32);
    return one ? ones : bits - ones;
  }

  private validateIndex(index: number): void {
    if (!isInteger(index) || index < 0 || index >= this.lengthValue) {
      throw new IndexOutOfBoundsError("Index out of range: " + index);
    }
  }

  private validatePosition(position: number): void {
    if (!isInteger(position) || position < 0 || position > this.lengthValue) {
      throw new IndexOutOfBoundsError("Position out of range: " + position);
    }
  }
}

export default RankSelectBitVector;
