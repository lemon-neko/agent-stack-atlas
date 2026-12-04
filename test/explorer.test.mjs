import assert from "node:assert/strict";
import { test } from "node:test";
import {
  explorerEdgeKey, explorerKinds, explorerNodes, explorerScenarios, explorerViews, getExplorerTrace, lifecyclePhases,
} from "../src/explorer.mjs";

test("every trace uses nodes laid out in its view, with contiguous elapsed time", () => {
  const runs = Object.values(explorerScenarios).map((scene) => [scene, scene.view]);
  runs.push([explorerScenarios.concurrency, "batching"]);

  for (const [scene, view] of runs) {
    const { nodes, edges, timeline, elapsed } = getExplorerTrace(scene, view);
    assert.ok(nodes.every((id) => explorerNodes[id] && explorerViews[view].positions[id]));
    assert.equal(edges.length, new Set(edges.map(explorerEdgeKey)).size);
    let end = 0;
    for (const event of timeline) {
      assert.equal(event.start, end);
      assert.ok(event.ms > 0 && explorerKinds[event.kind]);
      assert.ok(event.flows.every(({ kind, from, to }) => explorerKinds[kind] && from !== to));
      end = event.elapsed;
    }
    assert.equal(elapsed, end);
  }
});

test("the tool trace persists observations before the second model call", () => {
  const { timeline } = getExplorerTrace(explorerScenarios.tools, "system");
  const observation = timeline.findIndex(({ node }) => node === "state");
  const nextTurn = timeline.findIndex(({ flows }) => flows.some(({ from, to }) => from === "state" && to === "harness"));
  assert.ok(observation > 0 && observation < nextTurn);
  assert.ok(timeline[nextTurn].flows.some(({ from, to }) => from === "harness" && to === "engine"));
  assert.ok(timeline.slice(0, observation).some(({ kind }) => kind === "retry"));
  assert.equal(timeline.at(-1).node, "observe");
});

test("continuous batching frees a finished request before admitting a waiting request", () => {
  const { timeline } = getExplorerTrace(explorerScenarios.concurrency, "batching");
  assert.deepEqual(timeline.map(({ node }) => node), ["waiting", "gpu", "finished", "cache", "batch", "gpu"]);
  assert.deepEqual(timeline.at(-1).state.batch, ["D", "—", "P"]);
});

test("the lifecycle starts with deployment and carries simulated state forward", () => {
  assert.deepEqual(lifecyclePhases.map(({ id }) => id), ["deployment", "tools", "evaluation"]);
  const deployment = getExplorerTrace(explorerScenarios.deployment, "deploy").timeline;
  assert.ok(deployment.every(({ state }) => state.deviceMemory.reduce((sum, value) => sum + value, 0) <= 16));
  assert.equal(deployment.at(-2).state.ready, undefined);
  assert.equal(deployment.at(-1).state.ready, true);
  assert.deepEqual(deployment.at(-1).state.deviceMemory, [7, 4, 2]);
  const evaluation = getExplorerTrace(explorerScenarios.evaluation, "system").timeline;
  assert.ok(evaluation.findIndex(({ state }) => state.showTrace) < evaluation.findIndex(({ state }) => state.scored));
  assert.ok(evaluation.at(-1).state.showTrace && evaluation.at(-1).state.scored);
});
