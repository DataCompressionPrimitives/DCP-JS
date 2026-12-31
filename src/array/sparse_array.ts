import { INTEGER_MAX_VALUE } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger } from "../util/numeric.js";
import {
  Entry,
  List,
  SparseArraySupport,
  valuesEqual
} from "./sparse_array_support.js";

/** Sparse fixed-length array with a default value and serialized non-default entries. */
export class SparseArray<T extends BitStreamSerializable<T>>
  implements BitStreamSerializable<SparseArray<T>> {
  private readonly prototype: T;
  private readonly lengthValue: number;
  private readonly defaultValue: T;
  private readonly entriesList: List<Entry<T>> = [];

  constructor(prototype: T, length?: number, defaultValue?: T) {
    if (prototype === null || prototype === undefined) {
      throw new InvalidArgumentError("Prototype must not be null.");
    }
    const resolvedLength = length === undefined ? 0 : length;
    const resolvedDefault = defaultValue === undefined ? prototype : defaultValue;
    if (resolvedDefault === null || resolvedDefault === undefined) {
      throw new InvalidArgumentError("Default must not be null.");
    }
    if (!isInteger(resolvedLength) || resolvedLength < 0 || resolvedLength > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Length cannot be negative: " + resolvedLength);
    }
    this.prototype = prototype;
    this.lengthValue = resolvedLength;
    this.defaultValue = resolvedDefault;
  }

  /** Returns the fixed array length. */
  public length(): number {
    return this.lengthValue;
  }

  private validateIndex(index: number): void {
    if (!isInteger(index) || index < 0 || index >= this.lengthValue) {
      throw new IndexOutOfBoundsError(
        "Index out of range. Index: " + index + " Length: " + this.lengthValue
      );
    }
  }

  /** Returns the explicit value or the default value at the index. */
  public get(index: number): T {
    this.validateIndex(index);
    const entry = SparseArraySupport.find(this.entriesList, index);
    return entry === null ? this.defaultValue : entry.value;
  }

  /** Stores a value, removing the entry when it equals the default. */
  public set(index: number, value: T): void {
    this.validateIndex(index);
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    if (valuesEqual(value, this.defaultValue)) {
      SparseArraySupport.remove(this.entriesList, index);
    } else {
      SparseArraySupport.put(this.entriesList, index, value);
    }
  }

  /** Returns the number of non-default entries. */
  public sparseSize(): number {
    return this.entriesList.length;
  }

  /** Returns a copy of the non-default entries ordered by index. */
  public entries(): List<Entry<T>> {
    return SparseArraySupport.copyEntries(this.entriesList);
  }

  /** Reads length, default value and sparse entries. */
  public readFrom(bitInputStream: BitInputStream): SparseArray<T> {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const decodedLength = new UnsignedInteger(32).readFrom(bitInputStream).value();
    if (decodedLength < 0 || decodedLength > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Sparse array length out of range: " + decodedLength);
    }
    const decodedDefault = this.prototype.readFrom(bitInputStream);
    if (decodedDefault === null || decodedDefault === undefined) {
      throw new InvalidArgumentError("Default must not be null.");
    }
    const decodedEntries = SparseArraySupport.readEntries(
      bitInputStream,
      this.prototype,
      decodedLength
    );
    const decoded = new SparseArray<T>(this.prototype, decodedLength, decodedDefault);
    for (let index = 0; index < decodedEntries.length; index++) {
      SparseArraySupport.put(decoded.entriesList, decodedEntries[index].key, decodedEntries[index].value);
    }
    return decoded;
  }

  /** Writes length, default value and sparse entries. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    new UnsignedInteger(this.lengthValue, 32).writeTo(bitOutputStream);
    this.defaultValue.writeTo(bitOutputStream);
    SparseArraySupport.writeEntries(bitOutputStream, this.entriesList);
  }
}

export default SparseArray;
