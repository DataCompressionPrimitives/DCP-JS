import { INTEGER_MAX_VALUE } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError, InvalidStateError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger } from "../util/numeric.js";
import { listIsArray, List } from "./sparse_array_support.js";

/** Iterator over an Array container snapshot. */
export class ArrayIterator<T> {
  private readonly items: List<T>;
  private index = 0;

  constructor(values: List<T>) {
    this.items = values;
  }

  /** Reports whether another element remains. */
  public hasNext(): boolean {
    return this.index < this.items.length;
  }

  /** Returns the next element or throws when exhausted. */
  public next(): T {
    if (!this.hasNext()) {
      throw new InvalidStateError("Array iterator exhausted.");
    }
    return this.items[this.index++];
  }
}

/** Fixed-sequence array of BitStreamSerializable elements with binary SerDe. */
export class Array<T extends BitStreamSerializable<T>>
  implements BitStreamSerializable<Array<T>> {
  private readonly prototype: T;
  private readonly items: List<T>;

  constructor(prototype: T, ...values: List<T | List<T>>) {
    if (prototype === null || prototype === undefined) {
      throw new InvalidArgumentError("Prototype must not be null.");
    }
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    const collected: List<T> = [];
    if (values.length === 1 && listIsArray(values[0])) {
      const list = values[0] as List<T>;
      for (let index = 0; index < list.length; index++) {
        collected.push(list[index]);
      }
    } else {
      for (let index = 0; index < values.length; index++) {
        collected.push(values[index] as T);
      }
    }
    this.prototype = prototype;
    this.items = collected;
  }

  /** Returns the number of elements. */
  public size(): number {
    return this.items.length;
  }

  /** Returns the element at the given index. */
  public get(index: number): T {
    if (!isInteger(index) || index < 0 || index >= this.items.length) {
      throw new IndexOutOfBoundsError(
        "Index out of range. Index: " + index + " Size: " + this.items.length
      );
    }
    return this.items[index];
  }

  /** Appends a non-null value. */
  public add(value: T): void {
    if (value === null || value === undefined) {
      throw new InvalidArgumentError("Value must not be null.");
    }
    this.items.push(value);
  }

  /** Returns a copy of the contained values in order. */
  public valuesList(): List<T> {
    return this.items.slice();
  }

  /** Alias for valuesList matching the Java values() accessor. */
  public values(): List<T> {
    return this.items.slice();
  }

  /** Returns an iterator over the values. */
  public iterator(): ArrayIterator<T> {
    return new ArrayIterator<T>(this.items.slice());
  }

  /** Reads a 32-bit count followed by that many prototype-decoded values. */
  public readFrom(bitInputStream: BitInputStream): Array<T> {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(bitInputStream).value();
    if (count < 0 || count > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Array count out of range: " + count);
    }
    const decodedValues: List<T> = [];
    for (let index = 0; index < count; index++) {
      decodedValues.push(this.prototype.readFrom(bitInputStream));
    }
    return new Array<T>(this.prototype, decodedValues);
  }

  /** Writes a 32-bit count followed by every value. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    new UnsignedInteger(this.items.length, 32).writeTo(bitOutputStream);
    for (let index = 0; index < this.items.length; index++) {
      this.items[index].writeTo(bitOutputStream);
    }
  }
}

export default Array;


