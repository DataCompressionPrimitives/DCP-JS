// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ByteArrayBitOutputStream, LzCodec, RangeCodec } from "../dist/esm/index.js";
import {
  psnr,
  readVarint,
  sampleCrop,
  sampleGrayscale,
  writeVarint,
  encodeStream,
  decodeStream
} from "../dist/examples/video_support.js";
import { VvcFrameCodec, vvcEncode, vvcDecode } from "../dist/examples/vvc_frame_codec.js";
import { VvcFrameExample, runVvcFrame } from "../dist/examples/vvc_frame_example.js";
import { Mp4BpFrameExample, runMp4BpFrame } from "../dist/examples/mp4_bp_frame_example.js";
import { NextGenVideoExample, runNextGenVideo } from "../dist/examples/next_gen_video_example.js";

function readFixture(relative) {
  return new Uint8Array(
    readFileSync(join(process.cwd(), "examples", "resources", "public", relative))
  );
}

function bytesToInts(data) {
  const values = [];
  for (let index = 0; index < data.length; index++) {
    values.push(data[index] & 0xff);
  }
  return values;
}

function intsToBytes(values) {
  const data = new Uint8Array(values.length);
  for (let index = 0; index < values.length; index++) {
    data[index] = values[index] & 0xff;
  }
  return data;
}

function sameBytes(first, second) {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if ((first[index] & 0xff) !== (second[index] & 0xff)) return false;
  }
  return true;
}

function containsStartCode(data) {
  for (let index = 0; index + 4 <= data.length; index++) {
    if (data[index] === 0 && data[index + 1] === 0 &&
        data[index + 2] === 0 && data[index + 3] === 1) {
      return true;
    }
  }
  return false;
}

function expectError(action, label) {
  assert.throws(action, Error, label);
}

test("video support: int varints, stream helpers, PSNR and sampling", () => {
  const values = [-2147483648, -1000, -1, 0, 1, 127, 128, 16384, 2147483647];
  const output = new ByteArrayBitOutputStream();
  for (const value of values) writeVarint(output, value);
  const encoded = output.toBytes();
  const position = [0];
  for (const value of values) {
    assert.equal(readVarint(encoded, position), value);
  }
  assert.equal(position[0], encoded.length);

  expectError(() => writeVarint(null, 1), "null varint output");
  expectError(() => writeVarint(new ByteArrayBitOutputStream(), 2147483648), "varint high");
  expectError(() => writeVarint(new ByteArrayBitOutputStream(), -2147483649), "varint low");
  expectError(() => readVarint(null, [0]), "null varint data");
  expectError(() => readVarint(new Uint8Array([1]), [1]), "out of range position");
  expectError(() => readVarint(new Uint8Array([1]), []), "empty position");
  expectError(() => readVarint(new Uint8Array([]), [0]), "empty data");
  expectError(() => readVarint(new Uint8Array([0x80]), [0]), "truncated varint");
  expectError(
    () => readVarint(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0]), [0]),
    "overlong varint"
  );

  expectError(() => encodeStream(null, new Uint8Array([1])), "null codec encode");
  expectError(() => encodeStream(new RangeCodec(), null), "null input encode");
  expectError(() => decodeStream(null, new Uint8Array([1]), 1), "null codec decode");
  expectError(() => decodeStream(new RangeCodec(), null, 1), "null encoded decode");
  expectError(() => decodeStream(new RangeCodec(), new Uint8Array([1]), -1), "negative hint");
  expectError(() => decodeStream(new RangeCodec(), new Uint8Array([1]), 1.5), "fractional hint");

  const sample = intsToBytes([0, 1, 2, 3, 2, 1, 0, 9, 7, 5, 4, 3]);
  for (const codec of [new RangeCodec(), new LzCodec()]) {
    const compressed = encodeStream(codec, sample);
    const restored = decodeStream(codec, compressed, sample.length);
    assert.ok(sameBytes(sample, restored));
  }

  assert.equal(psnr([1, 2, 3], [1, 2, 3]), Infinity);
  assert.equal(psnr([0], [255]), 0);
  assert.ok(Number.isNaN(psnr([], [])));
  expectError(() => psnr(null, [1]), "null original");
  expectError(() => psnr([1], [1, 2]), "mismatched psnr");

  const pixels = sampleGrayscale(64, 48);
  assert.equal(pixels.length, 64 * 48);
  for (const value of pixels) assert.ok(value >= 0 && value <= 255);
  expectError(() => sampleGrayscale(0, 48), "zero grayscale width");
  expectError(() => sampleGrayscale(64, -1), "negative grayscale height");

  const crop = sampleCrop(pixels, 64, 48, 8, 8, 0, 0);
  assert.equal(crop.length, 64);
  assert.deepEqual(crop.slice(0, 8), pixels.slice(0, 8));
  assert.deepEqual(sampleCrop([1, 2, 3, 4], 2, 2, 2, 2, 1, 1), [4, 4, 4, 4]);
  expectError(() => sampleCrop(null, 2, 2, 1, 1, 0, 0), "null crop source");
  expectError(() => sampleCrop([1], 2, 2, 1, 1, 0, 0), "short crop source");
  expectError(() => sampleCrop([1, 2, 3, 4], 2, 2, 0, 1, 0, 0), "zero crop target");
});

test("VVC-style intra frame roundtrip, summary and validation", () => {
  const width = 64;
  const height = 48;
  const pixels = sampleGrayscale(width, height);
  const encoded = VvcFrameCodec.encode(width, height, pixels, 6.0);
  const decoded = VvcFrameCodec.decode(encoded);
  assert.equal(decoded.length, pixels.length);
  const quality = psnr(pixels, decoded);
  assert.ok(quality > 25.0, "VVC PSNR = " + quality + ", want > 25");
  assert.ok(encoded.length < pixels.length, "expected VVC compression");
  for (const value of decoded) assert.ok(value >= 0 && value <= 255);
  assert.ok(sameBytes(encoded, vvcEncode(width, height, pixels, 6.0)));
  assert.ok(sameBytes(decoded, vvcDecode(encoded)));

  const summary = runVvcFrame();
  assert.equal(summary.width, width);
  assert.equal(summary.height, height);
  assert.equal(summary.rawBytes, pixels.length);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.equal(summary.psnr, quality);
  assert.ok(summary.encodedBytes < summary.rawBytes);
  assert.ok(summary.psnr > 25.0);
  const formatted = VvcFrameExample.formatSummary(summary);
  assert.ok(formatted.indexOf("64x48") >= 0);
  assert.ok(formatted.indexOf("PSNR=") >= 0);

  expectError(() => VvcFrameCodec.encode(width, height, pixels, 0.0), "zero step");
  expectError(() => VvcFrameCodec.encode(width, height, pixels, -1.0), "negative step");
  expectError(() => VvcFrameCodec.encode(width, height, pixels, NaN), "nan step");
  expectError(() => VvcFrameCodec.encode(width, height, pixels, Infinity), "infinite step");
  expectError(() => VvcFrameCodec.encode(0, height, pixels, 6.0), "zero width");
  expectError(
    () => VvcFrameCodec.encode(width, height, pixels.slice(0, pixels.length - 1), 6.0),
    "short pixels"
  );
  expectError(() => VvcFrameCodec.decode(new Uint8Array([98, 97, 100])), "bad magic");
  expectError(() => VvcFrameCodec.decode(encoded.slice(0, encoded.length - 1)), "truncated");
  const corrupted = encoded.slice();
  corrupted[0] = 0;
  expectError(() => VvcFrameCodec.decode(corrupted), "corrupted magic");
});

test("VVC fixture pixels encode and decode with usable PSNR", () => {
  const vvcBytes = readFixture("videolan/bbb_360p.vvc");
  assert.ok(vvcBytes.length > 1000);
  assert.ok(containsStartCode(vvcBytes), "VVC fixture missing Annex B start code");
  const pixels = bytesToInts(vvcBytes.subarray(0, 64 * 48));
  const encoded = VvcFrameCodec.encode(64, 48, pixels, 8.0);
  const decoded = VvcFrameCodec.decode(encoded);
  assert.equal(decoded.length, pixels.length);
  const quality = psnr(pixels, decoded);
  assert.ok(quality > 10.0, "fixture VVC PSNR = " + quality + ", want > 10");
});

test("MP4-style GOP roundtrip, fixture pan frames, crop edge behavior and validation", () => {
  const frames = [];
  for (let index = 0; index < 8; index++) {
    frames.push(Mp4BpFrameExample.sampleFrame(index));
  }
  const encoded = Mp4BpFrameExample.encode(frames);
  const decoded = Mp4BpFrameExample.decode(encoded);
  assert.equal(decoded.length, frames.length);
  for (let index = 0; index < frames.length; index++) {
    assert.ok(sameBytes(frames[index], decoded[index]), "frame " + index + " mismatch");
  }
  assert.ok(encoded.length < frames.length * 1024 / 2, "expected MP4 GOP compression");
  assert.ok(sameBytes(encoded, Mp4BpFrameExample.encode(frames)));

  const summary = runMp4BpFrame();
  assert.equal(summary.frameCount, 8);
  assert.equal(summary.rawBytes, 8 * 1024);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.equal(summary.exact, true);
  const formatted = Mp4BpFrameExample.formatSummary(summary);
  assert.ok(formatted.indexOf("8 frames") >= 0);
  assert.ok(formatted.indexOf("exact=true") >= 0);

  const fixture = readFixture("videolan/90rotation.mp4");
  assert.ok(fixture.length > 8);
  assert.equal(String.fromCharCode(...fixture.subarray(4, 8)), "ftyp");
  assert.ok(fixture.length >= 256 * 240);
  const source = bytesToInts(fixture.subarray(0, 256 * 240));
  const panFrames = [];
  for (let index = 0; index < 8; index++) {
    const crop = sampleCrop(source, 256, 240, 32, 32, index * 3, index * 2);
    panFrames.push(intsToBytes(crop));
  }
  const panEncoded = Mp4BpFrameExample.encode(panFrames);
  const panDecoded = Mp4BpFrameExample.decode(panEncoded);
  assert.equal(panDecoded.length, panFrames.length);
  for (let index = 0; index < panFrames.length; index++) {
    assert.ok(sameBytes(panFrames[index], panDecoded[index]), "pan frame " + index);
  }
  assert.ok(panEncoded.length < 8192, "pan bytes = " + panEncoded.length + ", want < 8192");

  const edgeCrop = sampleCrop(source, 256, 240, 32, 32, -5, 230);
  assert.equal(edgeCrop.length, 32 * 32);
  assert.equal(edgeCrop[0], source[230 * 256]);
  assert.equal(edgeCrop[31], source[230 * 256 + 26]);
  assert.equal(edgeCrop[edgeCrop.length - 1], source[239 * 256 + 26]);

  expectError(() => Mp4BpFrameExample.encode(frames.slice(0, 3)), "short gop");
  expectError(
    () => Mp4BpFrameExample.encode([frames[0].slice(0, frames[0].length - 1), frames[1], frames[2], frames[3]]),
    "short frame"
  );
  expectError(() => Mp4BpFrameExample.encode(null), "null frames");
  expectError(() => Mp4BpFrameExample.decode(new Uint8Array([98, 97, 100])), "bad magic");
  expectError(
    () => Mp4BpFrameExample.decode(encoded.slice(0, encoded.length - 1)),
    "truncated stream"
  );
  expectError(
    () => Mp4BpFrameExample.decode(encoded.slice(0, encoded.length - 4)),
    "shorter truncated stream"
  );
});

test("next-gen video pipeline combines MP4, VVC, latents, refresh blocks and grain", () => {
  const result = runNextGenVideo();
  assert.equal(result.frameCount, 8);
  assert.equal(result.mp4Exact, true);
  assert.ok(result.mp4Bytes > 0);
  assert.equal(result.latentValues, 32 * 32);
  assert.ok(result.latentMaxError >= 0);
  assert.equal(result.grainSamples, 32 * 32);
  assert.ok(result.vvcPsnr > 18.0, "VVC PSNR = " + result.vvcPsnr + ", want > 18");

  const mp4Summary = runMp4BpFrame();
  assert.equal(result.mp4Bytes, mp4Summary.encodedBytes);
  const second = NextGenVideoExample.run();
  assert.equal(second.mp4Bytes, result.mp4Bytes);
  assert.equal(second.latentMaxError, result.latentMaxError);
  assert.equal(second.vvcPsnr, result.vvcPsnr);
  const formatted = NextGenVideoExample.formatSummary(result);
  assert.ok(formatted.indexOf("frames=8") >= 0);
  assert.ok(formatted.indexOf("exact=true") >= 0);
  assert.ok(formatted.indexOf("latent=1024") >= 0);
});

test("public video fixtures round trip with core Range and Lz codecs", () => {
  const fixtures = [
    { relative: "videolan/90rotation.mp4", kind: "mp4" },
    { relative: "videolan/bbb_360p.vvc", kind: "vvc" }
  ];
  for (const entry of fixtures) {
    const payload = readFixture(entry.relative);
    assert.ok(payload.length > 1000, entry.relative + " too short");
    if (entry.kind === "mp4") {
      assert.equal(String.fromCharCode(...payload.subarray(4, 8)), "ftyp");
    } else {
      assert.ok(containsStartCode(payload), entry.relative + " missing start code");
    }
    for (const codec of [new RangeCodec(), new LzCodec()]) {
      const encoded = encodeStream(codec, payload);
      const decoded = decodeStream(codec, encoded, payload.length);
      assert.ok(sameBytes(payload, decoded), entry.relative + " roundtrip mismatch");
    }
  }
});
