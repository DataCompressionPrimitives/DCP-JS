import {
  DcbCodec,
  DczCodec,
  SharedDictionaryHint,
  bytesEqual
} from "dcp-js";

const FRAME_SIZE = 4096;
const FRAME_COUNT = 4;
const UPDATE_WIDTH = 24;

/** Summary of shared-dictionary telemetry frame compression. */
export interface SharedDictionaryTelemetryResult {
  dictionaryBytes: number;
  frameCount: number;
  rawFrameBytes: number;
  encodedFrameBytes: number;
  fullFrameEncodedBytes: number;
  wireBytes: number;
  roundTrip: boolean;
}

function signedByte(value: number): number {
  return value >= 128 ? value - 256 : value;
}

/** Incremental telemetry frames under RFC 9842 shared-dictionary framing. */
export class SharedDictionaryTelemetryExample {
  private constructor() {}

  /** Runs the shared-dictionary telemetry demo. */
  public static run(): SharedDictionaryTelemetryResult {
    const dictionary = new Uint8Array(FRAME_SIZE);
    for (let index = 0; index < dictionary.length; index++) {
      dictionary[index] = (40 + (index % 16) * 3) & 0xff;
    }
    const frames: Uint8Array[] = [];
    const residuals: Uint8Array[] = [];
    const updateStart = FRAME_SIZE - UPDATE_WIDTH;
    for (let frame = 0; frame < FRAME_COUNT; frame++) {
      const frameBytes = new Uint8Array(FRAME_SIZE);
      const residualBytes = new Uint8Array(FRAME_SIZE);
      for (let index = 0; index < FRAME_SIZE; index++) {
        frameBytes[index] = dictionary[index];
      }
      const start = (frame * 53) % (updateStart + 1);
      for (let offset = 0; offset < UPDATE_WIDTH; offset++) {
        const index = start + offset;
        const delta = ((index * 3 + frame) % 7) - 3;
        frameBytes[index] = (dictionary[index] + delta) & 0xff;
        residualBytes[index] = delta & 0xff;
      }
      frames.push(frameBytes);
      residuals.push(residualBytes);
    }
    const hint = new SharedDictionaryHint(dictionary, FRAME_SIZE);
    let encodedFrameBytes = 0;
    let fullFrameEncodedBytes = 0;
    let roundTrip = true;
    for (let frame = 0; frame < FRAME_COUNT; frame++) {
      const codec: DczCodec | DcbCodec = (frame & 1) === 0 ? new DczCodec() : new DcbCodec();
      const encoded = codec.encode(residuals[frame], hint);
      encodedFrameBytes += encoded.length;
      const fullEncoded = codec.encode(frames[frame], hint);
      fullFrameEncodedBytes += fullEncoded.length;
      const decodedResidual = codec.decode(encoded, hint);
      const reconstructed = new Uint8Array(FRAME_SIZE);
      for (let index = 0; index < FRAME_SIZE; index++) {
        reconstructed[index] =
          (dictionary[index] + signedByte(decodedResidual[index])) & 0xff;
      }
      roundTrip = roundTrip && bytesEqual(frames[frame], reconstructed);
    }
    const rawFrameBytes = FRAME_COUNT * FRAME_SIZE;
    return {
      dictionaryBytes: dictionary.length,
      frameCount: FRAME_COUNT,
      rawFrameBytes: rawFrameBytes,
      encodedFrameBytes: encodedFrameBytes,
      fullFrameEncodedBytes: fullFrameEncodedBytes,
      wireBytes: dictionary.length + encodedFrameBytes,
      roundTrip: roundTrip
    };
  }
}

/** Convenience wrapper mirroring SharedDictionaryTelemetryExample.run. */
export function runSharedDictionaryTelemetry(): SharedDictionaryTelemetryResult {
  return SharedDictionaryTelemetryExample.run();
}

export default SharedDictionaryTelemetryExample;
