import { INTEGER_MAX_VALUE } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger } from "../util/numeric.js";

/** Mutable list type helper kept outside the Array class module so it does not shadow the global type. */
export type List<T> = T[];

/** Entry stored by sparse/indexed array containers. */
export interface Entry<T> {
  key: number;
  value: T;
}

/** Checks whether a value is a plain JavaScript array. */
export function listIsArray(value: unknown): value is unknown[] {
  return Object.prototype.toString.call(value) === "[object Array]";
}

/** Compares serializable values using Java-style equals when available. */
export function valuesEqual(first: unknown, second: unknown): boolean {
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

/** Shared sorted sparse-entry serialization for indexed and bounded sparse arrays. */
export class SparseArraySupport {
  /** Writes sorted entries to the output stream. */
  public static writeEntries<T extends BitStreamSerializable<T>>(
    output: BitOutputStream,
    entries: List<Entry<T>>
  ): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("Output stream must not be null.");
    }
    if (entries === null || entries === undefined) {
      throw new InvalidArgumentError("Entries must not be null.");
    }
    new UnsignedInteger(entries.length, 32).writeTo(output);
    for (let entryIter = 0; entryIter < entries.length; entryIter++) {
      new UnsignedInteger(entries[entryIter].key, 32).writeTo(output);
      entries[entryIter].value.writeTo(output);
    }
  }

  /** Reads sorted entries from the input stream and enforces the exclusive index bound. */
  public static readEntries<T extends BitStreamSerializable<T>>(
    input: BitInputStream,
    prototype: T,
    maximumIndexExclusive: number
  ): List<Entry<T>> {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input stream must not be null.");
    }
    if (prototype === null || prototype === undefined) {
      throw new InvalidArgumentError("Prototype must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(input).value();
    if (count < 0 || count > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Sparse count out of range: " + count);
    }
    const entries: List<Entry<T>> = [];
    for (let entryIter = 0; entryIter < count; entryIter++) {
      const indexLong = new UnsignedInteger(32).readFrom(input).value();
      if (indexLong < 0 || indexLong >= maximumIndexExclusive) {
        throw new InvalidArgumentError("Sparse index out of range: " + indexLong);
      }
      const value = prototype.readFrom(input);
      let replaced = false;
      for (let scan = 0; scan < entries.length; scan++) {
        if (entries[scan].key === indexLong) {
          entries[scan] = { key: indexLong, value: value };
          replaced = true;
          break;
        }
      }
      if (!replaced) {
        entries.push({ key: indexLong, value: value });
        entries.sort(function (first: Entry<T>, second: Entry<T>): number {
          return first.key - second.key;
        });
      }
    }
    return entries;
  }

  /** Finds an entry by its non-negative integer key. */
  public static find<T>(entries: List<Entry<T>>, key: number): Entry<T> | null {
    for (let index = 0; index < entries.length; index++) {
      if (entries[index].key === key) return entries[index];
    }
    return null;
  }

  /** Inserts or replaces an entry while preserving ascending key order. */
  public static put<T>(entries: List<Entry<T>>, key: number, value: T): void {
    for (let index = 0; index < entries.length; index++) {
      if (entries[index].key === key) {
        entries[index] = { key: key, value: value };
        return;
      }
    }
    entries.push({ key: key, value: value });
    entries.sort(function (first: Entry<T>, second: Entry<T>): number {
      return first.key - second.key;
    });
  }

  /** Removes an entry by key and returns its previous value, if present. */
  public static remove<T>(entries: List<Entry<T>>, key: number): T | null {
    for (let index = 0; index < entries.length; index++) {
      if (entries[index].key === key) {
        const value = entries[index].value;
        entries.splice(index, 1);
        return value;
      }
    }
    return null;
  }

  /** Copies entries into a fresh sorted list. */
  public static copyEntries<T>(entries: List<Entry<T>>): List<Entry<T>> {
    const copy: List<Entry<T>> = [];
    for (let index = 0; index < entries.length; index++) {
      copy.push({ key: entries[index].key, value: entries[index].value });
    }
    return copy;
  }

  /** Validates a required non-negative integer index. */
  public static validateNonNegativeIndex(index: number): void {
    if (!isInteger(index) || index < 0) {
      if (index < 0) {
        throw new InvalidArgumentError("Index cannot be negative: " + index);
      }
      throw new InvalidArgumentError("Index must be an integer: " + index);
    }
  }
}

export { IndexOutOfBoundsError };
