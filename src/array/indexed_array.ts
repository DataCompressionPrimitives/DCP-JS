import { INTEGER_MAX_VALUE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { isInteger } from "../util/numeric.js";
import {
  Entry,
  List,
  SparseArraySupport
} from "./sparse_array_support.js";

/** Sparse indexing array mapping non-negative integer indices to serializable values. */
export class IndexedArray<T extends BitStreamSerializable<T>>
  implements BitStreamSerializable<IndexedArray<T>> {
  private readonly prototype: T;
  private readonly entriesList: List<Entry<T>> = [];

  constructor(prototype: T) {
    if (prototype === null || prototype === undefined) {
      throw new InvalidArgumentError("Prototype must not be null.");
    }
    this.prototype = prototype;
  }

  /** Stores a value at a non-negative integer index. */
  public put(index: number, value: T): void {
    if (index < 0) {
      throw new InvalidArgumentError("Index cannot be negative: " + index);
    }
    if (!isInteger(index) || index > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Index out of range: " + index);
    }
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    SparseArraySupport.put(this.entriesList, index, value);
  }

  /** Returns the value at the index or null when absent. */
  public get(index: number): T | null {
    const entry = SparseArraySupport.find(this.entriesList, index);
    return entry === null ? null : entry.value;
  }

  /** Removes the entry at the index and returns its previous value or null. */
  public remove(index: number): T | null {
    return SparseArraySupport.remove(this.entriesList, index);
  }

  /** Reports whether the index has an explicit entry. */
  public containsIndex(index: number): boolean {
    return SparseArraySupport.find(this.entriesList, index) !== null;
  }

  /** Returns the number of explicit entries. */
  public size(): number {
    return this.entriesList.length;
  }

  /** Returns entries ordered by ascending index. */
  public entries(): List<Entry<T>> {
    return SparseArraySupport.copyEntries(this.entriesList);
  }

  /** Reads a 32-bit count followed by ascending index/value pairs. */
  public readFrom(bitInputStream: BitInputStream): IndexedArray<T> {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const decoded = new IndexedArray<T>(this.prototype);
    const decodedEntries = SparseArraySupport.readEntries(
      bitInputStream,
      this.prototype,
      INTEGER_MAX_VALUE + 1
    );
    for (let index = 0; index < decodedEntries.length; index++) {
      SparseArraySupport.put(decoded.entriesList, decodedEntries[index].key, decodedEntries[index].value);
    }
    return decoded;
  }

  /** Writes the explicit entries as a 32-bit count followed by ascending index/value pairs. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    SparseArraySupport.writeEntries(bitOutputStream, this.entriesList);
  }
}

export default IndexedArray;
