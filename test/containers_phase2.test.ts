// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import {
  DCPError,
  InvalidArgumentError,
  IndexOutOfBoundsError,
  InvalidStateError
} from "../dist/esm/errors.js";
import { UnsignedInteger } from "../dist/esm/primitives/unsigned_integer.js";
import { BigInteger } from "../dist/esm/primitives/big_integer.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { MockBitOutputStream } from "../dist/esm/io/impl/mock_bit_output_stream.js";

import { Array as DCPArray } from "../dist/esm/array/array.js";
import { IndexedArray } from "../dist/esm/array/indexed_array.js";
import { SparseArray } from "../dist/esm/array/sparse_array.js";
import { MapSerDe } from "../dist/esm/object/map_ser_de.js";
import { ObjectSerDe } from "../dist/esm/object/object_ser_de.js";
import { InterleavingIterator } from "../dist/esm/iterator/interleaving_iterator.js";
import { SlurmIterator } from "../dist/esm/iterator/slurm_iterator.js";
import { ZigZagIterator } from "../dist/esm/iterator/zig_zag_iterator.js";
import { Symbol as SymbolBase } from "../dist/esm/symbol/symbol.js";
import { SymbolMultiton } from "../dist/esm/symbol/symbol_multiton.js";
import { SymbolIterator } from "../dist/esm/symbol/symbol_iterator.js";
import { Trie } from "../dist/esm/symbol/trie.js";
import { StringTrie } from "../dist/esm/symbol/string_trie.js";
import { SymbolTable } from "../dist/esm/symbol/symbol_table.js";
import { SymbolSequenceCodec } from "../dist/esm/symbol/symbol_sequence_codec.js";
import { RankSelectBitVector } from "../dist/esm/succinct/rank_select_bit_vector.js";
import { WaveletTree } from "../dist/esm/succinct/wavelet_tree.js";
import { CompressedQuerySupport } from "../dist/esm/succinct/compressed_query_support.js";
import { ChainedBitStreamCodec } from "../dist/esm/transform/chained_bit_stream_codec.js";
import { TransformGraphCodec } from "../dist/esm/transform/transform_graph_codec.js";
import { Crc } from "../dist/esm/integrity/crc.js";
import { Sha256 } from "../dist/esm/integrity/sha256.js";

function bytesOf(output) {
  return Array.from(output.toBytes());
}

function u8(value) {
  return new UnsignedInteger(value, 8);
}

function ascii(text) {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
  return bytes;
}

test("Array: roundtrip, iteration, wire layout and validation", () => {
  const array = new DCPArray(u8(0), u8(1), u8(2), u8(255));
  assert.equal(array.size(), 3);
  assert.equal(array.get(1).value(), 2);
  assert.deepEqual(array.values().map((v) => v.value()), [1, 2, 255]);
  const iterator = array.iterator();
  const seen = [];
  while (iterator.hasNext()) seen.push(iterator.next().value());
  assert.deepEqual(seen, [1, 2, 255]);
  assert.throws(() => iterator.next(), InvalidStateError);
  array.add(u8(7));
  assert.equal(array.size(), 4);
  assert.throws(() => array.add(null), InvalidArgumentError);
  assert.throws(() => array.get(9), IndexOutOfBoundsError);
  assert.throws(() => new DCPArray(null), InvalidArgumentError);

  const fromList = new DCPArray(u8(0), [u8(5), u8(6)]);
  assert.deepEqual(fromList.values().map((v) => v.value()), [5, 6]);

  const output = new ByteArrayBitOutputStream();
  array.writeTo(output);
  const decoded = new DCPArray(u8(0)).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.deepEqual(decoded.values().map((v) => v.value()), [1, 2, 255, 7]);

  const wire = new MockBitOutputStream();
  new DCPArray(u8(0), u8(1), u8(2), u8(255)).writeTo(wire);
  assert.equal(
    wire.toString(),
    "00000000000000000000000000000011" +
      "00000001" +
      "00000010" +
      "11111111"
  );

  assert.throws(
    () => new DCPArray(u8(0)).readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
});

test("IndexedArray: sorted entries, roundtrip and malformed index", () => {
  const array = new IndexedArray(u8(0));
  array.put(5, u8(12));
  array.put(2, u8(34));
  assert.equal(array.size(), 2);
  assert.equal(array.get(5).value(), 12);
  assert.equal(array.get(3), null);
  assert.equal(array.containsIndex(2), true);
  assert.equal(array.containsIndex(9), false);
  assert.deepEqual(array.entries().map((entry) => entry.key), [2, 5]);
  assert.equal(array.remove(5).value(), 12);
  assert.equal(array.size(), 1);
  array.put(5, u8(12));

  const output = new ByteArrayBitOutputStream();
  array.writeTo(output);
  const decoded = new IndexedArray(u8(0)).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(decoded.size(), 2);
  assert.deepEqual(decoded.entries().map((entry) => entry.key), [2, 5]);
  assert.equal(decoded.get(2).value(), 34);
  assert.equal(decoded.get(5).value(), 12);

  assert.throws(() => array.put(-1, u8(1)), InvalidArgumentError);
  assert.throws(() => array.put(1, null), InvalidArgumentError);
  assert.throws(
    () => new IndexedArray(u8(0)).readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
  const badIndexWire = new ByteArrayBitOutputStream();
  new UnsignedInteger(1, 32).writeTo(badIndexWire);
  new UnsignedInteger(0x80000000, 32).writeTo(badIndexWire);
  assert.throws(
    () => new IndexedArray(u8(0)).readFrom(new ByteArrayBitInputStream(badIndexWire.toBytes())),
    InvalidArgumentError
  );
});

test("SparseArray: default elision, bounds, roundtrip and malformed input", () => {
  const defaultValue = u8(0);
  const array = new SparseArray(u8(0), 10, defaultValue);
  assert.equal(array.length(), 10);
  array.set(3, u8(7));
  array.set(5, defaultValue);
  array.set(9, u8(255));
  assert.equal(array.sparseSize(), 2);
  assert.equal(array.get(0).value(), 0);
  assert.equal(array.get(3).value(), 7);
  assert.equal(array.get(9).value(), 255);
  assert.deepEqual(array.entries().map((entry) => entry.key), [3, 9]);
  assert.throws(() => array.get(10), IndexOutOfBoundsError);
  assert.throws(() => array.set(-1, u8(1)), IndexOutOfBoundsError);
  assert.throws(() => array.set(2, null), InvalidArgumentError);
  assert.throws(() => new SparseArray(null), InvalidArgumentError);
  assert.throws(() => new SparseArray(u8(0), -1, defaultValue), InvalidArgumentError);

  const output = new ByteArrayBitOutputStream();
  array.writeTo(output);
  const decoded = new SparseArray(u8(0)).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(decoded.length(), 10);
  assert.equal(decoded.sparseSize(), 2);
  assert.equal(decoded.get(0).value(), 0);
  assert.equal(decoded.get(3).value(), 7);
  assert.equal(decoded.get(9).value(), 255);

  assert.throws(
    () => new SparseArray(u8(0)).readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
  const badEntryWire = new ByteArrayBitOutputStream();
  new UnsignedInteger(5, 32).writeTo(badEntryWire); // length
  new UnsignedInteger(0, 8).writeTo(badEntryWire); // default
  new UnsignedInteger(1, 32).writeTo(badEntryWire); // entry count
  new UnsignedInteger(5, 32).writeTo(badEntryWire); // index == length
  new UnsignedInteger(1, 8).writeTo(badEntryWire);
  assert.throws(
    () => new SparseArray(u8(0)).readFrom(new ByteArrayBitInputStream(badEntryWire.toBytes())),
    InvalidArgumentError
  );
});

test("MapSerDe: insertion order, equals lookup, wire layout and errors", () => {
  const map = new MapSerDe(u8(0), u8(0));
  assert.equal(map.put(u8(1), u8(10)), null);
  assert.equal(map.put(u8(2), u8(20)), null);
  assert.equal(map.size(), 2);
  assert.equal(map.get(u8(1)).value(), 10);
  assert.equal(map.get(u8(99)), null);
  const previous = map.put(u8(1), u8(11));
  assert.equal(previous.value(), 10);
  assert.deepEqual(map.entrySet().map((entry) => [entry.key.value(), entry.value.value(), entry.getKey().value(), entry.getValue().value()]), [[1, 11, 1, 11], [2, 20, 2, 20]]);

  const output = new ByteArrayBitOutputStream();
  map.writeTo(output);
  const bytes = bytesOf(output);
  assert.deepEqual(bytes, [0, 0, 0, 2, 1, 11, 2, 20]);
  const decoded = new MapSerDe(u8(0), u8(0)).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(decoded.size(), 2);
  assert.equal(decoded.get(u8(1)).value(), 11);
  assert.equal(decoded.get(u8(2)).value(), 20);

  assert.throws(() => new MapSerDe(null, u8(0)), InvalidArgumentError);
  assert.throws(() => map.put(null, u8(1)), InvalidArgumentError);
  assert.throws(
    () => new MapSerDe(u8(0), u8(0)).readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
});

test("ObjectSerDe: tags, known wire bytes, unicode, bytes and errors", () => {
  function encode(value) {
    const output = new ByteArrayBitOutputStream();
    ObjectSerDe.writeTo(output, value);
    output.flushBits();
    return bytesOf(output);
  }
  function decode(bytes) {
    return ObjectSerDe.readFrom(new ByteArrayBitInputStream(new Uint8Array(bytes)));
  }

  assert.deepEqual(encode(null), [0]);
  assert.deepEqual(encode(true), [1, 0x80]);
  assert.deepEqual(encode(false), [1, 0x00]);
  assert.deepEqual(encode("hi"), [5, 0, 0, 0, 2, 0x68, 0x69]);
  assert.deepEqual(encode(new Uint8Array([1, 2, 3, 255])), [6, 0, 0, 0, 4, 1, 2, 3, 255]);

  assert.equal(decode([0]), null);
  assert.equal(decode(encode(true)), true);
  assert.equal(decode(encode(false)), false);
  assert.equal(decode(encode(-123456)), -123456);
  assert.equal(decode(encode(Math.PI)), Math.PI);
  assert.equal(decode(encode("hello object")), "hello object");
  assert.equal(decode(encode("hÃ©llo ðŸŒŸ")), "hÃ©llo ðŸŒŸ");
  assert.deepEqual(Array.from(decode(encode(new Uint8Array([1, 2, 3, 255])))), [1, 2, 3, 255]);
  assert.deepEqual(Array.from(decode(encode([9, 8, 7]))), [9, 8, 7]);

  const longValue = ObjectSerDe.longValue("9223372036854775807");
  const decodedLong = decode(encode(longValue));
  assert.equal(decodedLong instanceof BigInteger, true);
  assert.equal(decodedLong.value(), "9223372036854775807");
  const smallLong = decode(encode(5000000000));
  assert.equal(smallLong.value(), "5000000000");

  assert.throws(() => encode({}), InvalidArgumentError);
  assert.throws(() => encode(new Date(0)), InvalidArgumentError);
  assert.throws(() => decode([99]), InvalidArgumentError);
  assert.throws(() => decode([5, 0, 0, 0, 10, 0]), InvalidArgumentError);
  assert.throws(
    () => ObjectSerDe.readFrom(new ByteArrayBitInputStream(new Uint8Array([]))),
    InvalidArgumentError
  );
  assert.throws(() => ObjectSerDe.writeTo(null, 1), InvalidArgumentError);
});

test("Iterators: interleaving, slurm and zigzag", () => {
  function drain(iterator) {
    const values = [];
    while (iterator.hasNext()) values.push(iterator.next());
    return values;
  }

  const first = [1, 2, 3];
  const second = [4, 5, 6, 7];
  assert.deepEqual(drain(new InterleavingIterator(1, first, second)), [1, 4, 2, 5, 3, 6, 7]);
  assert.deepEqual(drain(new InterleavingIterator(2, first, [8, 9, 10])), [1, 2, 8, 9, 3, 10]);
  assert.deepEqual(drain(new InterleavingIterator(2, first, [])), [1, 2, 3]);
  assert.deepEqual(drain(new InterleavingIterator(2, [first, [8, 9, 10]])), [1, 2, 8, 9, 3, 10]);
  assert.equal(new InterleavingIterator(1, []).hasNext(), false);
  assert.throws(() => new InterleavingIterator(1, []).next(), InvalidStateError);
  assert.throws(() => new InterleavingIterator(0, first), InvalidArgumentError);
  assert.throws(() => new InterleavingIterator(1, null), InvalidArgumentError);
  const iterable = { iterator: () => new SlurmIterator(3) };
  assert.deepEqual(drain(new InterleavingIterator(1, iterable, iterable)), [0, 0, 1, 1, 2, 2]);

  const size = 10;
  const slurm = drain(new SlurmIterator(size));
  assert.equal(slurm.length, size);
  assert.equal(new Set(slurm).size, size);
  assert.deepEqual(drain(new SlurmIterator(10, 3)), [0, 3, 6, 9, 2, 5, 8, 1, 4, 7]);
  assert.deepEqual(drain(new SlurmIterator(0)), []);
  assert.equal(new SlurmIterator(0).hasNext(), false);
  assert.throws(() => new SlurmIterator(-1), InvalidArgumentError);
  assert.throws(() => new SlurmIterator(6, 0), InvalidArgumentError);
  assert.throws(() => new SlurmIterator(6, 2), InvalidArgumentError);
  assert.throws(() => new SlurmIterator(0).next(), InvalidStateError);

  assert.deepEqual(drain(new ZigZagIterator(8)), [0, -1, 1, -2, 2, -3, 3, -4]);
  assert.equal(new ZigZagIterator(0).hasNext(), false);
  assert.throws(() => new ZigZagIterator(-1), InvalidArgumentError);
  assert.throws(() => new ZigZagIterator(0).next(), InvalidStateError);
  const unbounded = new ZigZagIterator();
  assert.equal(unbounded.hasNext(), true);
  assert.equal(unbounded.next(), 0);
  assert.equal(unbounded.next(), -1);
});

class TestSymbol extends SymbolBase {
  constructor(index) {
    super(index);
  }
  readFrom() {
    return new TestSymbol(this.indexValue());
  }
  writeTo() {}
}

test("Symbol base and multiton", () => {
  const symbol = new TestSymbol(7);
  assert.equal(symbol.indexValue(), 7);
  assert.equal(symbol.numberOfOccurences(), 0);
  assert.equal(symbol.incrementAndGet(), 1);
  assert.equal(symbol.incrementAndGet(), 2);
  assert.equal(symbol.numberOfOccurences(), 2);
  assert.equal(symbol.key(), 7);

  const created = [];
  const multiton = new SymbolMultiton((key) => {
    const value = new TestSymbol(Number(key));
    created.push(value);
    return value;
  });
  const first = multiton.intern(1);
  const again = multiton.intern(1);
  assert.equal(first, again);
  assert.equal(created.length, 1);
  const second = multiton.intern(2);
  assert.equal(multiton.get(1), first);
  assert.equal(multiton.get(3), null);
  assert.equal(multiton.keyOf(second), 2);
  assert.equal(multiton.contains(first), true);
  assert.equal(multiton.containsKey(2), true);
  assert.equal(multiton.size(), 2);
  assert.deepEqual(multiton.symbols(), [first, second]);
  assert.deepEqual(
    (() => {
      const list = [];
      const iterator = multiton.iterator();
      while (iterator.hasNext()) list.push(iterator.next());
      return list;
    })(),
    [first, second]
  );
  assert.throws(() => multiton.intern(null), InvalidArgumentError);
  assert.throws(() => multiton.keyOf(new TestSymbol(99)), InvalidArgumentError);
  assert.throws(() => new SymbolMultiton(null), InvalidArgumentError);
  const reuse = new SymbolMultiton(() => first);
  reuse.intern(1);
  assert.throws(() => reuse.intern(2), InvalidArgumentError);
  const nullCreator = new SymbolMultiton(() => null);
  assert.throws(() => nullCreator.intern(1), InvalidArgumentError);
  assert.throws(() => new TestSymbol(1.5), InvalidArgumentError);

  const keysIterator = {
    values: [1, 3],
    position: 0,
    hasNext() { return this.position < this.values.length; },
    next() { return this.values[this.position++]; }
  };
  const symbolsIterator = new SymbolIterator(multiton, keysIterator);
  assert.equal(symbolsIterator.next(), first);
  assert.equal(symbolsIterator.hasNext(), true);
  assert.equal(symbolsIterator.next().indexValue(), 3);
  assert.equal(multiton.size(), 3);
  assert.throws(() => new SymbolIterator(null, keysIterator), InvalidArgumentError);
  assert.throws(() => new SymbolIterator(multiton, null), InvalidArgumentError);
});

test("Trie and StringTrie: lookup, prefix, codes and serialization", () => {
  const trie = new Trie();
  trie.insert(["c", "a", "r"], undefined, 5);
  trie.insert(["c", "a", "t"], undefined, 6);
  trie.insert(["c", "a", "r", "t"], undefined, 7);
  assert.equal(trie.size(), 3);
  assert.equal(trie.contains(["c", "a", "r"]), true);
  assert.equal(trie.contains(["c", "a"]), false);
  assert.equal(trie.startsWith(["c", "a"]), true);
  assert.equal(trie.codeFor(["c", "a", "r"]), 5);
  assert.equal(trie.codeFor(["x"]), -1);
  assert.equal(trie.longestPrefixLength(["c", "a", "r", "t", "s"], 0), 4);
  assert.equal(trie.longestPrefixLength(["c", "a", "r", "t", "s"], 1), 0);
  assert.equal(trie.longestPrefixLength(["x", "c", "a", "r", "t"], 1), 4);
  assert.equal(trie.size(), 3);
  trie.insert(["c", "a", "r"], undefined, 9);
  assert.equal(trie.codeFor(["c", "a", "r"]), 9);
  trie.insert(["c", "a", "r"]);
  assert.equal(trie.codeFor(["c", "a", "r"]), -1);
  assert.throws(() => trie.insert(null), InvalidArgumentError);
  assert.throws(() => trie.insert(["c"], 2), InvalidArgumentError);
  assert.throws(() => trie.insert(["c", null]), InvalidArgumentError);
  assert.throws(() => trie.longestPrefixLength(["c"], -1), InvalidArgumentError);
  trie.clear();
  assert.equal(trie.size(), 0);
  assert.equal(trie.contains(["c", "a", "r"]), false);

  const stringTrie = new StringTrie();
  stringTrie.insert("car");
  stringTrie.insert("cat");
  stringTrie.insert("cart");
  stringTrie.insert("dog");
  assert.equal(stringTrie.size(), 4);
  assert.equal(stringTrie.contains("car"), true);
  assert.equal(stringTrie.contains("cart"), true);
  assert.equal(stringTrie.contains("ca"), false);
  assert.equal(stringTrie.startsWith("ca"), true);
  assert.equal(stringTrie.startsWith("do"), true);
  assert.equal(stringTrie.startsWith("dx"), false);
  stringTrie.insert("car");
  assert.equal(stringTrie.size(), 4);

  const output = new ByteArrayBitOutputStream();
  stringTrie.writeTo(output);
  const decoded = new StringTrie().readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(decoded.size(), 4);
  assert.equal(decoded.contains("car"), true);
  assert.equal(decoded.contains("cat"), true);
  assert.equal(decoded.contains("cart"), true);
  assert.equal(decoded.contains("dog"), true);
  assert.equal(decoded.contains("ca"), false);

  const one = new StringTrie();
  one.insert("ab");
  const oneOutput = new ByteArrayBitOutputStream();
  one.writeTo(oneOutput);
  assert.deepEqual(bytesOf(oneOutput), [0, 0, 0, 1, 0, 0, 0, 2, 0x61, 0x62]);
  const unicode = new StringTrie();
  unicode.insert("hÃ©");
  const unicodeOutput = new ByteArrayBitOutputStream();
  unicode.writeTo(unicodeOutput);
  assert.equal(new StringTrie().readFrom(new ByteArrayBitInputStream(unicodeOutput.toBytes())).contains("hÃ©"), true);

  stringTrie.clear();
  assert.equal(stringTrie.size(), 0);
  assert.equal(stringTrie.contains("car"), false);
  assert.throws(
    () => new StringTrie().readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
});

test("SymbolTable: codes, occurrences, roundtrip and errors", () => {
  const table = new SymbolTable();
  assert.equal(table.add("alpha"), 0);
  assert.equal(table.add("beta"), 1);
  assert.equal(table.add("alpha"), 0);
  assert.equal(table.size(), 2);
  assert.equal(table.getOccurrences(0), 2);
  assert.equal(table.getOccurrences(1), 1);
  assert.equal(table.getSymbol(1), "beta");
  assert.equal(table.getCode("alpha"), 0);
  assert.equal(table.getCode("missing"), null);
  assert.deepEqual(table.symbols(), ["alpha", "beta"]);

  const output = new ByteArrayBitOutputStream();
  table.writeTo(output);
  const decoded = new SymbolTable().readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(decoded.size(), 2);
  assert.equal(decoded.getCode("alpha"), 0);
  assert.equal(decoded.getCode("beta"), 1);
  assert.equal(decoded.getOccurrences(0), 2);
  assert.equal(decoded.getOccurrences(1), 1);
  assert.equal(decoded.getSymbol(0), "alpha");

  assert.throws(() => table.add(null), InvalidArgumentError);
  assert.throws(() => table.getSymbol(9), IndexOutOfBoundsError);
  assert.throws(() => table.getOccurrences(-1), IndexOutOfBoundsError);
  assert.throws(
    () => new SymbolTable().readFrom(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff]))),
    InvalidArgumentError
  );
  const badLength = new ByteArrayBitOutputStream();
  new UnsignedInteger(1, 32).writeTo(badLength);
  new UnsignedInteger(0xffffffff, 32).writeTo(badLength);
  assert.throws(
    () => new SymbolTable().readFrom(new ByteArrayBitInputStream(badLength.toBytes())),
    InvalidArgumentError
  );
});

test("SymbolSequenceCodec: canonical Huffman roundtrip, vector and errors", () => {
  const factory = (key) => new TestSymbol(key);
  const codec = new SymbolSequenceCodec(factory);
  const sequence = [0, 1, 0, 2, 1, 0, 3, 3].map((key) => new TestSymbol(key));
  const output = new ByteArrayBitOutputStream();
  codec.writeTo(output, sequence);
  const decoded = codec.readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.deepEqual(decoded.map((symbol) => symbol.indexValue()), [0, 1, 0, 2, 1, 0, 3, 3]);

  const emptyOut = new ByteArrayBitOutputStream();
  codec.writeTo(emptyOut, []);
  assert.deepEqual(bytesOf(emptyOut), [0, 0, 0, 0]);
  assert.deepEqual(codec.readFrom(new ByteArrayBitInputStream(new Uint8Array([0, 0, 0, 0]))), []);

  const vectorOut = new ByteArrayBitOutputStream();
  codec.writeTo(vectorOut, [new TestSymbol(0), new TestSymbol(0), new TestSymbol(1)]);
  assert.deepEqual(
    bytesOf(vectorOut),
    [0, 0, 0, 3, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0x20]
  );
  assert.deepEqual(
    codec.readFrom(new ByteArrayBitInputStream(vectorOut.toBytes())).map((symbol) => symbol.indexValue()),
    [0, 0, 1]
  );

  assert.throws(() => new SymbolSequenceCodec(null), InvalidArgumentError);
  assert.throws(() => new SymbolSequenceCodec(factory, null), InvalidArgumentError);
  assert.throws(() => codec.writeTo(output, null), InvalidArgumentError);
  assert.throws(() => codec.writeTo(output, [null]), InvalidArgumentError);
  assert.throws(() => codec.writeTo(null, []), InvalidArgumentError);
  const nullFactory = new SymbolSequenceCodec(() => null);
  assert.throws(
    () => nullFactory.readFrom(new ByteArrayBitInputStream(vectorOut.toBytes())),
    InvalidArgumentError
  );
  const badAlphabet = new ByteArrayBitOutputStream();
  new UnsignedInteger(1, 32).writeTo(badAlphabet);
  new UnsignedInteger(0, 32).writeTo(badAlphabet);
  assert.throws(
    () => codec.readFrom(new ByteArrayBitInputStream(badAlphabet.toBytes())),
    InvalidArgumentError
  );
});

test("RankSelectBitVector: ranks, selects, multiword and errors", () => {
  const bits = [true, false, true, true, false, false, true, false, true];
  const vector = new RankSelectBitVector(bits);
  assert.equal(vector.length(), bits.length);
  assert.equal(vector.cardinality(), 5);
  let ones = 0;
  for (let position = 0; position <= bits.length; position++) {
    assert.equal(vector.rank1(position), ones);
    assert.equal(vector.rank0(position), position - ones);
    if (position < bits.length && bits[position]) ones++;
  }
  let occurrence1 = 0;
  let occurrence0 = 0;
  for (let index = 0; index < bits.length; index++) {
    if (bits[index]) {
      occurrence1++;
      assert.equal(vector.select1(occurrence1), index);
    } else {
      occurrence0++;
      assert.equal(vector.select0(occurrence0), index);
    }
  }
  assert.equal(vector.get(0), true);
  assert.equal(vector.get(1), false);
  assert.throws(() => vector.select1(0), InvalidArgumentError);
  assert.throws(() => vector.select1(6), InvalidArgumentError);
  assert.throws(() => vector.select0(5), InvalidArgumentError);
  assert.throws(() => vector.rank1(bits.length + 1), IndexOutOfBoundsError);
  assert.throws(() => vector.rank1(-1), IndexOutOfBoundsError);
  assert.throws(() => vector.get(bits.length), IndexOutOfBoundsError);
  assert.throws(() => new RankSelectBitVector(null), InvalidArgumentError);

  const longBits = [];
  for (let index = 0; index < 70; index++) longBits.push(index % 3 === 0);
  const longVector = new RankSelectBitVector(longBits);
  assert.equal(longVector.length(), 70);
  assert.equal(longVector.cardinality(), longBits.filter(Boolean).length);
  assert.equal(longVector.rank1(70), longVector.cardinality());
  assert.equal(longVector.select1(1), 0);
  assert.equal(longVector.select1(longVector.cardinality()), 69);
  assert.equal(longVector.select0(1), 1);
  assert.equal(longVector.select0(longVector.length() - longVector.cardinality()), 68);

  const emptyVector = new RankSelectBitVector([]);
  assert.equal(emptyVector.length(), 0);
  assert.equal(emptyVector.cardinality(), 0);
  assert.equal(emptyVector.rank1(0), 0);
  assert.equal(emptyVector.rank0(0), 0);
  assert.throws(() => emptyVector.get(0), IndexOutOfBoundsError);
  assert.throws(() => emptyVector.select1(1), InvalidArgumentError);
});

test("WaveletTree and CompressedQuerySupport queries", () => {
  const values = [1, 0, 2, 1, 3, 1, 0, 2, 4, 1, 4, 0];
  const tree = new WaveletTree(values);
  assert.equal(tree.size(), values.length);
  assert.equal(tree.maxValue(), 4);
  for (let index = 0; index < values.length; index++) {
    assert.equal(tree.access(index), values[index]);
  }
  for (let value = 0; value <= 4; value++) {
    for (let position = 0; position <= values.length; position++) {
      let expected = 0;
      for (let index = 0; index < position; index++) {
        if (values[index] === value) expected++;
      }
      assert.equal(tree.rank(value, position), expected);
      assert.equal(tree.rangeCount(value, 0, position), expected);
    }
  }
  assert.equal(tree.rangeCount(1, 0, values.length), 4);
  assert.equal(tree.rangeCount(1, 2, 8), 2);
  assert.equal(tree.rangeCount(1, 3, 0, values.length), 7);
  assert.equal(tree.rank(99, values.length), 0);
  assert.equal(tree.quantile(0, values.length, 0), 0);
  assert.equal(tree.quantile(0, values.length, values.length - 1), 4);
  assert.throws(() => tree.access(-1), IndexOutOfBoundsError);
  assert.throws(() => tree.rank(0, -1), IndexOutOfBoundsError);
  assert.throws(() => tree.quantile(0, values.length, -1), InvalidArgumentError);
  assert.throws(() => tree.rangeCount(3, 2, 0, values.length), InvalidArgumentError);
  assert.throws(() => tree.rangeCount(0, 5, -1, 2), IndexOutOfBoundsError);
  assert.throws(() => new WaveletTree(null), InvalidArgumentError);
  assert.throws(() => new WaveletTree([1, -1]), InvalidArgumentError);

  const empty = new WaveletTree([]);
  assert.equal(empty.size(), 0);
  assert.equal(empty.rank(0, 0), 0);
  assert.equal(CompressedQuerySupport.rangeCount(empty, 0, 5, 0, 0), 0);
  assert.throws(() => empty.quantile(0, 0, 0), InvalidArgumentError);

  const sample = new WaveletTree([3, 1, 4, 1, 5, 9, 2, 6]);
  assert.equal(sample.rangeCount(1, 2, 0, 8), 3);
  assert.equal(sample.rangeCount(1, 4, 0, 8), 5);
  assert.equal(sample.rangeCount(2, 5, 2, 7), 3);
  assert.equal(sample.quantile(0, 8, 0), 1);
  assert.equal(sample.quantile(0, 8, 2), 2);
  assert.equal(sample.quantile(0, 8, 7), 9);
  assert.equal(sample.quantile(2, 5, 2), 5);
  assert.equal(CompressedQuerySupport.rangeCount(sample, 1, 2, 0, 8), 3);
  assert.equal(CompressedQuerySupport.quantile(sample, 0, 8, 7), 9);
  assert.equal(CompressedQuerySupport.equalityCount(sample, 1, 0, 8), 2);
  assert.deepEqual(CompressedQuerySupport.equalityFilter(sample, 1), [1, 3]);
  assert.deepEqual(CompressedQuerySupport.equalityFilter(sample, 99), []);
  assert.equal(CompressedQuerySupport.rangeCount(sample, 20, 30, 0, 8), 0);
  assert.throws(() => CompressedQuerySupport.rangeCount(null, 0, 1, 0, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile(null, 0, 0, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.equalityCount(null, 0, 0, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.equalityFilter(null, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.equalityCount(sample, 1, 0, 9), IndexOutOfBoundsError);

  const bitVector = new RankSelectBitVector([true, false, true, true, false, true]);
  assert.equal(CompressedQuerySupport.rangeCountOnes(bitVector, 0, 3), 2);
  assert.equal(CompressedQuerySupport.rangeCountZeros(bitVector, 0, 3), 1);
  assert.equal(CompressedQuerySupport.rangeCountOnes(bitVector, 2, 6), 3);
  assert.equal(CompressedQuerySupport.rangeCountZeros(bitVector, 2, 6), 1);
  assert.deepEqual(CompressedQuerySupport.equalityFilter(bitVector, true), [0, 2, 3, 5]);
  assert.deepEqual(CompressedQuerySupport.equalityFilter(bitVector, false), [1, 4]);
  assert.throws(() => CompressedQuerySupport.rangeCountOnes(null, 0, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.rangeCountZeros(null, 0, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.equalityFilter(null, true), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.rangeCountOnes(bitVector, -1, 2), IndexOutOfBoundsError);
  assert.throws(() => CompressedQuerySupport.rangeCountOnes(bitVector, 2, 9), IndexOutOfBoundsError);
  assert.throws(() => CompressedQuerySupport.rangeCountZeros(bitVector, 4, 2), IndexOutOfBoundsError);

  const bitmap = {
    values: [1, 3, 5, 7, 9, 100000],
    toArray() { return this.values; },
    contains(value) { return this.values.indexOf(value) >= 0; }
  };
  assert.equal(CompressedQuerySupport.rangeCount(bitmap, 1, 5), 3);
  assert.equal(CompressedQuerySupport.rangeCount(bitmap, 6, 6), 0);
  assert.equal(CompressedQuerySupport.quantile(bitmap, 0), 1);
  assert.equal(CompressedQuerySupport.quantile(bitmap, 2), 5);
  assert.equal(CompressedQuerySupport.quantile(bitmap, 5), 100000);
  assert.equal(CompressedQuerySupport.contains(bitmap, 9), true);
  assert.equal(CompressedQuerySupport.contains(bitmap, 10), false);
  assert.throws(() => CompressedQuerySupport.rangeCount(null, 0, 1), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.rangeCount(bitmap, 5, 1), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile(null, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile(bitmap, -1), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile(bitmap, 6), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.contains(null, 0), InvalidArgumentError);
});

class RawCopyCodec {
  encodeTo(output, input, hint) {
    for (let index = 0; index < hint; index++) output.writeByte(input.readByte());
  }
  decodeFrom(input, output, hint) {
    for (let index = 0; index < hint; index++) output.writeByte(input.readByte());
  }
}

class XorTransform {
  constructor(key) {
    this.key = key;
  }
  forward(output, input, hint) {
    if (hint === null || hint === undefined || hint < 0) throw new InvalidArgumentError("Transform hint must be non-negative.");
    for (let index = 0; index < hint; index++) {
      output.writeByte((input.readByte() ^ this.key) & 0xff);
    }
  }
  inverse(output, input, hint) {
    this.forward(output, input, hint);
  }
}

class AddTransform {
  constructor(key) {
    this.key = key;
  }
  forward(output, input, hint) {
    if (hint === null || hint === undefined || hint < 0) throw new InvalidArgumentError("Transform hint must be non-negative.");
    for (let index = 0; index < hint; index++) {
      output.writeByte((input.readByte() + this.key) & 0xff);
    }
  }
  inverse(output, input, hint) {
    if (hint === null || hint === undefined || hint < 0) throw new InvalidArgumentError("Transform hint must be non-negative.");
    for (let index = 0; index < hint; index++) {
      output.writeByte((input.readByte() - this.key) & 0xff);
    }
  }
}

function encodeWith(codec, bytes, hint) {
  const output = new ByteArrayBitOutputStream();
  codec.encodeTo(output, new ByteArrayBitInputStream(bytes), hint);
  output.flushBits();
  return output.toBytes();
}

function decodeWith(codec, bytes, hint) {
  const output = new ByteArrayBitOutputStream();
  codec.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint);
  output.flushBits();
  return output.toBytes();
}

test("ChainedBitStreamCodec: zero and multi-stage roundtrips and validation", () => {
  const inputs = [[], [42], [0, 0, 0, 0], Array.from({ length: 257 }, (_, index) => (index % 9 === 0 ? 1 : 0)), Array.from({ length: 256 }, (_, index) => index)];
  const zero = new ChainedBitStreamCodec(new RawCopyCodec());
  assert.equal(zero.stageCount(), 0);
  for (const input of inputs) {
    const bytes = encodeWith(zero, input, input.length);
    assert.deepEqual(Array.from(decodeWith(zero, bytes, input.length)), input);
  }

  const chain = new ChainedBitStreamCodec(new RawCopyCodec(), new XorTransform(0x5a), new AddTransform(3));
  assert.equal(chain.stageCount(), 2);
  for (const input of inputs) {
    const encoded = encodeWith(chain, input, input.length);
    assert.deepEqual(Array.from(decodeWith(chain, encoded, input.length)), input);
  }
  const listChain = new ChainedBitStreamCodec(new RawCopyCodec(), [new XorTransform(0x5a), new AddTransform(3)]);
  assert.equal(listChain.stageCount(), 2);
  const sample = [1, 2, 3, 9, 255];
  assert.deepEqual(Array.from(decodeWith(listChain, encodeWith(listChain, sample, sample.length), sample.length)), sample);

  assert.throws(() => new ChainedBitStreamCodec(null, new XorTransform(1)), InvalidArgumentError);
  assert.throws(() => new ChainedBitStreamCodec(new RawCopyCodec(), null), InvalidArgumentError);
  assert.throws(() => new ChainedBitStreamCodec(new RawCopyCodec(), [null]), InvalidArgumentError);
  assert.throws(() => chain.encodeTo(null, new ByteArrayBitInputStream(new Uint8Array(0)), 0), InvalidArgumentError);
  assert.throws(() => chain.encodeTo(new ByteArrayBitOutputStream(), null, 0), InvalidArgumentError);
  assert.throws(() => chain.decodeFrom(null, new ByteArrayBitOutputStream(), 0), InvalidArgumentError);
  assert.throws(() => chain.decodeFrom(new ByteArrayBitInputStream(new Uint8Array(0)), null, 0), InvalidArgumentError);
});

test("TransformGraphCodec: header wire bytes, roundtrip, registry and errors", () => {
  const first = new TransformGraphCodec.Node("xor-5a", new XorTransform(0x5a));
  const second = new TransformGraphCodec.Node("xor-11", new XorTransform(0x11));
  const encoder = new TransformGraphCodec(new RawCopyCodec(), [first, second]);
  const decoder = new TransformGraphCodec(new RawCopyCodec(), [second, first]);
  assert.equal(encoder.nodeCount(), 2);
  for (const input of [[], [9], [0, 0, 0, 0, 0], [1, 2, 3, 4, 5, 1, 2, 3, 4, 5]]) {
    const encoded = encodeWith(encoder, input, input.length);
    assert.deepEqual(Array.from(decodeWith(decoder, encoded, input.length)), input);
  }
  const encoded = encodeWith(encoder, [0x00, 0x01], 2);
  assert.deepEqual(
    Array.from(encoded),
    [
      0x44, 0x47, 0x50, 0x48, 1, 0, 2, 0, 1,
      0, 6, 0x78, 0x6f, 0x72, 0x2d, 0x35, 0x61,
      0, 6, 0x78, 0x6f, 0x72, 0x2d, 0x31, 0x31,
      0, 0, 0, 1,
      0x4b, 0x4a
    ]
  );

  const zeroNode = new TransformGraphCodec(new RawCopyCodec(), []);
  assert.equal(zeroNode.nodeCount(), 0);
  const zeroEncoded = encodeWith(zeroNode, [1, 2, 3, 2, 1], 5);
  assert.deepEqual(Array.from(zeroEncoded.slice(0, 9)), [0x44, 0x47, 0x50, 0x48, 1, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(decodeWith(zeroNode, zeroEncoded, 5)), [1, 2, 3, 2, 1]);

  const unknownDecoder = new TransformGraphCodec(new RawCopyCodec(), [first]);
  const pairEncoded = encodeWith(encoder, [4, 4, 4, 4], 4);
  assert.throws(() => decodeWith(unknownDecoder, pairEncoded, 4), InvalidArgumentError);
  const badMagic = new Uint8Array(pairEncoded);
  badMagic[0] ^= 1;
  assert.throws(() => decodeWith(encoder, badMagic, 4), InvalidArgumentError);
  const badVersion = new Uint8Array(pairEncoded);
  badVersion[4] = 2;
  assert.throws(() => decodeWith(encoder, badVersion, 4), InvalidArgumentError);
  assert.throws(() => decodeWith(encoder, pairEncoded.slice(0, 3), 4), DCPError);

  assert.throws(() => new TransformGraphCodec(null, [first]), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec(new RawCopyCodec(), null), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec(new RawCopyCodec(), [first, null]), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec(new RawCopyCodec(), [first, first]), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec.Node(null, new XorTransform(1)), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec.Node("", new XorTransform(1)), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec.Node("a", null), InvalidArgumentError);
  assert.throws(() => new TransformGraphCodec.Node("a".repeat(65536), new XorTransform(1)), InvalidArgumentError);
  assert.throws(() => encoder.encodeTo(null, new ByteArrayBitInputStream(new Uint8Array(0)), 0), InvalidArgumentError);
  assert.throws(() => encoder.encodeTo(new ByteArrayBitOutputStream(), null, 0), InvalidArgumentError);
  assert.throws(() => encoder.decodeFrom(null, new ByteArrayBitOutputStream(), 0), InvalidArgumentError);
  assert.throws(() => encoder.decodeFrom(new ByteArrayBitInputStream(new Uint8Array(0)), null, 0), InvalidArgumentError);
});

test("Crc: CRC32, FT8, bit lengths and validation", () => {
  const crc32 = Crc.crc32();
  assert.equal(crc32.width(), 32);
  assert.equal(crc32.polynomial(), 0x04c11db7);
  assert.equal(crc32.initialValue(), 0xffffffff);
  assert.equal(crc32.reflectInput(), true);
  assert.equal(crc32.reflectOutput(), true);
  assert.equal(crc32.xorOut(), 0xffffffff);
  assert.equal(crc32.compute(ascii("123456789")), 0xcbf43926);
  assert.equal(crc32.compute(new Uint8Array(0)), 0);
  const text = ascii("compression primitives");
  assert.equal(crc32.compute(text), crc32.compute(text, 0, text.length));
  assert.equal(crc32.compute(text, 2, 5), crc32.compute(Array.from(text).slice(2, 7)));

  const ft8 = Crc.ft8();
  assert.equal(ft8.width(), 14);
  assert.equal(ft8.polynomial(), 0x2757);
  assert.equal(ft8.initialValue(), 0);
  assert.equal(ft8.reflectInput(), false);
  assert.equal(ft8.reflectOutput(), false);
  assert.equal(ft8.xorOut(), 0);
  const sample = new Uint8Array([0xab, 0x3c]);
  assert.equal(ft8.compute(sample), Crc.of(14, 0x6757, 0, false, false, 0).compute(sample));
  assert.equal(ft8.compute(new Uint8Array(0)), 0);
  const aligned = new Uint8Array([0x12, 0x34, 0xfe, 0x7b]);
  assert.equal(ft8.compute(aligned), ft8.computeBits(aligned, aligned.length * 8));
  const payload = new Uint8Array(12);
  for (let index = 0; index < payload.length; index++) payload[index] = (index * 37 + 11) & 0xff;
  const crc77 = ft8.computeBits(payload, 77);
  const crc82 = ft8.computeBits(payload, 82);
  assert.equal(crc77 >= 0 && crc77 < (1 << 14), true);
  assert.equal(crc82 >= 0 && crc82 < (1 << 14), true);

  assert.throws(() => Crc.of(0, 1, 0, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(33, 1, 0, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(14, -1, 0, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(14, 0x8000, 0, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(14, 0, 0, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(14, 0x6757, 0x4000, false, false, 0), InvalidArgumentError);
  assert.throws(() => Crc.of(14, 0x6757, 0, false, false, 0x4000), InvalidArgumentError);
  assert.throws(() => ft8.compute(null), InvalidArgumentError);
  assert.throws(() => ft8.compute(new Uint8Array(2), -1, 1), IndexOutOfBoundsError);
  assert.throws(() => ft8.compute(new Uint8Array(2), 0, -1), IndexOutOfBoundsError);
  assert.throws(() => ft8.compute(new Uint8Array(2), 1, 2), IndexOutOfBoundsError);
  assert.throws(() => ft8.computeBits(null, 1), InvalidArgumentError);
  assert.throws(() => ft8.computeBits(new Uint8Array(1), -1), InvalidArgumentError);
  assert.throws(() => ft8.computeBits(new Uint8Array(1), 9), InvalidArgumentError);
});

test("Sha256: known vectors, streaming, hex and validation", () => {
  assert.equal(Sha256.DIGEST_BYTES, 32);
  assert.equal(
    Sha256.hex(Sha256.digest(new Uint8Array(0))),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  );
  assert.equal(
    Sha256.hex(Sha256.digest(ascii("abc"))),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
  assert.equal(
    Sha256.hex(Sha256.digest(ascii("The quick brown fox jumps over the lazy dog"))),
    "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592"
  );
  const input = ascii("range based sha-256");
  assert.equal(Sha256.matches(Sha256.digest(input), Sha256.digest(input, 0, input.length)), true);
  const wrong = new Uint8Array(Sha256.digest(input));
  wrong[0] ^= 0x01;
  assert.equal(Sha256.matches(wrong, Sha256.digest(input)), false);
  assert.equal(Sha256.matches(new Uint8Array([1]), new Uint8Array([1, 2])), false);

  const large = new Uint8Array(9000);
  for (let index = 0; index < large.length; index++) large[index] = (index * 13 + 7) & 0xff;
  assert.equal(
    Sha256.matches(Sha256.digest(large), Sha256.digest(new ByteArrayBitInputStream(large), large.length)),
    true
  );
  assert.equal(
    Sha256.matches(Sha256.digest(new Uint8Array(0)), Sha256.digest(new ByteArrayBitInputStream(new Uint8Array(0)), 0)),
    true
  );
  // Multi-block boundary around the padding length threshold.
  for (const size of [55, 56, 57, 63, 64, 65, 127, 128]) {
    const block = new Uint8Array(size);
    for (let index = 0; index < size; index++) block[index] = index & 0xff;
    assert.equal(
      Sha256.matches(Sha256.digest(block), Sha256.digest(new ByteArrayBitInputStream(block), size)),
      true
    );
  }

  assert.throws(() => Sha256.digest(null), InvalidArgumentError);
  assert.throws(() => Sha256.digest(new Uint8Array(2), -1, 1), IndexOutOfBoundsError);
  assert.throws(() => Sha256.digest(new Uint8Array(2), 0, -1), IndexOutOfBoundsError);
  assert.throws(() => Sha256.digest(new Uint8Array(2), 1, 2), IndexOutOfBoundsError);
  assert.throws(() => Sha256.hex(null), InvalidArgumentError);
  assert.throws(() => Sha256.matches(null, new Uint8Array(32)), InvalidArgumentError);
  assert.throws(() => Sha256.matches(new Uint8Array(32), null), InvalidArgumentError);
  assert.throws(() => Sha256.digest(new ByteArrayBitInputStream(new Uint8Array(1)), 2), InvalidArgumentError);
  assert.throws(() => Sha256.digest(null, 0), InvalidArgumentError);
  assert.throws(() => Sha256.digest(new ByteArrayBitInputStream(new Uint8Array(1)), -1), InvalidArgumentError);
});

