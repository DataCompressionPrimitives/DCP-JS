import { InvalidArgumentError } from "dcp-js";

export interface PngImage {
  width: number;
  height: number;
  argb: number[];
}

const INVALID_DEFLATE_MESSAGE = "Invalid PNG DEFLATE stream.";

function deflateError(): InvalidArgumentError {
  return new InvalidArgumentError(INVALID_DEFLATE_MESSAGE);
}

export function psnr(
  original: ArrayLike<number> | null | undefined,
  reconstructed: ArrayLike<number> | null | undefined
): number {
  if (original === null || original === undefined || reconstructed === null || reconstructed === undefined) {
    throw new InvalidArgumentError("Image arrays must not be null.");
  }
  if (original.length !== reconstructed.length) {
    throw new InvalidArgumentError("Image sizes must match.");
  }
  if (original.length === 0) {
    return NaN;
  }
  let error = 0.0;
  for (let index = 0; index < original.length; index++) {
    const difference = original[index] - reconstructed[index];
    error += difference * difference;
  }
  const meanSquaredError = error / original.length;
  if (meanSquaredError === 0) {
    return Infinity;
  }
  return (10.0 * Math.log((255.0 * 255.0) / meanSquaredError)) / Math.LN10;
}

export function roundClampByte(value: number): number {
  if (!isFinite(value)) {
    return 0;
  }
  const rounded = Math.floor(value + 0.5);
  if (rounded < 0) {
    return 0;
  }
  if (rounded > 255) {
    return 255;
  }
  return rounded;
}

export function clampByte(value: number): number {
  return roundClampByte(value);
}

export function sampleCrop(
  source: ArrayLike<number>,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  offsetX: number,
  offsetY: number
): number[] {
  const result: number[] = [];
  for (let y = 0; y < targetHeight; y++) {
    let sourceY = offsetY + y;
    if (sourceY < 0) {
      sourceY = 0;
    }
    if (sourceY >= sourceHeight) {
      sourceY = sourceHeight - 1;
    }
    for (let x = 0; x < targetWidth; x++) {
      let sourceX = offsetX + x;
      if (sourceX < 0) {
        sourceX = 0;
      }
      if (sourceX >= sourceWidth) {
        sourceX = sourceWidth - 1;
      }
      result.push(source[sourceY * sourceWidth + sourceX]);
    }
  }
  return result;
}

export function meanAbsoluteError(
  expected: ArrayLike<number>,
  actual: ArrayLike<number>
): number {
  if (expected.length !== actual.length) {
    return Infinity;
  }
  if (expected.length === 0) {
    return NaN;
  }
  let total = 0.0;
  for (let index = 0; index < expected.length; index++) {
    let difference = expected[index] - actual[index];
    if (difference < 0) {
      difference = -difference;
    }
    total += difference;
  }
  return total / expected.length;
}

export function adler32(data: ArrayLike<number> | null | undefined): number {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Data must not be null.");
  }
  let first = 1;
  let second = 0;
  for (let index = 0; index < data.length; index++) {
    first = (first + (data[index] & 0xff)) % 65521;
    second = (second + first) % 65521;
  }
  return ((second * 65536) + first) >>> 0;
}

interface InflateState {
  data: Uint8Array;
  position: number;
  bitBuffer: number;
  bitCount: number;
}

function readBits(state: InflateState, count: number): number {
  if (count === 0) {
    return 0;
  }
  while (state.bitCount < count) {
    if (state.position >= state.data.length) {
      throw deflateError();
    }
    state.bitBuffer |= (state.data[state.position++] & 0xff) << state.bitCount;
    state.bitCount += 8;
  }
  const mask = (1 << count) - 1;
  const value = state.bitBuffer & mask;
  state.bitBuffer = state.bitBuffer >>> count;
  state.bitCount -= count;
  return value;
}

function alignToByte(state: InflateState): void {
  state.bitBuffer = 0;
  state.bitCount = 0;
}

interface HuffmanTable {
  counts: number[];
  symbols: number[];
}

function buildHuffman(lengths: number[]): HuffmanTable {
  const maximumBits = 15;
  const counts: number[] = [];
  for (let length = 0; length <= maximumBits; length++) {
    counts.push(0);
  }
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index];
    if (length < 0 || length > maximumBits) {
      throw deflateError();
    }
    counts[length]++;
  }
  const offsets: number[] = [];
  for (let length = 0; length <= maximumBits; length++) {
    offsets.push(0);
  }
  let total = 0;
  for (let length = 1; length <= maximumBits; length++) {
    offsets[length] = total;
    total += counts[length];
  }
  const symbols: number[] = [];
  for (let index = 0; index < total; index++) {
    symbols.push(0);
  }
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    const length = lengths[symbol];
    if (length !== 0) {
      symbols[offsets[length]] = symbol;
      offsets[length]++;
    }
  }
  return { counts: counts, symbols: symbols };
}

function decodeSymbol(state: InflateState, table: HuffmanTable): number {
  let code = 0;
  let first = 0;
  let index = 0;
  for (let length = 1; length <= 15; length++) {
    code |= readBits(state, 1);
    const count = table.counts[length];
    if (code - count < first) {
      const symbolIndex = index + (code - first);
      if (symbolIndex < 0 || symbolIndex >= table.symbols.length) {
        throw deflateError();
      }
      return table.symbols[symbolIndex];
    }
    index += count;
    first += count;
    first <<= 1;
    code <<= 1;
  }
  throw deflateError();
}

const FIXED_LITERAL_LENGTHS: number[] = [];
for (let symbol = 0; symbol <= 143; symbol++) {
  FIXED_LITERAL_LENGTHS.push(8);
}
for (let symbol = 144; symbol <= 255; symbol++) {
  FIXED_LITERAL_LENGTHS.push(9);
}
for (let symbol = 256; symbol <= 279; symbol++) {
  FIXED_LITERAL_LENGTHS.push(7);
}
for (let symbol = 280; symbol <= 287; symbol++) {
  FIXED_LITERAL_LENGTHS.push(8);
}
const FIXED_DISTANCE_LENGTHS: number[] = [];
for (let symbol = 0; symbol < 32; symbol++) {
  FIXED_DISTANCE_LENGTHS.push(5);
}

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0
];
const DISTANCE_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577
];
const DISTANCE_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13
];
const CODE_LENGTH_ORDER = [
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15
];

function inflateDeflate(state: InflateState): number[] {
  const output: number[] = [];
  let finalBlock = false;
  while (!finalBlock) {
    finalBlock = readBits(state, 1) === 1;
    const blockType = readBits(state, 2);
    if (blockType === 0) {
      alignToByte(state);
      const lengthLow = readBits(state, 8);
      const lengthHigh = readBits(state, 8);
      const length = lengthLow | (lengthHigh << 8);
      const complementLow = readBits(state, 8);
      const complementHigh = readBits(state, 8);
      const complement = complementLow | (complementHigh << 8);
      if (((length ^ 0xffff) & 0xffff) !== complement) {
        throw deflateError();
      }
      if (state.position + length > state.data.length) {
        throw deflateError();
      }
      for (let index = 0; index < length; index++) {
        output.push(state.data[state.position++] & 0xff);
      }
    } else if (blockType === 1 || blockType === 2) {
      let literalTable: HuffmanTable;
      let distanceTable: HuffmanTable;
      if (blockType === 1) {
        literalTable = buildHuffman(FIXED_LITERAL_LENGTHS);
        distanceTable = buildHuffman(FIXED_DISTANCE_LENGTHS);
      } else {
        const literalCount = readBits(state, 5) + 257;
        const distanceCount = readBits(state, 5) + 1;
        const codeLengthCount = readBits(state, 4) + 4;
        const codeLengths: number[] = [];
        for (let index = 0; index < 19; index++) {
          codeLengths.push(0);
        }
        for (let index = 0; index < codeLengthCount; index++) {
          codeLengths[CODE_LENGTH_ORDER[index]] = readBits(state, 3);
        }
        const codeLengthTable = buildHuffman(codeLengths);
        const allLengths: number[] = [];
        const totalLengths = literalCount + distanceCount;
        while (allLengths.length < totalLengths) {
          const symbol = decodeSymbol(state, codeLengthTable);
          if (symbol <= 15) {
            allLengths.push(symbol);
          } else if (symbol === 16) {
            if (allLengths.length === 0) {
              throw deflateError();
            }
            const repeat = readBits(state, 2) + 3;
            const previous = allLengths[allLengths.length - 1];
            if (allLengths.length + repeat > totalLengths) {
              throw deflateError();
            }
            for (let index = 0; index < repeat; index++) {
              allLengths.push(previous);
            }
          } else if (symbol === 17) {
            const repeat = readBits(state, 3) + 3;
            if (allLengths.length + repeat > totalLengths) {
              throw deflateError();
            }
            for (let index = 0; index < repeat; index++) {
              allLengths.push(0);
            }
          } else if (symbol === 18) {
            const repeat = readBits(state, 7) + 11;
            if (allLengths.length + repeat > totalLengths) {
              throw deflateError();
            }
            for (let index = 0; index < repeat; index++) {
              allLengths.push(0);
            }
          } else {
            throw deflateError();
          }
        }
        const literalLengths: number[] = [];
        for (let index = 0; index < literalCount; index++) {
          literalLengths.push(allLengths[index]);
        }
        const distanceLengths: number[] = [];
        for (let index = 0; index < distanceCount; index++) {
          distanceLengths.push(allLengths[literalCount + index]);
        }
        literalTable = buildHuffman(literalLengths);
        distanceTable = buildHuffman(distanceLengths);
      }
      for (;;) {
        const symbol = decodeSymbol(state, literalTable);
        if (symbol < 256) {
          output.push(symbol);
        } else if (symbol === 256) {
          break;
        } else if (symbol <= 285) {
          const lengthIndex = symbol - 257;
          let length = LENGTH_BASE[lengthIndex];
          const lengthExtra = LENGTH_EXTRA[lengthIndex];
          if (lengthExtra > 0) {
            length += readBits(state, lengthExtra);
          }
          const distanceSymbol = decodeSymbol(state, distanceTable);
          if (distanceSymbol >= 30) {
            throw deflateError();
          }
          let distance = DISTANCE_BASE[distanceSymbol];
          const distanceExtra = DISTANCE_EXTRA[distanceSymbol];
          if (distanceExtra > 0) {
            distance += readBits(state, distanceExtra);
          }
          if (distance <= 0 || distance > output.length) {
            throw deflateError();
          }
          for (let copyIndex = 0; copyIndex < length; copyIndex++) {
            output.push(output[output.length - distance]);
          }
        } else {
          throw deflateError();
        }
      }
    } else {
      throw deflateError();
    }
  }
  return output;
}

export function zlibInflate(compressed: Uint8Array | ArrayLike<number> | null | undefined): Uint8Array {
  if (compressed === null || compressed === undefined || compressed.length < 2) {
    throw deflateError();
  }
  const cmf = compressed[0] & 0xff;
  const flg = compressed[1] & 0xff;
  if ((cmf & 0x0f) !== 8 || (cmf >> 4) > 7 || ((cmf * 256 + flg) % 31) !== 0 || (flg & 0x20) !== 0) {
    throw deflateError();
  }
  const data = new Uint8Array(compressed.length);
  for (let index = 0; index < compressed.length; index++) {
    data[index] = compressed[index] & 0xff;
  }
  const state: InflateState = {
    data: data,
    position: 2,
    bitBuffer: 0,
    bitCount: 0
  };
  const inflated = inflateDeflate(state);
  const trailer = state.position;
  if (trailer + 4 > data.length) {
    throw deflateError();
  }
  const expectedChecksum = (
    ((data[trailer] & 0xff) * 16777216) +
    ((data[trailer + 1] & 0xff) * 65536) +
    ((data[trailer + 2] & 0xff) * 256) +
    (data[trailer + 3] & 0xff)
  ) >>> 0;
  const actualChecksum = adler32(inflated);
  if (expectedChecksum !== actualChecksum) {
    throw deflateError();
  }
  const result = new Uint8Array(inflated.length);
  for (let index = 0; index < inflated.length; index++) {
    result[index] = inflated[index] & 0xff;
  }
  return result;
}

export function zlibDeflate(data: Uint8Array | ArrayLike<number> | null | undefined): Uint8Array {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Data must not be null.");
  }
  const length = data.length;
  const bytes: number[] = [0x78, 0x01];
  if (length === 0) {
    bytes.push(0x01, 0x00, 0x00, 0xff, 0xff);
  } else {
    let offset = 0;
    while (offset < length) {
      let count = length - offset;
      if (count > 65535) {
        count = 65535;
      }
      const finalBlock = offset + count >= length;
      bytes.push(finalBlock ? 0x01 : 0x00);
      bytes.push(count & 0xff, (count >>> 8) & 0xff);
      const complement = (~count) & 0xffff;
      bytes.push(complement & 0xff, (complement >>> 8) & 0xff);
      for (let index = 0; index < count; index++) {
        bytes.push(data[offset + index] & 0xff);
      }
      offset += count;
    }
  }
  const checksum = adler32(data);
  bytes.push(
    Math.floor(checksum / 16777216) & 0xff,
    Math.floor(checksum / 65536) & 0xff,
    Math.floor(checksum / 256) & 0xff,
    checksum & 0xff
  );
  const result = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index++) {
    result[index] = bytes[index];
  }
  return result;
}

export const inflateZlib = zlibInflate;
export const deflateZlib = zlibDeflate;
