import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { GaussianSplatLod } from "./gaussian_splat_lod.js";
import { copyFloatArray, toFloat32 } from "./graphics_support.js";

/** Immutable 2D splat attribute atlas with per-channel CDF 5/3 wavelet transforms. */
export class SplatAttributeAtlas {
  private readonly atlasWidth: number;
  private readonly atlasHeight: number;
  private readonly atlasChannels: number;
  private readonly channelPlanes: number[][];

  /** Creates an atlas from row-major channel planes using defensive copies. */
  constructor(
    width: number,
    height: number,
    channels: number,
    planes: ArrayLike<ArrayLike<number>> | null | undefined
  ) {
    if (
      typeof width !== "number" ||
      Math.floor(width) !== width ||
      width <= 0 ||
      typeof height !== "number" ||
      Math.floor(height) !== height ||
      height <= 0
    ) {
      throw new InvalidArgumentError("Atlas dimensions must be positive.");
    }
    if (
      typeof channels !== "number" ||
      Math.floor(channels) !== channels ||
      channels <= 0
    ) {
      throw new InvalidArgumentError("Atlas channel count must be positive.");
    }
    if (planes === null || planes === undefined || planes.length !== channels) {
      throw new InvalidArgumentError("Atlas plane count must match channels.");
    }
    const pixels = width * height;
    this.atlasWidth = width;
    this.atlasHeight = height;
    this.atlasChannels = channels;
    this.channelPlanes = [];
    for (let channel = 0; channel < channels; channel++) {
      const plane = planes[channel];
      if (plane === null || plane === undefined || plane.length !== pixels) {
        throw new InvalidArgumentError("Atlas plane has invalid length.");
      }
      this.channelPlanes.push(copyFloatArray(plane));
    }
  }

  /** Builds a 10-channel atlas from splat position, scale, opacity and SH attributes. */
  public static fromSplats(
    splats: GaussianSplatLod.Splat[] | null | undefined
  ): SplatAttributeAtlas {
    if (splats === null || splats === undefined) {
      throw new InvalidArgumentError("Splats must not be null.");
    }
    let width = 1;
    const count = Math.max(1, splats.length);
    while (width * width < count) width <<= 1;
    const height = Math.max(1, Math.floor((splats.length + width - 1) / width));
    const planes: number[][] = [];
    for (let channel = 0; channel < 10; channel++) {
      const plane: number[] = [];
      for (let index = 0; index < width * height; index++) plane.push(0.0);
      planes.push(plane);
    }
    for (let index = 0; index < splats.length; index++) {
      const splat = splats[index];
      if (splat === null || splat === undefined) {
        throw new InvalidArgumentError("Splat must not be null.");
      }
      const position = splat.position();
      const scale = splat.scale();
      const harmonics = splat.sphericalHarmonics();
      for (let axis = 0; axis < 3; axis++) {
        planes[axis][index] = position[axis];
        planes[3 + axis][index] = scale[axis];
      }
      planes[6][index] = splat.opacity();
      const harmonicLimit = Math.min(3, harmonics.length);
      for (let harmonic = 0; harmonic < harmonicLimit; harmonic++) {
        planes[7 + harmonic][index] = harmonics[harmonic];
      }
    }
    return new SplatAttributeAtlas(width, height, 10, planes);
  }

  /** Returns the atlas width. */
  public width(): number {
    return this.atlasWidth;
  }

  /** Returns the atlas height. */
  public height(): number {
    return this.atlasHeight;
  }

  /** Returns the channel count. */
  public channels(): number {
    return this.atlasChannels;
  }

  /** Returns a copy of one channel plane. */
  public plane(channel: number): number[] {
    if (
      typeof channel !== "number" ||
      Math.floor(channel) !== channel ||
      channel < 0 ||
      channel >= this.atlasChannels
    ) {
      throw new IndexOutOfBoundsError("Atlas channel out of range: " + channel);
    }
    return this.channelPlanes[channel].slice();
  }

  /** Applies the CDF 5/3 lifting forward transform to every even-length plane. */
  public waveletForward(): SplatAttributeAtlas {
    return this.transform(true);
  }

  /** Applies the inverse CDF 5/3 lifting transform to every even-length plane. */
  public waveletInverse(): SplatAttributeAtlas {
    return this.transform(false);
  }

  private static lift53Forward(input: number[]): number[] {
    const half = input.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(input[2 * index]);
      odd.push(input[2 * index + 1]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] -= 0.5 * (even[index] + even[(index + 1) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] += 0.25 * (odd[(index - 1 + half) % half] + odd[index]);
    }
    const result: number[] = [];
    for (let index = 0; index < half; index++) result.push(even[index]);
    for (let index = 0; index < half; index++) result.push(odd[index]);
    return result;
  }

  private static lift53Inverse(transformed: number[]): number[] {
    const half = transformed.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(transformed[index]);
      odd.push(transformed[half + index]);
    }
    for (let index = 0; index < half; index++) {
      even[index] -= 0.25 * (odd[(index - 1 + half) % half] + odd[index]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] += 0.5 * (even[index] + even[(index + 1) % half]);
    }
    const result: number[] = [];
    for (let index = 0; index < half; index++) {
      result.push(even[index]);
      result.push(odd[index]);
    }
    return result;
  }

  private transform(forward: boolean): SplatAttributeAtlas {
    const result: number[][] = [];
    const pixels = this.atlasWidth * this.atlasHeight;
    for (let channel = 0; channel < this.atlasChannels; channel++) {
      const plane = this.channelPlanes[channel];
      if ((plane.length & 1) !== 0) {
        result.push(plane.slice());
        continue;
      }
      const input: number[] = [];
      for (let index = 0; index < plane.length; index++) input.push(plane[index]);
      const transformed = forward
        ? SplatAttributeAtlas.lift53Forward(input)
        : SplatAttributeAtlas.lift53Inverse(input);
      const output: number[] = [];
      for (let index = 0; index < pixels; index++) {
        output.push(toFloat32(transformed[index]));
      }
      result.push(output);
    }
    return new SplatAttributeAtlas(
      this.atlasWidth,
      this.atlasHeight,
      this.atlasChannels,
      result
    );
  }
}

export default SplatAttributeAtlas;
