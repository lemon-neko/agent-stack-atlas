import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { atlasDomains, atlasEdges, atlasFlowKinds, atlasNodes, projectArchitectureNodes } from "../src/explorer.mjs";
import { buildSimulationRun, createSimulationEngine, defaultSimulationConfig, estimateSimulation, readSimulationFrame, simulationScenarios } from "../src/simulation.mjs";

test("the architecture map covers all three domains and preserves project references", async () => {
  const { projects } = JSON.parse(await readFile(new URL("../data/atlas.json", import.meta.url), "utf8"));
  const ids = new Set(projects.map(({ id }) => id));
  assert.deepEqual(Object.keys(atlasDomains), ["harness", "inference", "evaluation"]);
  for (const node of Object.values(atlasNodes)) {
    assert.ok(node.domain === "app" || atlasDomains[node.domain]);
    assert.ok(node.projects.every((id) => ids.has(id)));
  }
  for (const edge of Object.values(atlasEdges)) {
    assert.ok(atlasNodes[edge.source] && atlasNodes[edge.target] && atlasFlowKinds[edge.kind]);
  }
  for (const project of projects) {
    const related = projectArchitectureNodes(project);
    assert.ok(related.length > 0 && related.every((id) => atlasNodes[id].domain === project.module));
  }
});

test("all generated events have stable IDs, valid relationships and bounded spans", () => {
  for (const scenario of Object.keys(simulationScenarios)) {
    const run = buildSimulationRun({ scenario });
    assert.equal(run.events.length, new Set(run.events.map(({ eventId }) => eventId)).size);
    for (const [i, event] of run.events.entries()) {
      assert.ok(event.timestamp <= event.end && event.end <= run.totalMs);
      assert.ok(!i || run.events[i - 1].timestamp <= event.timestamp);
      assert.equal(event.traceId, run.traceId);
      const parent = run.spans.find((span) => span.id === event.parentSpanId);
      assert.ok(parent && parent.start <= event.timestamp && parent.end >= event.end, event.title);
      assert.ok(atlasNodes[event.targetNodeId] && atlasNodes[event.sourceNodeId]);
      if (event.edgeId) {
        assert.equal(atlasEdges[event.edgeId].source, event.sourceNodeId);
        assert.equal(atlasEdges[event.edgeId].target, event.targetNodeId);
      }
    }
    assert.ok(run.totalMs > 0 && run.totalPlayMs > 0);
  }
});

test("cold start gates serving, while warm chat reuses the loaded runtime", () => {
  const cold = buildSimulationRun({ scenario: "cold" });
  const init = cold.events.find(({ eventType }) => eventType === "deployment.init");
  const enter = cold.events.find(({ eventType }) => eventType === "request.arrive");
  assert.ok(init.end <= enter.timestamp);
  assert.equal(readSimulationFrame(cold, 0).data.modelReady, false);
  assert.equal(readSimulationFrame(cold, enter.timestamp).data.modelReady, true);
  const warm = buildSimulationRun({ scenario: "chat" });
  const ready = readSimulationFrame(warm, 0);
  assert.ok(!warm.events.some(({ eventType }) => eventType.startsWith("deployment.")));
  assert.equal(ready.nodes.loader, "skipped");
  assert.equal(ready.data.modelReady, true);
});

test("tool observation feeds the next model call, while evaluation overlaps execution", () => {
  const run = buildSimulationRun({ scenario: "tools" });
  const observation = run.events.find(({ eventType }) => eventType === "agent.observe");
  const recall = run.events.find(({ eventType }) => eventType === "agent.recall");
  assert.ok(observation.end < recall.timestamp);
  const modelCalls = run.events.filter(({ eventType }) => eventType === "inference.request");
  assert.equal(modelCalls.length, 2);
  assert.ok(modelCalls[1].timestamp > recall.timestamp);
  const sampler = run.events.find(({ eventType }) => eventType === "trace.agent");
  const overlapping = readSimulationFrame(run, sampler.timestamp);
  assert.ok(overlapping.active.some(({ domainId }) => domainId === "harness"));
  assert.ok(overlapping.active.some(({ domainId }) => domainId === "evaluation"));
  const end = readSimulationFrame(run, run.totalMs);
  assert.equal(end.data.turn, 2);
  assert.equal(end.data.streamed, run.config.outputTokens);
  assert.equal(end.kvBlocks, 0);
});

test("concurrent requests enter freed slots and release cache without exceeding the budget", () => {
  const run = buildSimulationRun({ scenario: "concurrency", concurrency: 4, inputTokens: 15, outputTokens: 8 });
  const batches = run.events.filter(({ eventType }) => eventType === "inference.batch.tick");
  assert.ok(batches.some(({ payload }) => payload.patch.work.A === "D" && payload.patch.work.C === "P"));
  assert.ok(run.events.every((event) => readSimulationFrame(run, event.timestamp).used <= run.config.capacity));
  const end = readSimulationFrame(run, run.totalMs);
  assert.equal(end.data.finished.length, 4);
  assert.equal(end.data.streamed, 24);
  assert.equal(end.kvBlocks, 0);
});

test("memory estimates respond to precision, profile and capacity", () => {
  const base = estimateSimulation(defaultSimulationConfig);
  const bf16 = estimateSimulation({ ...defaultSimulationConfig, precision: "BF16" });
  const dense = estimateSimulation({ ...defaultSimulationConfig, profile: "mha" });
  assert.equal(bf16.weights, base.weights * 4);
  assert.equal(dense.kvBytesPerToken, base.kvBytesPerToken * 4);
  const oom = buildSimulationRun({ scenario: "cold", capacity: .25 });
  assert.ok(oom.events.at(-1).eventType === "resource.failed");
  assert.equal(readSimulationFrame(oom, oom.totalMs).nodes.loader, "failed");
  assert.ok(!oom.events.some(({ eventType }) => eventType === "request.arrive"));
  const kvOom = buildSimulationRun({ scenario: "chat", inputTokens: 32768, capacity: 5, profile: "mha" });
  assert.equal(readSimulationFrame(kvOom, kvOom.totalMs).nodes.scheduler, "failed");
});

test("pause, speed and reversible seeking use one deterministic clock", () => {
  const run = buildSimulationRun({ scenario: "chat", inputTokens: 16 });
  const engine = createSimulationEngine(run);
  engine.play();
  engine.advance(500);
  engine.pause();
  const paused = engine.read().time;
  engine.advance(500);
  assert.equal(engine.read().time, paused);
  engine.setSpeed(4);
  engine.play();
  engine.advance(100000);
  assert.equal(engine.read().time, run.totalMs);
  assert.equal(engine.read().playing, false);
  assert.equal(engine.read().kvBlocks, 0);
  const prefill = run.events.find(({ eventType }) => eventType === "inference.prefill");
  engine.seek(prefill.timestamp);
  const restored = engine.read();
  assert.equal(restored.kvBlocks, 1);
  assert.equal(restored.data.streamed, 0);
  engine.step(-1);
  assert.equal(engine.read().nodes.scheduler, "queued");
  engine.step(1);
  assert.deepEqual(engine.read().data, restored.data);
  engine.load(buildSimulationRun({ scenario: "evaluation", outputTokens: 1 }));
  assert.equal(engine.read().time, 0);
  engine.seek(engine.read().run.totalMs);
  assert.equal(engine.read().data.verdict.compared, true);
  assert.equal(engine.read().data.verdict.score, 0);
});
