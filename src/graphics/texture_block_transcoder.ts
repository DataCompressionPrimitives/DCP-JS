import { InvalidArgumentError } from "../errors.js";
import { isIntegerNumber } from "./graphics_support.js";

/** Target texture block family for intermediate transcoding. */
export class TextureBlockFormat {
  /** BC7-style format tag 1. */
  public static readonly BC7 = new TextureBlockFormat("BC7", 1);
  /** ASTC-style format tag 2. */
  public static readonly ASTC = new TextureBlockFormat("ASTC", 2);
  /** ETC2-style format tag 3. */
  public static readonly ETC2 = new TextureBlockFormat("ETC2", 3);

  /** Format name. */
  public readonly name: string;
  /** One-byte format tag. */
  public readonly tag: number;

  private constructor(name: string, tag: number) {
    this.name = name;
    this.tag = tag;
  }

  /** Returns all known format constants. */
  public static values(): TextureBlockFormat[] {
    return [
      TextureBlockFormat.BC7,
      TextureBlockFormat.ASTC,
      TextureBlockFormat.ETC2
    ];
  }

  /** Looks up a format by name. */
  public static valueOf(name: string): TextureBlockFormat {
    if (name === "BC7") return TextureBlockFormat.BC7;
    if (name === "ASTC") return TextureBlockFormat.ASTC;
    if (name === "ETC2") return TextureBlockFormat.ETC2;
    throw new InvalidArgumentError("Unknown texture block format: " + name);
  }

  /** Returns the format name. */
  public toString(): string {
    return this.name;
  }
}

/** Constant names accepted by TextureBlockTranscoder.transcode. */
export type TextureBlockFormatName = "BC7" | "ASTC" | "ETC2";

/** Intermediate block-texture representation with transcoding headers. */
export class TextureBlockTranscoder {
  /** Named format constants mirroring Java's TextureBlockTranscoder.Format enum. */
  public static readonly Format = TextureBlockFormat;

  private readonly firstEndpoint: number;
  private readonly secondEndpoint: number;
  private readonly selectorValues: number[];

  /** Creates a block with two RGB565 endpoints and sixteen 2-bit selectors. */
  constructor(
    endpoint0: number,
    endpoint1: number,
    selectors: ArrayLike<number> | null | undefined
  ) {
    if (
      !isIntegerNumber(endpoint0) ||
      endpoint0 < 0 ||
      endpoint0 > 0xffff ||
      !isIntegerNumber(endpoint1) ||
      endpoint1 < 0 ||
      endpoint1 > 0xffff
    ) {
      throw new InvalidArgumentError("RGB565 endpoints must fit in 16 bits.");
    }
    if (selectors === null || selectors === undefined || selectors.length !== 16) {
      throw new InvalidArgumentError("Texture block requires 16 selectors.");
    }
    const values: number[] = [];
    for (let index = 0; index < 16; index++) {
      const selector = selectors[index];
      if (!isIntegerNumber(selector) || selector < 0 || selector > 3) {
        throw new InvalidArgumentError("Selectors must be in range 0-3.");
      }
      values.push(selector);
    }
    this.firstEndpoint = endpoint0;
    this.secondEndpoint = endpoint1;
    this.selectorValues = values;
  }

  /** Returns the first RGB565 endpoint. */
  public endpoint0(): number {
    return this.firstEndpoint;
  }

  /** Returns the second RGB565 endpoint. */
  public endpoint1(): number {
    return this.secondEndpoint;
  }

  /** Returns a copy of the sixteen selectors. */
  public selectors(): number[] {
    return this.selectorValues.slice();
  }

  /** Serializes the block to a 9-byte transcoded payload for the target format. */
  public transcode(
    format: TextureBlockFormat | TextureBlockFormatName | number | null | undefined
  ): Uint8Array {
    if (format === null || format === undefined) {
      throw new InvalidArgumentError("Format must not be null.");
    }
    let tag = 0;
    if (format instanceof TextureBlockFormat) {
      tag = format.tag;
    } else if (typeof format === "string") {
      if (format === "BC7") tag = 1;
      else if (format === "ASTC") tag = 2;
      else if (format === "ETC2") tag = 3;
      else throw new InvalidArgumentError("Unknown texture block format tag: " + format);
    } else if (typeof format === "number") {
      if (!isIntegerNumber(format) || format < 1 || format > 3) {
        throw new InvalidArgumentError("Unknown texture block format tag: " + format);
      }
      tag = format;
    } else {
      throw new InvalidArgumentError("Format must not be null.");
    }
    const payload = new Uint8Array(9);
    payload[0] = tag & 0xff;
    payload[1] = (this.firstEndpoint >>> 8) & 0xff;
    payload[2] = this.firstEndpoint & 0xff;
    payload[3] = (this.secondEndpoint >>> 8) & 0xff;
    payload[4] = this.secondEndpoint & 0xff;
    let packed = 0;
    for (let index = 0; index < 16; index++) {
      packed |= this.selectorValues[index] << (index * 2);
    }
    payload[5] = (packed >>> 24) & 0xff;
    payload[6] = (packed >>> 16) & 0xff;
    payload[7] = (packed >>> 8) & 0xff;
    payload[8] = packed & 0xff;
    return payload;
  }

  /** Parses a 9-byte transcoded payload back into a block. */
  public static fromTranscoded(
    payload: ArrayLike<number> | null | undefined
  ): TextureBlockTranscoder {
    if (payload === null || payload === undefined || payload.length !== 9) {
      throw new InvalidArgumentError("Transcoded texture block must contain 9 bytes.");
    }
    const tag = payload[0] & 0xff;
    if (tag < 1 || tag > 3) {
      throw new InvalidArgumentError("Unknown texture block format tag: " + tag);
    }
    const e0 = ((payload[1] & 0xff) << 8) | (payload[2] & 0xff);
    const e1 = ((payload[3] & 0xff) << 8) | (payload[4] & 0xff);
    const packed =
      ((((payload[5] & 0xff) << 24) |
        ((payload[6] & 0xff) << 16) |
        ((payload[7] & 0xff) << 8) |
        (payload[8] & 0xff)) >>>
        0);
    const selectors: number[] = [];
    for (let index = 0; index < 16; index++) {
      selectors.push((packed >>> (index * 2)) & 3);
    }
    return new TextureBlockTranscoder(e0, e1, selectors);
  }
}

export default TextureBlockTranscoder;
