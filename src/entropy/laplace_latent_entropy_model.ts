import { InvalidArgumentError } from "../errors.js";
import { LatentEntropyModel } from "./latent_entropy_model.js";
import { LatentHyperprior } from "./latent_hyperprior.js";

/** Laplace-style latent entropy model whose scale comes from hyperprior side information. */
export class LaplaceLatentEntropyModel implements LatentEntropyModel {
  private readonly symbolCount: number;
  private readonly scaleValue: number;

  /**
   * Creates a Laplace model from a numeric scale or hyperprior.
   * @param alphabetSize number of symbols in the alphabet
   * @param scaleOrHyperprior positive finite scale or LatentHyperprior instance
   */
  constructor(alphabetSize: number, scaleOrHyperprior: number | LatentHyperprior | null) {
    if (typeof alphabetSize !== "number" || !isFinite(alphabetSize)
        || Math.floor(alphabetSize) !== alphabetSize || alphabetSize < 1) {
      throw new InvalidArgumentError("Alphabet size must be positive.");
    }
    let scale: number;
    if (scaleOrHyperprior instanceof LatentHyperprior) {
      scale = scaleOrHyperprior.scale();
    } else if (scaleOrHyperprior !== null && scaleOrHyperprior !== undefined
        && typeof scaleOrHyperprior === "object"
        && typeof (scaleOrHyperprior as { scale?: unknown }).scale === "function") {
      scale = (scaleOrHyperprior as LatentHyperprior).scale();
    } else {
      scale = scaleOrHyperprior as number;
    }
    if (typeof scale !== "number" || !(scale > 0) || !isFinite(scale) || isNaN(scale)) {
      throw new InvalidArgumentError("Scale must be positive and finite.");
    }
    this.symbolCount = alphabetSize;
    this.scaleValue = scale;
  }

  /** Returns the alphabet size. */
  alphabetSize(): number {
    return this.symbolCount;
  }

  /** Returns exp(-symbol / scale), or zero for out-of-alphabet symbols. */
  probability(symbol: number): number {
    if (symbol < 0 || symbol >= this.symbolCount) return 0.0;
    return Math.exp(-symbol / this.scaleValue);
  }
}

export default LaplaceLatentEntropyModel;
