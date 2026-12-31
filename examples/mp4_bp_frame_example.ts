/**
 * Copyright 2019-Present DataCompressionPrimitives.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  InvalidStateError,
  LzCodec,
  MotionPredictor,
  RangeCodec,
  UnsignedInteger,
  bytesEqual,
  truncDiv,
  truncMod
} from "dcp-js";
import { decodeStream, encodeStream, logLine } from "./video_support.js";

export const MP4_BP_MAGIC = new Uint8Array([68, 67, 80, 77, 80, 52, 66, 80, 1]);
export const MP4_BP_WIDTH = 32;
export const MP4_BP_HEIGHT = 32;
export const MP4_BP_FRAME_SIZE = MP4_BP_WIDTH * MP4_BP_HEIGHT;
export const MP4_BP_NONE = 0xffffffff;

const TYPE_I = 0;
const TYPE_P = 1;
const TYPE_B = 2;
const SEARCH_RADIUS = 4;

export interface Mp4BpFrameSummary {
  frameCount: number;
  rawBytes: number;
  encodedBytes: number;
  exact: boolean;
}

export type Mp4BpFrame = Uint8Array | number[];

/**
 * MP4-style GOP example encoding I, P and bidirectional B frames. Motion vectors come from
 * MotionPredictor; I frames use LZ and P/B residuals use range coding.
 */
export class Mp4BpFrameExample {
  public static readonly WIDTH = MP4_BP_WIDTH;
  public static readonly HEIGHT = MP4_BP_HEIGHT;
  public static readonly FRAME_SIZE = MP4_BP_FRAME_SIZE;

  private constructor() {}

  public static sampleFrame(frameIndex: number): Uint8Array {
    const frame = new Uint8Array(MP4_BP_FRAME_SIZE);
    const shiftX = frameIndex * 3;
    const shiftY = frameIndex * 2;
    for (let y = 0; y < MP4_BP_HEIGHT; y++) {
      for (let x = 0; x < MP4_BP_WIDTH; x++) {
        const sx = x + shiftX;
        const sy = y + shiftY;
        const checker = (truncDiv(sx, 8) + truncDiv(sy, 8)) & 1;
        const value = checker === 0 ?
          40 + truncMod(sx * 3 + sy * 2, 120) :
          180 + truncMod(sx + sy, 50);
        frame[y * MP4_BP_WIDTH + x] = value & 0xff;
      }
    }
    return frame;
  }

  public static encode(
    frames: Array<Mp4BpFrame | null | undefined> | null | undefined
  ): Uint8Array {
    if (frames === null || frames === undefined) {
      throw new InvalidArgumentError("Frames must not be null.");
    }
    if (frames.length % 4 !== 0) {
      throw new InvalidArgumentError("Expected whole four-frame GOPs (I, B, B, P).");
    }
    for (let index = 0; index < frames.length; index++) {
      const frame = frames[index];
      if (frame === null || frame === undefined || frame.length !== MP4_BP_FRAME_SIZE) {
        throw new InvalidArgumentError("Invalid frame dimensions.");
      }
    }
    const output = new ByteArrayBitOutputStream();
    output.writeBytes(MP4_BP_MAGIC);
    new UnsignedInteger(MP4_BP_WIDTH, 16).writeTo(output);
    new UnsignedInteger(MP4_BP_HEIGHT, 16).writeTo(output);
    new UnsignedInteger(frames.length, 16).writeTo(output);
    let encodedFrameCount = 0;
    const codingOrder: Mp4BpFrame[] = [];
    for (let start = 0; start + 4 <= frames.length; start += 4) {
      const frame0 = frames[start] as Mp4BpFrame;
      const frame1 = frames[start + 1] as Mp4BpFrame;
      const frame2 = frames[start + 2] as Mp4BpFrame;
      const frame3 = frames[start + 3] as Mp4BpFrame;
      codingOrder.push(Mp4BpFrameExample.encodeI(frame0, start, output));
      codingOrder.push(
        Mp4BpFrameExample.encodeP(frame3, frame0, start, start + 3, output)
      );
      codingOrder.push(
        Mp4BpFrameExample.encodeB(
          frame1,
          frame0,
          frame3,
          start,
          start + 3,
          start + 1,
          output
        )
      );
      codingOrder.push(
        Mp4BpFrameExample.encodeB(
          frame2,
          frame0,
          frame3,
          start,
          start + 3,
          start + 2,
          output
        )
      );
      encodedFrameCount += 4;
    }
    if (encodedFrameCount !== frames.length || codingOrder.length !== frames.length) {
      throw new InvalidStateError("Frame count mismatch.");
    }
    return output.toBytes();
  }

  private static encodeI(
    frame: Mp4BpFrame,
    displayIndex: number,
    output: ByteArrayBitOutputStream
  ): Mp4BpFrame {
    const payload = encodeStream(new LzCodec(), frame);
    Mp4BpFrameExample.writeHeader(
      output,
      displayIndex,
      TYPE_I,
      0,
      0,
      0,
      MP4_BP_NONE,
      MP4_BP_NONE,
      payload.length
    );
    output.writeBytes(payload);
    return frame;
  }

  private static encodeP(
    current: Mp4BpFrame,
    reference: Mp4BpFrame,
    referenceDisplayIndex: number,
    displayIndex: number,
    output: ByteArrayBitOutputStream
  ): Uint8Array {
    const motion = MotionPredictor.findBestTranslation(
      reference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      SEARCH_RADIUS
    );
    const residual = MotionPredictor.residual(
      reference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      motion[0],
      motion[1]
    );
    const payload = encodeStream(new RangeCodec(), residual);
    Mp4BpFrameExample.writeHeader(
      output,
      displayIndex,
      TYPE_P,
      motion[0],
      motion[1],
      0,
      referenceDisplayIndex,
      MP4_BP_NONE,
      payload.length
    );
    output.writeBytes(payload);
    return residual;
  }

  private static encodeB(
    current: Mp4BpFrame,
    pastReference: Mp4BpFrame,
    futureReference: Mp4BpFrame,
    pastIndex: number,
    futureIndex: number,
    displayIndex: number,
    output: ByteArrayBitOutputStream
  ): Uint8Array {
    const pastMotion = MotionPredictor.findBestTranslation(
      pastReference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      SEARCH_RADIUS
    );
    const futureMotion = MotionPredictor.findBestTranslation(
      futureReference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      SEARCH_RADIUS
    );
    const pastResidual = MotionPredictor.residual(
      pastReference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      pastMotion[0],
      pastMotion[1]
    );
    const futureResidual = MotionPredictor.residual(
      futureReference,
      current,
      MP4_BP_WIDTH,
      MP4_BP_HEIGHT,
      futureMotion[0],
      futureMotion[1]
    );
    const usePast = Mp4BpFrameExample.absoluteSum(pastResidual) <=
      Mp4BpFrameExample.absoluteSum(futureResidual);
    const motion = usePast ? pastMotion : futureMotion;
    const residual = usePast ? pastResidual : futureResidual;
    const payload = encodeStream(new RangeCodec(), residual);
    Mp4BpFrameExample.writeHeader(
      output,
      displayIndex,
      TYPE_B,
      motion[0],
      motion[1],
      usePast ? 0 : 1,
      pastIndex,
      futureIndex,
      payload.length
    );
    output.writeBytes(payload);
    return residual;
  }

  private static writeHeader(
    output: ByteArrayBitOutputStream,
    displayIndex: number,
    type: number,
    dx: number,
    dy: number,
    referenceSelector: number,
    referenceA: number,
    referenceB: number,
    payloadLength: number
  ): void {
    new UnsignedInteger(displayIndex, 32).writeTo(output);
    new UnsignedInteger(type, 8).writeTo(output);
    new UnsignedInteger((dx + 128) & 0xff, 8).writeTo(output);
    new UnsignedInteger((dy + 128) & 0xff, 8).writeTo(output);
    new UnsignedInteger(referenceSelector & 0xff, 8).writeTo(output);
    new UnsignedInteger(referenceA >>> 0, 32).writeTo(output);
    new UnsignedInteger(referenceB >>> 0, 32).writeTo(output);
    new UnsignedInteger(payloadLength, 32).writeTo(output);
  }

  public static decode(encoded: Uint8Array | null | undefined): Uint8Array[] {
    if (encoded === null || encoded === undefined || encoded.length < MP4_BP_MAGIC.length) {
      throw new InvalidArgumentError("Invalid MP4 BP example stream.");
    }
    const input = new ByteArrayBitInputStream(encoded);
    const magic = new Uint8Array(MP4_BP_MAGIC.length);
    input.readBytes(magic, 0, magic.length);
    if (!bytesEqual(MP4_BP_MAGIC, magic)) {
      throw new InvalidArgumentError("Invalid MP4 BP example stream.");
    }
    const width = new UnsignedInteger(16).readFrom(input).value();
    const height = new UnsignedInteger(16).readFrom(input).value();
    const frameCount = new UnsignedInteger(16).readFrom(input).value();
    if (width !== MP4_BP_WIDTH || height !== MP4_BP_HEIGHT) {
      throw new InvalidArgumentError("Unexpected frame dimensions.");
    }
    const decoded: Array<Uint8Array | null> = [];
    for (let index = 0; index < frameCount; index++) {
      decoded.push(null);
    }
    let decodedFrames = 0;
    while (decodedFrames < frameCount) {
      const displayIndex = new UnsignedInteger(32).readFrom(input).value();
      const type = new UnsignedInteger(8).readFrom(input).value();
      const dx = new UnsignedInteger(8).readFrom(input).value() - 128;
      const dy = new UnsignedInteger(8).readFrom(input).value() - 128;
      const selector = new UnsignedInteger(8).readFrom(input).value();
      const refA = new UnsignedInteger(32).readFrom(input).value();
      const refB = new UnsignedInteger(32).readFrom(input).value();
      const payloadLength = new UnsignedInteger(32).readFrom(input).value();
      if (payloadLength > 0x7fffffff || payloadLength > input.available()) {
        throw new InvalidArgumentError("Invalid payload length.");
      }
      const payload = new Uint8Array(payloadLength);
      input.readBytes(payload, 0, payloadLength);
      let frame: Uint8Array;
      if (type === TYPE_I) {
        frame = decodeStream(new LzCodec(), payload, MP4_BP_FRAME_SIZE);
      } else if (type === TYPE_P || type === TYPE_B) {
        const referenceIndex = type === TYPE_P ? refA : (selector === 0 ? refA : refB);
        if (typeof referenceIndex !== "number" || !isFinite(referenceIndex) ||
            Math.floor(referenceIndex) !== referenceIndex ||
            referenceIndex < 0 || referenceIndex >= frameCount) {
          throw new InvalidArgumentError("Reference frame index out of range.");
        }
        const reference = decoded[referenceIndex];
        if (reference === null || reference === undefined) {
          throw new InvalidArgumentError("Reference frame has not been decoded yet.");
        }
        const residual = decodeStream(new RangeCodec(), payload, MP4_BP_FRAME_SIZE);
        frame = MotionPredictor.reconstruct(
          reference,
          residual,
          MP4_BP_WIDTH,
          MP4_BP_HEIGHT,
          dx,
          dy
        );
      } else {
        throw new InvalidArgumentError("Unknown frame type.");
      }
      if (typeof displayIndex !== "number" || !isFinite(displayIndex) ||
          Math.floor(displayIndex) !== displayIndex ||
          displayIndex < 0 || displayIndex >= frameCount) {
        throw new InvalidArgumentError("Display frame index out of range.");
      }
      if (decoded[displayIndex] !== null) {
        throw new InvalidArgumentError("Duplicate display frame index.");
      }
      decoded[displayIndex] = frame;
      decodedFrames++;
    }
    const result: Uint8Array[] = [];
    for (let index = 0; index < decoded.length; index++) {
      const frame = decoded[index];
      if (frame === null || frame === undefined) {
        throw new InvalidArgumentError("Incomplete decoded frame set.");
      }
      result.push(frame);
    }
    return result;
  }

  private static absoluteSum(values: ArrayLike<number>): number {
    let sum = 0;
    for (let index = 0; index < values.length; index++) {
      let signed = values[index] & 0xff;
      if (signed >= 128) {
        signed -= 256;
      }
      if (signed < 0) {
        signed = -signed;
      }
      sum += signed;
    }
    return sum;
  }

  public static run(): Mp4BpFrameSummary {
    const frames: Uint8Array[] = [];
    for (let frame = 0; frame < 8; frame++) {
      frames.push(Mp4BpFrameExample.sampleFrame(frame));
    }
    const encoded = Mp4BpFrameExample.encode(frames);
    const decoded = Mp4BpFrameExample.decode(encoded);
    let exact = decoded.length === frames.length;
    for (let index = 0; exact && index < frames.length; index++) {
      exact = bytesEqual(frames[index], decoded[index]);
    }
    return {
      frameCount: frames.length,
      rawBytes: frames.length * MP4_BP_FRAME_SIZE,
      encodedBytes: encoded.length,
      exact: exact
    };
  }

  public static formatSummary(summary: Mp4BpFrameSummary): string {
    return "MP4-style GOP: " + summary.frameCount + " frames (" + summary.rawBytes +
      " bytes raw) -> " + summary.encodedBytes + " bytes, exact=" + String(summary.exact);
  }

  public static main(): string {
    const summary = Mp4BpFrameExample.run();
    const line = Mp4BpFrameExample.formatSummary(summary);
    logLine(line);
    return line;
  }
}

export function mp4BpSampleFrame(frameIndex: number): Uint8Array {
  return Mp4BpFrameExample.sampleFrame(frameIndex);
}

export function mp4BpEncode(
  frames: Array<Mp4BpFrame | null | undefined> | null | undefined
): Uint8Array {
  return Mp4BpFrameExample.encode(frames);
}

export function mp4BpDecode(encoded: Uint8Array | null | undefined): Uint8Array[] {
  return Mp4BpFrameExample.decode(encoded);
}

export function runMp4BpFrame(): Mp4BpFrameSummary {
  return Mp4BpFrameExample.run();
}

export default Mp4BpFrameExample;
