import { INTEGER_MAX_VALUE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";

/** Entry view returned by MapSerDe.entrySet(). */
export interface MapEntry<K, V> {
  key: K;
  value: V;
  getKey(): K;
  getValue(): V;
}

function keysEqual(first: unknown, second: unknown): boolean {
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

function makeEntry<K, V>(key: K, value: V): MapEntry<K, V> {
  return {
    key: key,
    value: value,
    getKey: function (): K {
      return key;
    },
    getValue: function (): V {
      return value;
    }
  };
}

/** SerDe for maps whose keys and values implement BitStreamSerializable. */
export class MapSerDe<K extends BitStreamSerializable<K>, V extends BitStreamSerializable<V>>
  implements BitStreamSerializable<MapSerDe<K, V>> {
  private readonly keyPrototype: K;
  private readonly valuePrototype: V;
  private readonly keys: K[] = [];
  private readonly values: V[] = [];

  constructor(keyPrototype: K, valuePrototype: V) {
    if (keyPrototype === null || keyPrototype === undefined) {
      throw new InvalidArgumentError("Key prototype must not be null.");
    }
    if (valuePrototype === null || valuePrototype === undefined) {
      throw new InvalidArgumentError("Value prototype must not be null.");
    }
    this.keyPrototype = keyPrototype;
    this.valuePrototype = valuePrototype;
  }

  /** Maps a key to a value and returns the previous value, or null when newly inserted. */
  public put(key: K, value: V): V | null {
    if (key === null || key === undefined || value === null || value === undefined) {
      throw new InvalidArgumentError("Map key and value must not be null.");
    }
    for (let index = 0; index < this.keys.length; index++) {
      if (keysEqual(this.keys[index], key)) {
        const previous = this.values[index];
        this.values[index] = value;
        return previous;
      }
    }
    this.keys.push(key);
    this.values.push(value);
    return null;
  }

  /** Returns the value for a key or null when absent. */
  public get(key: K): V | null {
    if (key === null || key === undefined) return null;
    for (let index = 0; index < this.keys.length; index++) {
      if (keysEqual(this.keys[index], key)) {
        return this.values[index];
      }
    }
    return null;
  }

  /** Returns the number of mappings. */
  public size(): number {
    return this.keys.length;
  }

  /** Returns insertion-ordered entries. */
  public entrySet(): MapEntry<K, V>[] {
    const entries: MapEntry<K, V>[] = [];
    for (let index = 0; index < this.keys.length; index++) {
      entries.push(makeEntry(this.keys[index], this.values[index]));
    }
    return entries;
  }

  /** Alias for entrySet(). */
  public entries(): MapEntry<K, V>[] {
    return this.entrySet();
  }

  /** Reads a 32-bit count followed by key/value pairs. */
  public readFrom(bitInputStream: BitInputStream): MapSerDe<K, V> {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    const count = new UnsignedInteger(32).readFrom(bitInputStream).value();
    if (count < 0 || count > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Map count out of range: " + count);
    }
    const decoded = new MapSerDe<K, V>(this.keyPrototype, this.valuePrototype);
    for (let entryIter = 0; entryIter < count; entryIter++) {
      const key = this.keyPrototype.readFrom(bitInputStream);
      const value = this.valuePrototype.readFrom(bitInputStream);
      decoded.put(key, value);
    }
    return decoded;
  }

  /** Writes a 32-bit count followed by key/value pairs. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    new UnsignedInteger(this.keys.length, 32).writeTo(bitOutputStream);
    for (let index = 0; index < this.keys.length; index++) {
      this.keys[index].writeTo(bitOutputStream);
      this.values[index].writeTo(bitOutputStream);
    }
  }
}

export default MapSerDe;
