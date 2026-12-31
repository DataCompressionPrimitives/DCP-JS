import {
  AprsBase91,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  DiscreteCosineTransform,
  FactorizedRvq,
  Ft8CrcFrame,
  Ft8Ldpc,
  ProgressiveHint,
  SemanticAudioRvq,
  SinusoidalVocoder,
  WaveGenerator,
  XorFountainCodec,
  XorFountainDecoder,
  bytesEqual,
  javaRound
} from "dcp-js";

/** Summary of the audio and radio showcase pipeline. */
export interface NextGenRadioAudioResult {
  rvqStages: number;
  rvqRelativeError: number;
  semanticScales: number;
  semanticRelativeError: number;
  semanticFrameRoundTrip: boolean;
  semanticLayerErrors: number[];
  semanticPrefixUnreadBytes: number;
  vocoderSinusoids: number;
  vocoderSnr: number;
  vocoderCodedSnr: number;
  aprsTelemetry: string;
  aprsDecoded: number;
  ft8Valid: boolean;
  ft8CorruptRejected: boolean;
  ldpcValid: boolean;
  ldpcCorruptRejected: boolean;
  fountainBlocks: number;
  fountainLtDecoded: boolean;
}

function arraysEqual(first: number[], second: number[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function relativeError(expected: number[], actual: number[]): number {
  let errorSquared = 0.0;
  let signalSquared = 0.0;
  for (let index = 0; index < expected.length; index++) {
    const difference = expected[index] - actual[index];
    errorSquared += difference * difference;
    signalSquared += expected[index] * expected[index];
  }
  if (signalSquared === 0.0) return 0.0;
  return Math.sqrt(errorSquared / signalSquared);
}

function snr(original: number[], reconstructed: number[]): number {
  let signal = 0.0;
  let noise = 0.0;
  for (let index = 0; index < original.length; index++) {
    signal += original[index] * original[index];
    const difference = original[index] - reconstructed[index];
    noise += difference * difference;
  }
  if (noise === 0.0) return Infinity;
  return (10.0 * Math.log(signal / noise)) / Math.LN10;
}

/** Audio/radio showcase: RVQ, sinusoidal vocoder, APRS, FT8 and fountain coding. */
export class NextGenRadioAudioExample {
  private constructor() {}

  /** Generates deterministic harmonic test audio as signed 16-bit samples. */
  public static sampleAudio(sampleRate: number, sampleCount: number): number[] {
    const fundamental = WaveGenerator.generateSine(
      sampleCount,
      220.0,
      sampleRate,
      0.55
    );
    const secondHarmonic = WaveGenerator.generateSine(
      sampleCount,
      440.0,
      sampleRate,
      0.25
    );
    const thirdHarmonic = WaveGenerator.generateSine(
      sampleCount,
      880.0,
      sampleRate,
      0.12
    );
    const samples: number[] = [];
    for (let index = 0; index < sampleCount; index++) {
      const envelope = 0.25 + 0.75 * Math.exp((-3.0 * index) / sampleRate);
      const value =
        envelope *
        (fundamental[index] + secondHarmonic[index] + thirdHarmonic[index]);
      samples.push(javaRound(value * 22000.0));
    }
    return samples;
  }

  /** Runs the audio and radio showcase. */
  public static run(): NextGenRadioAudioResult {
    const samples = NextGenRadioAudioExample.sampleAudio(8000, 576);
    const frame: number[] = [];
    for (let index = 0; index < samples.length; index++) {
      frame.push(samples[index] / 32768.0);
    }
    const spectrum = DiscreteCosineTransform.forward(frame);
    const vector = [spectrum[0], spectrum[1]];
    const normalized = FactorizedRvq.normalize(vector);
    const stage: number[][] = [];
    for (let direction = 0; direction < 8; direction++) {
      const angle = (direction * Math.PI) / 4.0;
      stage.push([Math.cos(angle), Math.sin(angle)]);
    }
    const codebooks = [stage, stage, stage, stage];
    const rvq = FactorizedRvq.quantize(normalized, codebooks);
    const reconstructed = FactorizedRvq.reconstruct(rvq.indices(), codebooks);
    const rvqRelativeError = relativeError(normalized, reconstructed);

    const coarseSemantic = [
      [1.0, 0.0],
      [0.0, 1.0]
    ];
    const semanticVector = [normalized[0] * 2.0, normalized[1] * 2.0];
    const semanticScales = [[stage], [stage]];
    const semanticFrame = SemanticAudioRvq.quantizeFrame(
      semanticVector,
      coarseSemantic,
      semanticScales
    );
    const semanticReconstructed = SemanticAudioRvq.reconstruct(
      semanticFrame,
      coarseSemantic,
      semanticScales
    );
    const semanticRelativeError = relativeError(
      semanticVector,
      semanticReconstructed
    );
    const frameOutput = new ByteArrayBitOutputStream();
    SemanticAudioRvq.writeFrame(frameOutput, semanticFrame);
    const semanticFrameBytes = frameOutput.toByteArray();
    const decodedFrame = SemanticAudioRvq.readFrame(
      new ByteArrayBitInputStream(semanticFrameBytes)
    );
    const decodedReconstruction = SemanticAudioRvq.reconstruct(
      decodedFrame,
      coarseSemantic,
      semanticScales
    );
    const semanticFrameRoundTrip = arraysEqual(
      semanticReconstructed,
      decodedReconstruction
    );
    const semanticLayerErrors: number[] = [];
    let semanticPrefixUnreadBytes = 0;
    for (let layer = 0; layer <= semanticScales.length; layer++) {
      const hint = new ProgressiveHint(2, null, layer);
      const prefixInput = new ByteArrayBitInputStream(semanticFrameBytes);
      const prefix = SemanticAudioRvq.readFrame(prefixInput, hint);
      semanticLayerErrors.push(
        relativeError(
          semanticVector,
          SemanticAudioRvq.reconstruct(
            prefix,
            coarseSemantic,
            semanticScales,
            hint
          )
        )
      );
      if (layer === 1) {
        semanticPrefixUnreadBytes = prefixInput.available();
      }
    }

    const vocoderInput = NextGenRadioAudioExample.sampleAudio(8000, 256);
    const vocoderFrame = SinusoidalVocoder.analyze(vocoderInput, 8000, 3);
    const vocoderSynthesized = SinusoidalVocoder.synthesize(vocoderFrame);
    const vocoderSnr = snr(vocoderInput, vocoderSynthesized);
    const vocoderOutput = new ByteArrayBitOutputStream();
    SinusoidalVocoder.encodeTo(vocoderOutput, vocoderFrame);
    const decodedVocoder = SinusoidalVocoder.decodeFrom(
      new ByteArrayBitInputStream(vocoderOutput.toByteArray())
    );
    const codedSynthesized = SinusoidalVocoder.synthesize(decodedVocoder);
    const vocoderCodedSnr = snr(vocoderInput, codedSynthesized);

    const telemetry = AprsBase91.encode(39123456, 4);
    const aprsDecoded = AprsBase91.decode(telemetry);

    const payload: boolean[] = [];
    const message = "CQ K1ABC";
    for (let bit = 0; bit < Ft8CrcFrame.PAYLOAD_BITS; bit++) {
      const byteIndex = Math.floor(bit / 8) % message.length;
      payload.push(
        ((message.charCodeAt(byteIndex) >>> (7 - (bit % 8))) & 1) !== 0
      );
    }
    const framed = Ft8CrcFrame.appendCrc(payload);
    const valid = Ft8CrcFrame.verify(framed);
    const codeword = Ft8Ldpc.encode(framed);
    const ldpcValid = Ft8Ldpc.verify(codeword);
    const corruptedCodeword = codeword.slice(0);
    corruptedCodeword[173] = !corruptedCodeword[173];
    const ldpcCorruptRejected = !Ft8Ldpc.verify(corruptedCodeword);
    framed[0] = !framed[0];
    const corruptRejected = !Ft8CrcFrame.verify(framed);

    const fountainData = new Uint8Array(600);
    for (let index = 0; index < fountainData.length; index++) {
      fountainData[index] = (index * 31 + 7) & 0xff;
    }
    const blockSize = 64;
    const blockCount = Math.floor(
      (fountainData.length + blockSize - 1) / blockSize
    );
    const symbols = XorFountainCodec.encode(
      fountainData,
      blockSize,
      blockCount * 5,
      12345
    );
    const fountainDecoder = new XorFountainDecoder(blockCount, blockSize);
    for (let index = blockCount; index < symbols.length; index++) {
      fountainDecoder.addSymbol(symbols[index]);
    }
    const fountainLtDecoded =
      fountainDecoder.isComplete() &&
      bytesEqual(fountainData, fountainDecoder.decode(fountainData.length));

    return {
      rvqStages: codebooks.length,
      rvqRelativeError: rvqRelativeError,
      semanticScales: semanticScales.length,
      semanticRelativeError: semanticRelativeError,
      semanticFrameRoundTrip: semanticFrameRoundTrip,
      semanticLayerErrors: semanticLayerErrors,
      semanticPrefixUnreadBytes: semanticPrefixUnreadBytes,
      vocoderSinusoids: vocoderFrame.sinusoids().length,
      vocoderSnr: vocoderSnr,
      vocoderCodedSnr: vocoderCodedSnr,
      aprsTelemetry: telemetry,
      aprsDecoded: aprsDecoded,
      ft8Valid: valid,
      ft8CorruptRejected: corruptRejected,
      ldpcValid: ldpcValid,
      ldpcCorruptRejected: ldpcCorruptRejected,
      fountainBlocks: blockCount,
      fountainLtDecoded: fountainLtDecoded
    };
  }
}

/** Convenience wrapper mirroring NextGenRadioAudioExample.run. */
export function runNextGenRadioAudio(): NextGenRadioAudioResult {
  return NextGenRadioAudioExample.run();
}

export default NextGenRadioAudioExample;
