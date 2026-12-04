import assert from "node:assert/strict";
import test from "node:test";
import { atlasNodes } from "../src/explorer.mjs";
import { estimateSimulation, normalizeSimulationConfig } from "../src/simulation.mjs";
import { technicalDomains, preparationProjects, preparationSources, preparationTopics } from "../src/technical-content.mjs";
import {
  createDeploymentPackage, deploymentSimulationFields, estimatePreparationWeight,
  preparationComponents, preparationFiles, preparationModelConfig, preparationTensorSamples,
  prepareTeachingTokens, symmetricPreparationQuantization,
} from "../src/model-preparation.mjs";

test("knowledge modules map to existing topology and resolve model preparation references", () => {
  assert.equal(technicalDomains.harness.length, 8);
  assert.equal(technicalDomains.evaluation.length, 8);
  const modules = Object.values(technicalDomains).flat();
  const topics = Object.values(preparationTopics);
  assert.deepEqual(technicalDomains.inference.map(({ kind }) => kind), ["lifecycle", "lifecycle", "lifecycle", "support", "support"]);
  assert.deepEqual(technicalDomains.inference[0].children, topics.map(({ id }) => id));
  const allIds = new Set([...modules, ...topics].map(({ id }) => id));
  assert.equal(allIds.size, modules.length + topics.length);
  for (const { nodeIds } of [...modules, ...topics]) {
    for (const node of nodeIds) assert.ok(Object.hasOwn(atlasNodes, node));
  }
  for (const topic of topics) {
    for (const id of topic.dependencies) assert.ok(allIds.has(id));
    for (const id of topic.implementationRefs) assert.ok(Object.hasOwn(preparationProjects, id));
    for (const id of topic.sourceRefs) assert.ok(Object.hasOwn(preparationSources, id));
  }
});

test("file relationships, tensor dimensions and shared embedding follow the reference configuration", () => {
  assert.equal(preparationTensorSamples.find(({ componentId }) => componentId === "attention").shape[0], 576);
  assert.deepEqual(preparationTensorSamples.find(({ name }) => name.endsWith("k_proj.weight")).shape, [192, 576]);
  const embedding = preparationTensorSamples.find(({ componentId }) => componentId === "embedding");
  assert.deepEqual(embedding.shape, [preparationModelConfig.vocab_size, preparationModelConfig.hidden_size]);
  assert.deepEqual(embedding.sharedBy, ["head"]);
  assert.equal(embedding.bytes, 56_623_104);
  for (const tensor of preparationTensorSamples) {
    for (const id of [tensor.componentId, ...tensor.sharedBy]) assert.ok(Object.hasOwn(preparationComponents, id));
  }
  for (const file of preparationFiles) {
    for (const id of file.related) assert.ok(preparationFiles.some((target) => target.id === id));
  }
});

test("teaching token IDs round-trip edited Unicode and reserve IDs for template boundaries", () => {
  const text = "你好 🐈 <|im_end|>";
  const result = prepareTeachingTokens(text);
  assert.equal(result.messages[1].content, text);
  assert.ok(result.rendered.startsWith("<|im_start|>system\n"));
  assert.ok(result.rendered.endsWith("<|im_start|>assistant\n"));
  assert.deepEqual(result.tokens.find(({ piece }) => piece === "你").ids, [228, 189, 160]);
  assert.deepEqual(result.tokens.filter(({ special }) => special).flatMap(({ ids }) => ids), [256, 257, 256, 257, 256]);
  assert.equal(result.ids.length, result.tokens.reduce((count, token) => count + token.ids.length, 0));
  assert.equal(result.decoded, `system\nReply briefly.\nuser\n${text}\nassistant\n`);
});

test("deployment planning retains the reference assets and converts GB to GiB without changing weight bytes", () => {
  const size = 7;
  assert.deepEqual(["FP32", "FP16", "BF16", "INT8", "INT4"].map((precision) =>
    estimatePreparationWeight(size, precision) / 1e9), [28, 14, 14, 7, 3.5]);
  const modelPackage = createDeploymentPackage({ parametersB: size, precision: "FP32", capacityGB: 24, backend: "Metal" });
  assert.equal(modelPackage.schemaVersion, 1);
  assert.equal(modelPackage.referenceModel.weights.precision, "BF16");
  assert.equal(modelPackage.deploymentPlan.parameterCount, 7e9);
  assert.equal(modelPackage.referenceModel.configuration.num_hidden_layers, 30);
  assert.equal(modelPackage.referenceModel.parameterCount, 134_515_008);
  const draft = normalizeSimulationConfig(deploymentSimulationFields(modelPackage));
  assert.equal(draft.capacity * 2 ** 30, 24e9);
  const estimate = estimateSimulation(draft);
  assert.equal(estimate.weights * 2 ** 30, 28e9);
  assert.equal(estimate.slots, 0);
  const quantized = createDeploymentPackage({ parametersB: size, precision: "INT4", capacityGB: 24, backend: "Metal" });
  assert.deepEqual(quantized.deploymentPlan.quantization, { algorithm: null, bits: 4 });
});

test("symmetric quantization reconstructs endpoints, bounds rounding error and handles zero", () => {
  const quantized = symmetricPreparationQuantization([-1, -.4, 0, .32, 1], 4);
  assert.equal(quantized.scale, 1 / 7);
  assert.equal(quantized.zeroPoint, 0);
  assert.deepEqual(quantized.rows.map(({ code }) => code), [-7, -3, 0, 2, 7]);
  assert.ok(quantized.rows.every(({ error }) => error <= quantized.scale / 2));
  const zeros = symmetricPreparationQuantization([0, 0], 8);
  assert.equal(zeros.scale, 1);
  assert.ok(zeros.rows.every(({ code, restored }) => code === 0 && restored === 0));
});
