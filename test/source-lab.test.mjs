import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  allocatorFrames, allocatorStats, appendAllocatorAction, getTensorCell, initialAllocatorFrame,
  parseStudyRoute, smartPointerStage, sourceLabPath, tensorMemorySize, tensorOwnership,
  tensorStorage, tensorViews, validateSourceLab,
} from "../src/source-lab.mjs";

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const [lab, { projects }, trees] = await Promise.all([
  read("../data/pytorch-source-lab.json"), read("../data/atlas.json"), read("../data/source-trees.json"),
]);
const project = projects.find(({ id }) => id === lab.projectId);
const GiB = 1024;

test("the learning route distinguishes published chapters, preview and planned content", () => {
  assert.doesNotThrow(() => validateSourceLab(lab, project));
  assert.equal(lab.revision, trees.pytorch.revision);
  assert.equal(lab.chapters.length, 12);
  assert.deepEqual(lab.chapters.slice(0, 4).map(({ status }) => status), ["ready", "ready", "ready", "preview"]);
  assert.ok(lab.chapters.slice(4).every(({ status }) => status === "planned"));
  const invalid = structuredClone(lab);
  invalid.chapters[0].sections[0].refs.push("unverified");
  assert.throws(() => validateSourceLab(invalid, project), /Invalid|Incomplete/u);
  assert.throws(() => validateSourceLab({ ...lab, revision: "main" }, project), /Invalid Source Lab metadata/u);
});

test("Source Lab hashes deep-link to chapters and sections without changing existing study routes", () => {
  assert.deepEqual(parseStudyRoute("#study/pytorch/architecture", lab), { projectId: "pytorch", section: "architecture" });
  assert.deepEqual(parseStudyRoute("#study/pytorch/lab", lab), { projectId: "pytorch", section: "lab" });
  assert.deepEqual(parseStudyRoute("#study/tensorrt-llm/step-2", lab), { projectId: "tensorrt-llm", section: "step-2" });
  assert.ok(parseStudyRoute(sourceLabPath, lab).lab);
  assert.equal(parseStudyRoute(sourceLabPath + "/route", lab).section, "route");
  for (const chapter of lab.chapters.filter(({ status }) => status !== "planned")) {
    const path = sourceLabPath + "/" + chapter.id;
    assert.equal(parseStudyRoute(path, lab).chapter, chapter);
    for (const entry of chapter.sections ?? []) {
      assert.equal(parseStudyRoute(path + "/" + entry.id, lab).section, entry.id);
    }
  }
  assert.equal(parseStudyRoute(sourceLabPath + "/gpu-async/questions", lab).section, "questions");
  for (const suffix of ["/aten", "/tensor/unknown", "//tensor", "/gpu-async/experiment", "/tensor/"]) {
    assert.equal(parseStudyRoute(sourceLabPath + suffix, lab), null);
  }
});

test("tensor views change logical indexing while sharing the original storage", () => {
  assert.deepEqual(tensorViews.transpose.shape, [3, 2]);
  assert.deepEqual(tensorViews.slice.stride, [3, 1]);
  assert.deepEqual(getTensorCell("transpose", 2, 1), { index: 5, value: 6, byteOffset: 20 });
  assert.deepEqual(getTensorCell("slice", 0, 0), { index: 1, value: 2, byteOffset: 4 });
  assert.deepEqual(getTensorCell("slice", 1, 1), { index: 5, value: 6, byteOffset: 20 });
  assert.equal(getTensorCell("slice", 1, 2), null);
  assert.deepEqual(tensorStorage, [1, 2, 3, 4, 5, 6]);
});

test("shared Storage and strong/weak pointer exercises distinguish resources from objects", () => {
  assert.deepEqual(tensorOwnership([false, true, true]), { strong: 2, released: false });
  assert.deepEqual(tensorOwnership([false, false, false]), { strong: 0, released: true });
  assert.deepEqual(smartPointerStage(1, 1), { resources: true, object: true, weakCounter: 2 });
  assert.deepEqual(smartPointerStage(0, 1), { resources: false, object: true, weakCounter: 1 });
  assert.deepEqual(smartPointerStage(0, 0), { resources: false, object: false, weakCounter: 0 });
});

test("memory calculator uses exact byte counts, including packed INT4 and empty dimensions", () => {
  assert.deepEqual(tensorMemorySize([1024, 1024, 1024], "FP32"), { elements: 1024n ** 3n, bytes: 4n * 1024n ** 3n });
  assert.deepEqual(tensorMemorySize([3], "INT4"), { elements: 3n, bytes: 2n });
  assert.deepEqual(tensorMemorySize([128, 0], "FP8"), { elements: 0n, bytes: 0n });
  assert.equal(tensorMemorySize([-1], "FP16"), null);
  assert.equal(tensorMemorySize([5], "nonsense"), null);
});

test("best fit picks B, splits the remainder, and merges only the released segment", () => {
  const start = initialAllocatorFrame();
  const allocation = allocatorFrames(start.state, { type: "allocate", size: 3 * GiB });
  const hit = allocation.find(({ type }) => type === "CACHE_HIT");
  const split = allocation.find(({ type }) => type === "BLOCK_SPLIT");
  assert.deepEqual(hit.selected, ["B:0"]);
  assert.deepEqual(split.selected, ["B:0", "B:3072"]);
  assert.deepEqual(allocatorStats(split.state), {
    allocated: 3 * GiB, reserved: 14 * GiB, free: 11 * GiB, largest: 8 * GiB, active: 1, inactive: 3, split: GiB,
  });
  const freed = allocatorFrames(split.state, { type: "free", segmentId: "B", offset: 0 }).at(-1);
  assert.equal(freed.type, "BLOCK_MERGE");
  assert.deepEqual(freed.state, start.state);
  assert.deepEqual(freed.state.segments.map(({ size }) => size), [2 * GiB, 4 * GiB, 8 * GiB]);
});

test("fragmented cache misses a large request and reserved bytes respect the teaching budget", () => {
  const { state } = initialAllocatorFrame();
  const request = allocatorFrames(state, { type: "allocate", size: 9 * GiB });
  assert.equal(request[1].type, "CACHE_MISS");
  assert.equal(request[2].type, "SEGMENT_RESERVE");
  assert.equal(allocatorStats(request.at(-1).state).reserved, 23 * GiB);
  const overBudget = allocatorFrames(state, { type: "allocate", size: 11 * GiB });
  assert.equal(overBudget.at(-1).type, "BUDGET_LIMIT");
  assert.equal(overBudget.at(-1).state, state);
  const used = allocatorFrames(state, { type: "allocate", size: 3 * GiB }).at(-1).state;
  const cleared = allocatorFrames(used, { type: "clear" }).at(-1);
  assert.equal(cleared.type, "CACHE_RETURN");
  assert.deepEqual(cleared.state.segments.map(({ id }) => id), ["B"]);
  assert.equal(allocatorStats(cleared.state).reserved, 4 * GiB);
});

test("timeline snapshots preserve stats when stepping back and forking a new action", () => {
  const start = initialAllocatorFrame(true);
  const history = appendAllocatorAction([start], 0, { type: "allocate", size: 4 * GiB });
  const done = history.at(-1);
  const released = appendAllocatorAction(history, history.length - 1, { type: "free", segmentId: "B", offset: 0 });
  assert.equal(allocatorStats(done.state).allocated, 4 * GiB);
  assert.equal(allocatorStats(released.at(-1).state).allocated, 0);
  assert.equal(allocatorStats(released.at(-1).state).reserved, 4 * GiB);
  const branch = appendAllocatorAction(released, 0, { type: "allocate", size: 3 * GiB });
  assert.equal(branch[0], start);
  assert.equal(allocatorStats(branch.at(-1).state).allocated, 3 * GiB);
  assert.equal(allocatorStats(released.at(-1).state).allocated, 0);
});
