import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { Decimal } from "../primitives/decimal.js";

/** Lightweight hyperprior side information: the scale of a Laplace latent residual model. */
export class LatentHyperprior implements BitStreamSerializable<LatentHyperprior> {
  private readonly scaleValue: number;

  /** Creates a hyperprior with a positive finite scale. */
  constructor(scale: number) {
    if (typeof scale !== "number" || !(scale > 0) || !isFinite(scale) || isNaN(scale)) {
      throw new InvalidArgumentError("Hyperprior scale must be positive and finite.");
    }
    this.scaleValue = scale;
  }

  /** Returns the positive finite scale. */
  scale(): number {
    return this.scaleValue;
  }

  /** Reads a hyperprior scale from a bit stream as a 64-bit Decimal. */
  readFrom(bitInputStream: BitInputStream): LatentHyperprior {
    return new LatentHyperprior(new Decimal().readFrom(bitInputStream).doubleValue());
  }

  /** Writes the hyperprior scale to a bit stream as a 64-bit Decimal. */
  writeTo(bitOutputStream: BitOutputStream): void {
    new Decimal(this.scaleValue).writeTo(bitOutputStream);
  }
}

export default LatentHyperprior;
