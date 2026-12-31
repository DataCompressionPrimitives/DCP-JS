import {
  AdaptiveHuffmanCodec,
  AcbCodec,
  AnsCodec,
  BpeCodec,
  BrotliCodec,
  CanonicalHuffmanCodec,
  CtwCodec,
  HuffmanCodec,
  InterleavedAnsCodec,
  LzCodec,
  LzwCodec,
  PpmCodec,
  RangeCodec,
  SnappyCodec,
  TunstallCodec,
  ZstandardCodec,
  utf8Encode
} from "dcp-js";
import type { BitStreamCodec } from "dcp-js";
import { ExampleStreams } from "./example_streams.js";
import { ByteData, bytesEqual, toBytes } from "./support.js";

export type ShowcaseCodec = BitStreamCodec<number | null>;

export interface ShowcaseRow {
  name: string;
  inputBytes: number;
  encodedBytes: number;
  roundTrip: boolean;
}

const SHOWCASE_SENTENCE = "Data compression primitives: streaming codecs, symbols and math. ";

/** Runs several core codecs over the same realistic payload to compare usability and ratios. */
export class CodecShowcaseExample {
  private constructor() {}

  /** Returns the repeated text payload shared by every showcase codec. */
  public static samplePayload(): Uint8Array {
    let text = "";
    for (let repeat = 0; repeat < 120; repeat++) {
      text += SHOWCASE_SENTENCE;
    }
    return utf8Encode(text);
  }

  /** Returns fresh instances of the core byte codecs. */
  public static codecs(): ShowcaseCodec[] {
    return [
      new HuffmanCodec(),
      new CanonicalHuffmanCodec(),
      new RangeCodec(),
      new LzCodec(),
      new LzwCodec(),
      new BrotliCodec(),
      new SnappyCodec(),
      new ZstandardCodec()
    ];
  }

  /** Returns fresh instances of the extended statistical codecs. */
  public static extendedCodecs(): ShowcaseCodec[] {
    return [
      new TunstallCodec(),
      new PpmCodec(),
      new AcbCodec(),
      new CtwCodec(),
      new BpeCodec(),
      new AnsCodec(),
      new AdaptiveHuffmanCodec(),
      new InterleavedAnsCodec()
    ];
  }

  /** Returns the Java-style simple class name of a codec. */
  public static codecName(codec: unknown): string {
    if (codec !== null && codec !== undefined) {
      const constructor = (codec as { constructor?: { name?: string } }).constructor;
      if (constructor !== undefined && typeof constructor.name === "string" && constructor.name.length > 0) {
        return constructor.name;
      }
    }
    return "UnknownCodec";
  }

  /** Encodes and decodes the showcase payload with every core codec. */
  public static run(): ShowcaseRow[] {
    const input = CodecShowcaseExample.samplePayload();
    const codecs = CodecShowcaseExample.codecs();
    const rows: ShowcaseRow[] = [];
    for (let index = 0; index < codecs.length; index++) {
      const codec = codecs[index];
      const encoded = ExampleStreams.encode(codec, input);
      const decoded = ExampleStreams.decode(codec, encoded, input.length);
      rows.push({
        name: CodecShowcaseExample.codecName(codec),
        inputBytes: input.length,
        encodedBytes: encoded.length,
        roundTrip: bytesEqual(decoded, input)
      });
    }
    return rows;
  }

  /** Runs encode/decode round trips for the core and extended codec groups. */
  public static verifyRoundTrips(): boolean {
    const payload = CodecShowcaseExample.samplePayload();
    const core = CodecShowcaseExample.codecs();
    for (let index = 0; index < core.length; index++) {
      const encoded = ExampleStreams.encode(core[index], payload);
      const decoded = ExampleStreams.decode(core[index], encoded, payload.length);
      if (!bytesEqual(decoded, payload)) {
        return false;
      }
    }
    const extendedPayload = utf8Encode(
      "Extended codecs: Tunstall, PPM, ACB, CTW, BPE, ANS, adaptive Huffman and " +
        "interleaved ANS compress symbolic and textual streams. "
    );
    const extended = CodecShowcaseExample.extendedCodecs();
    for (let index = 0; index < extended.length; index++) {
      const encoded = ExampleStreams.encode(extended[index], extendedPayload);
      const decoded = ExampleStreams.decode(extended[index], encoded, extendedPayload.length);
      if (!bytesEqual(decoded, extendedPayload)) {
        return false;
      }
    }
    return true;
  }

  /** Encodes and decodes a caller-supplied payload with one codec. */
  public static roundTrip(codec: ShowcaseCodec, payload: ByteData): boolean {
    const input = toBytes(payload, "Payload");
    const encoded = ExampleStreams.encode(codec, input);
    const decoded = ExampleStreams.decode(codec, encoded, input.length);
    return bytesEqual(decoded, input);
  }

  /** Prints a short summary of every core codec on the synthetic payload. */
  public static main(_args?: string[]): void {
    const rows = CodecShowcaseExample.run();
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      console.log(
        row.name + " " + row.inputBytes + " -> " + row.encodedBytes +
          " bytes, roundtrip=" + row.roundTrip
      );
    }
  }
}

export function showcaseSamplePayload(): Uint8Array {
  return CodecShowcaseExample.samplePayload();
}

export function showcaseCodecs(): ShowcaseCodec[] {
  return CodecShowcaseExample.codecs();
}

export function showcaseExtendedCodecs(): ShowcaseCodec[] {
  return CodecShowcaseExample.extendedCodecs();
}

export function runCodecShowcase(): ShowcaseRow[] {
  return CodecShowcaseExample.run();
}

export default CodecShowcaseExample;
