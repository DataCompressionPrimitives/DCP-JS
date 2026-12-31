import { InvalidArgumentError } from "../errors.js";
import type { BitStreamCodec } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitStreamTransform } from "./bit_stream_transform.js";

type PipeAction<H> = (
  output: BitOutputStream,
  input: BitInputStream,
  hint: H
) => void;

function pipeBitStream<H>(
  input: BitInputStream,
  hint: H,
  action: PipeAction<H>
): Uint8Array {
  const output = new ByteArrayBitOutputStream();
  action(output, input, hint);
  return output.toByteArray();
}

/** Composes zero or more BitStreamTransform stages ahead of a terminal BitStreamCodec. */
export class ChainedBitStreamCodec<H> implements BitStreamCodec<H> {
  private readonly transforms: BitStreamTransform<H>[];
  private readonly terminal: BitStreamCodec<H>;

  constructor(
    terminal: BitStreamCodec<H>,
    ...stages: Array<BitStreamTransform<H> | BitStreamTransform<H>[] | null | undefined>
  ) {
    if (terminal === null || terminal === undefined) {
      throw new InvalidArgumentError("Terminal codec must not be null.");
    }
    if (stages === null || stages === undefined) {
      throw new InvalidArgumentError("Transform stages must not be null.");
    }
    let stageList: unknown[];
    if (
      stages.length === 1 &&
      Object.prototype.toString.call(stages[0]) === "[object Array]"
    ) {
      stageList = stages[0] as unknown[];
    } else {
      stageList = stages;
    }
    const copy: BitStreamTransform<H>[] = [];
    for (let index = 0; index < stageList.length; index++) {
      const stage = stageList[index];
      if (stage === null || stage === undefined) {
        throw new InvalidArgumentError("Transform stage must not be null.");
      }
      copy.push(stage as BitStreamTransform<H>);
    }
    this.terminal = terminal;
    this.transforms = copy;
  }

  /** Returns the number of transform stages. */
  public stageCount(): number {
    return this.transforms.length;
  }

  /** Applies transforms in order and encodes with the terminal codec. */
  public encodeTo(
    output: BitOutputStream,
    input: BitInputStream,
    hint: H
  ): void {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    if (this.transforms.length === 0) {
      this.terminal.encodeTo(output, input, hint);
      return;
    }
    let current: BitInputStream = input;
    for (let index = 0; index < this.transforms.length; index++) {
      const stage = this.transforms[index];
      const bytes = pipeBitStream(
        current,
        hint,
        function (
          stageOutput: BitOutputStream,
          stageInput: BitInputStream,
          stageHint: H
        ): void {
          stage.forward(stageOutput, stageInput, stageHint);
        }
      );
      current = new ByteArrayBitInputStream(bytes);
    }
    this.terminal.encodeTo(output, current, hint);
  }

  /** Decodes with the terminal codec and applies inverse transforms in reverse order. */
  public decodeFrom(
    input: BitInputStream,
    output: BitOutputStream,
    hint: H
  ): void {
    if (input === null || input === undefined || output === null || output === undefined) {
      throw new InvalidArgumentError("Input and output streams must not be null.");
    }
    if (this.transforms.length === 0) {
      this.terminal.decodeFrom(input, output, hint);
      return;
    }
    const decodedBytes = pipeBitStream(
      input,
      hint,
      (decodedOutput: BitOutputStream, encodedInput: BitInputStream, decodeHint: H): void => {
        this.terminal.decodeFrom(encodedInput, decodedOutput, decodeHint);
      }
    );
    let current = new ByteArrayBitInputStream(decodedBytes);
    for (let index = this.transforms.length - 1; index > 0; index--) {
      const stage = this.transforms[index];
      const bytes = pipeBitStream(
        current,
        hint,
        function (
          stageOutput: BitOutputStream,
          stageInput: BitInputStream,
          stageHint: H
        ): void {
          stage.inverse(stageOutput, stageInput, stageHint);
        }
      );
      current = new ByteArrayBitInputStream(bytes);
    }
    this.transforms[0].inverse(output, current, hint);
  }
}

export default ChainedBitStreamCodec;

