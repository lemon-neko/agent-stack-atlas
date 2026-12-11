import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  allocatorBlockState, allocatorFrames, allocatorStats, appendAllocatorAction, getTensorCell, initialAllocatorFrame,
  parseStudyRoute, smartPointerStage, sourceLabPath, tensorMemorySize, tensorOwnership,
  tensorStorage, tensorViews, validateSourceLab,
} from "../src/source-lab.mjs";
import { addVariantDemo, cpuGpuTimeline, pollCudaEvents, queueCudaEvent, scheduleStreamKernels, tensorSizeTrace } from "../src/source-lab-runtime.mjs";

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
  assert.ok(lab.chapters.slice(0, 6).every(({ status }) => status === "ready"));
  assert.equal(lab.chapters[6].status, "preview");
  assert.ok(lab.chapters.slice(7).every(({ status }) => status === "planned"));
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
  assert.equal(parseStudyRoute(sourceLabPath + "/gpu-async/questions", lab).section, "event-queues");
  assert.equal(parseStudyRoute(sourceLabPath + "/gpu-async/experiment", lab).section, "experiment");
  assert.equal(parseStudyRoute(sourceLabPath + "/dispatcher/questions", lab).section, "questions");
  for (const suffix of ["/device-kernel", "/tensor/unknown", "//tensor", "/dispatcher/experiment", "/tensor/"]) {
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
    allocated: 3 * GiB, reserved: 14 * GiB, free: 11 * GiB, largest: 8 * GiB, active: 1, inactive: 3, split: GiB, awaiting: 0,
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

test("same-stream release is immediately reusable and excluded from other streams' best fit", () => {
  const apply = (state, action) => allocatorFrames(state, action).at(-1).state;
  const start = apply(initialAllocatorFrame(true).state, { type: "add-stream" });
  const original = apply(start, { type: "allocate", size: 3 * GiB });
  const block = { segmentId: "B", offset: 0 };
  const freed = apply(original, { ...block, type: "free" });
  assert.deepEqual(freed.events, []);
  assert.equal(allocatorBlockState(freed.segments[0].blocks[0]), "inactive");
  assert.equal(allocatorFrames(freed, { type: "allocate", size: 3 * GiB, stream: "S0" })[1].type, "CACHE_HIT");
  assert.equal(allocatorFrames(freed, { type: "allocate", size: 3 * GiB, stream: "S1" })[1].type, "CACHE_MISS");
});

test("an awaiting block stays active until both streams' events complete and are processed", () => {
  const apply = (state, action) => allocatorFrames(state, action).at(-1).state;
  let state = initialAllocatorFrame(true).state;
  for (const type of ["add-stream", "add-stream"]) state = apply(state, { type });
  state = apply(state, { type: "allocate", size: 3 * GiB });
  const key = { segmentId: "B", offset: 0 };
  state = apply(state, { ...key, type: "record", stream: "S1" });
  state = apply(state, { ...key, type: "record", stream: "S2" });
  state = apply(state, { ...key, type: "record", stream: "S2" });
  const waiting = apply(state, { ...key, type: "free" });
  assert.equal(waiting.events.length, 2);
  assert.equal(waiting.segments[0].blocks[0].eventCount, 2);
  assert.equal(allocatorBlockState(waiting.segments[0].blocks[0]), "active_awaiting_free");
  assert.equal(allocatorStats(waiting).active, 1);
  assert.equal(allocatorStats(waiting).allocated, 0);
  assert.equal(allocatorStats(waiting).largest, GiB);
  assert.equal(apply(waiting, { type: "clear" }), waiting);
  assert.ok(allocatorFrames(waiting, { type: "allocate", size: 3 * GiB }).some(({ type }) => type === "CACHE_MISS"));

  const completedS2 = apply(waiting, { type: "advance", stream: "S2" });
  assert.equal(completedS2.events.length, 2);
  const polledS2 = apply(completedS2, { type: "poll" });
  assert.equal(polledS2.segments[0].blocks[0].eventCount, 1);
  assert.equal(polledS2.segments[0].blocks.length, 2);
  const completedBoth = apply(polledS2, { type: "advance", stream: "S1" });
  assert.equal(allocatorStats(completedBoth).awaiting, 3 * GiB);
  const final = apply(completedBoth, { type: "poll" });
  assert.equal(final.events.length, 0);
  assert.equal(allocatorStats(final).awaiting, 0);
  assert.equal(final.segments[0].blocks.length, 1);
  assert.equal(final.segments[0].blocks[0].size, 4 * GiB);
  const allocate = allocatorFrames(completedBoth, { type: "allocate", size: 3 * GiB });
  assert.ok(allocate.some(({ type }) => type === "CACHE_HIT"));
});

test("a neighboring free cannot merge into an awaiting block", () => {
  const apply = (state, action) => allocatorFrames(state, action).at(-1).state;
  let state = initialAllocatorFrame(true).state;
  for (const action of [{ type: "add-stream" }, { type: "allocate", size: 3 * GiB }, { type: "allocate", size: GiB },
    { type: "record", stream: "S1", segmentId: "B", offset: 0 }, { type: "free", segmentId: "B", offset: 0 },
    { type: "free", segmentId: "B", offset: 3 * GiB }]) state = apply(state, action);
  assert.deepEqual(state.segments[0].blocks.map(allocatorBlockState), ["active_awaiting_free", "inactive"]);
  state = apply(state, { type: "advance", stream: "S1" });
  state = apply(state, { type: "poll" });
  assert.deepEqual(state.segments[0].blocks.map(({ size }) => size), [4 * GiB]);
});

test("per-stream FIFO avoids cross-stream head-of-line blocking and redundant queries", () => {
  const progress = { A: 0, B: 1, C: 0 };
  const events = [];
  const started = { A: 0, B: 0, C: 0 };
  for (let index = 0; index < 100; index++) {
    for (const stream of Object.keys(started)) events.push(queueCudaEvent(events, started, stream + index, stream, "block"));
  }
  assert.equal(pollCudaEvents(events, started, "scan").queried.length, 300);
  assert.equal(pollCudaEvents(events, started).queried.length, 3);
  const linear = pollCudaEvents(events, progress, "global");
  assert.deepEqual(linear.queried, ["A0"]);
  assert.deepEqual(linear.blocked.map(({ id }) => id), ["B0"]);
  const split = pollCudaEvents(events, progress);
  assert.deepEqual(split.queried, ["A0", "B0", "B1", "C0"]);
  assert.deepEqual(split.completed.map(({ id }) => id), ["B0"]);
});

test("timeline demonstration preserves kernel duration, stream order and dependencies", () => {
  const sync = cpuGpuTimeline(true);
  const async = cpuGpuTimeline(false);
  assert.ok(sync.duration > async.duration);
  assert.deepEqual(sync.gpu.map(({ duration }) => duration), async.gpu.map(({ duration }) => duration));
  assert.equal(async.cpu.filter(({ kind }) => kind === "wait").length, 0);
  const tasks = [{ id: "A0", stream: "A", duration: 5 }, { id: "B0", stream: "B", duration: 3 },
    { id: "A1", stream: "A", dependsOn: "B0", duration: 2 }];
  const two = scheduleStreamKernels(tasks, 2);
  const one = scheduleStreamKernels(tasks, 1);
  assert.ok(two[1].start < two[0].end);
  assert.ok(one[1].start >= one[0].end);
  assert.ok(two[2].start >= Math.max(two[0].end, two[1].end));
});

test("binding traces select real size branches and operator variant runs keep isolated inputs", () => {
  const vector = tensorSizeTrace("all");
  assert.equal(vector.result, "torch.Size([2, 3])");
  assert.equal(vector.steps.at(-1).ref, "size-vector");
  assert.equal(tensorSizeTrace("0").result, "2");
  assert.equal(tensorSizeTrace("1").result, "3");
  assert.equal(tensorSizeTrace("0").steps.at(-1).ref, "size-dimension");
  assert.deepEqual(addVariantDemo("in-place", 2), { a: [9, 12, 15], b: [4, 5, 6], c: null, result: "a" });
  assert.deepEqual(addVariantDemo("out", 2), { a: [1, 2, 3], b: [4, 5, 6], c: [9, 12, 15], result: "c" });
  assert.equal(addVariantDemo("functional", 2).result, "新 Tensor");
});
