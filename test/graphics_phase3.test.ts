// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { Morton3D } from "../dist/esm/graphics/morton3d.js";
import { SmallestThreeQuaternion } from "../dist/esm/graphics/smallest_three_quaternion.js";
import { SmallestThreeQuaternionTransform } from "../dist/esm/graphics/smallest_three_quaternion_transform.js";
import { OctahedralNormal } from "../dist/esm/graphics/octahedral_normal.js";
import { OctahedralNormalTransform } from "../dist/esm/graphics/octahedral_normal_transform.js";
import { QuaternionSpline } from "../dist/esm/graphics/quaternion_spline.js";
import { GaussianSplatLod } from "../dist/esm/graphics/gaussian_splat_lod.js";
import { SplatAttributeAtlas } from "../dist/esm/graphics/splat_attribute_atlas.js";
import { MeshletClusterPage } from "../dist/esm/graphics/meshlet_cluster_page.js";
import {
  TextureBlockTranscoder,
  TextureBlockFormat
} from "../dist/esm/graphics/texture_block_transcoder.js";
import { VirtualTextureMipDelta } from "../dist/esm/graphics/virtual_texture_mip_delta.js";
import { PoseSpaceDeformation } from "../dist/esm/graphics/pose_space_deformation.js";
import { BlendshapeMask } from "../dist/esm/graphics/blendshape_mask.js";
import { MotionMatchingIndex } from "../dist/esm/graphics/motion_matching_index.js";
import { SphericalHarmonicProbe } from "../dist/esm/graphics/spherical_harmonic_probe.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { floatFromRaw32, floatToRaw32 } from "../dist/esm/codec/int64.js";

function close(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    (message || "value") + ": expected " + expected + " got " + actual
  );
}

function closeArray(actual, expected, tolerance, message) {
  assert.equal(actual.length, expected.length, (message || "array") + " length");
  for (let index = 0; index < expected.length; index++) {
    close(actual[index], expected[index], tolerance, (message || "array") + "[" + index + "]");
  }
}

function hexOfFloat(value) {
  let hex = (floatToRaw32(value) >>> 0).toString(16);
  while (hex.length < 8) hex = "0" + hex;
  return hex;
}

function writeBigEndianFloat(output, value) {
  const bits = floatToRaw32(value) >>> 0;
  output.writeByte((bits >>> 24) & 0xff);
  output.writeByte((bits >>> 16) & 0xff);
  output.writeByte((bits >>> 8) & 0xff);
  output.writeByte(bits & 0xff);
}

function readBigEndianFloat(input) {
  let bits = 0;
  for (let index = 0; index < 4; index++) bits = (bits << 8) | (input.readByte() & 0xff);
  return floatFromRaw32(bits >>> 0);
}

test("Morton3D encode, decode, sort and validation", () => {
  const points = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [(1 << 21) - 1, (1 << 20) - 1, (1 << 19) - 1]
  ];
  for (const point of points) {
    const code = Morton3D.encode(point[0], point[1], point[2]);
    assert.deepEqual(Morton3D.decode(code), point);
  }
  assert.equal(Morton3D.encode(0, 0, 0), 0);
  assert.equal(Morton3D.encode(1, 1, 1), 7);
  assert.equal(Morton3D.BITS_PER_COORDINATE, 21);
  const maximumBits = Morton3D.encodeLongBits(
    (1 << 21) - 1,
    (1 << 20) - 1,
    (1 << 19) - 1
  );
  assert.equal(maximumBits.hi, 0x17ffffff);
  assert.equal(maximumBits.lo, 0xffffffff);
  const maximumCode = Morton3D.encode(
    (1 << 21) - 1,
    (1 << 20) - 1,
    (1 << 19) - 1
  );
  assert.equal(typeof maximumCode, "object");
  assert.deepEqual(Morton3D.decode({ hi: maximumBits.hi, lo: maximumBits.lo }), points[4]);

  const x = [3, 0, 1, 2];
  const y = [0, 1, 0, 1];
  const z = [0, 1, 2, 0];
  const order = Morton3D.sortOrder(x, y, z);
  assert.equal(order.length, 4);
  let previousHigh = -1;
  let previousLow = -1;
  for (const index of order) {
    const bits = Morton3D.encodeLongBits(x[index], y[index], z[index]);
    assert.ok(
      bits.hi > previousHigh || (bits.hi === previousHigh && bits.lo >= previousLow)
    );
    previousHigh = bits.hi;
    previousLow = bits.lo;
  }
  assert.deepEqual(Morton3D.sortOrder([0, 0, 0], [0, 0, 0], [0, 0, 0]), [0, 1, 2]);
  assert.deepEqual(Morton3D.sortOrder([], [], []), []);
  assert.deepEqual(
    Morton3D.decode({ hi: 0, lo: maximumBits.lo }),
    [2047, 2047, 1023]
  );

  assert.throws(() => Morton3D.encode(-1, 0, 0), /Morton coordinate/);
  assert.throws(() => Morton3D.encode(1 << 21, 0, 0), /Morton coordinate/);
  assert.throws(() => Morton3D.encode(1.5, 0, 0), /Morton coordinate/);
  assert.throws(() => Morton3D.decode(-1), /Morton code/);
  assert.throws(() => Morton3D.decode({ hi: 0x80000000, lo: 0 }), /Morton code/);
  assert.throws(() => Morton3D.sortOrder(null, [0], [0]), /Coordinate arrays/);
  assert.throws(() => Morton3D.sortOrder([0], [0, 1], [0]), /equal lengths/);
});

test("SmallestThreeQuaternion known vectors and validation", () => {
  const quaternions = [
    [0, 0, 0, 1],
    [0, 0, 0, -1],
    [0.5, 0.5, 0.5, 0.5],
    [0.1, -0.3, 0.7, -0.5],
    [-0.7071, 0.7071, 0, 0],
    [0, 0, 0.999, 0.04]
  ];
  const expectedPacked = [
    2149582851,
    2149582851,
    3665206692,
    491862330,
    2149580800,
    2267023362
  ];
  const expectedHex = [
    ["3a353400", "3a353400", "3a353400", "3f7ffff4"],
    ["3a353400", "3a353400", "3a353400", "3f7ffff4"],
    ["3f003242", "3effde76", "3effde76", "3effde76"],
    ["3dde3fa0", "bea764eb", "3f439eb6", "bf0b9cf8"],
    ["3f3504e8", "bf3504f3", "3a353400", "3a353400"],
    ["3a353400", "3a353400", "3f7fcd16", "3d2160b0"]
  ];
  for (let q = 0; q < quaternions.length; q++) {
    const quaternion = quaternions[q];
    const norm = Math.sqrt(
      quaternion[0] * quaternion[0] +
        quaternion[1] * quaternion[1] +
        quaternion[2] * quaternion[2] +
        quaternion[3] * quaternion[3]
    );
    const packed = SmallestThreeQuaternion.pack(
      quaternion[0] / norm,
      quaternion[1] / norm,
      quaternion[2] / norm,
      quaternion[3] / norm
    );
    assert.equal(packed >>> 0, expectedPacked[q]);
    const unpacked = SmallestThreeQuaternion.unpack(packed);
    const dot =
      Math.abs(
        unpacked[0] * quaternion[0] +
          unpacked[1] * quaternion[1] +
          unpacked[2] * quaternion[2] +
          unpacked[3] * quaternion[3]
      ) / norm;
    assert.ok(dot > 0.995, "quaternion dot " + dot);
    const unpackedNorm = Math.sqrt(
      unpacked[0] * unpacked[0] +
        unpacked[1] * unpacked[1] +
        unpacked[2] * unpacked[2] +
        unpacked[3] * unpacked[3]
    );
    close(unpackedNorm, 1, 0.01);
    assert.deepEqual(unpacked.map(hexOfFloat), expectedHex[q]);
  }
  assert.equal(SmallestThreeQuaternion.COMPONENT_BITS, 10);
  assert.throws(() => SmallestThreeQuaternion.pack(0, 0, 0, 0), /non-zero norm/);
  assert.throws(() => SmallestThreeQuaternion.pack(NaN, 0, 0, 1), /finite/);
  assert.throws(() => SmallestThreeQuaternion.pack(Infinity, 0, 0, 1), /finite/);
});

test("OctahedralNormal known vectors and validation", () => {
  const normals = [
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0.48, -0.64, 0.6],
    [-0.3, 0.4, -0.8660254],
    [0, 0, 0]
  ];
  const expectedPacked = [
    524800, 1048575, 525311, 524288, 1048064, 512, 329358, 947331, 524800
  ];
  const expectedZero = ["3a806038", "3a806038", "3f7ffff0"];
  for (let n = 0; n < normals.length; n++) {
    const normal = normals[n];
    const packed = OctahedralNormal.pack(normal[0], normal[1], normal[2], 10);
    assert.equal(packed, expectedPacked[n]);
    const unpacked = OctahedralNormal.unpack(packed, 10);
    if (n < 8) {
      const dot =
        unpacked[0] * normal[0] + unpacked[1] * normal[1] + unpacked[2] * normal[2];
      assert.ok(dot > 0.999, "normal dot " + dot);
    } else {
      close(unpacked[2], 1, 0.01);
      assert.deepEqual(unpacked.map(hexOfFloat), expectedZero);
    }
  }
  for (const normal of [[0, 0, 1], [0.48, -0.64, 0.6]]) {
    for (const bits of [2, 8, 15]) {
      const packed = OctahedralNormal.pack(normal[0], normal[1], normal[2], bits);
      assert.equal(packed >>> (2 * bits), 0);
      const unpacked = OctahedralNormal.unpack(packed, bits);
      const norm = Math.sqrt(
        unpacked[0] * unpacked[0] + unpacked[1] * unpacked[1] + unpacked[2] * unpacked[2]
      );
      close(norm, 1, 1e-6);
    }
  }
  assert.equal(OctahedralNormal.MINIMUM_BITS, 2);
  assert.equal(OctahedralNormal.MAXIMUM_BITS, 15);
  assert.equal(OctahedralNormal.DEFAULT_BITS, 10);
  assert.throws(() => OctahedralNormal.pack(0, 0, 1, 1), /Octahedral bits/);
  assert.throws(() => OctahedralNormal.pack(0, 0, 1, 16), /Octahedral bits/);
  assert.throws(() => OctahedralNormal.unpack(0, 16), /Octahedral bits/);
  assert.throws(() => OctahedralNormal.pack(NaN, 0, 1, 8), /finite/);
});

test("SmallestThreeQuaternionTransform stream wire and validation", () => {
  const quaternions = [
    [0, 0, 0, 1],
    [0.2, -0.4, 0.6, 0.66],
    [0.5, 0.5, 0.5, 0.5]
  ];
  const inputBytes = new Uint8Array(quaternions.length * 16);
  const inputOutput = new ByteArrayBitOutputStream();
  for (const quaternion of quaternions) {
    for (const component of quaternion) writeBigEndianFloat(inputOutput, component);
  }
  inputBytes.set(inputOutput.toByteArray());

  const transform = new SmallestThreeQuaternionTransform();
  const packedOutput = new ByteArrayBitOutputStream();
  transform.forward(
    packedOutput,
    new ByteArrayBitInputStream(inputBytes),
    quaternions.length
  );
  const packed = packedOutput.toByteArray();
  assert.equal(packed.length, quaternions.length * 4);
  for (let q = 0; q < quaternions.length; q++) {
    const offset = q * 16;
    const norm = Math.sqrt(
      quaternions[q][0] * quaternions[q][0] +
        quaternions[q][1] * quaternions[q][1] +
        quaternions[q][2] * quaternions[q][2] +
        quaternions[q][3] * quaternions[q][3]
    );
    const expected = SmallestThreeQuaternion.pack(
      quaternions[q][0] / norm,
      quaternions[q][1] / norm,
      quaternions[q][2] / norm,
      quaternions[q][3] / norm
    );
    const actual =
      ((packed[offset / 4] & 0xff) << 24) |
      ((packed[offset / 4 + 1] & 0xff) << 16) |
      ((packed[offset / 4 + 2] & 0xff) << 8) |
      (packed[offset / 4 + 3] & 0xff);
    assert.equal(actual, expected);
  }
  const restoredOutput = new ByteArrayBitOutputStream();
  transform.inverse(
    restoredOutput,
    new ByteArrayBitInputStream(packed),
    quaternions.length
  );
  const restored = restoredOutput.toByteArray();
  assert.equal(restored.length, inputBytes.length);
  for (let q = 0; q < quaternions.length; q++) {
    let dot = 0;
    for (let component = 0; component < 4; component++) {
      const offset = q * 16 + component * 4;
      const originalBits =
        ((inputBytes[offset] & 0xff) << 24) |
        ((inputBytes[offset + 1] & 0xff) << 16) |
        ((inputBytes[offset + 2] & 0xff) << 8) |
        (inputBytes[offset + 3] & 0xff);
      const restoredBits =
        ((restored[offset] & 0xff) << 24) |
        ((restored[offset + 1] & 0xff) << 16) |
        ((restored[offset + 2] & 0xff) << 8) |
        (restored[offset + 3] & 0xff);
      dot += floatFromRaw32(originalBits) * floatFromRaw32(restoredBits);
    }
    assert.ok(Math.abs(dot) > 0.995, "transform quaternion dot " + dot);
  }
  const empty = new ByteArrayBitOutputStream();
  transform.forward(empty, new ByteArrayBitInputStream(new Uint8Array(0)), 0);
  assert.equal(empty.toByteArray().length, 0);
  assert.throws(() => transform.forward(null, new ByteArrayBitInputStream(new Uint8Array(1)), 0), /streams/);
  assert.throws(() => transform.forward(new ByteArrayBitOutputStream(), null, 0), /streams/);
  assert.throws(() => transform.forward(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(new Uint8Array(1)), -1), /hint/);
  assert.throws(() => transform.forward(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(new Uint8Array(1)), null), /hint/);
});

test("OctahedralNormalTransform stream wire and validation", () => {
  const normals = [
    [0, 0, 1],
    [0.48, -0.64, 0.6],
    [-0.3, 0.4, -0.8660254]
  ];
  const normalOutput = new ByteArrayBitOutputStream();
  for (const normal of normals) {
    for (const component of normal) writeBigEndianFloat(normalOutput, component);
  }
  const normalBytes = normalOutput.toByteArray();
  const transform = new OctahedralNormalTransform();
  assert.equal(transform.bitsPerComponent(), 10);
  const packedOutput = new ByteArrayBitOutputStream();
  transform.forward(
    packedOutput,
    new ByteArrayBitInputStream(normalBytes),
    normals.length
  );
  const packed = packedOutput.toByteArray();
  assert.equal(packed.length, normals.length * 4);
  for (let n = 0; n < normals.length; n++) {
    const offset = n * 4;
    const actual =
      ((packed[offset] & 0xff) << 24) |
      ((packed[offset + 1] & 0xff) << 16) |
      ((packed[offset + 2] & 0xff) << 8) |
      (packed[offset + 3] & 0xff);
    assert.equal(actual, OctahedralNormal.pack(normals[n][0], normals[n][1], normals[n][2], 10));
  }
  const restoredOutput = new ByteArrayBitOutputStream();
  transform.inverse(
    restoredOutput,
    new ByteArrayBitInputStream(packed),
    normals.length
  );
  const restored = restoredOutput.toByteArray();
  assert.equal(restored.length, normalBytes.length);
  const restoredInput = new ByteArrayBitInputStream(restored);
  const originalInput = new ByteArrayBitInputStream(normalBytes);
  for (let n = 0; n < normals.length; n++) {
    let dot = 0;
    for (let component = 0; component < 3; component++) {
      dot +=
        readBigEndianFloat(originalInput) * readBigEndianFloat(restoredInput);
    }
    assert.ok(dot > 0.995, "transform normal dot " + dot);
  }
  const custom = new OctahedralNormalTransform(8);
  assert.equal(custom.bitsPerComponent(), 8);
  assert.throws(() => new OctahedralNormalTransform(1), /Octahedral bits/);
  assert.throws(() => new OctahedralNormalTransform(16), /Octahedral bits/);
  assert.throws(
    () => transform.inverse(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(new Uint8Array(1)), undefined),
    /hint/
  );
});

test("QuaternionSpline slerp known vector and validation", () => {
  const identity = [0, 0, 0, 1];
  const rotation = [0, Math.sin(Math.PI / 4), 0, Math.cos(Math.PI / 4)];
  const half = QuaternionSpline.slerp(identity, rotation, 0.5);
  const norm = Math.sqrt(
    half[0] * half[0] + half[1] * half[1] + half[2] * half[2] + half[3] * half[3]
  );
  close(norm, 1, 1e-5);
  assert.ok(half[1] > 0 && half[3] > 0);
  assert.deepEqual(half.map(hexOfFloat), ["00000000", "3ec3ef15", "00000000", "3f6c835e"]);
  assert.deepEqual(QuaternionSpline.slerp(identity, rotation, 0).map(hexOfFloat), [
    "00000000", "00000000", "00000000", "3f800000"
  ]);
  closeArray(QuaternionSpline.slerp(identity, rotation, 1), rotation, 1e-5);
  const negated = [0, -rotation[1], 0, -rotation[3]];
  const sameArc = QuaternionSpline.slerp(identity, negated, 0.5);
  close(sameArc[1], half[1], 1e-5);
  close(sameArc[3], half[3], 1e-5);
  assert.throws(() => QuaternionSpline.slerp(null, rotation, 0.5), /Quaternions/);
  assert.throws(() => QuaternionSpline.slerp(identity, [0, 0, 0], 0.5), /Quaternions/);
  assert.throws(() => QuaternionSpline.slerp(identity, rotation, -0.1), /Interpolation/);
  assert.throws(() => QuaternionSpline.slerp(identity, rotation, 1.1), /Interpolation/);
  assert.throws(() => QuaternionSpline.slerp(identity, rotation, NaN), /Interpolation/);
  assert.throws(() => QuaternionSpline.slerp([0, 0, 0, 0], rotation, 0.5), /non-zero/);
  assert.throws(() => QuaternionSpline.slerp([NaN, 0, 0, 1], rotation, 0.5), /finite/);
});

test("GaussianSplatLod sorting, clusters, residuals and validation", () => {
  const splats = [
    new GaussianSplatLod.Splat([3, 0, 1], [1, 1, 1], 1, 0.5, [1, 2, 3]),
    new GaussianSplatLod.Splat([0, 0, 0], [2, 2, 2], 2, 0.8, [2, 4, 6]),
    new GaussianSplatLod.Splat([1, 2, 3], [3, 3, 3], 3, 0.3, [3, 6, 9]),
    new GaussianSplatLod.Splat([2, 1, 2], [4, 4, 4], 4, 0.9, [4, 8, 12])
  ];
  const sorted = GaussianSplatLod.sortByMorton(splats);
  assert.equal(sorted.length, 4);
  assert.deepEqual(sorted[0].position(), [0, 0, 0]);
  const clusters = GaussianSplatLod.buildClusters(splats, 2);
  assert.equal(clusters.length, 2);
  for (const cluster of clusters) {
    assert.equal(cluster.childCount(), 2);
    assert.equal(cluster.children().length, 2);
    const reconstructed = cluster.reconstructChildPositions();
    const children = cluster.children();
    for (let child = 0; child < children.length; child++) {
      assert.deepEqual(reconstructed[child], children[child].position());
    }
    assert.equal(cluster.positionResiduals()[0].length, 3);
    assert.equal(cluster.parent().sphericalHarmonics().length, 3);
    assert.equal(cluster.parent().packedRotation(), children[0].packedRotation());
  }
  for (let clusterIndex = 0; clusterIndex < clusters.length; clusterIndex++) {
    const cluster = clusters[clusterIndex];
    const parent = cluster.parent();
    const children = cluster.children();
    for (let axis = 0; axis < 3; axis++) {
      let positionSum = 0;
      let scaleSum = 0;
      for (const child of children) {
        positionSum += child.position()[axis];
        scaleSum += child.scale()[axis];
      }
      close(parent.position()[axis], positionSum / children.length, 1e-6);
      close(parent.scale()[axis], scaleSum / children.length, 1e-6);
    }
    let opacitySum = 0;
    const harmonicSums = [0, 0, 0];
    for (const child of children) {
      opacitySum += child.opacity();
      const harmonics = child.sphericalHarmonics();
      for (let harmonic = 0; harmonic < 3; harmonic++) harmonicSums[harmonic] += harmonics[harmonic];
    }
    close(parent.opacity(), opacitySum / children.length, 1e-6);
    closeArray(
      parent.sphericalHarmonics(),
      harmonicSums.map((sum) => sum / children.length),
      1e-6
    );
    assert.equal(parent.packedRotation(), children[0].packedRotation());
    for (let child = 0; child < children.length; child++) {
      const residual = cluster.positionResiduals()[child];
      const childPosition = children[child].position();
      const parentPosition = parent.position();
      for (let axis = 0; axis < 3; axis++) {
        close(residual[axis], childPosition[axis] - parentPosition[axis], 1e-6);
      }
    }
  }
  const position = splats[0].position();
  position[0] = 99;
  assert.equal(splats[0].position()[0], 3);
  assert.deepEqual(GaussianSplatLod.buildClusters([], 2), []);
  assert.deepEqual(GaussianSplatLod.sortByMorton([]), []);
  assert.throws(() => GaussianSplatLod.sortByMorton(null), /Splats/);
  assert.throws(() => GaussianSplatLod.sortByMorton([null]), /Splat/);
  assert.throws(() => GaussianSplatLod.buildClusters(null, 2), /Splats/);
  assert.throws(() => GaussianSplatLod.buildClusters(splats, 0), /Cluster size/);
  assert.throws(
    () => new GaussianSplatLod.Splat([1, 2], [1, 2, 3], 0, 0.5, [1, 2, 3]),
    /Position/
  );
  assert.throws(
    () => new GaussianSplatLod.Splat([1, 2, 3], [1, 2], 0, 0.5, [1, 2, 3]),
    /Scale/
  );
  assert.throws(
    () => new GaussianSplatLod.Splat([1, 2, 3], [1, 2, 3], 0, 0.5, null),
    /harmonics/
  );
  assert.throws(
    () =>
      GaussianSplatLod.buildClusters(
        [
          new GaussianSplatLod.Splat([0, 0, 0], [1, 1, 1], 0, 0.5, [1, 2]),
          new GaussianSplatLod.Splat([1, 1, 1], [1, 1, 1], 0, 0.5, [1, 2, 3])
        ],
        2
      ),
    /harmonic lengths/
  );
});

test("SplatAttributeAtlas wavelet transforms and validation", () => {
  const splats = [
    new GaussianSplatLod.Splat([1, 2, 3], [0.1, 0.2, 0.3], 1, 0.5, [1, 2, 3]),
    new GaussianSplatLod.Splat([2, 3, 4], [0.4, 0.5, 0.6], 2, 0.7, [4, 5, 6]),
    new GaussianSplatLod.Splat([3, 4, 5], [0.7, 0.8, 0.9], 3, 0.9, [7, 8, 9])
  ];
  const atlas = SplatAttributeAtlas.fromSplats(splats);
  assert.equal(atlas.channels(), 10);
  assert.equal(atlas.width(), 2);
  assert.equal(atlas.height(), 2);
  assert.deepEqual(atlas.plane(0), [1, 2, 3, 0]);
  assert.deepEqual(atlas.plane(7), [1, 4, 7, 0]);
  const forward = atlas.waveletForward();
  assert.deepEqual(forward.plane(0).map(hexOfFloat), [
    "3f000000", "40200000", "00000000", "c0000000"
  ]);
  const inverse = forward.waveletInverse();
  for (let channel = 0; channel < atlas.channels(); channel++) {
    const original = atlas.plane(channel);
    const restored = inverse.plane(channel);
    closeArray(restored, original, 0.01, "channel " + channel);
    const copy = atlas.plane(channel);
    copy[0] = 99;
    assert.notEqual(atlas.plane(channel)[0], 99);
  }
  const odd = new SplatAttributeAtlas(1, 1, 1, [[7]]);
  assert.deepEqual(odd.waveletForward().plane(0), [7]);
  assert.deepEqual(odd.waveletInverse().plane(0), [7]);
  const emptyAtlas = SplatAttributeAtlas.fromSplats([]);
  assert.equal(emptyAtlas.width(), 1);
  assert.equal(emptyAtlas.height(), 1);
  assert.equal(emptyAtlas.plane(0).length, 1);
  assert.throws(() => SplatAttributeAtlas.fromSplats(null), /Splats/);
  assert.throws(() => new SplatAttributeAtlas(0, 1, 1, [[1]]), /dimensions/);
  assert.throws(() => new SplatAttributeAtlas(1, 1, 0, []), /channel count/);
  assert.throws(() => new SplatAttributeAtlas(1, 1, 1, null), /plane count/);
  assert.throws(() => new SplatAttributeAtlas(1, 1, 1, [null]), /invalid length/);
  assert.throws(() => new SplatAttributeAtlas(1, 1, 1, [[1, 2]]), /invalid length/);
  assert.throws(() => atlas.plane(-1), /out of range/);
  assert.throws(() => atlas.plane(10), /out of range/);
});

test("MeshletClusterPage localization, predictor fields and validation", () => {
  const globalIndices = [10, 11, 10, 12];
  const globalPositions = [];
  for (let vertex = 0; vertex < 13; vertex++) {
    globalPositions.push(vertex, vertex * 2.0, vertex * -1.0);
  }
  const page = MeshletClusterPage.build(3, 4, globalIndices, globalPositions);
  assert.equal(page.pageId(), 3);
  assert.equal(page.vertexCount(), 3);
  assert.deepEqual(page.localIndices(), [0, 1, 0, 2]);
  assert.deepEqual(page.localIndices(), page.localIndices());
  assert.deepEqual(page.predictors(), [0, 1, 0, 2]);
  assert.deepEqual(page.position(1), [11, 22, -11]);
  assert.deepEqual(page.position(0), [10, 20, -10]);
  assert.deepEqual(page.position(2), [12, 24, -12]);
  assert.deepEqual(page.localPositions().map(hexOfFloat), [
    "41200000", "41a00000", "c1200000",
    "41300000", "41b00000", "c1300000",
    "41400000", "41c00000", "c1400000"
  ]);
  assert.throws(() => MeshletClusterPage.build(-1, 4, globalIndices, globalPositions), /Page id/);
  assert.throws(() => MeshletClusterPage.build(0, 0, globalIndices, globalPositions), /Max vertices/);
  assert.throws(() => MeshletClusterPage.build(0, 4, null, globalPositions), /must not be null/);
  assert.throws(() => MeshletClusterPage.build(0, 4, globalIndices, null), /must not be null/);
  assert.throws(() => MeshletClusterPage.build(0, 4, globalIndices, [1, 2]), /xyz/);
  assert.throws(() => MeshletClusterPage.build(0, 4, [-1], globalPositions), /out of range/);
  assert.throws(() => MeshletClusterPage.build(0, 4, [13], globalPositions), /out of range/);
  assert.throws(() => MeshletClusterPage.build(0, 1, [0, 1], globalPositions), /capacity/);
  assert.throws(() => page.position(-1), /out of range/);
  assert.throws(() => page.position(3), /out of range/);
  const copies = page.localPositions();
  copies[0] = 99;
  assert.equal(page.position(0)[0], 10);
});

test("TextureBlockTranscoder payload wire and validation", () => {
  const selectors = [];
  for (let index = 0; index < 16; index++) selectors.push(index % 4);
  const block = new TextureBlockTranscoder(0xf800, 0x07e0, selectors);
  assert.equal(block.endpoint0(), 0xf800);
  assert.equal(block.endpoint1(), 0x07e0);
  assert.deepEqual(block.selectors(), selectors);
  for (const format of TextureBlockTranscoder.Format.values()) {
    const payload = block.transcode(format);
    assert.equal(payload.length, 9);
    assert.equal(payload[0], format.tag);
    const restored = TextureBlockTranscoder.fromTranscoded(payload);
    assert.equal(restored.endpoint0(), block.endpoint0());
    assert.equal(restored.endpoint1(), block.endpoint1());
    assert.deepEqual(restored.selectors(), selectors);
  }
  assert.equal(TextureBlockFormat.BC7.tag, 1);
  assert.equal(TextureBlockFormat.ASTC.tag, 2);
  assert.equal(TextureBlockFormat.ETC2.tag, 3);
  assert.equal(TextureBlockFormat.valueOf("ETC2"), TextureBlockFormat.ETC2);
  assert.equal(TextureBlockFormat.ETC2.toString(), "ETC2");
  const register = block.transcode("BC7");
  assert.equal(register[0], 1);
  assert.equal(block.transcode(TextureBlockTranscoder.Format.ASTC)[0], 2);
  assert.deepEqual(Array.from(register), [1, 0xf8, 0x00, 0x07, 0xe0, 0xe4, 0xe4, 0xe4, 0xe4]);
  assert.throws(() => new TextureBlockTranscoder(0x10000, 0, selectors), /16 bits/);
  assert.throws(() => new TextureBlockTranscoder(0, -1, selectors), /16 bits/);
  assert.throws(() => new TextureBlockTranscoder(0, 0, null), /16 selectors/);
  assert.throws(() => new TextureBlockTranscoder(0, 0, new Array(15).fill(0)), /16 selectors/);
  const badSelectors = new Array(16).fill(0);
  badSelectors[0] = 4;
  assert.throws(() => new TextureBlockTranscoder(0, 0, badSelectors), /Selectors/);
  assert.throws(() => block.transcode(null), /Format/);
  assert.throws(() => block.transcode("NOPE"), /format tag/);
  assert.throws(() => TextureBlockTranscoder.fromTranscoded(null), /9 bytes/);
  assert.throws(() => TextureBlockTranscoder.fromTranscoded(new Uint8Array(8)), /9 bytes/);
  assert.throws(
    () => TextureBlockTranscoder.fromTranscoded(new Uint8Array([9, 0, 0, 0, 0, 0, 0, 0, 0])),
    /format tag/
  );
});

test("VirtualTextureMipDelta xor roundtrip and validation", () => {
  const parent = new Uint8Array([1, 2, 3, 4]);
  const child = new Uint8Array([1, 5, 3, 6]);
  const delta = VirtualTextureMipDelta.delta(parent, child);
  assert.ok(delta instanceof Uint8Array);
  assert.deepEqual(Array.from(delta), [0, 7, 0, 2]);
  assert.deepEqual(Array.from(VirtualTextureMipDelta.apply(parent, delta)), [1, 5, 3, 6]);
  assert.deepEqual(Array.from(VirtualTextureMipDelta.apply(child, delta)), [1, 2, 3, 4]);
  assert.equal(VirtualTextureMipDelta.delta([], []).length, 0);
  assert.throws(() => VirtualTextureMipDelta.delta(null, child), /must not be null/);
  assert.throws(() => VirtualTextureMipDelta.delta(parent, null), /must not be null/);
  assert.throws(() => VirtualTextureMipDelta.delta(parent, new Uint8Array(2)), /equal lengths/);
  assert.throws(() => VirtualTextureMipDelta.apply(parent, null), /must not be null/);
  assert.throws(() => VirtualTextureMipDelta.apply(null, child), /must not be null/);
  assert.throws(() => VirtualTextureMipDelta.apply(parent, new Uint8Array(3)), /equal lengths/);
});

test("PoseSpaceDeformation blending, transform and validation", () => {
  const identity = PoseSpaceDeformation.identity();
  assert.deepEqual(identity, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  assert.deepEqual(PoseSpaceDeformation.transformPoint(identity, 2, 3, 4), [2, 3, 4]);
  const translation = [1, 0, 0, 10, 0, 1, 0, 20, 0, 0, 1, 30, 0, 0, 0, 1];
  const mixed = PoseSpaceDeformation.blendMatrices(
    [identity, translation],
    [0.5, 0.5]
  );
  closeArray(
    PoseSpaceDeformation.transformPoint(mixed, 1, 1, 1),
    [6, 11, 16],
    1e-5
  );
  const perspective = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0];
  assert.throws(() => PoseSpaceDeformation.transformPoint(perspective, 0, 0, 0), /w=0/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices(null, []), /non-empty/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([], []), /non-empty/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([identity], []), /non-empty/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([new Array(3).fill(0)], [1]), /16 entries/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([identity], [-1]), /non-negative/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([identity], [0]), /sum must be positive/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([identity], [NaN]), /finite/);
  assert.throws(() => PoseSpaceDeformation.blendMatrices([[NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], [1]), /entries must be finite/);
  assert.throws(() => PoseSpaceDeformation.transformPoint(null, 0, 0, 0), /16 entries/);
  assert.throws(() => PoseSpaceDeformation.transformPoint(new Array(3).fill(0), 0, 0, 0), /16 entries/);
});

test("BlendshapeMask validation, enforcement and combination", () => {
  const groups = [[0, 1], [2, 3, 4]];
  assert.equal(BlendshapeMask.isValid(0, groups), true);
  assert.equal(BlendshapeMask.isValid((1 << 0) | (1 << 4), groups), true);
  assert.equal(BlendshapeMask.isValid((1 << 0) | (1 << 1), groups), false);
  assert.equal(
    BlendshapeMask.enforce((1 << 0) | (1 << 1) | (1 << 2) | (1 << 4), groups),
    (1 << 0) | (1 << 2)
  );
  assert.equal(
    BlendshapeMask.combine(1 << 0, (1 << 1) | (1 << 2), groups),
    (1 << 0) | (1 << 2)
  );
  assert.equal(BlendshapeMask.isValid(1 << 30, [[30]]), true);
  assert.throws(() => BlendshapeMask.isValid(-1, groups), /Mask/);
  assert.throws(() => BlendshapeMask.isValid(0, null), /groups/);
  assert.throws(() => BlendshapeMask.isValid(0, [null]), /non-empty/);
  assert.throws(() => BlendshapeMask.isValid(0, [[]]), /non-empty/);
  assert.throws(() => BlendshapeMask.isValid(0, [[-1]]), /out of range/);
  assert.throws(() => BlendshapeMask.isValid(0, [[31]]), /out of range/);
  assert.throws(() => BlendshapeMask.isValid(0, [[1, 1]]), /Duplicate/);
  assert.throws(() => BlendshapeMask.combine(-1, 0, groups), /non-negative/);
  assert.throws(() => BlendshapeMask.combine(0, -1, groups), /non-negative/);
});

test("MotionMatchingIndex nearest, ties and validation", () => {
  const index = new MotionMatchingIndex([
    [0, 0],
    [1, 0],
    [4, 5],
    [1, 1]
  ]);
  assert.equal(index.size(), 4);
  assert.equal(index.dimensions(), 2);
  const nearest = index.findNearest([0.9, 0.1]);
  assert.equal(nearest.index(), 1);
  close(nearest.distance(), Math.sqrt(0.02), 1e-6);
  const tie = index.findNearest([0.5, 0]);
  assert.equal(tie.index(), 0);
  const single = new MotionMatchingIndex([[3]]);
  assert.equal(single.findNearest([3]).distance(), 0);
  assert.throws(() => new MotionMatchingIndex(null), /null or empty/);
  assert.throws(() => new MotionMatchingIndex([]), /null or empty/);
  assert.throws(() => new MotionMatchingIndex([[]]), /positive/);
  assert.throws(() => new MotionMatchingIndex([[1], [1, 2]]), /equal dimensions/);
  assert.throws(() => new MotionMatchingIndex([[NaN]]), /finite/);
  assert.throws(() => index.findNearest(null), /feature dimension/);
  assert.throws(() => index.findNearest([1]), /feature dimension/);
  assert.throws(() => index.findNearest([NaN, 0]), /finite/);
});

test("SphericalHarmonicProbe evaluation, copies and validation", () => {
  const dc = [1, 0, 0, 0, 0, 0, 0, 0, 0];
  const constantProbe = new SphericalHarmonicProbe(dc);
  close(constantProbe.evaluate(0, 0, 1), 0.28209479177387814, 1e-12);
  const directionalProbe = new SphericalHarmonicProbe([0, 0, 0, 1, 0, 0, 0, 0, 0]);
  const alongX = directionalProbe.evaluate(1, 0, 0);
  const opposite = directionalProbe.evaluate(-1, 0, 0);
  close(alongX, -opposite, 1e-12);
  close(alongX, 0.4886025119029199, 1e-12);
  assert.ok(alongX > 0);
  const copy = constantProbe.coefficients();
  copy[0] = 99;
  assert.equal(constantProbe.coefficients()[0], 1);
  assert.equal(SphericalHarmonicProbe.COEFFICIENT_COUNT, 9);
  assert.throws(() => new SphericalHarmonicProbe(null), /9 coefficients/);
  assert.throws(() => new SphericalHarmonicProbe(new Array(8).fill(0)), /9 coefficients/);
  assert.throws(() => new SphericalHarmonicProbe([NaN, 0, 0, 0, 0, 0, 0, 0, 0]), /finite/);
  assert.throws(() => directionalProbe.evaluate(NaN, 0, 0), /direction must be finite/);
  assert.throws(() => directionalProbe.evaluate(0, 0, 0), /non-zero/);
});

