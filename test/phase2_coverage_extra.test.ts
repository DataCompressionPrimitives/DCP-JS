// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import {
  DCPError,
  InvalidArgumentError,
  IndexOutOfBoundsError,
  InvalidStateError
} from "../dist/esm/errors.js";
import { Bit } from "../dist/esm/bit/bit.js";
import { BitInputStream } from "../dist/esm/io/bit_input_stream.js";
import { UnsignedInteger } from "../dist/esm/primitives/unsigned_integer.js";
import { BigInteger } from "../dist/esm/primitives/big_integer.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { MockBitInputStream } from "../dist/esm/io/impl/mock_bit_input_stream.js";

import { encodeUtf8, decodeUtf8 } from "../dist/esm/object/text_codec.js";
import {
  utf8Encode,
  normalizeBytes,
  copyBytes,
  concatBytes,
  bytesEqual,
  base64Encode,
  base64Decode,
  requireNonNegativeIntegerHint,
  imul32,
  trailingZeroCount32,
  bitLengthOfNonNegative
} from "../dist/esm/codec/codec_support.js";
import {
  SparseArraySupport,
  listIsArray,
  valuesEqual
} from "../dist/esm/array/sparse_array_support.js";
import { Array as DCPArray } from "../dist/esm/array/array.js";
import { IndexedArray } from "../dist/esm/array/indexed_array.js";
import { SparseArray } from "../dist/esm/array/sparse_array.js";
import { MapSerDe } from "../dist/esm/object/map_ser_de.js";
import { ObjectSerDe } from "../dist/esm/object/object_ser_de.js";
import { InterleavingIterator } from "../dist/esm/iterator/interleaving_iterator.js";
import { Symbol as SymbolBase } from "../dist/esm/symbol/symbol.js";
import { SymbolMultiton } from "../dist/esm/symbol/symbol_multiton.js";
import { SymbolIterator } from "../dist/esm/symbol/symbol_iterator.js";
import { SymbolTable } from "../dist/esm/symbol/symbol_table.js";
import { SymbolSequenceCodec } from "../dist/esm/symbol/symbol_sequence_codec.js";
import { CanonicalHuffman as SymbolCanonicalHuffman } from "../dist/esm/symbol/canonical_huffman.js";
import { StringTrie } from "../dist/esm/symbol/string_trie.js";
import { Trie as SymbolTrie } from "../dist/esm/symbol/trie.js";
import { CanonicalHuffman as CodecCanonicalHuffman, CanonicalHuffmanTable as CodecCanonicalHuffmanTable } from "../dist/esm/codec/canonical_huffman.js";
import { Trie as CodecTrie } from "../dist/esm/codec/trie.js";
import { RankSelectBitVector } from "../dist/esm/succinct/rank_select_bit_vector.js";
import { WaveletTree } from "../dist/esm/succinct/wavelet_tree.js";
import { CompressedQuerySupport } from "../dist/esm/succinct/compressed_query_support.js";
import { TransformGraphCodec } from "../dist/esm/transform/transform_graph_codec.js";
import { DictionaryCodecSupport } from "../dist/esm/codec/dictionary_codec_support.js";
import { SharedDictionaryHint } from "../dist/esm/codec/shared_dictionary_hint.js";
import { Sha256 } from "../dist/esm/integrity/sha256.js";
import { DeltaCodec } from "../dist/esm/codec/delta_codec.js";
import { StreamDeltaEncoder } from "../dist/esm/codec/stream_delta_encoder.js";
import { RunLengthCodec } from "../dist/esm/codec/run_length_codec.js";
import { AlpCodec } from "../dist/esm/codec/alp_codec.js";
import {
  longFromSafeInteger,
  integerDoubleToLongBits,
  doubleToRawWords,
  doubleFromRawWords
} from "../dist/esm/codec/int64.js";
import { DictionaryTransportSupport } from "../dist/esm/codec/dictionary_transport_support.js";

function u8(value) {
  return new UnsignedInteger(value, 8);
}

function drain(iterator) {
  const values = [];
  while (iterator.hasNext()) values.push(iterator.next());
  return values;
}

class TestSymbol extends SymbolBase {
  readFrom() {
    return this;
  }
  writeTo() {}
}

test("Phase2Extra: text codec utf8 validation and decoding edge cases", () => {
  assert.throws(() => encodeUtf8(null), InvalidArgumentError);
  assert.throws(() => encodeUtf8(undefined), InvalidArgumentError);
  assert.throws(() => decodeUtf8(null), InvalidArgumentError);
  assert.throws(() => decodeUtf8(undefined), InvalidArgumentError);

  for (const text of ["", "A", "hé", "€", "😀", "hé€😀"]) {
    assert.equal(decodeUtf8(encodeUtf8(text)), text);
    assert.equal(decodeUtf8(Array.from(encodeUtf8(text))), text);
  }
  assert.equal(decodeUtf8(new Uint8Array([0x41])), "A");
  assert.equal(decodeUtf8(new Uint8Array([0xc3, 0xa9])), "\u00e9");
  assert.equal(decodeUtf8(new Uint8Array([0xe2, 0x82, 0xac])), "\u20ac");
  assert.equal(decodeUtf8(new Uint8Array([0xf0, 0x9f, 0x98, 0x80])), "\ud83d\ude00");
  assert.equal(decodeUtf8(new Uint8Array([0xc3, 0x20])), "\ufffd ");
  assert.equal(decodeUtf8(new Uint8Array([0xc3])), "\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0x80])), "\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xc0, 0x80])), "\ufffd\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xe2, 0x28, 0xa1])), "\ufffd(\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xe2, 0x82])), "\ufffd\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xe2, 0x82, 0x28])), "\ufffd\ufffd(");
  assert.equal(decodeUtf8(new Uint8Array([0xed, 0xa0, 0x80])), "\ufffd\ufffd\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xf0, 0x9f, 0x98])), "\ufffd\ufffd\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xf0, 0x9f, 0x28, 0x80])), "\ufffd\ufffd(\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xf4, 0x90, 0x80, 0x80])), "\ufffd\ufffd\ufffd\ufffd");
  assert.equal(decodeUtf8(new Uint8Array([0xf0, 0x80, 0x80, 0x80])), "\ufffd\ufffd\ufffd\ufffd");
});

test("Phase2Extra: codec support utf8, bytes, base64 and integer helpers", () => {
  assert.deepEqual(Array.from(utf8Encode("A\u00e9\u20ac\ud83d\ude00")), Array.from(encodeUtf8("A\u00e9\u20ac\ud83d\ude00")));
  assert.deepEqual(Array.from(utf8Encode("\ud800")), Array.from(encodeUtf8("\ud800")));

  assert.throws(() => normalizeBytes(null, "Data"), InvalidArgumentError);
  assert.throws(() => normalizeBytes(undefined, "Data"), InvalidArgumentError);
  assert.throws(() => normalizeBytes(42, "Data"), InvalidArgumentError);
  assert.throws(() => normalizeBytes({}, "Data"), InvalidArgumentError);
  assert.deepEqual(Array.from(normalizeBytes("hi", "Data")), [0x68, 0x69]);
  const original = new Uint8Array([1, 2, 3]);
  assert.equal(normalizeBytes(original, "Data"), original);
  assert.deepEqual(Array.from(normalizeBytes([300, -1, 7], "Data")), [44, 255, 7]);
  assert.deepEqual(Array.from(copyBytes([1, 256, -1])), [1, 0, 255]);
  assert.deepEqual(Array.from(concatBytes(new Uint8Array([1, 2]), new Uint8Array([3]))), [1, 2, 3]);
  assert.deepEqual(Array.from(concatBytes(new Uint8Array([]), new Uint8Array([]))), []);
  assert.equal(bytesEqual([1, 2], [1, 2]), true);
  assert.equal(bytesEqual([1, 2], [1, 3]), false);
  assert.equal(bytesEqual([1, 2], [1, 2, 3]), false);
  assert.equal(bytesEqual([], []), true);

  assert.equal(base64Encode([]), "");
  assert.equal(base64Encode(new Uint8Array([97])), "YQ==");
  assert.equal(base64Encode(new Uint8Array([97, 98])), "YWI=");
  assert.equal(base64Encode(new Uint8Array([97, 98, 99])), "YWJj");
  assert.deepEqual(Array.from(base64Decode("YWJj")), [97, 98, 99]);
  assert.deepEqual(Array.from(base64Decode("YQ==")), [97]);
  assert.deepEqual(Array.from(base64Decode("YWI=")), [97, 98]);
  assert.deepEqual(Array.from(base64Decode("////")), [255, 255, 255]);
  assert.equal(base64Decode(null), null);
  assert.equal(base64Decode(undefined), null);
  assert.equal(base64Decode("===="), null);
  assert.equal(base64Decode("A"), null);
  assert.equal(base64Decode("AA="), null);
  assert.equal(base64Decode("AB=="), null);
  assert.equal(base64Decode("!!!!"), null);

  assert.equal(requireNonNegativeIntegerHint(0, "Test"), 0);
  assert.equal(requireNonNegativeIntegerHint(5, "Test"), 5);
  assert.equal(requireNonNegativeIntegerHint(9007199254740991, "Test"), 9007199254740991);
  assert.throws(() => requireNonNegativeIntegerHint(null, "Test"), InvalidArgumentError);
  assert.throws(() => requireNonNegativeIntegerHint(undefined, "Test"), InvalidArgumentError);
  assert.throws(() => requireNonNegativeIntegerHint(-1, "Test"), InvalidArgumentError);
  assert.throws(() => requireNonNegativeIntegerHint(1.5, "Test"), InvalidArgumentError);
  assert.throws(() => requireNonNegativeIntegerHint(9007199254740992, "Test"), InvalidArgumentError);

  assert.equal(imul32(2, 3), 6);
  assert.equal(imul32(0x7fffffff, 2), -2);
  assert.equal(imul32(65536, 65536), 0);
  assert.equal(trailingZeroCount32(1), 0);
  assert.equal(trailingZeroCount32(8), 3);
  assert.equal(trailingZeroCount32(0x80000000), 31);
  assert.equal(bitLengthOfNonNegative(0), 0);
  assert.equal(bitLengthOfNonNegative(1), 1);
  assert.equal(bitLengthOfNonNegative(255), 8);
  assert.equal(bitLengthOfNonNegative(256), 9);
});

test("Phase2Extra: sparse array support helpers, validation and entry branches", () => {
  assert.equal(listIsArray([]), true);
  assert.equal(listIsArray(new Uint8Array(1)), false);
  assert.equal(valuesEqual(1, 1), true);
  assert.equal(valuesEqual(null, 1), false);
  assert.equal(valuesEqual(undefined, 0), false);
  assert.equal(valuesEqual({ equals: (other) => other === 5 }, 5), true);
  assert.equal(valuesEqual({ equals: () => false }, 5), false);
  assert.equal(valuesEqual({}, {}), false);

  const proto = u8(0);
  const output = new ByteArrayBitOutputStream();
  assert.throws(() => SparseArraySupport.writeEntries(null, []), InvalidArgumentError);
  assert.throws(() => SparseArraySupport.writeEntries(output, null), InvalidArgumentError);
  assert.throws(() => SparseArraySupport.readEntries(null, proto, 10), InvalidArgumentError);
  assert.throws(() => SparseArraySupport.readEntries(new ByteArrayBitInputStream(new Uint8Array(0)), null, 10), InvalidArgumentError);

  const written = new ByteArrayBitOutputStream();
  SparseArraySupport.writeEntries(written, [
    { key: 2, value: u8(5) },
    { key: 1, value: u8(7) }
  ]);
  const entries = SparseArraySupport.readEntries(new ByteArrayBitInputStream(written.toBytes()), proto, 10);
  assert.deepEqual(entries.map((entry) => [entry.key, entry.value.value()]), [[1, 7], [2, 5]]);

  const badCount = new ByteArrayBitOutputStream();
  new UnsignedInteger(0xffffffff, 32).writeTo(badCount);
  assert.throws(
    () => SparseArraySupport.readEntries(new ByteArrayBitInputStream(badCount.toBytes()), proto, 10),
    InvalidArgumentError
  );

  const badIndex = new ByteArrayBitOutputStream();
  new UnsignedInteger(1, 32).writeTo(badIndex);
  new UnsignedInteger(3, 32).writeTo(badIndex);
  u8(1).writeTo(badIndex);
  assert.throws(
    () => SparseArraySupport.readEntries(new ByteArrayBitInputStream(badIndex.toBytes()), proto, 3),
    InvalidArgumentError
  );

  const duplicate = new ByteArrayBitOutputStream();
  new UnsignedInteger(2, 32).writeTo(duplicate);
  new UnsignedInteger(1, 32).writeTo(duplicate);
  u8(5).writeTo(duplicate);
  new UnsignedInteger(1, 32).writeTo(duplicate);
  u8(9).writeTo(duplicate);
  const replaced = SparseArraySupport.readEntries(new ByteArrayBitInputStream(duplicate.toBytes()), proto, 10);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].value.value(), 9);

  assert.equal(SparseArraySupport.find(entries, 2).value.value(), 5);
  assert.equal(SparseArraySupport.find(entries, 99), null);
  SparseArraySupport.put(entries, 1, u8(11));
  assert.equal(SparseArraySupport.find(entries, 1).value.value(), 11);
  SparseArraySupport.put(entries, 0, u8(3));
  assert.deepEqual(SparseArraySupport.copyEntries(entries).map((entry) => entry.key), [0, 1, 2]);
  assert.equal(SparseArraySupport.remove(entries, 1).value(), 11);
  assert.equal(SparseArraySupport.remove(entries, 1), null);
  const copied = SparseArraySupport.copyEntries(entries);
  copied[0].key = 99;
  assert.notEqual(entries[0].key, 99);

  assert.throws(() => SparseArraySupport.validateNonNegativeIndex(-1), InvalidArgumentError);
  assert.throws(() => SparseArraySupport.validateNonNegativeIndex(1.5), InvalidArgumentError);
  assert.throws(() => SparseArraySupport.validateNonNegativeIndex("1"), InvalidArgumentError);
  SparseArraySupport.validateNonNegativeIndex(0);
});

test("Phase2Extra: array containers constructors, null guards and bounds", () => {
  assert.throws(() => new DCPArray(null), InvalidArgumentError);
  assert.throws(() => new DCPArray(undefined), InvalidArgumentError);
  const array = new DCPArray(u8(0), u8(1), u8(2), u8(3));
  assert.deepEqual(array.valuesList().map((value) => value.value()), [1, 2, 3]);
  const snapshot = array.valuesList();
  snapshot.push(u8(9));
  assert.equal(array.size(), 3);
  assert.throws(() => array.add(null), InvalidArgumentError);
  assert.throws(() => array.add(undefined), InvalidArgumentError);
  assert.throws(() => array.get(-1), IndexOutOfBoundsError);
  assert.throws(() => array.get(1.5), IndexOutOfBoundsError);
  assert.throws(() => array.readFrom(null), InvalidArgumentError);
  assert.throws(() => array.writeTo(null), InvalidArgumentError);

  assert.throws(() => new IndexedArray(null), InvalidArgumentError);
  const indexed = new IndexedArray(u8(0));
  assert.throws(() => indexed.put(-1, u8(1)), InvalidArgumentError);
  assert.throws(() => indexed.put(1.5, u8(1)), InvalidArgumentError);
  assert.throws(() => indexed.put(2147483648, u8(1)), InvalidArgumentError);
  assert.throws(() => indexed.put(0, null), InvalidArgumentError);
  assert.equal(indexed.get(0), null);
  assert.equal(indexed.remove(0), null);
  assert.equal(indexed.containsIndex(0), false);
  assert.throws(() => indexed.readFrom(null), InvalidArgumentError);
  assert.throws(() => indexed.writeTo(null), InvalidArgumentError);

  assert.throws(() => new SparseArray(null), InvalidArgumentError);
  assert.throws(() => new SparseArray(u8(0), 2, null), InvalidArgumentError);
  assert.throws(() => new SparseArray(u8(0), -1), InvalidArgumentError);
  assert.throws(() => new SparseArray(u8(0), 1.5), InvalidArgumentError);
  assert.throws(() => new SparseArray(u8(0), 2147483648), InvalidArgumentError);
  const sparse = new SparseArray(u8(0), 3, u8(0));
  assert.equal(sparse.length(), 3);
  assert.equal(sparse.get(0).value(), 0);
  assert.throws(() => sparse.get(-1), IndexOutOfBoundsError);
  assert.throws(() => sparse.get(5), IndexOutOfBoundsError);
  assert.throws(() => sparse.set(0, null), InvalidArgumentError);
  sparse.set(1, u8(4));
  assert.equal(sparse.sparseSize(), 1);
  sparse.set(1, u8(0));
  assert.equal(sparse.sparseSize(), 0);
  assert.deepEqual(sparse.entries(), []);
  assert.throws(() => sparse.readFrom(null), InvalidArgumentError);
  assert.throws(() => sparse.writeTo(null), InvalidArgumentError);

  const nullDefaultProto = {
    readFrom() {
      return null;
    },
    writeTo() {}
  };
  const emptyLength = new ByteArrayBitOutputStream();
  new UnsignedInteger(0, 32).writeTo(emptyLength);
  assert.throws(
    () => new SparseArray(nullDefaultProto).readFrom(new ByteArrayBitInputStream(emptyLength.toBytes())),
    InvalidArgumentError
  );
});

test("Phase2Extra: MapSerDe and ObjectSerDe validation and edge encodings", () => {
  assert.throws(() => new MapSerDe(u8(0), null), InvalidArgumentError);
  const map = new MapSerDe(u8(0), u8(0));
  const withEquals = {
    id: 1,
    equals(other) {
      return other !== null && other !== undefined && other.id === 1;
    }
  };
  assert.equal(map.put(withEquals, u8(5)), null);
  assert.equal(map.put({ id: 1 }, u8(6)).value(), 5);
  assert.equal(map.get(withEquals).value(), 6);
  assert.equal(map.put({}, u8(7)), null);
  assert.equal(map.get({}), null);
  assert.equal(map.get(null), null);
  assert.equal(map.size(), 2);
  const entries = map.entries();
  assert.equal(entries.length, 2);
  assert.equal(entries[0].getKey().id, 1);
  assert.equal(entries[0].getValue().value(), 6);
  assert.throws(() => map.put(null, u8(1)), InvalidArgumentError);
  assert.throws(() => map.put({}, null), InvalidArgumentError);
  assert.throws(() => map.readFrom(null), InvalidArgumentError);
  assert.throws(() => map.writeTo(null), InvalidArgumentError);
  const badCount = new ByteArrayBitOutputStream();
  new UnsignedInteger(0xffffffff, 32).writeTo(badCount);
  assert.throws(() => map.readFrom(new ByteArrayBitInputStream(badCount.toBytes())), InvalidArgumentError);

  function encode(value) {
    const output = new ByteArrayBitOutputStream();
    ObjectSerDe.writeTo(output, value);
    return output.toBytes();
  }
  assert.throws(() => ObjectSerDe.readFrom(null), InvalidArgumentError);
  const throwing = {
    get [Symbol.toStringTag]() {
      throw new Error("boom");
    }
  };
  assert.throws(() => encode(throwing), InvalidArgumentError);
  assert.throws(() => encode(1e21), InvalidArgumentError);
  assert.throws(() => encode(1e20), InvalidArgumentError);
  assert.throws(() => encode(-1e20), InvalidArgumentError);
  assert.throws(() => encode(new BigInteger("9223372036854775808", 65)), InvalidArgumentError);

  const longOutOfRange = new ByteArrayBitOutputStream();
  new UnsignedInteger(3, 8).writeTo(longOutOfRange);
  new BigInteger("9223372036854775808", 65).writeTo(longOutOfRange);
  assert.throws(
    () => ObjectSerDe.readFrom(new ByteArrayBitInputStream(longOutOfRange.toBytes())),
    InvalidArgumentError
  );

  const badLength = new ByteArrayBitOutputStream();
  new UnsignedInteger(6, 8).writeTo(badLength);
  new UnsignedInteger(0xffffffff, 32).writeTo(badLength);
  assert.throws(
    () => ObjectSerDe.readFrom(new ByteArrayBitInputStream(badLength.toBytes())),
    InvalidArgumentError
  );
});

test("Phase2Extra: interleaving iterator source shapes and errors", () => {
  assert.deepEqual(drain(new InterleavingIterator(1, [1, [2]])), [1, [2]]);
  assert.deepEqual(drain(new InterleavingIterator(1, "ab")), ["a", "b"]);
  assert.deepEqual(drain(new InterleavingIterator(1, [1, 2])), [1, 2]);
  assert.throws(() => new InterleavingIterator(1.5, [1]), InvalidArgumentError);
  assert.throws(() => new InterleavingIterator(1, [[1], null]), InvalidArgumentError);
  assert.throws(() => new InterleavingIterator(1, 42), InvalidArgumentError);
  assert.throws(() => new InterleavingIterator(1, {}), InvalidArgumentError);
  assert.throws(() => new InterleavingIterator(1, { iterator: () => null }), InvalidArgumentError);

  const iteratorSource = {
    iterator: () => {
      let position = 0;
      return {
        hasNext: () => position < 2,
        next: () => position++
      };
    }
  };
  assert.deepEqual(drain(new InterleavingIterator(1, iteratorSource)), [0, 1]);

  const directIterator = {
    position: 0,
    hasNext() {
      return this.position < 2;
    },
    next() {
      return this.position++;
    }
  };
  assert.deepEqual(drain(new InterleavingIterator(1, directIterator)), [0, 1]);

  const arrayLike = { length: 2, 0: "x", 1: "y" };
  assert.deepEqual(drain(new InterleavingIterator(1, arrayLike)), ["x", "y"]);

  const terminatingIterator = {
    iterator: () => {
      let position = 0;
      return {
        hasNext: () => position < 2,
        next: () => position++
      };
    }
  };
  assert.deepEqual(drain(new InterleavingIterator(1, [{ iterator: () => terminatingIterator.iterator() }, [9]])), [0, 9, 1]);
  assert.deepEqual(drain(new InterleavingIterator(1, [{ hasNext: () => false, next: () => 1 }, [9]])), [9]);
  assert.deepEqual(drain(new InterleavingIterator(1, [{ length: 1, 0: 4 }, [9]])), [4, 9]);

  const exhaustedArrayLike = new InterleavingIterator(1, { length: 1, 0: 3 });
  assert.equal(exhaustedArrayLike.next(), 3);
  assert.throws(() => exhaustedArrayLike.next(), InvalidStateError);
});

test("Phase2Extra: symbol multiton, iterator and table edge branches", () => {
  const multiton = new SymbolMultiton((key) => new TestSymbol(typeof key === "number" ? key : key.id));
  const keyWithEquals = {
    id: 1,
    equals(other) {
      return other !== null && other !== undefined && other.id === 1;
    }
  };
  const first = multiton.intern(keyWithEquals);
  assert.equal(multiton.get({ id: 1 }), first);
  assert.equal(multiton.get({ id: 2 }), null);
  assert.equal(multiton.get(null), null);
  assert.equal(multiton.intern(keyWithEquals), first);
  assert.equal(multiton.containsKey(keyWithEquals), true);
  assert.equal(multiton.contains(first), true);
  assert.equal(multiton.keyOf(first), keyWithEquals);

  const plain = new SymbolMultiton((key) => new TestSymbol(key));
  plain.intern(1);
  assert.equal(plain.get({ equals: () => false }), null);

  const it = multiton.iterator();
  assert.deepEqual(drain(it), [first]);
  assert.throws(() => it.next(), InvalidStateError);
  assert.deepEqual(drain(multiton.iterator([2, 3])).map((symbol) => symbol.key()), [2, 3]);

  const iteratorMultiton = new SymbolMultiton((key) => new TestSymbol(key));
  const iterableKeys = {
    iterator: () => {
      let position = 0;
      const keys = [4, 5];
      return {
        hasNext: () => position < keys.length,
        next: () => keys[position++]
      };
    }
  };
  const viaIterator = new SymbolIterator(iteratorMultiton, iterableKeys);
  assert.equal(viaIterator.hasNext(), true);
  assert.equal(viaIterator.next().key(), 4);
  assert.equal(viaIterator.next().key(), 5);
  assert.equal(viaIterator.hasNext(), false);

  const arrayKeys = new SymbolIterator(iteratorMultiton, [6]);
  assert.equal(arrayKeys.next().key(), 6);
  assert.throws(() => arrayKeys.next(), InvalidStateError);
  assert.throws(() => new SymbolIterator(iteratorMultiton, {}), InvalidArgumentError);

  const table = new SymbolTable();
  assert.throws(() => table.add(5), InvalidArgumentError);
  assert.equal(table.getCode(null), null);
  assert.equal(table.getCode(123), null);
  assert.equal(table.getCode("missing"), null);
  assert.throws(() => table.readFrom(null), InvalidArgumentError);
  assert.throws(() => table.writeTo(null), InvalidArgumentError);
  assert.throws(() => table.getSymbol(-1), IndexOutOfBoundsError);
  assert.throws(() => table.getSymbol(1.5), IndexOutOfBoundsError);
  assert.throws(() => table.getOccurrences(-1), IndexOutOfBoundsError);
  assert.throws(() => table.getOccurrences(1.5), IndexOutOfBoundsError);
  table.add("a");
  assert.equal(table.getOccurrences(0), 1);
  assert.equal(table.getSymbol(0), "a");
  assert.deepEqual(table.symbols(), ["a"]);
});

test("Phase2Extra: string trie and symbol trie validation branches", () => {
  const stringTrie = new StringTrie();
  assert.throws(() => stringTrie.insert(null), InvalidArgumentError);
  assert.throws(() => stringTrie.insert(undefined), InvalidArgumentError);
  assert.equal(stringTrie.contains(null), false);
  assert.equal(stringTrie.startsWith(null), false);
  stringTrie.insert(["a", "b"]);
  assert.equal(stringTrie.contains(["a", "b"]), true);
  assert.equal(stringTrie.startsWith(["a"]), true);
  assert.throws(() => stringTrie.readFrom(null), InvalidArgumentError);
  assert.throws(() => stringTrie.writeTo(null), InvalidArgumentError);

  const badByteLength = new ByteArrayBitOutputStream();
  new UnsignedInteger(1, 32).writeTo(badByteLength);
  new UnsignedInteger(0xffffffff, 32).writeTo(badByteLength);
  assert.throws(
    () => new StringTrie().readFrom(new ByteArrayBitInputStream(badByteLength.toBytes())),
    InvalidArgumentError
  );

  const symbolTrie = new SymbolTrie();
  assert.throws(() => symbolTrie.insert(null), InvalidArgumentError);
  assert.throws(() => symbolTrie.insert(["a"], -1), InvalidArgumentError);
  assert.throws(() => symbolTrie.insert(["a"], 5), InvalidArgumentError);
  assert.throws(() => symbolTrie.insert(["a", null]), InvalidArgumentError);
  assert.equal(symbolTrie.contains(null), false);
  assert.equal(symbolTrie.startsWith(null), false);
  assert.equal(symbolTrie.codeFor(null, 0), -1);
  const equalTokenA = { equals: (other) => other && other.id === 1, id: 1 };
  const equalTokenB = { id: 1 };
  symbolTrie.insert([equalTokenA], undefined, 7);
  assert.equal(symbolTrie.contains([equalTokenB]), true);
  assert.equal(symbolTrie.codeFor([equalTokenB]), 7);
  assert.equal(symbolTrie.codeFor([equalTokenB], -1), -1);
  assert.equal(symbolTrie.longestPrefixLength([equalTokenA, null], 0), 1);
  assert.throws(() => symbolTrie.longestPrefixLength(null, 0), InvalidArgumentError);
  assert.throws(() => symbolTrie.longestPrefixLength([], -1), InvalidArgumentError);
  assert.equal(symbolTrie.longestPrefixLength(["missing"], 0), 0);
  assert.equal(symbolTrie.contains([null]), false);
});

test("Phase2Extra: symbol sequence codec iterable forms and malformed streams", () => {
  const factory = (key) => new TestSymbol(key);
  assert.throws(() => new SymbolSequenceCodec(factory, 5), InvalidArgumentError);
  const codec = new SymbolSequenceCodec(factory);
  const output = new ByteArrayBitOutputStream();
  const sequence = [new TestSymbol(0), new TestSymbol(1), new TestSymbol(-5)];

  assert.throws(() => codec.writeTo(output, 42), InvalidArgumentError);
  assert.throws(() => codec.writeTo(output, {}), InvalidArgumentError);
  assert.throws(
    () => codec.writeTo(output, { iterator: () => null }),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.writeTo(output, [new TestSymbol(2147483648)]),
    InvalidArgumentError
  );

  const manualIterator = {
    hasNext: () => sequence.length > 0,
    next: () => sequence.shift()
  };
  const manualOutput = new ByteArrayBitOutputStream();
  codec.writeTo(manualOutput, manualIterator);
  const decoded = codec.readFrom(new ByteArrayBitInputStream(manualOutput.toBytes()));
  assert.deepEqual(decoded.map((symbol) => symbol.key()), [0, 1, -5]);

  const iterableOutput = new ByteArrayBitOutputStream();
  const iterable = {
    iterator: () => {
      let position = 0;
      const values = [new TestSymbol(2), new TestSymbol(2)];
      return {
        hasNext: () => position < values.length,
        next: () => values[position++]
      };
    }
  };
  codec.writeTo(iterableOutput, iterable);
  assert.deepEqual(
    codec.readFrom(new ByteArrayBitInputStream(iterableOutput.toBytes())).map((symbol) => symbol.key()),
    [2, 2]
  );

  assert.throws(() => codec.readFrom(null), InvalidArgumentError);
  const badSymbolCount = new ByteArrayBitOutputStream();
  new UnsignedInteger(0xffffffff, 32).writeTo(badSymbolCount);
  assert.throws(
    () => codec.readFrom(new ByteArrayBitInputStream(badSymbolCount.toBytes())),
    InvalidArgumentError
  );
});

test("Phase2Extra: symbol canonical Huffman validation, getters and malformed codes", () => {
  assert.throws(() => SymbolCanonicalHuffman.build(null, [1], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([], [], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0, 1], [1], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0], [0], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0], [1.5], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0, 0], [1, 1], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([2147483648], [1], 4), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0], [1], 0), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0], [1], 63), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0], [1], 1.5), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.build([0, 1, 2], [1, 1, 1], 1), InvalidArgumentError);

  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths(null, [1]), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([], []), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([0, 1], [1]), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([0], [0]), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([0, 1, 2], [1, 1, 1]), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([0], [63]), InvalidArgumentError);
  assert.throws(() => SymbolCanonicalHuffman.fromCodeLengths([0], [1.5]), InvalidArgumentError);

  const table = SymbolCanonicalHuffman.fromCodeLengths([0, 1], [1, 2]);
  assert.equal(table.symbolCount(), 2);
  assert.equal(table.maximumLength(), 2);
  assert.equal(table.symbolAt(0), 0);
  assert.equal(table.lengthAt(1), 2);
  assert.equal(table.codeLength(1), 2);
  assert.throws(() => table.symbolAt(-1), InvalidArgumentError);
  assert.throws(() => table.symbolAt(1.5), InvalidArgumentError);
  assert.throws(() => table.lengthAt(2), InvalidArgumentError);
  assert.throws(() => table.codeLength(9), InvalidArgumentError);
  const streamOut = new ByteArrayBitOutputStream();
  table.writeSymbol(streamOut, 1);
  assert.throws(() => table.writeSymbol(streamOut, 9), InvalidArgumentError);
  assert.equal(table.readSymbol(new ByteArrayBitInputStream(streamOut.toBytes())), 1);

  const malformedCode = new ByteArrayBitInputStream(new Uint8Array([0xc0]));
  assert.throws(() => table.readSymbol(malformedCode), InvalidArgumentError);

  const nullRootTable = new (table.constructor)([], [], [], null, 0);
  assert.throws(
    () => nullRootTable.readSymbol(new ByteArrayBitInputStream(new Uint8Array([0]))),
    InvalidArgumentError
  );

  const weighted = SymbolCanonicalHuffman.build([5, 3, 8, 1], [1, 1, 5, 9], 8);
  assert.equal(weighted.symbolCount(), 4);
  const weightedOut = new ByteArrayBitOutputStream();
  for (const symbol of [5, 3, 8, 1]) weighted.writeSymbol(weightedOut, symbol);
  const weightedIn = new ByteArrayBitInputStream(weightedOut.toBytes());
  assert.deepEqual([0, 1, 2, 3].map(() => weighted.readSymbol(weightedIn)), [5, 3, 8, 1]);
});

test("Phase2Extra: codec canonical Huffman and codec trie validation branches", () => {
  assert.throws(() => CodecCanonicalHuffman.build(null, [1], 4), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([], [], 4), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0], [0], 4), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0, 0], [1, 1], 4), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0], [1], 0), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0], [1], 63), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0], [1], 1.5), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.build([0, 1, 2], [1, 1, 1], 1), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths(null, [1]), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([], []), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([0, 1], [1]), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([0], [0]), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([0], [63]), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([0], [1.5]), InvalidArgumentError);
  assert.throws(() => CodecCanonicalHuffman.fromCodeLengths([0, 1, 2], [1, 1, 1]), InvalidArgumentError);

  const table = CodecCanonicalHuffman.fromCodeLengths([0, 1, 2], [1, 2, 2]);
  assert.equal(table.symbolCount(), 3);
  assert.equal(table.maximumLength(), 2);
  assert.equal(table.symbolAt(0), 0);
  assert.equal(table.lengthAt(0), 1);
  assert.equal(table.codeLength(2), 2);
  assert.throws(() => table.codeLength(99), InvalidArgumentError);
  const out = new ByteArrayBitOutputStream();
  for (const symbol of [0, 1, 2]) table.writeSymbol(out, symbol);
  assert.throws(() => table.writeSymbol(out, 99), InvalidArgumentError);
  const input = new ByteArrayBitInputStream(out.toBytes());
  assert.deepEqual([0, 1, 2].map(() => table.readSymbol(input)), [0, 1, 2]);

  const incomplete = CodecCanonicalHuffman.fromCodeLengths([0, 1], [1, 2]);
  const badBits = new ByteArrayBitInputStream(new Uint8Array([0xc0]));
  assert.throws(() => incomplete.readSymbol(badBits), InvalidArgumentError);
  const nullRoot = new CodecCanonicalHuffmanTable([], [], [], null, 0);
  assert.throws(
    () => nullRoot.readSymbol(new ByteArrayBitInputStream(new Uint8Array([0]))),
    InvalidArgumentError
  );

  const weighted = CodecCanonicalHuffman.build([5, 3, 8, 1], [1, 1, 5, 9], 8);
  assert.equal(weighted.symbolCount(), 4);
  const weightedOut = new ByteArrayBitOutputStream();
  for (const symbol of [5, 3, 8, 1]) weighted.writeSymbol(weightedOut, symbol);
  const weightedIn = new ByteArrayBitInputStream(weightedOut.toBytes());
  assert.deepEqual([0, 1, 2, 3].map(() => weighted.readSymbol(weightedIn)), [5, 3, 8, 1]);

  const trie = new CodecTrie();
  assert.throws(() => trie.insert(null), InvalidArgumentError);
  assert.throws(() => trie.insert(["a"], -1), InvalidArgumentError);
  assert.throws(() => trie.insert(["a"], 5), InvalidArgumentError);
  assert.throws(() => trie.insert(["a", null]), InvalidArgumentError);
  assert.equal(trie.contains(null), false);
  assert.equal(trie.startsWith(null), false);
  assert.equal(trie.codeFor(null, 0), -1);
  assert.throws(() => trie.longestPrefixLength(null, 0), InvalidArgumentError);
  assert.throws(() => trie.longestPrefixLength([], -1), InvalidArgumentError);
  assert.throws(() => trie.longestPrefixLength([], 1), InvalidArgumentError);
  trie.insert(["a", "b"], undefined, 4);
  assert.equal(trie.codeFor(["a", "b"], 2), 4);
  assert.equal(trie.codeFor(["a", "b"], -1), -1);
  assert.equal(trie.contains([null]), false);
  assert.equal(trie.longestPrefixLength(["a", "b", "c"], 0), 2);
  assert.equal(trie.longestPrefixLength(["a", null], 0), 1);
  trie.clear();
  assert.equal(trie.size(), 0);
});

test("Phase2Extra: succinct query support, bit vectors and wavelet validation", () => {
  const tree = new WaveletTree([0, 2]);
  assert.equal(CompressedQuerySupport.rangeCount(tree, 0, 2, 0, 2), 2);
  assert.throws(() => CompressedQuerySupport.rangeCount(tree, 0, 2, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.rangeCount({}, 0, 2), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile(tree, 0, 2), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.quantile({}, 0), InvalidArgumentError);
  assert.throws(() => CompressedQuerySupport.equalityFilter({}, true), InvalidArgumentError);
  assert.throws(
    () => CompressedQuerySupport.equalityFilter({ cardinality: () => 1 }, true),
    InvalidArgumentError
  );
  assert.equal(tree.rank(1, 2), 0);
  assert.throws(() => new WaveletTree([1.5]), InvalidArgumentError);
  assert.throws(() => new WaveletTree([-1]), InvalidArgumentError);

  const sparseWord = new Array(32).fill(false);
  sparseWord[20] = true;
  const vector = new RankSelectBitVector(sparseWord);
  assert.equal(vector.select1(1), 20);
  assert.equal(vector.select0(1), 0);
  assert.throws(() => new RankSelectBitVector({ length: -1 }), InvalidArgumentError);
  assert.throws(() => new RankSelectBitVector({ length: 1.5 }), InvalidArgumentError);
  assert.throws(() => vector.get(-1), IndexOutOfBoundsError);
  assert.throws(() => vector.rank1(33), IndexOutOfBoundsError);
  assert.throws(() => vector.select1(2), InvalidArgumentError);
  assert.throws(() => vector.select0(33), InvalidArgumentError);
  const empty = new RankSelectBitVector([]);
  assert.equal(empty.rank1(0), 0);
  assert.equal(empty.cardinality(), 0);
});

test("Phase2Extra: transform graph malformed headers and node copies", () => {
  class DummyCodec {
    encodeTo() {}
    decodeFrom() {}
  }
  class DummyTransform {
    forward() {}
    inverse() {}
  }
  const transform = new DummyTransform();
  const node = new TransformGraphCodec.Node("a", transform);
  assert.equal(node.id(), "a");
  assert.equal(node.transform(), transform);
  assert.throws(
    () => new TransformGraphCodec(new DummyCodec(), Array.from({ length: 1025 }, (_, index) => new TransformGraphCodec.Node("n" + index, transform))),
    InvalidArgumentError
  );

  const write16 = (out, value) => {
    out.writeByte((value >>> 8) & 0xff);
    out.writeByte(value & 0xff);
  };
  const makeHeader = (nodeCount, edgeCount, ids, edges) => {
    const out = new ByteArrayBitOutputStream();
    out.writeBytes(new Uint8Array([0x44, 0x47, 0x50, 0x48]));
    out.writeByte(1);
    write16(out, nodeCount);
    write16(out, edgeCount);
    for (const id of ids) {
      const bytes = utf8Encode(id);
      write16(out, bytes.length);
      out.writeBytes(bytes);
    }
    for (const pair of edges) {
      write16(out, pair[0]);
      write16(out, pair[1]);
    }
    return out.toBytes();
  };
  const decodeGraph = (codec, bytes) => {
    const output = new ByteArrayBitOutputStream();
    codec.decodeFrom(new ByteArrayBitInputStream(bytes), output, 0);
    return output.toBytes();
  };
  const decoder = new TransformGraphCodec(new DummyCodec(), [node]);

  assert.throws(() => decodeGraph(decoder, makeHeader(1025, 0, [], [])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(2, 0, ["a", "b"], [])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(1, 0, [""], [])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(2, 1, ["a", "a"], [[0, 1]])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(2, 1, ["a", "b"], [[2, 1]])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(2, 1, ["a", "b"], [[0, 0]])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(3, 2, ["a", "b", "c"], [[0, 1], [0, 2]])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(3, 2, ["a", "b", "c"], [[0, 2], [1, 2]])), InvalidArgumentError);
  assert.throws(() => decodeGraph(decoder, makeHeader(3, 2, ["a", "b", "c"], [[0, 1], [1, 0]])), InvalidArgumentError);
  assert.equal(new TransformGraphCodec(new DummyCodec(), [node]).nodeCount(), 1);
});

class FakeDictionaryDelegate {
  constructor(encodeAction, decodeAction) {
    this.encodeAction = encodeAction;
    this.decodeAction = decodeAction;
  }
  encodeTo(output, input, hint) {
    if (this.encodeAction) this.encodeAction(output, input, hint);
  }
  decodeFrom(input, output, hint) {
    if (this.decodeAction) this.decodeAction(input, output, hint);
  }
}

test("Phase2Extra: dictionary codec support prefixed stream and verification errors", () => {
  const dictionary = new Uint8Array([1, 2, 3, 4]);
  const hint = new SharedDictionaryHint(dictionary, 2);
  const magic = new Uint8Array([0xaa, 0xbb]);

  assert.throws(
    () => DictionaryCodecSupport.encode(null, new ByteArrayBitInputStream(new Uint8Array(0)), hint, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );
  assert.throws(
    () => DictionaryCodecSupport.encode(new ByteArrayBitOutputStream(), null, hint, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );
  assert.throws(
    () => DictionaryCodecSupport.encode(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(new Uint8Array(0)), null, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );

  const observeBits = new FakeDictionaryDelegate((_output, input) => {
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
    input.readBit();
  });
  const bitOutput = new ByteArrayBitOutputStream();
  DictionaryCodecSupport.encode(
    bitOutput,
    new ByteArrayBitInputStream(new Uint8Array([9, 9, 9, 9])),
    hint,
    observeBits,
    magic
  );

  const observeBytes = new FakeDictionaryDelegate((_output, input) => {
    input.readByte();
    input.readBit();
    input.readByte();
    const destination = new Uint8Array(4);
    input.readBytes(destination, 0, 4);
  });
  const byteOutput = new ByteArrayBitOutputStream();
  DictionaryCodecSupport.encode(
    byteOutput,
    new ByteArrayBitInputStream(new Uint8Array([10, 11, 12, 13, 14, 15])),
    hint,
    observeBytes,
    magic
  );

  const directBytes = new FakeDictionaryDelegate((_output, input) => {
    const destination = new Uint8Array(5);
    input.readBytes(destination, 1, 3);
  });
  const directOutput = new ByteArrayBitOutputStream();
  DictionaryCodecSupport.encode(
    directOutput,
    new ByteArrayBitInputStream(new Uint8Array([1, 2, 3, 4, 5])),
    hint,
    directBytes,
    magic
  );

  const invalidRange = new FakeDictionaryDelegate((_output, input) => {
    input.readBytes(new Uint8Array(2), 0, 5);
  });
  assert.throws(
    () => DictionaryCodecSupport.encode(
      new ByteArrayBitOutputStream(),
      new ByteArrayBitInputStream(new Uint8Array([1, 2, 3, 4])),
      hint,
      invalidRange,
      magic
    ),
    IndexOutOfBoundsError
  );

  const headerOutput = new ByteArrayBitOutputStream();
  DictionaryCodecSupport.encode(
    headerOutput,
    new ByteArrayBitInputStream(new Uint8Array(0)),
    hint,
    new FakeDictionaryDelegate(),
    magic
  );
  const header = headerOutput.toBytes();

  assert.throws(
    () => DictionaryCodecSupport.decode(null, new ByteArrayBitOutputStream(), hint, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), null, hint, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), null, new FakeDictionaryDelegate(), magic),
    InvalidArgumentError
  );
  const rethrowDelegate = new FakeDictionaryDelegate(null, () => {
    throw new InvalidArgumentError("inner failure");
  });
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), hint, rethrowDelegate, magic),
    /inner failure/
  );
  const throwingDelegate = new FakeDictionaryDelegate(null, () => {
    throw new Error("boom");
  });
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), hint, throwingDelegate, magic),
    /truncated/
  );
  const emptyDelegate = new FakeDictionaryDelegate(null, () => {});
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), hint, emptyDelegate, magic),
    /truncated/
  );
  const mismatchDelegate = new FakeDictionaryDelegate(null, (_input, output) => {
    output.writeBytes(new Uint8Array([1, 2, 3, 9]), 0, 4);
    output.writeBytes(new Uint8Array([7, 8]), 0, 2);
  });
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), hint, mismatchDelegate, magic),
    /does not match/
  );
  const wrongLengthDelegate = new FakeDictionaryDelegate(null, (_input, output) => {
    output.writeBytes(dictionary, 0, 4);
    output.writeBytes(new Uint8Array([7]), 0, 1);
  });
  assert.throws(
    () => DictionaryCodecSupport.decode(new ByteArrayBitInputStream(header), new ByteArrayBitOutputStream(), hint, wrongLengthDelegate, magic),
    /length mismatch/
  );
  const successDelegate = new FakeDictionaryDelegate(null, (_input, output) => {
    output.writeBytes(dictionary, 0, 4);
    output.writeBytes(new Uint8Array([7, 8]), 0, 2);
  });
  const successOutput = new ByteArrayBitOutputStream();
  DictionaryCodecSupport.decode(
    new ByteArrayBitInputStream(header),
    successOutput,
    hint,
    successDelegate,
    magic
  );
  assert.deepEqual(Array.from(successOutput.toBytes()), [7, 8]);
  assert.equal(hint.dictionary().length, 4);
  assert.equal(hint.digest().length, 32);
  assert.equal(hint.totalLength(), 6);
  assert.throws(() => new SharedDictionaryHint(dictionary, 9007199254740992), InvalidArgumentError);
});

test("Phase2Extra: sha256 failing stream, delta codecs, run length and ALP validation", () => {
  const failingStream = new ByteArrayBitInputStream(new Uint8Array(4));
  failingStream.readBytes = function () {
    throw new Error("read failure");
  };
  assert.throws(() => Sha256.digest(failingStream, 4), /read failure/);
  assert.throws(
    () => Sha256.digest(new ByteArrayBitInputStream(new Uint8Array([1])), 4),
    InvalidArgumentError
  );

  assert.throws(() => DeltaCodec.encode(null), InvalidArgumentError);
  assert.throws(() => DeltaCodec.encode([1.5]), InvalidArgumentError);
  assert.throws(() => DeltaCodec.decode(null), InvalidArgumentError);
  assert.throws(() => DeltaCodec.decode([1.5]), InvalidArgumentError);
  const deltaOut = new ByteArrayBitOutputStream();
  DeltaCodec.writeTo(deltaOut, [1, 3], 8);
  assert.deepEqual(DeltaCodec.readFrom(new ByteArrayBitInputStream(deltaOut.toBytes()), 8), [1, 3]);
  assert.throws(() => DeltaCodec.writeTo(null, [1], 8), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), null, 8), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), [1], 0), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), [1], 65), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), [1], 1.5), InvalidArgumentError);
  assert.throws(() => DeltaCodec.readFrom(null, 8), InvalidArgumentError);
  assert.throws(() => DeltaCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), 0), InvalidArgumentError);

  const streamDelta = new StreamDeltaEncoder();
  assert.deepEqual(Array.from(streamDelta.encode("abc", null)), Array.from(streamDelta.encode("abc")));
  assert.deepEqual(Array.from(streamDelta.decode(streamDelta.encode("abc", null), 3)), [0x61, 0x62, 0x63]);
  assert.throws(() => streamDelta.encode("abc", -1), InvalidArgumentError);
  assert.throws(() => streamDelta.decode(new Uint8Array(0), null), InvalidArgumentError);

  const runLength = new RunLengthCodec();
  assert.deepEqual(Array.from(runLength.decode(runLength.encode("aaab"), 4)), [0x61, 0x61, 0x61, 0x62]);
  assert.deepEqual(Array.from(runLength.encode("", 0)), []);
  assert.throws(() => runLength.encode("a", -1), InvalidArgumentError);
  assert.throws(() => runLength.decode(new Uint8Array(0), null), InvalidArgumentError);
  const zeroRun = new ByteArrayBitOutputStream();
  new UnsignedInteger(65, 8).writeTo(zeroRun);
  new UnsignedInteger(0, 16).writeTo(zeroRun);
  assert.throws(
    () => runLength.decode(zeroRun.toBytes(), 1),
    InvalidArgumentError
  );
  const tooLongRun = new ByteArrayBitOutputStream();
  new UnsignedInteger(65, 8).writeTo(tooLongRun);
  new UnsignedInteger(5, 16).writeTo(tooLongRun);
  assert.throws(
    () => runLength.decode(tooLongRun.toBytes(), 2),
    InvalidArgumentError
  );

  assert.throws(() => AlpCodec.writeDoubles(null, [1]), InvalidArgumentError);
  assert.throws(() => AlpCodec.writeDoubles(new ByteArrayBitOutputStream(), null), InvalidArgumentError);
  assert.throws(() => AlpCodec.writeDoubles(new ByteArrayBitOutputStream(), undefined), InvalidArgumentError);
  assert.throws(() => AlpCodec.readDoubles(null), InvalidArgumentError);
  assert.throws(() => AlpCodec.writeFloats(null, [1]), InvalidArgumentError);
  assert.throws(() => AlpCodec.writeFloats(new ByteArrayBitOutputStream(), null), InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(null), InvalidArgumentError);
  const badAlpCount = new ByteArrayBitOutputStream();
  new UnsignedInteger(0xffffffff, 32).writeTo(badAlpCount);
  assert.throws(() => AlpCodec.readDoubles(new ByteArrayBitInputStream(badAlpCount.toBytes())), InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(new ByteArrayBitInputStream(badAlpCount.toBytes())), InvalidArgumentError);
  const badAlpExponent = new ByteArrayBitOutputStream();
  new UnsignedInteger(0, 32).writeTo(badAlpExponent);
  new UnsignedInteger(19, 8).writeTo(badAlpExponent);
  assert.throws(() => AlpCodec.readDoubles(new ByteArrayBitInputStream(badAlpExponent.toBytes())), InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(new ByteArrayBitInputStream(badAlpExponent.toBytes())), InvalidArgumentError);

  assert.throws(() => longFromSafeInteger(1.5), InvalidArgumentError);
  const largeBits = integerDoubleToLongBits(Math.pow(2, 60));
  assert.equal(doubleFromRawWords(doubleToRawWords(1.5).hi, doubleToRawWords(1.5).lo), 1.5);
  assert.equal(largeBits.hi !== 0 || largeBits.lo !== 0, true);

  assert.equal(DictionaryTransportSupport.availableDictionaryHeader(new Uint8Array([1, 2])).startsWith(":"), true);
  assert.throws(() => DictionaryTransportSupport.availableDictionaryHeader(null), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryHeader(""), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryHeader('a"b'), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryMatches(null, "/a"), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.dictionaryMatchRatio(null, null), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.dictionaryMatchRatio(new Uint8Array(3), null), InvalidArgumentError);
  assert.equal(DictionaryTransportSupport.dictionaryMatchRatio(new Uint8Array(3), new Uint8Array(3)), 0);
});
