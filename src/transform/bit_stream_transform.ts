import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";

/** Invertible bit-stream pre-/post-filter stage. */
export interface BitStreamTransform<H> {
  /** Transforms input into output. */
  forward(output: BitOutputStream, input: BitInputStream, hint: H): void;

  /** Restores the original stream from transformed input. */
  inverse(output: BitOutputStream, input: BitInputStream, hint: H): void;
}

export default BitStreamTransform;
