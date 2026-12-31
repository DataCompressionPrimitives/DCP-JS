// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  TeapotObj,
  parseTeapotObj
} from "../dist/examples/teapot_obj.js";
import {
  TeapotMeshCompressionExample,
  runTeapotMeshCompression
} from "../dist/examples/teapot_mesh_compression_example.js";
import {
  TeapotSplatLodExample,
  runTeapotSplatLod
} from "../dist/examples/teapot_splat_lod_example.js";
import {
  TeapotGraphCompressionExample,
  encodeTeapotGraph,
  decodeTeapotGraph,
  runTeapotGraphCompression
} from "../dist/examples/teapot_graph_compression_example.js";
import {
  TeapotSplatFountainExample,
  runTeapotSplatFountain
} from "../dist/examples/teapot_splat_fountain_example.js";
import {
  EventCameraMortonExample,
  generateEventCameraEvents,
  runEventCameraMorton
} from "../dist/examples/event_camera_morton_example.js";
import {
  NextGenRadioAudioExample,
  runNextGenRadioAudio
} from "../dist/examples/next_gen_radio_audio_example.js";
import {
  SharedDictionaryTelemetryExample,
  runSharedDictionaryTelemetry
} from "../dist/examples/shared_dictionary_telemetry_example.js";
import { EventCameraQuadtree, InvalidArgumentError } from "../dist/esm/index.js";

const fixtureRoot = join(process.cwd(), "examples", "resources", "public");

function fixtureText(relative) {
  return readFileSync(join(fixtureRoot, relative), "utf8");
}

function fixtureBytes(relative) {
  return new Uint8Array(readFileSync(join(fixtureRoot, relative)));
}

function bytesEqual(first, second) {
  assert.equal(first.length, second.length);
  for (let index = 0; index < first.length; index++) {
    assert.equal(first[index], second[index]);
  }
}

test("teapot OBJ parser matches the public fixture and triangulates polygons", () => {
  const text = fixtureText(join("model", "teapot.obj"));
  const bytes = fixtureBytes(join("model", "teapot.obj"));
  const mesh = TeapotObj.load(text);
  const parsed = parseTeapotObj(bytes);
  assert.equal(mesh.vertices.length, 3644);
  assert.equal(mesh.faceCount, 6320);
  assert.equal(mesh.faces.length, 6320);
  assert.equal(parsed.vertices.length, mesh.vertices.length);
  assert.equal(parsed.faceCount, mesh.faceCount);
  assert.equal(parsed.faces.length, mesh.faces.length);
  assert.equal(mesh.vertices[0].length, 3);
  assert.equal(mesh.faces[0].length, 3);
  for (let axis = 0; axis < 3; axis++) {
    assert.equal(parsed.vertices[0][axis], mesh.vertices[0][axis]);
    assert.equal(parsed.faces[0][axis], mesh.faces[0][axis]);
  }

  const quad = TeapotObj.parse(
    "v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n"
  );
  assert.equal(quad.vertices.length, 4);
  assert.equal(quad.faceCount, 1);
  assert.deepEqual(quad.faces, [
    [0, 1, 2],
    [0, 2, 3]
  ]);

  const relative = TeapotObj.parse(
    "v 0 0 0\nv 1 0 0\nv 1 1 0\nf -3/1/1 -2/2/1 -1/3/1\n"
  );
  assert.equal(relative.faceCount, 1);
  assert.deepEqual(relative.faces, [[0, 1, 2]]);

  assert.throws(() => TeapotObj.parse("v 1.0 2.0\n"), InvalidArgumentError);
  assert.throws(() => TeapotObj.parse("v a 0 0\n"), InvalidArgumentError);
  assert.throws(
    () => TeapotObj.parse("v 0 0 0\nf 2 1 1\n"),
    InvalidArgumentError
  );
  assert.throws(
    () => TeapotObj.parse("v 0 0 0\nf x 1 1\n"),
    InvalidArgumentError
  );
  assert.throws(() => TeapotObj.parse(null), InvalidArgumentError);
});

test("teapot mesh compression is fixture-backed, exact and smaller than raw", () => {
  const text = fixtureText(join("model", "teapot.obj"));
  const bytes = fixtureBytes(join("model", "teapot.obj"));
  const statistics = TeapotMeshCompressionExample.run(text);
  const fromBytes = runTeapotMeshCompression(bytes);
  assert.equal(statistics.vertexCount, 3644);
  assert.equal(statistics.faceCount, 6320);
  assert.equal(statistics.rawBytes, 3644 * 3 * 4);
  assert.ok(statistics.compressedBytes > 0);
  assert.ok(statistics.compressedBytes < statistics.rawBytes);
  assert.equal(statistics.roundTrip, true);
  assert.deepEqual(fromBytes, statistics);
});

test("teapot splat LOD clusters and wavelet atlas round-trip", () => {
  const bytes = fixtureBytes(join("model", "teapot.obj"));
  const result = runTeapotSplatLod(bytes);
  assert.equal(result.splatCount, 3644);
  assert.equal(result.clusterCount, 114);
  assert.equal(result.atlasWidth, 64);
  assert.equal(result.atlasHeight, 57);
  assert.equal(result.residualsExact, true);
  assert.ok(result.waveletError < 1.0e-3);
  assert.deepEqual(TeapotSplatLodExample.run(bytes), result);
});

test("teapot graph compression encodes, decodes and validates CSR streams", () => {
  const bytes = fixtureBytes(join("model", "teapot.obj"));
  const result = TeapotGraphCompressionExample.run(bytes);
  assert.equal(result.vertexCount, 3644);
  assert.equal(result.triangleCount, 6320);
  assert.ok(result.undirectedEdgeCount > 100);
  assert.equal(result.directedAdjacencyCount, result.undirectedEdgeCount * 2);
  assert.equal(result.roundTrip, true);
  assert.ok(result.compressedBytes > 0);
  assert.ok(result.compressedBytes < result.rawBytes);
  assert.deepEqual(runTeapotGraphCompression(bytes), result);

  const encoded = encodeTeapotGraph([[1], [0]], 2);
  assert.deepEqual(decodeTeapotGraph(encoded), [[1], [0]]);
  const empty = encodeTeapotGraph([], 0);
  assert.deepEqual(decodeTeapotGraph(empty), []);

  assert.throws(() => encodeTeapotGraph(null, 0), InvalidArgumentError);
  assert.throws(() => encodeTeapotGraph([[1], null], 2), InvalidArgumentError);
  assert.throws(() => encodeTeapotGraph([[2, 1]], 2), InvalidArgumentError);
  assert.throws(() => encodeTeapotGraph([[1]], 1), InvalidArgumentError);
  assert.throws(() => encodeTeapotGraph([[1, 3], [0, 2]], 4), InvalidArgumentError);
  assert.throws(() => encodeTeapotGraph([[1, 0], [0, 2]], 4), InvalidArgumentError);
  assert.throws(() => decodeTeapotGraph(null), InvalidArgumentError);
  assert.throws(() => decodeTeapotGraph(new Uint8Array(0)), InvalidArgumentError);
  assert.throws(() => decodeTeapotGraph(new Uint8Array(20)), InvalidArgumentError);
  const badMagic = new Uint8Array(25);
  badMagic.set([66, 65, 68, 77, 65, 71, 73, 67], 0);
  assert.throws(() => decodeTeapotGraph(badMagic), InvalidArgumentError);
  const badVersion = new Uint8Array(25);
  badVersion.set([68, 67, 80, 71, 82, 65, 80, 72], 0);
  badVersion[8] = 2;
  assert.throws(() => decodeTeapotGraph(badVersion), InvalidArgumentError);
  const truncated = new Uint8Array(25);
  truncated.set([68, 67, 80, 71, 82, 65, 80, 72], 0);
  truncated[8] = 1;
  truncated[24] = 1;
  assert.throws(() => decodeTeapotGraph(truncated), InvalidArgumentError);
});

test("teapot splat fountain streams parents, residuals and repair symbols", () => {
  const bytes = fixtureBytes(join("model", "teapot.obj"));
  const result = TeapotSplatFountainExample.run(bytes);
  assert.equal(result.splatCount, 3644);
  assert.equal(result.clusterCount, 8);
  assert.equal(result.sourceBlockCount, 16);
  assert.equal(result.symbolCount, 48);
  assert.equal(result.blockSizeBytes, 4 + 512 * 3 * 8);
  assert.equal(result.afterParents.pointCount, result.clusterCount);
  assert.equal(result.afterParents.refinedClusters, 0);
  assert.ok(result.afterTwoResiduals.pointCount > result.afterParents.pointCount);
  assert.equal(result.afterTwoResiduals.refinedClusters, 2);
  assert.equal(result.afterTwoResiduals.pointCount, 6 + 512 * 2);
  assert.equal(result.fullRecovery.pointCount, result.splatCount);
  assert.equal(result.fullRecovery.maxAbsError, 0);
  assert.equal(result.fullRoundTrip, true);
  assert.deepEqual(runTeapotSplatFountain(bytes), result);
});

test("event camera Morton ordering improves prefix locality and round-trips quadtree", () => {
  const events = EventCameraMortonExample.generateEvents();
  assert.equal(events.length, 512);
  const again = generateEventCameraEvents();
  for (let index = 0; index < events.length; index++) {
    assert.deepEqual(again[index], events[index]);
  }
  const ordered = EventCameraMortonExample.mortonOrder(events);
  assert.equal(ordered.length, events.length);
  assert.equal(EventCameraMortonExample.sameEventMultiset(events, ordered), true);
  const reversed = events.slice(0).reverse();
  assert.equal(EventCameraMortonExample.sameEventMultiset(events, reversed), true);
  assert.equal(
    EventCameraMortonExample.sameEventMultiset(events, events.slice(0, 511)),
    false
  );
  assert.equal(EventCameraMortonExample.averagePrefixDistance([]), 0);
  assert.equal(EventCameraMortonExample.averagePrefixDistance(null), 0);

  const result = EventCameraMortonExample.run();
  assert.equal(result.eventCount, 512);
  assert.ok(result.blockCount > 0);
  assert.ok(result.mortonPrefixDistance < result.temporalPrefixDistance);
  assert.equal(result.rawBytes, 512 * (4 * 2 + 8 + 1));
  assert.ok(result.encodedBytes > 0);
  assert.ok(result.encodedBytes < result.rawBytes);
  assert.equal(result.roundTrip, true);
  assert.deepEqual(runEventCameraMorton(), result);

  const encoded = EventCameraQuadtree.encode(
    ordered,
    64,
    64,
    4,
    32
  );
  assert.equal(
    EventCameraMortonExample.estimateSerializedBytes(encoded),
    result.encodedBytes
  );
});

test("next-gen radio audio runs RVQ, vocoder, APRS, FT8, LDPC and fountain", () => {
  const result = NextGenRadioAudioExample.run();
  assert.equal(result.rvqStages, 4);
  assert.ok(result.rvqRelativeError >= 0.0 && result.rvqRelativeError < 0.5);
  assert.equal(result.semanticScales, 2);
  assert.ok(result.semanticRelativeError < 0.5);
  assert.equal(result.semanticFrameRoundTrip, true);
  assert.equal(result.semanticLayerErrors.length, result.semanticScales + 1);
  assert.ok(
    result.semanticLayerErrors[0] >
      result.semanticLayerErrors[result.semanticScales]
  );
  assert.equal(
    result.semanticLayerErrors[result.semanticScales],
    result.semanticRelativeError
  );
  assert.ok(result.semanticPrefixUnreadBytes > 0);
  assert.ok(result.vocoderSinusoids > 0);
  assert.ok(result.vocoderSnr > 10.0);
  assert.ok(result.vocoderCodedSnr > 8.0);
  assert.equal(result.aprsTelemetry, "TtM)");
  assert.equal(result.aprsDecoded, 39123456);
  assert.equal(result.ft8Valid, true);
  assert.equal(result.ft8CorruptRejected, true);
  assert.equal(result.ldpcValid, true);
  assert.equal(result.ldpcCorruptRejected, true);
  assert.equal(result.fountainBlocks, 10);
  assert.equal(result.fountainLtDecoded, true);
  assert.deepEqual(runNextGenRadioAudio(), result);
});

test("shared-dictionary telemetry frames round-trip with residual and full encodings", () => {
  const result = SharedDictionaryTelemetryExample.run();
  assert.equal(result.dictionaryBytes, 4096);
  assert.equal(result.frameCount, 4);
  assert.equal(result.rawFrameBytes, 4 * 4096);
  assert.ok(result.encodedFrameBytes > 0);
  assert.ok(result.fullFrameEncodedBytes > result.encodedFrameBytes);
  assert.equal(result.wireBytes, result.dictionaryBytes + result.encodedFrameBytes);
  assert.equal(result.roundTrip, true);
  assert.deepEqual(runSharedDictionaryTelemetry(), result);
});
