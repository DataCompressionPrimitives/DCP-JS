import { Bit } from "../bit/bit.js";
import { BITS_IN_A_SHORT } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import {
  readUnsigned,
  readUnsignedLong,
  writeUnsigned,
  writeUnsignedLong
} from "../bit/bit_stream_codec_support.js";
import { trailingZeroCount32 } from "./codec_support.js";
import type { BitStreamSerializable } from "../bit/codec.js";

const ARRAY_CONTAINER_THRESHOLD = 4096;

interface Container {
  add(lowBits: number): Container | null;
  remove(lowBits: number): Container | null;
  contains(lowBits: number): boolean;
  cardinality(): number;
  isEmpty(): boolean;
  toArray(): number[];
}

function binarySearch(values: number[], target: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const value = values[middle];
    if (value === target) return middle;
    if (value < target) low = middle + 1;
    else high = middle - 1;
  }
  return -(low + 1);
}

class ArrayContainer implements Container {
  public values: number[] = [];

  public add(lowBits: number): Container | null {
    const position = binarySearch(this.values, lowBits);
    if (position >= 0) return null;
    const insertionPoint = -position - 1;
    this.values.splice(insertionPoint, 0, lowBits);
    if (this.values.length > ARRAY_CONTAINER_THRESHOLD) {
      const bitmap = new BitmapContainer();
      for (let index = 0; index < this.values.length; index++) {
        bitmap.set(this.values[index]);
      }
      return bitmap;
    }
    return null;
  }

  public remove(lowBits: number): Container | null {
    const position = binarySearch(this.values, lowBits);
    if (position < 0) return this;
    this.values.splice(position, 1);
    return this;
  }

  public contains(lowBits: number): boolean {
    return binarySearch(this.values, lowBits) >= 0;
  }

  public cardinality(): number {
    return this.values.length;
  }

  public isEmpty(): boolean {
    return this.values.length === 0;
  }

  public toArray(): number[] {
    return this.values.slice();
  }
}

class BitmapContainer implements Container {
  public readonly lowWords: Uint32Array;
  public readonly highWords: Uint32Array;
  public cardinalityCount = 0;

  constructor() {
    this.lowWords = new Uint32Array(1024);
    this.highWords = new Uint32Array(1024);
  }

  public set(lowBits: number): void {
    const wordIndex = lowBits >>> 6;
    const bitIndex = lowBits & 63;
    if (bitIndex < 32) {
      const mask = (1 << bitIndex) >>> 0;
      if ((this.lowWords[wordIndex] & mask) === 0) {
        this.lowWords[wordIndex] = (this.lowWords[wordIndex] | mask) >>> 0;
        this.cardinalityCount++;
      }
    } else {
      const mask = (1 << (bitIndex - 32)) >>> 0;
      if ((this.highWords[wordIndex] & mask) === 0) {
        this.highWords[wordIndex] = (this.highWords[wordIndex] | mask) >>> 0;
        this.cardinalityCount++;
      }
    }
  }

  public add(lowBits: number): Container | null {
    if (this.contains(lowBits)) return null;
    this.set(lowBits);
    return null;
  }

  public remove(lowBits: number): Container | null {
    if (!this.contains(lowBits)) return this;
    const wordIndex = lowBits >>> 6;
    const bitIndex = lowBits & 63;
    if (bitIndex < 32) {
      const mask = (1 << bitIndex) >>> 0;
      this.lowWords[wordIndex] = (this.lowWords[wordIndex] & ~mask) >>> 0;
    } else {
      const mask = (1 << (bitIndex - 32)) >>> 0;
      this.highWords[wordIndex] = (this.highWords[wordIndex] & ~mask) >>> 0;
    }
    this.cardinalityCount--;
    if (this.cardinalityCount <= ARRAY_CONTAINER_THRESHOLD) {
      const array = new ArrayContainer();
      array.values = this.toArray();
      return array;
    }
    return this;
  }

  public contains(lowBits: number): boolean {
    const wordIndex = lowBits >>> 6;
    const bitIndex = lowBits & 63;
    if (bitIndex < 32) {
      return (this.lowWords[wordIndex] & ((1 << bitIndex) >>> 0)) !== 0;
    }
    return (this.highWords[wordIndex] & ((1 << (bitIndex - 32)) >>> 0)) !== 0;
  }

  public cardinality(): number {
    return this.cardinalityCount;
  }

  public isEmpty(): boolean {
    return this.cardinalityCount === 0;
  }

  public toArray(): number[] {
    const result: number[] = [];
    for (let wordIter = 0; wordIter < 1024; wordIter++) {
      let low = this.lowWords[wordIter] >>> 0;
      while (low !== 0) {
        const bit = trailingZeroCount32(low);
        result.push((wordIter << 6) + bit);
        low = (low & (low - 1)) >>> 0;
      }
      let high = this.highWords[wordIter] >>> 0;
      while (high !== 0) {
        const bit = 32 + trailingZeroCount32(high);
        result.push((wordIter << 6) + bit);
        high = (high & (high - 1)) >>> 0;
      }
    }
    return result;
  }
}

/** Simple Roaring Bitmap over unsigned 32-bit integers. */
export class RoaringBitmap implements BitStreamSerializable<RoaringBitmap> {
  private keys: number[] = [];
  private containers: { [key: string]: Container } = Object.create(null) as { [key: string]: Container };

  /** Adds an unsigned 32-bit value to the bitmap. */
  public add(value: number): void {
    const intValue = value | 0;
    const highBits = (intValue >>> 16) & 0xffff;
    const lowBits = intValue & 0xffff;
    const text = String(highBits);
    const container = this.containers[text];
    if (container === undefined) {
      const created = new ArrayContainer();
      created.add(lowBits);
      this.setContainer(highBits, created);
      return;
    }
    const updated = container.add(lowBits);
    if (updated !== null && updated !== undefined) {
      this.containers[text] = updated;
    }
  }

  /** Removes an unsigned 32-bit value, returning whether it was present. */
  public remove(value: number): boolean {
    const intValue = value | 0;
    const highBits = (intValue >>> 16) & 0xffff;
    const lowBits = intValue & 0xffff;
    const text = String(highBits);
    const container = this.containers[text];
    if (container === undefined || !container.contains(lowBits)) return false;
    const updated = container.remove(lowBits);
    if (updated === null || updated === undefined || updated.isEmpty()) {
      delete this.containers[text];
      const position = this.keys.indexOf(highBits);
      if (position >= 0) this.keys.splice(position, 1);
    } else if (updated !== container) {
      this.containers[text] = updated;
    }
    return true;
  }

  /** Reports whether an unsigned 32-bit value is present. */
  public contains(value: number): boolean {
    const intValue = value | 0;
    const highBits = (intValue >>> 16) & 0xffff;
    const lowBits = intValue & 0xffff;
    const container = this.containers[String(highBits)];
    return container !== undefined && container.contains(lowBits);
  }

  /** Returns the number of stored values. */
  public cardinality(): number {
    let total = 0;
    for (let index = 0; index < this.keys.length; index++) {
      total += this.containers[String(this.keys[index])].cardinality();
    }
    return total;
  }

  /** Reports whether the bitmap has no values. */
  public isEmpty(): boolean {
    return this.keys.length === 0;
  }

  /** Removes all values from the bitmap. */
  public clear(): void {
    this.keys = [];
    this.containers = Object.create(null) as { [key: string]: Container };
  }

  /** Returns all stored values in ascending unsigned 32-bit order as signed ints. */
  public toArray(): number[] {
    const result: number[] = [];
    const sortedKeys = this.sortedKeys();
    for (let keyIndex = 0; keyIndex < sortedKeys.length; keyIndex++) {
      const highBits = sortedKeys[keyIndex];
      const lows = this.containers[String(highBits)].toArray();
      for (let index = 0; index < lows.length; index++) {
        result.push((highBits << 16) | lows[index]);
      }
    }
    return result;
  }

  /** Adds every value from another bitmap to this bitmap. */
  public or(other: RoaringBitmap): void {
    const values = other.toArray();
    for (let index = 0; index < values.length; index++) this.add(values[index]);
  }

  /** Intersects this bitmap in place with another bitmap. */
  public and(other: RoaringBitmap): void {
    const keysToRemove: number[] = [];
    for (let keyIndex = 0; keyIndex < this.keys.length; keyIndex++) {
      const highBits = this.keys[keyIndex];
      const container = this.containers[String(highBits)];
      let intersection: Container = new ArrayContainer();
      const lows = container.toArray();
      for (let index = 0; index < lows.length; index++) {
        const lowBits = lows[index];
        const value = (highBits << 16) | lowBits;
        if (other.contains(value)) {
          const updated = intersection.add(lowBits);
          if (updated !== null && updated !== undefined) intersection = updated;
        }
      }
      if (intersection.isEmpty()) {
        keysToRemove.push(highBits);
      } else {
        this.containers[String(highBits)] = intersection;
      }
    }
    for (let index = 0; index < keysToRemove.length; index++) {
      const key = keysToRemove[index];
      delete this.containers[String(key)];
      const position = this.keys.indexOf(key);
      if (position >= 0) this.keys.splice(position, 1);
    }
  }

  /** Toggles every value from another bitmap in this bitmap. */
  public xor(other: RoaringBitmap): void {
    const values = other.toArray();
    for (let index = 0; index < values.length; index++) {
      const value = values[index];
      if (this.contains(value)) this.remove(value);
      else this.add(value);
    }
  }

  /** Writes the self-contained container serialization to the output stream. */
  public writeTo(output: BitOutputStream): void {
    const sortedKeys = this.sortedKeys();
    writeUnsigned(output, sortedKeys.length, 32);
    for (let keyIndex = 0; keyIndex < sortedKeys.length; keyIndex++) {
      const highBits = sortedKeys[keyIndex];
      const container = this.containers[String(highBits)];
      writeUnsigned(output, highBits, BITS_IN_A_SHORT);
      if (container instanceof BitmapContainer) {
        output.writeBit(Bit.TRUE);
        writeUnsigned(output, container.cardinality(), 32);
        for (let wordIter = 0; wordIter < 1024; wordIter++) {
          writeUnsignedLong(output, container.highWords[wordIter] >>> 0, 32);
          writeUnsignedLong(output, container.lowWords[wordIter] >>> 0, 32);
        }
      } else {
        output.writeBit(Bit.FALSE);
        const values = container.toArray();
        writeUnsigned(output, values.length, 32);
        for (let index = 0; index < values.length; index++) {
          writeUnsigned(output, values[index], BITS_IN_A_SHORT);
        }
      }
    }
  }

  /** Reads a bitmap written by writeTo, rejecting malformed or truncated data. */
  public readFrom(input: BitInputStream): RoaringBitmap {
    try {
      const containerCount = readUnsigned(input, 32);
      if (containerCount > 65536) {
        throw new InvalidArgumentError("Container count out of range. Count: " + containerCount);
      }
      const bitmap = new RoaringBitmap();
      for (let containerIter = 0; containerIter < containerCount; containerIter++) {
        const key = readUnsigned(input, BITS_IN_A_SHORT);
        const isBitmap = input.readBit().value();
        if (!isBitmap) {
          const cardinality = readUnsigned(input, 32);
          if (cardinality > ARRAY_CONTAINER_THRESHOLD) {
            throw new InvalidArgumentError("Array container cardinality out of range. " + cardinality);
          }
          let container: Container = new ArrayContainer();
          for (let index = 0; index < cardinality; index++) {
            const value = readUnsigned(input, BITS_IN_A_SHORT);
            const updated = container.add(value);
            if (updated !== null && updated !== undefined) container = updated;
          }
          if (!container.isEmpty()) {
            bitmap.setContainer(key, container);
          }
        } else {
          const cardinality = readUnsigned(input, 32);
          if (cardinality > 65536) {
            throw new InvalidArgumentError("Bitmap container cardinality out of range. " + cardinality);
          }
          const bitmapContainer = new BitmapContainer();
          for (let wordIter = 0; wordIter < 1024; wordIter++) {
            bitmapContainer.highWords[wordIter] = readUnsignedLong(input, 32) >>> 0;
            bitmapContainer.lowWords[wordIter] = readUnsignedLong(input, 32) >>> 0;
          }
          bitmapContainer.cardinalityCount = cardinality;
          if (cardinality > 0) {
            bitmap.setContainer(key, bitmapContainer);
          }
        }
      }
      return bitmap;
    } catch (error) {
      if (error instanceof InvalidArgumentError) throw error;
      throw new InvalidArgumentError("Encoded Roaring bitmap truncated.");
    }
  }

  /** Returns a Java-style iterator over the stored values. */
  public iterator(): { hasNext(): boolean; next(): number } {
    const values = this.toArray();
    let position = 0;
    return {
      hasNext: function (): boolean {
        return position < values.length;
      },
      next: function (): number {
        const value = values[position];
        position++;
        return value;
      }
    };
  }

  /** Compares two bitmaps by their sorted values. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof RoaringBitmap)) return false;
    const first = this.toArray();
    const second = other.toArray();
    if (first.length !== second.length) return false;
    for (let index = 0; index < first.length; index++) {
      if (first[index] !== second[index]) return false;
    }
    return true;
  }

  private setContainer(key: number, container: Container): void {
    const text = String(key);
    if (this.containers[text] === undefined) {
      this.keys.push(key);
    }
    this.containers[text] = container;
  }

  private sortedKeys(): number[] {
    return this.keys.slice().sort(function (first: number, second: number): number {
      return first - second;
    });
  }
}

export default RoaringBitmap;
