// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import {
  MorseCodec,
  SmazCodec,
  VariableNameCodec,
  VaricodeCodec,
  BoldiVignaInteger,
  SeekableChunkCodec,
  HuffmanCodec,
  SeekableChunkHint,
  ChannelBitInputStream,
  ChannelBitOutputStream,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  Bit,
  InvalidArgumentError
} from "../dist/esm/index.js";

test("Phase4Extra: remaining codecs and BoldiVigna", () => {
  for (const [name, codec, input] of [
    ["morse", new MorseCodec(), "SOS HELLO"],
    ["smaz", new SmazCodec(), "the quick brown fox the quick"],
    ["variable", new VariableNameCodec(), "alpha_beta1 gammaDelta"],
    ["varicode", new VaricodeCodec(), "Hello Varicode"]
  ]) {
    const bytes = new TextEncoder().encode(input);
    const encoded = codec.encode(bytes);
    assert.deepEqual(Array.from(codec.decode(encoded, bytes.length)), Array.from(bytes), name);
    assert.equal(codec.isBufferingCodec ? typeof codec.isBufferingCodec() === "boolean" : true, true);
    assert.throws(() => codec.decode(encoded, -1), InvalidArgumentError);
  }
  const bv = new BoldiVignaInteger(42, 2);
  assert.equal(bv.value(), 42);
  assert.equal(bv.getParameter(), 2);
  assert.ok(bv.getSizeInBits() > 0);
  assert.ok(BoldiVignaInteger.sizeInBitsForValue(42, 2) >= bv.getSizeInBits());
  const out = new ByteArrayBitOutputStream();
  bv.writeTo(out);
  assert.equal(new BoldiVignaInteger(0, 2).readFrom(new ByteArrayBitInputStream(out.toBytes())).value(), 42);
  assert.equal(bv.equals(42), true);
  assert.equal(bv.toString(), "42");
});

test("Phase4Extra: seekable chunk codec and channel streams", () => {
  const codec = new SeekableChunkCodec(new HuffmanCodec());
  const payload = new Uint8Array(100);
  for (let i = 0; i < payload.length; i++) payload[i] = (i * 37) & 0xff;
  const encoded = codec.encode(payload, 32);
  assert.equal(codec.chunkCount(encoded), 4);
  assert.equal(codec.totalLength(encoded), payload.length);
  assert.ok(codec.chunkSize(encoded) > 0);
  assert.deepEqual(Array.from(codec.decode(encoded)), Array.from(payload));
  assert.ok(codec.decodeChunk(encoded, 0).length > 0);
  assert.deepEqual(Array.from(codec.decodeChunks(encoded)), Array.from(payload));
  assert.ok(codec.encodeChunks(payload, 32).length > 0);
  const hint = new SeekableChunkHint(payload.length, 32);
  assert.equal(hint.totalLength(), payload.length);
  assert.equal(hint.chunkSize(), 32);
  assert.equal(hint.equals(new SeekableChunkHint(payload.length, 32)), true);
  assert.equal(typeof hint.hashCode(), "number");
  assert.match(hint.toString(), /SeekableChunk/);
  const streamOut = new ByteArrayBitOutputStream();
  codec.encodeTo(streamOut, new ByteArrayBitInputStream(payload), hint);
  const streamDecoded = new ByteArrayBitOutputStream();
  codec.decodeFrom(new ByteArrayBitInputStream(streamOut.toBytes()), streamDecoded, hint);
  assert.deepEqual(Array.from(streamDecoded.toBytes()), Array.from(payload));
  assert.throws(() => new SeekableChunkHint(-1, 1), InvalidArgumentError);

  const chunks = [];
  const channelOut = new ChannelBitOutputStream({
    write(source) { chunks.push(...Array.from(source)); return source.length; }
  });
  channelOut.writeBytes(new Uint8Array([1, 2, 3]));
  channelOut.writeBit(Bit.TRUE);
  channelOut.flushBits();
  assert.deepEqual(chunks, [1, 2, 3, 0x80]);
  assert.equal(channelOut.metrics().getBytesWritten(), 3);

  let pos = 0;
  const data = new Uint8Array(chunks);
  const channelIn = new ChannelBitInputStream({
    read(target) {
      if (pos >= data.length) return 0;
      const count = Math.min(target.length, data.length - pos);
      for (let i = 0; i < count; i++) target[i] = data[pos + i];
      pos += count;
      return count;
    }
  });
  const got = new Uint8Array(3);
  channelIn.readBytes(got);
  assert.deepEqual(Array.from(got), [1, 2, 3]);
  assert.equal(channelIn.readBit(), Bit.TRUE);
  assert.throws(() => channelIn.readByte());
});
