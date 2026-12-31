import { InvalidArgumentError } from "../errors.js";
import { copyBytes } from "./codec_support.js";
import { Sha256 } from "./sha256.js";

/** Immutable hint for RFC 9842 shared-dictionary codecs. */
export class SharedDictionaryHint {
  private readonly dictionaryBytes: Uint8Array;
  private readonly digestBytes: Uint8Array;
  private readonly contentLengthValue: number;

  constructor(dictionary: ArrayLike<number> | null | undefined, contentLength: number) {
    if (dictionary === null || dictionary === undefined) {
      throw new InvalidArgumentError("Dictionary must not be null.");
    }
    if (contentLength < 0 || Math.floor(contentLength) !== contentLength || !isFinite(contentLength)) {
      throw new InvalidArgumentError("Content length must be non-negative: " + contentLength);
    }
    if (contentLength > 9007199254740991) {
      throw new InvalidArgumentError("Content length must be a safe integer: " + contentLength);
    }
    this.dictionaryBytes = copyBytes(dictionary);
    this.digestBytes = Sha256.digest(this.dictionaryBytes);
    this.contentLengthValue = contentLength;
  }

  /** Returns a defensive copy of the raw dictionary bytes. */
  public dictionary(): Uint8Array {
    return copyBytes(this.dictionaryBytes);
  }

  /** Returns the logical content length. */
  public contentLength(): number {
    return this.contentLengthValue;
  }

  /** Returns a defensive copy of the dictionary SHA-256 digest. */
  public digest(): Uint8Array {
    return copyBytes(this.digestBytes);
  }

  /** Returns dictionary length plus content length, rejecting overflow. */
  public totalLength(): number {
    const total = this.dictionaryBytes.length + this.contentLengthValue;
    if (total > 9007199254740991) {
      throw new InvalidArgumentError("Shared-dictionary total length out of range.");
    }
    return total;
  }

  /** Returns the internal dictionary bytes without copying. */
  public dictionaryInternal(): Uint8Array {
    return this.dictionaryBytes;
  }

  /** Returns the internal digest bytes without copying. */
  public digestInternal(): Uint8Array {
    return this.digestBytes;
  }
}

export default SharedDictionaryHint;
