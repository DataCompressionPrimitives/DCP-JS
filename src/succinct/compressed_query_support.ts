import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { isInteger } from "../util/numeric.js";
import { WaveletTree } from "./wavelet_tree.js";
import { RankSelectBitVector } from "./rank_select_bit_vector.js";

/** Structural contract for the sorted bitmap queries supported here. */
export interface RoaringBitmapLike {
  toArray(): ArrayLike<number>;
  contains(value: number): boolean;
}

/** Query helpers over compact data structures for range counts, quantiles and equality filters. */
export class CompressedQuerySupport {
  private constructor() {}

  /** Counts values in a range over [left, right) on a wavelet tree. */
  public static rangeCount(
    tree: WaveletTree,
    lowInclusive: number,
    highInclusive: number,
    left: number,
    right: number
  ): number;
  /** Counts bitmap values in [lowInclusive, highInclusive]. */
  public static rangeCount(
    bitmap: RoaringBitmapLike,
    lowInclusive: number,
    highInclusive: number
  ): number;
  public static rangeCount(
    target: WaveletTree | RoaringBitmapLike | null | undefined,
    lowInclusive: number,
    highInclusive: number,
    left?: number,
    right?: number
  ): number {
    if (left !== undefined || right !== undefined) {
      if (target === null || target === undefined || !(target instanceof WaveletTree)) {
        throw new InvalidArgumentError("Wavelet tree must not be null.");
      }
      if (left === undefined || right === undefined) {
        throw new InvalidArgumentError("Wavelet tree range requires left and right.");
      }
      return target.rangeCount(lowInclusive, highInclusive, left, right);
    }
    if (target === null || target === undefined) {
      throw new InvalidArgumentError("Roaring bitmap must not be null.");
    }
    const bitmap = target as RoaringBitmapLike;
    if (typeof bitmap.toArray !== "function") {
      throw new InvalidArgumentError("Roaring bitmap must not be null.");
    }
    if (lowInclusive > highInclusive) {
      throw new InvalidArgumentError("Range low must not exceed high.");
    }
    const values = bitmap.toArray();
    return (
      CompressedQuerySupport.upperBound(values, highInclusive) -
      CompressedQuerySupport.lowerBound(values, lowInclusive)
    );
  }

  /** Returns the 0-based k-th smallest value in [left, right) on a wavelet tree. */
  public static quantile(
    tree: WaveletTree,
    left: number,
    right: number,
    k: number
  ): number;
  /** Returns the 0-based k-th smallest bitmap value. */
  public static quantile(bitmap: RoaringBitmapLike, k: number): number;
  public static quantile(
    target: WaveletTree | RoaringBitmapLike | null | undefined,
    first: number,
    second?: number,
    third?: number
  ): number {
    if (second !== undefined) {
      if (target === null || target === undefined || !(target instanceof WaveletTree)) {
        throw new InvalidArgumentError("Wavelet tree must not be null.");
      }
      const left = first;
      const right = second;
      const k = third;
      if (k === undefined) {
        throw new InvalidArgumentError("Wavelet tree quantile requires k.");
      }
      return target.quantile(left, right, k);
    }
    if (target === null || target === undefined) {
      throw new InvalidArgumentError("Roaring bitmap must not be null.");
    }
    const bitmap = target as RoaringBitmapLike;
    if (typeof bitmap.toArray !== "function") {
      throw new InvalidArgumentError("Roaring bitmap must not be null.");
    }
    const values = bitmap.toArray();
    const k = first;
    if (!isInteger(k) || k < 0 || k >= values.length) {
      throw new InvalidArgumentError(
        "Bitmap quantile out of range: " + k + " Size: " + values.length
      );
    }
    return values[k];
  }

  /** Counts occurrences of value in [left, right) on a wavelet tree. */
  public static equalityCount(
    tree: WaveletTree,
    value: number,
    left: number,
    right: number
  ): number {
    if (tree === null || tree === undefined) {
      throw new InvalidArgumentError("Wavelet tree must not be null.");
    }
    if (
      !isInteger(left) ||
      !isInteger(right) ||
      left < 0 ||
      right < left ||
      right > tree.size()
    ) {
      throw new IndexOutOfBoundsError("Wavelet query range is out of bounds.");
    }
    return tree.rangeCount(value, left, right);
  }

  /** Returns all positions where value occurs in a wavelet tree. */
  public static equalityFilter(tree: WaveletTree, value: number): number[];
  /** Returns positions where a bit value occurs in a bit vector. */
  public static equalityFilter(vector: RankSelectBitVector, bit: boolean): number[];
  public static equalityFilter(
    target: WaveletTree | RankSelectBitVector | null | undefined,
    valueOrBit: number | boolean
  ): number[] {
    if (target instanceof WaveletTree) {
      const value = valueOrBit as number;
      CompressedQuerySupport.equalityCount(target, value, 0, target.size());
      const positions: number[] = [];
      for (let index = 0; index < target.size(); index++) {
        if (target.access(index) === value) {
          positions.push(index);
        }
      }
      return positions;
    }
    if (target === null || target === undefined) {
      throw new InvalidArgumentError("Bit vector must not be null.");
    }
    const vector = target as RankSelectBitVector;
    const bit = valueOrBit as boolean;
    if (typeof vector.cardinality !== "function" || typeof vector.select1 !== "function") {
      throw new InvalidArgumentError("Bit vector must not be null.");
    }
    const count = bit ? vector.cardinality() : vector.length() - vector.cardinality();
    const positions: number[] = [];
    for (let occurrence = 1; occurrence <= count; occurrence++) {
      positions.push(bit ? vector.select1(occurrence) : vector.select0(occurrence));
    }
    return positions;
  }

  /** Counts one bits in [left, right) on a rank/select bit vector. */
  public static rangeCountOnes(
    vector: RankSelectBitVector,
    left: number,
    right: number
  ): number {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Bit vector must not be null.");
    }
    if (
      !isInteger(left) ||
      !isInteger(right) ||
      left < 0 ||
      right < left ||
      right > vector.length()
    ) {
      throw new IndexOutOfBoundsError("Bit vector range is out of bounds.");
    }
    return vector.rank1(right) - vector.rank1(left);
  }

  /** Counts zero bits in [left, right) on a rank/select bit vector. */
  public static rangeCountZeros(
    vector: RankSelectBitVector,
    left: number,
    right: number
  ): number {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Bit vector must not be null.");
    }
    if (
      !isInteger(left) ||
      !isInteger(right) ||
      left < 0 ||
      right < left ||
      right > vector.length()
    ) {
      throw new IndexOutOfBoundsError("Bit vector range is out of bounds.");
    }
    return vector.rank0(right) - vector.rank0(left);
  }

  /** Reports whether a bitmap contains a value. */
  public static contains(bitmap: RoaringBitmapLike, value: number): boolean {
    if (bitmap === null || bitmap === undefined) {
      throw new InvalidArgumentError("Roaring bitmap must not be null.");
    }
    return bitmap.contains(value);
  }

  private static lowerBound(values: ArrayLike<number>, target: number): number {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (values[middle] < target) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }

  private static upperBound(values: ArrayLike<number>, target: number): number {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (values[middle] <= target) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }
}

export default CompressedQuerySupport;
