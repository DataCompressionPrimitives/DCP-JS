import {
  DiscreteCosineTransform,
  InvalidArgumentError,
  ScalarQuantizer,
  ZigZagUtil
} from "dcp-js";

const ZIGZAG = ZigZagUtil.zigzagOrder(8);

const QUANTIZATION = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99
];

const DC_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const AC_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
const AC_VALUES = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa
];

const DC_CODE = new Array(256);
const DC_LENGTH = new Array(256);
const AC_CODE = new Array(256);
const AC_LENGTH = new Array(256);
for (let index = 0; index < 256; index++) {
  DC_CODE[index] = 0;
  DC_LENGTH[index] = 0;
  AC_CODE[index] = 0;
  AC_LENGTH[index] = 0;
}

function buildHuffman(
  bits: number[],
  values: number[],
  codes: number[],
  lengths: number[]
): void {
  let code = 0;
  let valueIndex = 0;
  for (let length = 1; length <= 16; length++) {
    for (let count = 0; count < bits[length - 1]; count++) {
      const symbol = values[valueIndex++] & 0xff;
      codes[symbol] = code;
      lengths[symbol] = length;
      code++;
    }
    code <<= 1;
  }
}

buildHuffman(DC_BITS, DC_VALUES, DC_CODE, DC_LENGTH);
buildHuffman(AC_BITS, AC_VALUES, AC_CODE, AC_LENGTH);

class JpegBitWriter {
  public readonly output: number[];
  private current = 0;
  private bitCount = 0;

  constructor(output: number[]) {
    this.output = output;
  }

  public write(value: number, length: number): void {
    for (let bit = length - 1; bit >= 0; bit--) {
      this.current = (this.current << 1) | ((value >>> bit) & 1);
      this.bitCount++;
      if (this.bitCount === 8) {
        this.emitByte(this.current);
        this.current = 0;
        this.bitCount = 0;
      }
    }
  }

  public writeMagnitude(value: number, length: number): void {
    if (length === 0) {
      return;
    }
    const encoded =
      value >= 0 ? value : (value - 1) & ((1 << length) - 1);
    this.write(encoded, length);
  }

  public finish(): void {
    if (this.bitCount > 0) {
      const padding = 8 - this.bitCount;
      this.write((1 << padding) - 1, padding);
    }
  }

  private emitByte(value: number): void {
    this.output.push(value & 0xff);
    if ((value & 0xff) === 0xff) {
      this.output.push(0x00);
    }
  }
}

function category(value: number): number {
  let magnitude = Math.abs(value);
  let result = 0;
  while (magnitude > 0) {
    result++;
    magnitude = Math.floor(magnitude / 2);
  }
  return result;
}

function appendMarker(out: number[], marker: number): void {
  out.push(0xff, marker & 0xff);
}

function appendDht(
  out: number[],
  tableInfo: number,
  bits: number[],
  values: number[]
): void {
  appendMarker(out, 0xc4);
  const length = 3 + 16 + values.length;
  out.push((length >>> 8) & 0xff, length & 0xff, tableInfo & 0xff);
  for (let index = 0; index < bits.length; index++) {
    out.push(bits[index] & 0xff);
  }
  for (let index = 0; index < values.length; index++) {
    out.push(values[index] & 0xff);
  }
}

function encodeBlock(
  bits: JpegBitWriter,
  dcDifference: number,
  coefficients: number[]
): void {
  const dcCategory = category(dcDifference);
  bits.write(DC_CODE[dcCategory], DC_LENGTH[dcCategory]);
  bits.writeMagnitude(dcDifference, dcCategory);
  let zeroRun = 0;
  for (let zigzagIndex = 1; zigzagIndex < 64; zigzagIndex++) {
    const value = coefficients[ZIGZAG[zigzagIndex]];
    if (value === 0) {
      zeroRun++;
      continue;
    }
    while (zeroRun >= 16) {
      bits.write(AC_CODE[0xf0], AC_LENGTH[0xf0]);
      zeroRun -= 16;
    }
    const valueCategory = category(value);
    const symbol = (zeroRun << 4) | valueCategory;
    bits.write(AC_CODE[symbol], AC_LENGTH[symbol]);
    bits.writeMagnitude(value, valueCategory);
    zeroRun = 0;
  }
  if (zeroRun > 0) {
    bits.write(AC_CODE[0x00], AC_LENGTH[0x00]);
  }
}

function isIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

export class JpegEncoder {
  private constructor() {}

  public static encode(
    width: number,
    height: number,
    pixels: ArrayLike<number> | null | undefined
  ): Uint8Array {
    if (
      !isIntegerValue(width) ||
      !isIntegerValue(height) ||
      width <= 0 ||
      height <= 0 ||
      width > 0xffff ||
      height > 0xffff ||
      pixels === null ||
      pixels === undefined ||
      pixels.length !== width * height
    ) {
      throw new InvalidArgumentError("Invalid grayscale image dimensions.");
    }
    const out: number[] = [];
    appendMarker(out, 0xd8);

    appendMarker(out, 0xe0);
    out.push(0x00, 0x10);
    const app0 = [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    for (let index = 0; index < app0.length; index++) {
      out.push(app0[index]);
    }

    appendMarker(out, 0xdb);
    out.push(0x00, 0x43, 0x00);
    for (let index = 0; index < ZIGZAG.length; index++) {
      out.push(QUANTIZATION[ZIGZAG[index]] & 0xff);
    }

    appendMarker(out, 0xc0);
    out.push(
      0x00,
      0x0b,
      8,
      Math.floor(height / 256) & 0xff,
      height & 0xff,
      Math.floor(width / 256) & 0xff,
      width & 0xff,
      1,
      1,
      0x11,
      0
    );

    appendDht(out, 0x00, DC_BITS, DC_VALUES);
    appendDht(out, 0x10, AC_BITS, AC_VALUES);

    appendMarker(out, 0xda);
    out.push(0x00, 0x08, 1, 1, 0, 0, 63, 0);

    const bits = new JpegBitWriter(out);
    const block: number[] = [];
    for (let index = 0; index < 64; index++) {
      block.push(0);
    }
    const coefficients: number[] = [];
    for (let index = 0; index < 64; index++) {
      coefficients.push(0);
    }
    let previousDc = 0;
    for (let blockY = 0; blockY < height; blockY += 8) {
      for (let blockX = 0; blockX < width; blockX += 8) {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const px = Math.min(width - 1, blockX + x);
            const py = Math.min(height - 1, blockY + y);
            block[y * 8 + x] = (pixels[py * width + px] & 0xff) - 128.0;
          }
        }
        const transformed = DiscreteCosineTransform.forward2D(block, 8);
        for (let natural = 0; natural < 64; natural++) {
          coefficients[natural] = ScalarQuantizer.quantize(
            transformed[natural],
            QUANTIZATION[natural]
          ) as number;
        }
        const dc = coefficients[0];
        encodeBlock(bits, dc - previousDc, coefficients);
        previousDc = dc;
      }
    }
    bits.finish();
    appendMarker(out, 0xd9);
    const result = new Uint8Array(out.length);
    for (let index = 0; index < out.length; index++) {
      result[index] = out[index] & 0xff;
    }
    return result;
  }
}

export function encodeJpeg(
  width: number,
  height: number,
  pixels: ArrayLike<number> | null | undefined
): Uint8Array {
  return JpegEncoder.encode(width, height, pixels);
}

export default JpegEncoder;
