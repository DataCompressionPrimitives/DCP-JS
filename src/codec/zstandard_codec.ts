import { BITS_IN_A_BYTE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { writeLittleEndian } from "../bit/bit_stream_codec_support.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAGIC0 = 0x28;
const MAGIC1 = 0xb5;
const MAGIC2 = 0x2f;
const MAGIC3 = 0xfd;
const FRAME_HEADER_FCS_FLAG = 2;
const FRAME_HEADER_SINGLE_SEGMENT = 1;
const FRAME_HEADER_FCS_BYTES = 4;
const MAXIMUM_FRAME_CONTENT_SIZE = 0xffffffff;
const FRAME_HEADER_DESCRIPTOR = (FRAME_HEADER_FCS_FLAG << 6) | (FRAME_HEADER_SINGLE_SEGMENT << 5);
const FRAME_CONTENT_SIZE_TWO_BYTE_OFFSET = 256;
const BLOCK_HEADER_BYTES = 3;
const BLOCK_LAST_FLAG_BITS = 1;
const BLOCK_TYPE_BITS = 2;
const BLOCK_TYPE_MASK = (1 << BLOCK_TYPE_BITS) - 1;
const BLOCK_SIZE_SHIFT = BLOCK_LAST_FLAG_BITS + BLOCK_TYPE_BITS;
const BLOCK_SIZE_BITS = BLOCK_HEADER_BYTES * BITS_IN_A_BYTE - BLOCK_SIZE_SHIFT;
const BLOCK_SIZE_MASK = (1 << BLOCK_SIZE_BITS) - 1;
const MAXIMUM_BLOCK_SIZE = 128 * 1024;
const ENCODE_BLOCK_SIZE = MAXIMUM_BLOCK_SIZE / 2;
const BLOCK_TYPE_RAW = 0;
const BLOCK_TYPE_RLE = 1;

function readLittleEndianValue(input: BitInputStream, byteCount: number): number {
  let value = 0;
  for (let index = 0; index < byteCount; index++) {
    value += (input.readByte() & 0xff) * Math.pow(256, index);
  }
  return value;
}

/** Zstandard frame codec using the valid raw and RLE block subset. */
export class ZstandardCodec implements BitStreamCodec<number | null> {
  /** Encodes bytes into a standard Zstandard frame with raw or RLE blocks. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Zstandard");
    if (length > MAXIMUM_FRAME_CONTENT_SIZE) {
      throw new InvalidArgumentError("Zstandard content size out of range: " + length);
    }
    output.writeByte(MAGIC0);
    output.writeByte(MAGIC1);
    output.writeByte(MAGIC2);
    output.writeByte(MAGIC3);
    output.writeByte(FRAME_HEADER_DESCRIPTOR);
    writeLittleEndian(output, length, FRAME_HEADER_FCS_BYTES);
    if (length === 0) {
      ZstandardCodec.writeBlockHeader(output, true, BLOCK_TYPE_RAW, 0);
      return;
    }
    const chunk = new Uint8Array(ENCODE_BLOCK_SIZE);
    let remaining = length;
    while (remaining > 0) {
      const chunkSize = Math.min(ENCODE_BLOCK_SIZE, remaining);
      input.readBytes(chunk, 0, chunkSize);
      const lastBlock = chunkSize >= remaining;
      const firstByte = chunk[0];
      let uniform = true;
      for (let index = 1; index < chunkSize; index++) {
        if (chunk[index] !== firstByte) {
          uniform = false;
          break;
        }
      }
      if (uniform) {
        ZstandardCodec.writeBlockHeader(output, lastBlock, BLOCK_TYPE_RLE, chunkSize);
        output.writeByte(firstByte & 0xff);
      } else {
        ZstandardCodec.writeBlockHeader(output, lastBlock, BLOCK_TYPE_RAW, chunkSize);
        output.writeBytes(chunk, 0, chunkSize);
      }
      remaining -= chunkSize;
    }
  }

  /** Decodes raw and RLE Zstandard blocks after validating the frame header. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    if ((input.readByte() & 0xff) !== MAGIC0 ||
      (input.readByte() & 0xff) !== MAGIC1 ||
      (input.readByte() & 0xff) !== MAGIC2 ||
      (input.readByte() & 0xff) !== MAGIC3) {
      throw new InvalidArgumentError("Invalid Zstandard magic number.");
    }
    const descriptor = input.readByte() & 0xff;
    if ((descriptor & 0x08) !== 0) {
      throw new InvalidArgumentError("Reserved Zstandard frame header bit is set.");
    }
    const fcsFlag = (descriptor >>> 6) & 3;
    const singleSegment = ((descriptor >>> 5) & 1) !== 0;
    if (((descriptor >>> 2) & 1) !== 0) {
      throw new InvalidArgumentError("Zstandard content checksum is not supported.");
    }
    const dictionaryFlag = descriptor & 3;
    if (!singleSegment) {
      input.readByte();
    }
    let dictionaryBytes = 0;
    if (dictionaryFlag === 1) dictionaryBytes = 1;
    else if (dictionaryFlag === 2) dictionaryBytes = 2;
    else if (dictionaryFlag === 3) dictionaryBytes = 4;
    for (let index = 0; index < dictionaryBytes; index++) {
      input.readByte();
    }
    let fcsBytes = 0;
    if (fcsFlag === 0) fcsBytes = singleSegment ? 1 : 0;
    else if (fcsFlag === 1) fcsBytes = 2;
    else if (fcsFlag === 2) fcsBytes = 4;
    else fcsBytes = 8;
    let expectedLength = -1;
    if (fcsBytes > 0) {
      expectedLength = readLittleEndianValue(input, fcsBytes);
      if (fcsBytes === 2) expectedLength += FRAME_CONTENT_SIZE_TWO_BYTE_OFFSET;
      if (expectedLength < 0 || expectedLength > MAXIMUM_FRAME_CONTENT_SIZE) {
        throw new InvalidArgumentError("Zstandard content size out of range: " + expectedLength);
      }
    }
    const copyBuffer = new Uint8Array(8192);
    const rleBuffer = new Uint8Array(8192);
    let decodedBytes = 0;
    let lastBlock = false;
    while (!lastBlock) {
      const blockHeader = (input.readByte() & 0xff) |
        ((input.readByte() & 0xff) << 8) |
        ((input.readByte() & 0xff) << 16);
      lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> BLOCK_LAST_FLAG_BITS) & BLOCK_TYPE_MASK;
      const blockSize = (blockHeader >>> BLOCK_SIZE_SHIFT) & BLOCK_SIZE_MASK;
      if (blockSize > MAXIMUM_BLOCK_SIZE) {
        throw new InvalidArgumentError("Zstandard block size exceeds maximum: " + blockSize);
      }
      if (blockType === BLOCK_TYPE_RAW) {
        let remaining = blockSize;
        while (remaining > 0) {
          const chunkSize = Math.min(copyBuffer.length, remaining);
          input.readBytes(copyBuffer, 0, chunkSize);
          output.writeBytes(copyBuffer, 0, chunkSize);
          remaining -= chunkSize;
          decodedBytes += chunkSize;
        }
      } else if (blockType === BLOCK_TYPE_RLE) {
        const value = input.readByte() & 0xff;
        const fillSize = Math.min(rleBuffer.length, blockSize);
        for (let index = 0; index < fillSize; index++) rleBuffer[index] = value;
        let remaining = blockSize;
        while (remaining > 0) {
          const chunkSize = Math.min(fillSize, remaining);
          output.writeBytes(rleBuffer, 0, chunkSize);
          remaining -= chunkSize;
          decodedBytes += chunkSize;
        }
      } else if (blockType === 2) {
        throw new InvalidArgumentError(
          "Compressed Zstandard blocks are not supported by this codec subset.");
      } else {
        throw new InvalidArgumentError("Reserved Zstandard block type.");
      }
      if (decodedBytes > MAXIMUM_FRAME_CONTENT_SIZE) {
        throw new InvalidArgumentError("Zstandard output too large.");
      }
    }
    if (expectedLength >= 0 && decodedBytes !== expectedLength) {
      throw new InvalidArgumentError(
        "Zstandard content size mismatch. Expected: " + expectedLength + " Actual: " + decodedBytes);
    }
    if (hint !== null && hint !== undefined && hint !== decodedBytes) {
      throw new InvalidArgumentError(
        "Zstandard length hint mismatch. Expected: " + hint + " Actual: " + decodedBytes);
    }
  }

  /** Encodes bytes, defaulting the length hint to the input length. */
  public encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const resolvedHint = hint === undefined || hint === null ? bytes.length : hint;
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), resolvedHint);
    return output.toBytes();
  }

  /** Decodes a Zstandard frame, optionally checking the supplied output length hint. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint === undefined ? null : hint);
    return output.toBytes();
  }

  private static writeBlockHeader(
    output: BitOutputStream,
    lastBlock: boolean,
    blockType: number,
    blockSize: number
  ): void {
    const header = (lastBlock ? 1 : 0) |
      (blockType << BLOCK_LAST_FLAG_BITS) |
      (blockSize << BLOCK_SIZE_SHIFT);
    output.writeByte(header & 0xff);
    output.writeByte((header >>> 8) & 0xff);
    output.writeByte((header >>> 16) & 0xff);
  }
}

export default ZstandardCodec;
