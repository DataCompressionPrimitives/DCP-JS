import { BITS_IN_A_SEGMENT } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { Bit } from "./bit.js";

/** Iterator over a range of bits in a BitBuffer. */
export class BitBufferIterator {
  private indexScanning: number;
  private readonly endIndexExclusive: number;
  private readonly owner: BitBuffer;

  constructor(owner: BitBuffer, startIndex: number, endIndexExclusive: number) {
    this.owner = owner;
    this.indexScanning = startIndex;
    this.endIndexExclusive = endIndexExclusive;
  }

/** Reports whether the next value is present or enabled. */
  public hasNext(): boolean {
    return this.indexScanning < this.endIndexExclusive;
  }

/** Provides the next operation. */
  public next(): Bit {
    return this.owner.getBit(this.indexScanning++);
  }
}

/** Fixed-size bit buffer with big-endian segment addressing. */
export class BitBuffer {
  private readonly bits: Uint8Array;
  private readonly sizeInBits: number;

  constructor(arg: number | string | ArrayLike<Bit>, sizeInBits?: number) {
    if (typeof arg === "number") {
      this.sizeInBits = arg;
      this.bits = new Uint8Array(arg);
      if (arg <= 0) {
        throw new InvalidArgumentError("Size should be >0. Size: " + arg);
      }
      return;
    }
    if (typeof arg === "string") {
      if (arg.length <= 0) {
        throw new InvalidArgumentError("Size should be >0. Size: " + arg.length);
      }
      this.sizeInBits = arg.length;
      this.bits = new Uint8Array(arg.length);
      for (let index = 0; index < arg.length; index++) {
        this.bits[index] = Bit.valueOf(arg.charAt(index)).intValue();
      }
      return;
    }
    const count = sizeInBits === undefined ? arg.length : sizeInBits;
    if (count <= 0) {
      throw new InvalidArgumentError("Size should be >0. Size: " + count);
    }
    this.sizeInBits = count;
    this.bits = new Uint8Array(count);
    const limit = Math.min(arg.length, count);
    for (let index = 0; index < limit; index++) {
      this.bits[index] = arg[index].intValue();
    }
  }

/** Creates a value from bits. */
  public static fromBits(bits: ArrayLike<Bit>, sizeInBits?: number): BitBuffer {
    return new BitBuffer(bits, sizeInBits);
  }

/** Returns the bit value. */
  public getBit(index: number): Bit {
    if (index < 0 || index >= this.sizeInBits) {
      throw new IndexOutOfBoundsError("Index out of bounds. Index: " + index + ", Size: " + this.sizeInBits);
    }
    return this.bits[index] !== 0 ? Bit.TRUE : Bit.FALSE;
  }

/** Sets the bit value. */
  public setBit(index: number, value: Bit): void {
    if (index < 0 || index >= this.sizeInBits) {
      throw new IndexOutOfBoundsError("Index out of bounds. Index: " + index + ", Size: " + this.sizeInBits);
    }
    this.bits[index] = value.intValue();
  }

/** Returns the size in bits value. */
  public getSizeInBits(): number {
    return this.sizeInBits;
  }

/** Returns the size in segments value. */
  public getSizeInSegments(): number {
    return Math.floor((this.sizeInBits + BITS_IN_A_SEGMENT - 1) / BITS_IN_A_SEGMENT);
  }

/** Provides the subBuffer operation. */
  public subBuffer(startIndex: number, endIndexExclusive?: number): BitBuffer {
    const end = endIndexExclusive === undefined ? this.sizeInBits : endIndexExclusive;
    if (startIndex < 0) {
      throw new IndexOutOfBoundsError("Start Index out of bounds. StartIndex: " + startIndex);
    }
    if (end > this.sizeInBits) {
      throw new IndexOutOfBoundsError("End Index out of bounds. EndIndex: " + end);
    }
    const selected: Bit[] = [];
    for (let index = startIndex; index < end; index++) {
      selected.push(this.getBit(index));
    }
    return new BitBuffer(selected, selected.length);
  }

/** Provides the iterator operation. */
  public iterator(startIndex?: number, endIndexExclusive?: number): BitBufferIterator {
    const start = startIndex === undefined ? 0 : startIndex;
    const end = endIndexExclusive === undefined ? this.sizeInBits : endIndexExclusive;
    if (start < 0) {
      throw new IndexOutOfBoundsError("Start Index out of bounds. StartIndex: " + start);
    }
    if (end > this.sizeInBits) {
      throw new IndexOutOfBoundsError("End Index out of bounds. EndIndex: " + end);
    }
    return new BitBufferIterator(this, start, end);
  }

/** Converts the value to array. */
  public toArray(): Bit[] {
    const values: Bit[] = [];
    for (let index = 0; index < this.sizeInBits; index++) {
      values.push(this.getBit(index));
    }
    return values;
  }

/** Provides the append operation. */
  public append(appendBits: ArrayLike<Bit> | BitBuffer, appendSizeInBits?: number): BitBuffer {
    const source: ArrayLike<Bit> = appendBits instanceof BitBuffer ? appendBits.toArray() : appendBits;
    const bitsToAppend = appendSizeInBits === undefined ? source.length : appendSizeInBits;
    const newSizeInBits = this.sizeInBits + bitsToAppend;
    const result = new BitBuffer(newSizeInBits);
    let target = 0;
    for (; target < this.sizeInBits; target++) {
      result.setBit(target, this.getBit(target));
    }
    const limit = Math.min(bitsToAppend, source.length);
    for (let index = 0; index < limit; index++, target++) {
      result.setBit(target, source[index]);
    }
    return result;
  }

  toString(): string {
    let output = "";
    for (let index = 0; index < this.sizeInBits; index++) {
      output += this.getBit(index).toString();
    }
    return output;
  }
}
