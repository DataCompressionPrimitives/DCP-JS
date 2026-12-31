import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { isInteger } from "../util/numeric.js";
import { RankSelectBitVector } from "./rank_select_bit_vector.js";

class WaveletNode {
  public readonly low: number;
  public readonly high: number;
  public readonly bits: RankSelectBitVector | null;
  public readonly zero: WaveletNode | null;
  public readonly one: WaveletNode | null;

  constructor(
    low: number,
    high: number,
    bits: RankSelectBitVector | null,
    zero: WaveletNode | null,
    one: WaveletNode | null
  ) {
    this.low = low;
    this.high = high;
    this.bits = bits;
    this.zero = zero;
    this.one = one;
  }

  public isLeaf(): boolean {
    return this.low === this.high;
  }
}

/** Wavelet tree over non-negative integers with access, rank and range-count queries. */
export class WaveletTree {
  private readonly lengthValue: number;
  private readonly maxValueValue: number;
  private readonly root: WaveletNode | null;

  constructor(values: ArrayLike<number> | null | undefined) {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    this.lengthValue = values.length;
    let maximum = 0;
    for (let index = 0; index < values.length; index++) {
      const value = values[index];
      if (!isInteger(value)) {
        throw new InvalidArgumentError("Invalid wavelet value: " + value);
      }
      if (value < 0) {
        throw new InvalidArgumentError("Negative wavelet value: " + value);
      }
      maximum = Math.max(maximum, value);
    }
    this.maxValueValue = maximum;
    this.root = this.lengthValue === 0 ? null : this.build(values, 0, maximum);
  }

  /** Returns the number of values. */
  public size(): number {
    return this.lengthValue;
  }

  /** Returns the largest value in the tree. */
  public maxValue(): number {
    return this.maxValueValue;
  }

  /** Returns the value at an index. */
  public access(index: number): number {
    if (!isInteger(index) || index < 0 || index >= this.lengthValue) {
      throw new IndexOutOfBoundsError("Access index out of range: " + index);
    }
    let node = this.root as WaveletNode;
    let position = index;
    while (!node.isLeaf()) {
      const bits = node.bits as RankSelectBitVector;
      if (bits.get(position)) {
        position = bits.rank1(position);
        node = node.one as WaveletNode;
      } else {
        position = bits.rank0(position);
        node = node.zero as WaveletNode;
      }
    }
    return node.low;
  }

  /** Counts occurrences of value in values[0..position). */
  public rank(value: number, position: number): number {
    if (!isInteger(position) || position < 0 || position > this.lengthValue) {
      throw new IndexOutOfBoundsError("Rank position out of range: " + position);
    }
    if (
      this.root === null ||
      value < this.root.low ||
      value > this.root.high
    ) {
      return 0;
    }
    let node: WaveletNode | null = this.root;
    let currentPosition = position;
    while (node !== null && !node.isLeaf()) {
      const middle = node.low + Math.floor((node.high - node.low) / 2);
      const bits = node.bits as RankSelectBitVector;
      if (value <= middle) {
        currentPosition = bits.rank0(currentPosition);
        node = node.zero;
      } else {
        currentPosition = bits.rank1(currentPosition);
        node = node.one;
      }
    }
    if (node === null) return 0;
    return currentPosition;
  }

  /** Counts occurrences of value over positions [left, right). */
  public rangeCount(value: number, left: number, right: number): number;
  /** Counts values in [lowInclusive, highInclusive] over positions [left, right). */
  public rangeCount(
    lowInclusive: number,
    highInclusive: number,
    left: number,
    right: number
  ): number;
  public rangeCount(
    first: number,
    second: number,
    third: number,
    fourth?: number
  ): number {
    if (fourth === undefined) {
      return this.rank(first, third) - this.rank(first, second);
    }
    const lowInclusive = first;
    const highInclusive = second;
    const left = third;
    const right = fourth;
    if (lowInclusive > highInclusive) {
      throw new InvalidArgumentError("Range low must not exceed high.");
    }
    this.validateRange(left, right);
    if (
      this.root === null ||
      highInclusive < 0 ||
      lowInclusive > this.maxValueValue
    ) {
      return 0;
    }
    return (
      WaveletTree.countLessOrEqual(this.root, highInclusive, left, right) -
      WaveletTree.countLessOrEqual(this.root, lowInclusive - 1, left, right)
    );
  }

  /** Returns the 0-based k-th smallest value over positions [left, right). */
  public quantile(left: number, right: number, k: number): number {
    this.validateRange(left, right);
    if (
      this.root === null ||
      !isInteger(k) ||
      k < 0 ||
      k >= right - left
    ) {
      throw new InvalidArgumentError(
        "Quantile k out of range: " + k + " Range size: " + (right - left)
      );
    }
    let node: WaveletNode = this.root;
    let currentLeft = left;
    let currentRight = right;
    let remaining = k;
    while (!node.isLeaf()) {
      const bits = node.bits as RankSelectBitVector;
      const zeroLeft = bits.rank0(currentLeft);
      const zeroRight = bits.rank0(currentRight);
      const zeroCount = zeroRight - zeroLeft;
      if (remaining < zeroCount) {
        currentLeft = zeroLeft;
        currentRight = zeroRight;
        node = node.zero as WaveletNode;
      } else {
        remaining -= zeroCount;
        currentLeft = bits.rank1(currentLeft);
        currentRight = bits.rank1(currentRight);
        node = node.one as WaveletNode;
      }
    }
    return node.low;
  }

  private static countLessOrEqual(
    node: WaveletNode | null,
    value: number,
    left: number,
    right: number
  ): number {
    if (node === null || left >= right || value < node.low) return 0;
    if (node.high <= value) return right - left;
    if (node.isLeaf()) return node.low <= value ? right - left : 0;
    const bits = node.bits as RankSelectBitVector;
    const zeroLeft = bits.rank0(left);
    const zeroRight = bits.rank0(right);
    const oneLeft = bits.rank1(left);
    const oneRight = bits.rank1(right);
    return (
      WaveletTree.countLessOrEqual(node.zero, value, zeroLeft, zeroRight) +
      WaveletTree.countLessOrEqual(node.one, value, oneLeft, oneRight)
    );
  }

  private validateRange(left: number, right: number): void {
    if (
      !isInteger(left) ||
      !isInteger(right) ||
      left < 0 ||
      right < left ||
      right > this.lengthValue
    ) {
      throw new IndexOutOfBoundsError(
        "Range out of bounds. Left: " +
          left +
          " Right: " +
          right +
          " Length: " +
          this.lengthValue
      );
    }
  }

  private build(values: ArrayLike<number>, low: number, high: number): WaveletNode {
    if (low === high) {
      return new WaveletNode(low, high, null, null, null);
    }
    const middle = low + Math.floor((high - low) / 2);
    const bits: boolean[] = [];
    let zeros = 0;
    for (let index = 0; index < values.length; index++) {
      const isOne = values[index] > middle;
      bits.push(isOne);
      if (!isOne) zeros++;
    }
    const zeroValues: number[] = [];
    const oneValues: number[] = [];
    for (let index = 0; index < values.length; index++) {
      if (values[index] > middle) {
        oneValues.push(values[index]);
      } else {
        zeroValues.push(values[index]);
      }
    }
    const zero = zeros === 0 ? null : this.build(zeroValues, low, middle);
    const one =
      oneValues.length === 0
        ? null
        : this.build(oneValues, middle + 1, high);
    return new WaveletNode(low, high, new RankSelectBitVector(bits), zero, one);
  }
}

export default WaveletTree;
