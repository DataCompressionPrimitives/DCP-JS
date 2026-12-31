// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";

import { PngDecoder } from "../dist/examples/png_decoder.js";
import { PngWriter } from "../dist/examples/png_writer.js";
import { PngDecodingExample } from "../dist/examples/png_decoding_example.js";
import { JpegEncoder } from "../dist/examples/jpeg_encoder.js";
import { JpegEncodingExample } from "../dist/examples/jpeg_encoding_example.js";
import { Jpeg2000Encoder } from "../dist/examples/jpeg2000_encoder.js";
import { Jpeg2000Example } from "../dist/examples/jpeg2000_example.js";
import { LvqImageExample } from "../dist/examples/lvq_image_example.js";
import {
  psnr,
  sampleCrop,
  meanAbsoluteError,
  roundClampByte,
  zlibDeflate,
  zlibInflate
} from "../dist/examples/image_support.js";
import { Crc } from "../dist/esm/integrity/crc.js";
import { ZigZagUtil } from "../dist/esm/util/zig_zag_util.js";
import { DiscreteCosineTransform } from "../dist/esm/signal/discrete_cosine_transform.js";

function readFixture(relativePath) {
  return fs.readFileSync(
    path.join(process.cwd(), "examples", "resources", "public", relativePath)
  );
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

function argbHash(argb) {
  const buffer = Buffer.alloc(argb.length * 4);
  for (let index = 0; index < argb.length; index++) {
    buffer.writeUInt32BE(argb[index] >>> 0, index * 4);
  }
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const payload = Buffer.concat([typeBytes, Buffer.from(data)]);
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  typeBytes.copy(result, 4);
  Buffer.from(data).copy(result, 8);
  result.writeUInt32BE(Crc.crc32().compute(payload) >>> 0, 8 + data.length);
  return result;
}

function buildPng(width, height, colorType, rawPixels) {
  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : 4;
  assert.equal(rawPixels.length, width * height * channels);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(height * (1 + width * channels));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * channels)] = 0;
    Buffer.from(rawPixels).copy(
      raw,
      y * (1 + width * channels) + 1,
      y * width * channels,
      (y + 1) * width * channels
    );
  }
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function readPngChunks(pngInput) {
  const png = Buffer.from(pngInput);
  const chunks = [];
  let position = 8;
  while (position + 12 <= png.length) {
    const length = png.readUInt32BE(position);
    const type = png.subarray(position + 4, position + 8).toString("ascii");
    const data = png.subarray(position + 8, position + 8 + length);
    const storedCrc = png.readUInt32BE(position + 8 + length);
    const computedCrc = Crc.crc32().compute(
      png.subarray(position + 4, position + 8 + length)
    ) >>> 0;
    assert.equal(storedCrc, computedCrc, "chunk CRC for " + type);
    chunks.push({ type, data });
    if (type === "IEND") {
      break;
    }
    position += 12 + length;
  }
  return chunks;
}

class HuffmanTable {
  constructor(counts, values) {
    this.byLength = [];
    for (let length = 0; length <= 16; length++) {
      this.byLength.push([]);
    }
    let code = 0;
    let valueIndex = 0;
    for (let length = 1; length <= 16; length++) {
      const count = counts[length - 1];
      for (let index = 0; index < count; index++) {
        this.byLength[length].push([code, values[valueIndex++]]);
        code++;
      }
      code <<= 1;
    }
  }

  decode(reader) {
    let code = 0;
    for (let length = 1; length <= 16; length++) {
      code = (code << 1) | reader.readBit();
      const entries = this.byLength[length];
      for (let index = 0; index < entries.length; index++) {
        if (entries[index][0] === code) {
          return entries[index][1];
        }
      }
    }
    throw new Error("Invalid JPEG Huffman code.");
  }
}

class EntropyReader {
  constructor(data, position) {
    this.data = data;
    this.position = position;
    this.current = 0;
    this.bitsLeft = 0;
  }

  readBit() {
    if (this.bitsLeft === 0) {
      this.current = this.readEntropyByte();
      this.bitsLeft = 8;
    }
    const bit = (this.current >> (this.bitsLeft - 1)) & 1;
    this.bitsLeft--;
    return bit;
  }

  readBits(count) {
    let value = 0;
    for (let index = 0; index < count; index++) {
      value = (value << 1) | this.readBit();
    }
    return value;
  }

  readEntropyByte() {
    if (this.position >= this.data.length) {
      throw new Error("Truncated JPEG entropy stream.");
    }
    let byte = this.data[this.position++];
    if (byte === 0xff) {
      while (this.position < this.data.length && this.data[this.position] === 0xff) {
        this.position++;
      }
      if (this.position >= this.data.length) {
        throw new Error("Truncated JPEG entropy stream.");
      }
      const following = this.data[this.position++];
      if (following !== 0) {
        throw new Error("Unexpected JPEG marker in entropy stream.");
      }
      byte = 0xff;
    }
    return byte;
  }
}

function beU16(data, offset) {
  return (data[offset] << 8) | data[offset + 1];
}

function clampJpegSample(value) {
  const rounded = Math.floor(value + 0.5);
  if (rounded < 0) return 0;
  if (rounded > 255) return 255;
  return rounded;
}

function extendJpegAmplitude(bits, size) {
  if (size <= 0 || bits >= 1 << (size - 1)) {
    return bits;
  }
  return bits - ((1 << size) - 1);
}

function parseQuantTables(payload, quantTables) {
  let index = 0;
  while (index < payload.length) {
    const info = payload[index++];
    const precision = info >> 4;
    const tableId = info & 0x0f;
    const table = quantTables[tableId];
    for (let slot = 0; slot < 64; slot++) {
      if (precision === 0) {
        table[slot] = payload[index++];
      } else {
        table[slot] = beU16(payload, index);
        index += 2;
      }
    }
  }
}

function parseHuffmanTables(payload, dcTables, acTables) {
  let index = 0;
  while (index < payload.length) {
    const info = payload[index++];
    const tableClass = info >> 4;
    const tableId = info & 0x0f;
    const counts = [];
    for (let index2 = 0; index2 < 16; index2++) {
      counts.push(payload[index + index2]);
    }
    index += 16;
    let total = 0;
    for (let index2 = 0; index2 < 16; index2++) {
      total += counts[index2];
    }
    const values = [];
    for (let index2 = 0; index2 < total; index2++) {
      values.push(payload[index + index2]);
    }
    index += total;
    const table = new HuffmanTable(counts, values);
    if (tableClass === 0) {
      dcTables[tableId] = table;
    } else {
      acTables[tableId] = table;
    }
  }
}

function parseSof0(payload) {
  assert.equal(payload[0], 8, "baseline JPEG precision");
  const height = beU16(payload, 1);
  const width = beU16(payload, 3);
  const componentCount = payload[5];
  const components = [];
  for (let index = 0; index < componentCount; index++) {
    const offset = 6 + index * 3;
    const sampling = payload[offset + 1];
    components.push({
      identifier: payload[offset],
      h: sampling >> 4,
      v: sampling & 0x0f,
      quantId: payload[offset + 2]
    });
  }
  return { height, width, components };
}

function parseSos(payload, components) {
  const scanCount = payload[0];
  const scanComponents = [];
  for (let index = 0; index < scanCount; index++) {
    const offset = 1 + index * 2;
    const componentId = payload[offset];
    const tables = payload[offset + 1];
    let componentIndex = -1;
    for (let candidate = 0; candidate < components.length; candidate++) {
      if (components[candidate].identifier === componentId) {
        componentIndex = candidate;
        break;
      }
    }
    assert.notEqual(componentIndex, -1, "unknown JPEG component");
    scanComponents.push({
      componentIndex,
      dcId: tables >> 4,
      acId: tables & 0x0f
    });
  }
  return scanComponents;
}

function decodeJpegBlock(reader, dcTable, acTable, quant, zigzag, predictor) {
  const coefficients = new Array(64);
  for (let index = 0; index < 64; index++) {
    coefficients[index] = 0.0;
  }
  const dcSymbol = dcTable.decode(reader);
  const dcDifference =
    dcSymbol === 0
      ? 0
      : extendJpegAmplitude(reader.readBits(dcSymbol), dcSymbol);
  predictor += dcDifference;
  coefficients[0] = predictor * quant[0];
  let k = 1;
  while (k < 64) {
    const symbol = acTable.decode(reader);
    const run = symbol >> 4;
    const size = symbol & 0x0f;
    if (size === 0) {
      if (run === 15) {
        k += 16;
        continue;
      }
      break;
    }
    k += run;
    if (k >= 64) {
      break;
    }
    const value = extendJpegAmplitude(reader.readBits(size), size);
    coefficients[zigzag[k]] = value * quant[k];
    k++;
  }
  const spatial = DiscreteCosineTransform.inverse2D(coefficients, 8);
  const block = [];
  for (let index = 0; index < 64; index++) {
    block.push(clampJpegSample(spatial[index] + 128.0));
  }
  return { block, predictor };
}

function samplePlane(plane, planeWidth, planeHeight, x, y, h, v, maxH, maxV) {
  let sx = Math.floor((x * h) / maxH);
  let sy = Math.floor((y * v) / maxV);
  if (sx >= planeWidth) sx = planeWidth - 1;
  if (sy >= planeHeight) sy = planeHeight - 1;
  return plane[sy * planeWidth + sx];
}

function decodeJpegRgb(data) {
  assert.ok(
    data.length >= 2 && data[0] === 0xff && data[1] === 0xd8,
    "JPEG signature"
  );
  const quantTables = [];
  for (let index = 0; index < 4; index++) {
    const table = [];
    for (let slot = 0; slot < 64; slot++) table.push(0);
    quantTables.push(table);
  }
  const dcTables = new Array(4);
  const acTables = new Array(4);
  let components = [];
  let scanComponents = [];
  let width = 0;
  let height = 0;
  let entropyStart = 0;
  let position = 2;
  while (position + 1 < data.length) {
    if (data[position] !== 0xff) {
      position++;
      continue;
    }
    let markerPosition = position + 1;
    while (markerPosition < data.length && data[markerPosition] === 0xff) {
      markerPosition++;
    }
    if (markerPosition >= data.length) {
      break;
    }
    const marker = data[markerPosition];
    position = markerPosition + 1;
    if (marker === 0xd9) {
      break;
    }
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    if (position + 2 > data.length) {
      break;
    }
    const length = beU16(data, position);
    const payloadStart = position + 2;
    const payloadEnd = position + length;
    assert.ok(payloadEnd <= data.length, "truncated JPEG segment");
    const payload = data.subarray(payloadStart, payloadEnd);
    if (marker === 0xdb) {
      parseQuantTables(payload, quantTables);
    } else if (marker === 0xc4) {
      parseHuffmanTables(payload, dcTables, acTables);
    } else if (marker === 0xc0) {
      const header = parseSof0(payload);
      height = header.height;
      width = header.width;
      components = header.components;
    } else if (marker === 0xda) {
      scanComponents = parseSos(payload, components);
      entropyStart = payloadEnd;
      break;
    }
    position = payloadEnd;
  }
  assert.ok(width > 0 && height > 0 && components.length > 0, "JPEG header decoded");
  const zigzagArray = ZigZagUtil.zigzagOrder(8);
  const zigzag = [];
  for (let index = 0; index < 64; index++) zigzag.push(zigzagArray[index]);
  let maxH = 0;
  let maxV = 0;
  for (let index = 0; index < components.length; index++) {
    if (components[index].h > maxH) maxH = components[index].h;
    if (components[index].v > maxV) maxV = components[index].v;
  }
  const mcuXCount = Math.floor((width + maxH * 8 - 1) / (maxH * 8));
  const mcuYCount = Math.floor((height + maxV * 8 - 1) / (maxV * 8));
  const planeWidths = [];
  const planeHeights = [];
  const planes = [];
  for (let index = 0; index < components.length; index++) {
    const planeWidth = mcuXCount * components[index].h * 8;
    const planeHeight = mcuYCount * components[index].v * 8;
    planeWidths.push(planeWidth);
    planeHeights.push(planeHeight);
    const plane = [];
    for (let pixel = 0; pixel < planeWidth * planeHeight; pixel++) {
      plane.push(0);
    }
    planes.push(plane);
  }
  const predictors = [];
  for (let index = 0; index < components.length; index++) predictors.push(0);
  const reader = new EntropyReader(data, entropyStart);
  for (let mcuY = 0; mcuY < mcuYCount; mcuY++) {
    for (let mcuX = 0; mcuX < mcuXCount; mcuX++) {
      for (let scanIndex = 0; scanIndex < scanComponents.length; scanIndex++) {
        const scan = scanComponents[scanIndex];
        const component = components[scan.componentIndex];
        const dcTable = dcTables[scan.dcId];
        const acTable = acTables[scan.acId];
        assert.ok(dcTable && acTable, "JPEG Huffman tables present");
        const quant = quantTables[component.quantId];
        for (let v = 0; v < component.v; v++) {
          for (let h = 0; h < component.h; h++) {
            const decoded = decodeJpegBlock(
              reader,
              dcTable,
              acTable,
              quant,
              zigzag,
              predictors[scan.componentIndex]
            );
            predictors[scan.componentIndex] = decoded.predictor;
            const blockX = (mcuX * component.h + h) * 8;
            const blockY = (mcuY * component.v + v) * 8;
            const planeWidth = planeWidths[scan.componentIndex];
            const plane = planes[scan.componentIndex];
            for (let row = 0; row < 8; row++) {
              for (let column = 0; column < 8; column++) {
                plane[(blockY + row) * planeWidth + blockX + column] =
                  decoded.block[row * 8 + column];
              }
            }
          }
        }
      }
    }
  }
  const rgb = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (components.length === 1) {
        const value = samplePlane(planes[0], planeWidths[0], planeHeights[0], x, y, 1, 1, maxH, maxV);
        rgb.push([value, value, value]);
      } else {
        const luma = samplePlane(
          planes[0],
          planeWidths[0],
          planeHeights[0],
          x,
          y,
          components[0].h,
          components[0].v,
          maxH,
          maxV
        );
        const cb =
          samplePlane(
            planes[1],
            planeWidths[1],
            planeHeights[1],
            x,
            y,
            components[1].h,
            components[1].v,
            maxH,
            maxV
          ) - 128.0;
        const cr =
          samplePlane(
            planes[2],
            planeWidths[2],
            planeHeights[2],
            x,
            y,
            components[2].h,
            components[2].v,
            maxH,
            maxV
          ) - 128.0;
        rgb.push([
          clampJpegSample(luma + 1.402 * cr),
          clampJpegSample(luma - 0.344136 * cb - 0.714136 * cr),
          clampJpegSample(luma + 1.772 * cb)
        ]);
      }
    }
  }
  return { width, height, rgb };
}

function decodeJpegGray(data) {
  const decoded = decodeJpegRgb(data);
  const gray = [];
  for (let index = 0; index < decoded.rgb.length; index++) {
    const red = decoded.rgb[index][0];
    const green = decoded.rgb[index][1];
    const blue = decoded.rgb[index][2];
    gray.push(Math.floor((299 * red + 587 * green + 114 * blue + 500) / 1000));
  }
  return { width: decoded.width, height: decoded.height, gray };
}

function validateBaselineJpeg(data, expectedWidth, expectedHeight) {
  assert.ok(data.length >= 4, "JPEG length");
  assert.equal(data[0], 0xff);
  assert.equal(data[1], 0xd8);
  assert.equal(data[data.length - 2], 0xff);
  assert.equal(data[data.length - 1], 0xd9);
  let seenApp0 = false;
  let seenDqt = false;
  let seenSof0 = false;
  let seenDhtDc = false;
  let seenDhtAc = false;
  let seenSos = false;
  let position = 2;
  while (position < data.length) {
    assert.equal(data[position], 0xff, "marker prefix at " + position);
    assert.ok(position + 1 < data.length, "truncated marker");
    const marker = data[position + 1];
    position += 2;
    if (marker === 0xd9) {
      break;
    }
    if (marker === 0xd8) {
      continue;
    }
    assert.ok(position + 2 <= data.length, "truncated segment length");
    const length = beU16(data, position);
    assert.ok(length >= 2 && position + length <= data.length, "segment length");
    const payload = data.subarray(position + 2, position + length);
    if (marker === 0xe0) {
      assert.equal(payload.length, 14);
      assert.equal(Buffer.from(payload.subarray(0, 5)).toString("latin1"), "JFIF\u0000");
      seenApp0 = true;
    } else if (marker === 0xdb) {
      assert.equal(payload.length, 65);
      assert.equal(payload[0], 0);
      for (let index = 1; index < payload.length; index++) {
        assert.notEqual(payload[index], 0, "DQT quantizer");
      }
      seenDqt = true;
    } else if (marker === 0xc0) {
      assert.equal(payload.length, 9);
      assert.equal(payload[0], 8);
      const height = beU16(payload, 1);
      const width = beU16(payload, 3);
      assert.equal(width, expectedWidth);
      assert.equal(height, expectedHeight);
      assert.equal(payload[5], 1);
      assert.equal(payload[6], 1);
      assert.equal(payload[7], 0x11);
      assert.equal(payload[8], 0);
      seenSof0 = true;
    } else if (marker === 0xc4) {
      assert.ok(payload.length >= 17);
      const tableInfo = payload[0];
      let total = 0;
      for (let index = 1; index <= 16; index++) {
        total += payload[index];
      }
      assert.equal(payload.length, 17 + total);
      if (tableInfo === 0x00) {
        assert.equal(total, 12);
        seenDhtDc = true;
      } else if (tableInfo === 0x10) {
        assert.equal(total, 162);
        seenDhtAc = true;
      } else {
        assert.fail("unexpected DHT table info " + tableInfo);
      }
    } else if (marker === 0xda) {
      assert.equal(payload.length, 6);
      for (let index = 0; index < 6; index++) {
        const expected = [1, 1, 0, 0, 63, 0][index];
        assert.equal(payload[index], expected);
      }
      const entropyStart = position + length;
      assert.ok(data.length >= entropyStart + 2);
      assert.equal(data[data.length - 2], 0xff);
      assert.equal(data[data.length - 1], 0xd9);
      const entropy = data.subarray(entropyStart, data.length - 2);
      for (let index = 0; index < entropy.length; index++) {
        if (entropy[index] === 0xff) {
          assert.ok(index + 1 < entropy.length && entropy[index + 1] === 0);
          index++;
        }
      }
      seenSos = true;
      position = data.length;
    } else {
      assert.fail("unexpected JPEG marker 0x" + marker.toString(16));
    }
    if (seenSos) {
      break;
    }
    position += length;
  }
  assert.ok(
    seenApp0 && seenDqt && seenSof0 && seenDhtDc && seenDhtAc && seenSos,
    "all baseline JPEG segments present"
  );
}

test("PngDecoder decodes PNGSuite basn2c08 fixture exactly", () => {
  const fixture = readFixture(path.join("pngsuite", "basn2c08.png"));
  const decoded = PngDecoder.decode(fixture);
  assert.equal(decoded.width, 32);
  assert.equal(decoded.height, 32);
  assert.equal(decoded.argb.length, 1024);
  assert.equal(
    argbHash(decoded.argb),
    "464fc3326bd28e2330e8c51c8ab316a8ce3a0823df6d2fae4825d0ea3f08002d"
  );
  const expectedPixels = new Map([
    [0, 0xffffffff],
    [1023, 0xff000000],
    [16 * 32 + 16, 0xffefffff],
    [1 * 32 + 1, 0xffffffde],
    [7 * 32 + 15, 0xffffff10],
    [24 * 32 + 8, 0xfff7f7f7]
  ]);
  for (const [index, expected] of expectedPixels) {
    assert.equal(decoded.argb[index] >>> 0, expected >>> 0);
  }
  let sumRed = 0;
  let sumGreen = 0;
  let sumBlue = 0;
  for (let index = 0; index < decoded.argb.length; index++) {
    const pixel = decoded.argb[index];
    assert.equal((pixel >>> 24) & 0xff, 0xff);
    sumRed += (pixel >>> 16) & 0xff;
    sumGreen += (pixel >>> 8) & 0xff;
    sumBlue += pixel & 0xff;
  }
  assert.equal(sumRed, 195840);
  assert.equal(sumGreen, 195840);
  assert.equal(sumBlue, 195840);

  const rgb = [];
  for (let index = 0; index < decoded.argb.length; index++) {
    rgb.push(decoded.argb[index] & 0xffffff);
  }
  const encoded = PngWriter.writeRgb(32, 32, rgb, [0, 1, 2, 3, 4]);
  const redecoded = PngDecoder.decode(encoded);
  assert.deepEqual(redecoded.argb, decoded.argb);
});

test("PngDecoder decodes grayscale and RGBA PNG streams", () => {
  const grayPixels = [];
  for (let index = 0; index < 4 * 3; index++) {
    grayPixels.push((index * 17) & 0xff);
  }
  const grayPng = buildPng(4, 3, 0, grayPixels);
  const grayDecoded = PngDecoder.decode(grayPng);
  assert.equal(grayDecoded.width, 4);
  assert.equal(grayDecoded.height, 3);
  for (let index = 0; index < grayPixels.length; index++) {
    const value = grayPixels[index];
    const expected = (0xff000000 | (value << 16) | (value << 8) | value) >>> 0;
    assert.equal(grayDecoded.argb[index] >>> 0, expected);
  }
  const rgbaPixels = [
    10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160
  ];
  const rgbaPng = buildPng(2, 2, 6, rgbaPixels);
  const rgbaDecoded = PngDecoder.decode(rgbaPng);
  for (let index = 0; index < 4; index++) {
    const p = index * 4;
    const expected =
      ((rgbaPixels[p + 3] << 24) |
        (rgbaPixels[p] << 16) |
        (rgbaPixels[p + 1] << 8) |
        rgbaPixels[p + 2]) >>> 0;
    assert.equal(rgbaDecoded.argb[index] >>> 0, expected);
  }
});

test("PngWriter roundtrips all filters and writes standard zlib data", () => {
  const width = 20;
  const height = 20;
  const pixels = PngDecodingExample.sampleImage(width, height);
  const png = PngWriter.writeRgb(width, height, pixels, [0, 1, 2, 3, 4]);
  assert.ok(png.length > 8);
  assert.deepEqual(Array.from(png.subarray(0, 8)), [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
  ]);
  const chunks = readPngChunks(png);
  assert.equal(chunks[0].type, "IHDR");
  assert.equal(chunks[0].data.readUInt32BE(0), width);
  assert.equal(chunks[0].data.readUInt32BE(4), height);
  assert.equal(chunks[0].data[8], 8);
  assert.equal(chunks[0].data[9], 2);
  assert.equal(chunks[chunks.length - 1].type, "IEND");
  const idatParts = [];
  for (const chunk of chunks) {
    if (chunk.type === "IDAT") idatParts.push(Buffer.from(chunk.data));
  }
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  assert.equal(raw.length, height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    assert.equal(raw[y * (1 + width * 3)], y % 5);
  }
  const decoded = PngDecoder.decode(png);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  for (let index = 0; index < pixels.length; index++) {
    assert.equal(decoded.argb[index] & 0xffffff, pixels[index]);
    assert.equal((decoded.argb[index] >>> 24) & 0xff, 0xff);
  }
  const defaultFilterPng = PngWriter.writeRgb(2, 1, [0x010203, 0x040506]);
  const defaultDecoded = PngDecoder.decode(defaultFilterPng);
  assert.deepEqual(defaultDecoded.argb, [
    (0xff000000 | 0x010203) >>> 0,
    (0xff000000 | 0x040506) >>> 0
  ]);
});

test("PngDecodingExample.run reports matching synthetic PNG roundtrip", () => {
  const summary = PngDecodingExample.run();
  assert.equal(summary.width, 16);
  assert.equal(summary.height, 12);
  assert.ok(summary.pngBytes > 8);
  assert.equal(summary.pixelsMatch, true);
  const again = PngDecodingExample.main();
  assert.deepEqual(again, summary);
});

test("PngDecoder and PngWriter reject invalid input", () => {
  assert.throws(() => PngDecoder.decode(new Uint8Array([1, 2, 3])), /too short/);
  assert.throws(
    () => PngDecoder.decode(new TextEncoder().encode("notapng!")),
    /Invalid PNG signature/
  );
  const width = 16;
  const height = 12;
  const png = PngWriter.writeRgb(
    width,
    height,
    PngDecodingExample.sampleImage(width, height),
    [0, 1, 2, 3, 4]
  );
  const corrupt = new Uint8Array(png);
  corrupt[corrupt.length - 1] ^= 0xff;
  assert.throws(() => PngDecoder.decode(corrupt), /CRC mismatch/);
  assert.throws(() => PngDecoder.decode(png.subarray(0, png.length - 20)));
  assert.throws(() => PngWriter.writeRgb(0, 1, null, null), /Invalid RGB image dimensions/);
  assert.throws(
    () => PngWriter.writeRgb(1, 1, [0x1000000], null),
    /Invalid RGB pixel value/
  );
  assert.throws(() => PngWriter.writeRgb(2, 2, [0], null), /Invalid RGB image dimensions/);
  assert.throws(
    () => PngWriter.writeRgb(1, 1, [0], [5]),
    /Unsupported PNG scanline filter/
  );
  assert.throws(() => PngDecodingExample.sampleImage(0, 1), /Invalid RGB image dimensions/);
});

test("Pure JS zlib helpers interoperate with node zlib", () => {
  const samples = [
    new Uint8Array([0]),
    new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]),
    Uint8Array.from({ length: 70000 }, (_, index) => (index * 31) & 0xff)
  ];
  for (const sample of samples) {
    const deflated = zlibDeflate(sample);
    assert.deepEqual(new Uint8Array(zlib.inflateSync(Buffer.from(deflated))), sample);
    assert.deepEqual(zlibInflate(deflated), sample);
    for (const level of [0, 1, 9]) {
      assert.deepEqual(
        zlibInflate(zlib.deflateSync(Buffer.from(sample), { level })),
        sample
      );
    }
    assert.deepEqual(
      zlibInflate(
        zlib.deflateSync(Buffer.from(sample), {
          strategy: zlib.constants.Z_FIXED
        })
      ),
      sample
    );
  }
  const corrupted = zlibDeflate(new Uint8Array([1, 2, 3]));
  corrupted[corrupted.length - 1] ^= 0xff;
  assert.throws(() => zlibInflate(corrupted), /Invalid PNG DEFLATE stream/);
  assert.throws(() => zlibInflate(new Uint8Array([1, 2, 3])), /Invalid PNG DEFLATE stream/);
});

test("image support metrics and helpers match reference behavior", () => {
  assert.equal(psnr([1, 2, 3], [1, 2, 3]), Infinity);
  assert.ok(Number.isNaN(psnr([], [])));
  const value = psnr([0, 255], [0, 0]);
  assert.ok(Math.abs(value - 10 * Math.log10((255 * 255) / (255 * 255 / 2))) < 1e-9);
  assert.throws(() => psnr(null, [1]), /Image arrays must not be null/);
  assert.throws(() => psnr([1], [1, 2]), /Image sizes must match/);
  assert.equal(meanAbsoluteError([1, 2], [2, 4]), 1.5);
  assert.equal(meanAbsoluteError([1], [1, 2]), Infinity);
  assert.equal(roundClampByte(-5.4), 0);
  assert.equal(roundClampByte(300.2), 255);
  assert.equal(roundClampByte(12.5), 13);
  assert.deepEqual(sampleCrop([1, 2, 3, 4], 2, 2, 3, 2, 1, 1), [4, 4, 4, 4, 4, 4]);
});

test("JpegEncoder produces baseline JPEG matching Java reference bytes", () => {
  const width = 64;
  const height = 48;
  const pixels = JpegEncodingExample.sampleGrayscale(width, height);
  const jpeg = JpegEncoder.encode(width, height, pixels);
  assert.equal(jpeg.length, 502);
  assert.equal(
    sha256(jpeg),
    "7860c04a1e86b7609ecadc938cf37523bacdaea934bf9058aa1ba6ae022b6e1e"
  );
  validateBaselineJpeg(jpeg, width, height);
  assert.ok(jpeg.length < pixels.length);
  const decoded = decodeJpegGray(jpeg);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.ok(meanAbsoluteError(pixels, decoded.gray) < 12.0);
  const summary = JpegEncodingExample.run();
  assert.equal(summary.width, width);
  assert.equal(summary.height, height);
  assert.equal(summary.jpegBytes, jpeg.length);
  assert.equal(summary.rawBytes, pixels.length);
  assert.throws(() => JpegEncoder.encode(0, 1, null), /Invalid grayscale image dimensions/);
  assert.throws(() => JpegEncoder.encode(2, 2, [1, 2, 3]), /Invalid grayscale image dimensions/);
  assert.throws(() => JpegEncoder.encode(1, 1, null), /Invalid grayscale image dimensions/);
  assert.throws(() => JpegEncodingExample.sampleGrayscale(0, 1), /Invalid grayscale image dimensions/);
});

test("JpegEncoder re-encodes libjpeg-turbo fixture grayscale", () => {
  const fixture = readFixture(path.join("libjpeg-turbo", "testorig.jpg"));
  assert.ok(fixture.length > 1000);
  assert.equal(fixture[0], 0xff);
  assert.equal(fixture[1], 0xd8);
  assert.equal(fixture[fixture.length - 2], 0xff);
  assert.equal(fixture[fixture.length - 1], 0xd9);
  const original = decodeJpegGray(fixture);
  assert.equal(original.width, 227);
  assert.equal(original.height, 149);
  const gray = original.gray;
  const jpeg = JpegEncoder.encode(original.width, original.height, gray);
  validateBaselineJpeg(jpeg, original.width, original.height);
  assert.ok(jpeg.length < gray.length);
  const decoded = decodeJpegGray(jpeg);
  assert.equal(decoded.width, original.width);
  assert.equal(decoded.height, original.height);
  assert.ok(meanAbsoluteError(gray, decoded.gray) < 12.0);
});

test("Jpeg2000Encoder roundtrips sample image matching Java reference bytes", () => {
  const width = 64;
  const height = 48;
  const pixels = JpegEncodingExample.sampleGrayscale(width, height);
  const encoded = Jpeg2000Encoder.encode(width, height, pixels, 3, 6.0);
  assert.equal(encoded.length, 694);
  assert.equal(
    sha256(encoded),
    "5d9fae93ac04e657f918500e8be6155003d9ff629cf43aea686f71f8ab5161ee"
  );
  assert.ok(encoded.length < pixels.length);
  const decoded = Jpeg2000Encoder.decode(encoded);
  assert.equal(decoded.length, pixels.length);
  const quality = Jpeg2000Example.psnr(pixels, decoded);
  assert.ok(quality > 25.0);
  assert.ok(Math.abs(quality - 40.65630113664682) < 1e-6);
  const summary = Jpeg2000Example.run();
  assert.equal(summary.width, width);
  assert.equal(summary.height, height);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.equal(summary.rawBytes, pixels.length);
  assert.ok(summary.psnr > 25.0);
});

test("Jpeg2000Encoder handles testorig crop and rejects public j2k codestream", () => {
  const width = 64;
  const height = 48;
  const fixture = readFixture(path.join("libjpeg-turbo", "testorig.jpg"));
  const original = decodeJpegGray(fixture);
  const crop = sampleCrop(
    original.gray,
    original.width,
    original.height,
    width,
    height,
    20,
    10
  );
  const encoded = Jpeg2000Encoder.encode(width, height, crop, 3, 8.0);
  assert.ok(encoded.length < crop.length);
  const decoded = Jpeg2000Encoder.decode(encoded);
  assert.equal(decoded.length, crop.length);
  const quality = psnr(crop, decoded);
  assert.ok(quality > 20.0);

  const grayJ2k = readFixture(path.join("openjpeg", "gray.j2k"));
  assert.equal(grayJ2k.length, 151);
  assert.equal(grayJ2k[0], 0xff);
  assert.equal(grayJ2k[1], 0x4f);
  assert.equal(grayJ2k[2], 0xff);
  assert.equal(grayJ2k[3], 0x51);
  assert.equal(grayJ2k.readUInt32BE(8), 5);
  assert.equal(grayJ2k.readUInt32BE(12), 3);
  assert.throws(() => Jpeg2000Encoder.decode(grayJ2k));

  assert.throws(
    () => Jpeg2000Encoder.encode(0, 1, null, 3, 6.0),
    /Invalid grayscale image dimensions/
  );
  assert.throws(
    () => Jpeg2000Encoder.encode(width, height, crop, 0, 6.0),
    /Wavelet levels must be in range 1-4/
  );
  assert.throws(
    () => Jpeg2000Encoder.encode(width, height, crop, 5, 6.0),
    /Wavelet levels must be in range 1-4/
  );
  assert.throws(
    () => Jpeg2000Encoder.encode(width, height, crop, 3, 0),
    /Quantization step must be positive and finite/
  );
  assert.throws(
    () => Jpeg2000Encoder.encode(width, height, crop, 3, NaN),
    /Quantization step must be positive and finite/
  );
  assert.throws(
    () => Jpeg2000Encoder.encode(width, height, crop, 3, Infinity),
    /Quantization step must be positive and finite/
  );
  assert.throws(() => Jpeg2000Encoder.decode(null), /Invalid JPEG 2000 example stream/);
  assert.throws(
    () => Jpeg2000Encoder.decode(Buffer.from("DCPJ2K")),
    /Invalid JPEG 2000 example stream/
  );
  assert.throws(() =>
    Jpeg2000Encoder.decode(encoded.subarray(0, encoded.length - 3))
  );
});

test("LvqImageExample roundtrips sample image matching Java reference bytes", () => {
  const width = 64;
  const height = 48;
  const pixels = LvqImageExample.sampleImage(width, height);
  const encoded = LvqImageExample.encode(width, height, pixels, 4, 32, 4);
  assert.equal(encoded.length, 638);
  assert.equal(
    sha256(encoded),
    "4253ff462edb2517da00c09de3e1f19defd28466ead2269daa6eb7b5d20e01a1"
  );
  assert.ok(encoded.length < pixels.length / 2);
  const decoded = LvqImageExample.decode(encoded);
  assert.equal(decoded.length, pixels.length);
  const quality = LvqImageExample.psnr(pixels, decoded);
  assert.ok(quality > 20.0);
  assert.ok(Math.abs(quality - 29.26187737991298) < 1e-6);
  const summary = LvqImageExample.run();
  assert.equal(summary.width, width);
  assert.equal(summary.height, height);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.equal(summary.rawBytes, pixels.length);
  assert.ok(summary.psnr > 20.0);
});

test("LvqImageExample handles testorig crop and rejects invalid streams", () => {
  const width = 64;
  const height = 48;
  const fixture = readFixture(path.join("libjpeg-turbo", "testorig.jpg"));
  const original = decodeJpegGray(fixture);
  const crop = sampleCrop(
    original.gray,
    original.width,
    original.height,
    width,
    height,
    20,
    10
  );
  const encoded = LvqImageExample.encode(width, height, crop, 4, 32, 4);
  assert.ok(encoded.length < crop.length / 2);
  const decoded = LvqImageExample.decode(encoded);
  assert.equal(decoded.length, crop.length);
  assert.ok(psnr(crop, decoded) > 18.0);

  assert.throws(
    () => LvqImageExample.encode(0, 4, null, 4, 32, 4),
    /Invalid grayscale image dimensions/
  );
  assert.throws(
    () => LvqImageExample.encode(6, 4, new Array(24).fill(0), 4, 32, 4),
    /multiples of block size/
  );
  assert.throws(
    () => LvqImageExample.encode(4, 4, [1, 2], 4, 32, 4),
    /Invalid LVQ image pixels/
  );
  assert.throws(
    () => LvqImageExample.encode(4, 4, new Array(16).fill(0), 4, 0, 4),
    /Invalid LVQ parameters/
  );
  assert.throws(
    () => LvqImageExample.encode(4, 4, new Array(16).fill(0), 4, 32, -1),
    /Invalid LVQ parameters/
  );
  assert.throws(
    () => LvqImageExample.encode(128, 128, new Array(128 * 128).fill(0), 4, 256, 0),
    /Invalid LVQ parameters/
  );
  assert.throws(() => LvqImageExample.decode(null), /Invalid LVQ header/);
  assert.throws(() => LvqImageExample.decode(new Uint8Array(0)), /Invalid LVQ header/);
  assert.throws(
    () => LvqImageExample.decode(encoded.subarray(0, 10)),
    /Truncated LVQ stream/
  );
});
