import { InvalidArgumentError } from "../errors.js";
import { javaRound } from "../util/numeric.js";
import { Morton3D } from "./morton3d.js";
import { copyFloatArray, toFloat32 } from "./graphics_support.js";

/** 3D Gaussian splat LOD clustering with Morton ordering and position residuals. */
export class GaussianSplatLod {
  private static readonly SPATIAL_COMPONENTS = 3;

  private constructor() {}

  private static quantize(
    value: number,
    minimum: number,
    maximum: number,
    maximumCoordinate: number
  ): number {
    const span = toFloat32(maximum - minimum);
    if (span === 0.0) return 0;
    const numerator = toFloat32(value - minimum);
    const normalized = toFloat32(numerator / span);
    const scaled = toFloat32(normalized * maximumCoordinate);
    const rounded = javaRound(scaled);
    if (rounded < 0) return 0;
    if (rounded > maximumCoordinate) return maximumCoordinate;
    return rounded;
  }

  /** Sorts splats by Morton code over their quantized position bounds. */
  public static sortByMorton(
    splats: GaussianSplatLod.Splat[] | null | undefined
  ): GaussianSplatLod.Splat[] {
    if (splats === null || splats === undefined) {
      throw new InvalidArgumentError("Splats must not be null.");
    }
    if (splats.length === 0) return [];
    for (let index = 0; index < splats.length; index++) {
      if (splats[index] === null || splats[index] === undefined) {
        throw new InvalidArgumentError("Splat must not be null.");
      }
    }
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < splats.length; index++) {
      const position = splats[index].position();
      for (let axis = 0; axis < GaussianSplatLod.SPATIAL_COMPONENTS; axis++) {
        minimum[axis] = Math.min(minimum[axis], position[axis]);
        maximum[axis] = Math.max(maximum[axis], position[axis]);
      }
    }
    const x: number[] = [];
    const y: number[] = [];
    const z: number[] = [];
    const maximumCoordinate = (1 << Morton3D.BITS_PER_COORDINATE) - 1;
    for (let index = 0; index < splats.length; index++) {
      const position = splats[index].position();
      x.push(GaussianSplatLod.quantize(position[0], minimum[0], maximum[0], maximumCoordinate));
      y.push(GaussianSplatLod.quantize(position[1], minimum[1], maximum[1], maximumCoordinate));
      z.push(GaussianSplatLod.quantize(position[2], minimum[2], maximum[2], maximumCoordinate));
    }
    const order = Morton3D.sortOrder(x, y, z);
    const sorted: GaussianSplatLod.Splat[] = [];
    for (let index = 0; index < order.length; index++) {
      sorted.push(splats[order[index]]);
    }
    return sorted;
  }

  /** Builds LOD clusters of at most clusterSize Morton-sorted splats. */
  public static buildClusters(
    splats: GaussianSplatLod.Splat[] | null | undefined,
    clusterSize: number
  ): GaussianSplatLod.Cluster[] {
    if (splats === null || splats === undefined) {
      throw new InvalidArgumentError("Splats must not be null.");
    }
    if (
      typeof clusterSize !== "number" ||
      Math.floor(clusterSize) !== clusterSize ||
      clusterSize <= 0
    ) {
      throw new InvalidArgumentError("Cluster size must be positive: " + clusterSize);
    }
    if (splats.length === 0) return [];
    const sorted = GaussianSplatLod.sortByMorton(splats);
    const clusters: GaussianSplatLod.Cluster[] = [];
    for (let start = 0; start < sorted.length; start += clusterSize) {
      const end = Math.min(sorted.length, start + clusterSize);
      clusters.push(GaussianSplatLod.buildCluster(sorted, start, end));
    }
    return clusters;
  }

  private static buildCluster(
    sorted: GaussianSplatLod.Splat[],
    start: number,
    end: number
  ): GaussianSplatLod.Cluster {
    const count = end - start;
    const position = [0.0, 0.0, 0.0];
    const scale = [0.0, 0.0, 0.0];
    let opacity = 0.0;
    const harmonicCount = sorted[start].sphericalHarmonics().length;
    const harmonics: number[] = [];
    for (let harmonic = 0; harmonic < harmonicCount; harmonic++) harmonics.push(0.0);
    for (let index = start; index < end; index++) {
      const splat = sorted[index];
      const splatHarmonics = splat.sphericalHarmonics();
      if (splatHarmonics.length !== harmonicCount) {
        throw new InvalidArgumentError("Splat spherical-harmonic lengths must match.");
      }
      const splatPosition = splat.position();
      const splatScale = splat.scale();
      for (let axis = 0; axis < GaussianSplatLod.SPATIAL_COMPONENTS; axis++) {
        position[axis] += splatPosition[axis];
        scale[axis] += splatScale[axis];
      }
      opacity += splat.opacity();
      for (let harmonic = 0; harmonic < harmonicCount; harmonic++) {
        harmonics[harmonic] += splatHarmonics[harmonic];
      }
    }
    const parentPosition = [0.0, 0.0, 0.0];
    const parentScale = [0.0, 0.0, 0.0];
    const parentHarmonics: number[] = [];
    for (let axis = 0; axis < GaussianSplatLod.SPATIAL_COMPONENTS; axis++) {
      parentPosition[axis] = toFloat32(position[axis] / count);
      parentScale[axis] = toFloat32(scale[axis] / count);
    }
    for (let harmonic = 0; harmonic < harmonicCount; harmonic++) {
      parentHarmonics.push(toFloat32(harmonics[harmonic] / count));
    }
    const parent = new GaussianSplatLod.Splat(
      parentPosition,
      parentScale,
      sorted[start].packedRotation(),
      toFloat32(opacity / count),
      parentHarmonics
    );
    const children: GaussianSplatLod.Splat[] = [];
    for (let index = start; index < end; index++) children.push(sorted[index]);
    const residuals: number[][] = [];
    for (let index = 0; index < count; index++) {
      const childPosition = sorted[start + index].position();
      const residual = [0.0, 0.0, 0.0];
      for (let axis = 0; axis < GaussianSplatLod.SPATIAL_COMPONENTS; axis++) {
        residual[axis] = toFloat32(childPosition[axis] - parentPosition[axis]);
      }
      residuals.push(residual);
    }
    return new GaussianSplatLod.Cluster(parent, children, residuals);
  }
}

/** Nested immutable splat and cluster types matching Java's GaussianSplatLod.Splat and Cluster. */
export namespace GaussianSplatLod {
  /** Immutable Gaussian splat subset used for LOD clustering. */
  export class Splat {
    private readonly positionValues: number[];
    private readonly scaleValues: number[];
    private readonly packedRotationValue: number;
    private readonly opacityValue: number;
    private readonly sphericalHarmonicsValues: number[];

    /** Creates an immutable splat from defensive copies of its attributes. */
    constructor(
      position: ArrayLike<number> | null | undefined,
      scale: ArrayLike<number> | null | undefined,
      packedRotation: number,
      opacity: number,
      sphericalHarmonics: ArrayLike<number> | null | undefined
    ) {
      if (
        position === null ||
        position === undefined ||
        position.length !== 3
      ) {
        throw new InvalidArgumentError("Position must contain 3 components.");
      }
      if (scale === null || scale === undefined || scale.length !== 3) {
        throw new InvalidArgumentError("Scale must contain 3 components.");
      }
      if (sphericalHarmonics === null || sphericalHarmonics === undefined) {
        throw new InvalidArgumentError("Spherical harmonics must not be null.");
      }
      this.positionValues = copyFloatArray(position);
      this.scaleValues = copyFloatArray(scale);
      this.packedRotationValue = packedRotation | 0;
      this.opacityValue = toFloat32(opacity);
      this.sphericalHarmonicsValues = copyFloatArray(sphericalHarmonics);
    }

    /** Returns a copy of the splat position. */
    public position(): number[] {
      return this.positionValues.slice();
    }

    /** Returns a copy of the splat scale. */
    public scale(): number[] {
      return this.scaleValues.slice();
    }

    /** Returns the packed rotation bits. */
    public packedRotation(): number {
      return this.packedRotationValue;
    }

    /** Returns the splat opacity. */
    public opacity(): number {
      return this.opacityValue;
    }

    /** Returns a copy of the spherical-harmonic coefficients. */
    public sphericalHarmonics(): number[] {
      return this.sphericalHarmonicsValues.slice();
    }
  }

  /** Immutable cluster with parent proxy and exact child position residuals. */
  export class Cluster {
    private readonly parentSplat: Splat;
    private readonly childSplats: Splat[];
    private readonly residuals: number[][];

    /** Creates a cluster from a parent proxy, children and position residuals. */
    constructor(parent: Splat, children: Splat[], positionResiduals: number[][]) {
      this.parentSplat = parent;
      this.childSplats = children.slice();
      this.residuals = [];
      for (let index = 0; index < positionResiduals.length; index++) {
        this.residuals.push(positionResiduals[index].slice());
      }
    }

    /** Returns the cluster parent proxy. */
    public parent(): Splat {
      return this.parentSplat;
    }

    /** Returns the number of child splats. */
    public childCount(): number {
      return this.childSplats.length;
    }

    /** Returns a copy of the child splat array. */
    public children(): Splat[] {
      return this.childSplats.slice();
    }

    /** Returns a copy of the child position residual rows. */
    public positionResiduals(): number[][] {
      const copy: number[][] = [];
      for (let index = 0; index < this.residuals.length; index++) {
        copy.push(this.residuals[index].slice());
      }
      return copy;
    }

    /** Reconstructs exact child positions as parent position plus residual. */
    public reconstructChildPositions(): number[][] {
      const parentPosition = this.parentSplat.position();
      const positions: number[][] = [];
      for (let index = 0; index < this.residuals.length; index++) {
        const row = [0.0, 0.0, 0.0];
        for (let axis = 0; axis < 3; axis++) {
          row[axis] = toFloat32(parentPosition[axis] + this.residuals[index][axis]);
        }
        positions.push(row);
      }
      return positions;
    }
  }
}

export default GaussianSplatLod;
