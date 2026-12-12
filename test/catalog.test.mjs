import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { getVisibleProjects, projectGroups, validateAtlas } from "../src/catalog.mjs";
import { projectArchitectureNodes } from "../src/explorer.mjs";
import { renderPage } from "../scripts/render.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const atlas = JSON.parse(await read("data/atlas.json"));
atlas.research = JSON.parse(await read("data/research.json"));
atlas.research.directoryTrees = JSON.parse(await read("data/source-trees.json"));
const { projects } = atlas;

test("catalog has unique records and traceable sources", () => {
  assert.doesNotThrow(() => validateAtlas(atlas));
  const invalid = { ...atlas, projects: [...projects, projects[0]] };
  assert.throws(() => validateAtlas(invalid), /unique/u);
});

test("search combines module and case-insensitive technology keywords", () => {
  assert.deepEqual(getVisibleProjects(projects, "inference", " gguF  METAL ").map(({ id }) => id), ["llama-cpp"]);
  assert.equal(getVisibleProjects(projects, "evaluation", "gguf").length, 0);
  assert.deepEqual(getVisibleProjects(projects, "inference", " "), projects.filter(({ module }) => module === "inference"));
  assert.equal(getVisibleProjects(projects, "all", " ").length, 0);
});

test("DeepSeek Harness is discoverable in its category and has pinned architecture nodes", () => {
  const match = getVisibleProjects(projects, "harness", "DeepSeek Cordis").find(({ id }) => id === "deepseek-harness");
  assert.ok(match);
  assert.equal(getVisibleProjects(projects, "evaluation", "DeepSeek Cordis").length, 0);
  const { sha, files, nodes, edges, rows } = match.architecture;
  assert.match(sha, /^[0-9a-f]{40}$/u);
  assert.deepEqual(rows.flat().filter((id) => id !== ".").sort(), Object.keys(nodes).sort());
  for (const [, , file, start, end] of Object.values(nodes)) {
    assert.ok(files[file]);
    assert.ok(Number.isInteger(start) && Number.isInteger(end) && start > 0 && end >= start);
  }
  for (const edge of edges) {
    const [from, to] = edge.split(":")[0].split(">");
    assert.ok(nodes[from] && nodes[to]);
  }
});

test("each project belongs to exactly one subgroup within its category", () => {
  for (const { key } of atlas.modules) {
    const grouped = projectGroups[key].flatMap(([, ids]) => ids);
    const expected = projects.filter(({ module }) => module === key).map(({ id }) => id);
    assert.deepEqual(grouped.sort(), expected.sort());
  }
});

test("research covers the selected projects and the comparison stays in inference", () => {
  const { chapters, comparison } = atlas.research;
  assert.deepEqual(Object.keys(chapters).sort(), ["deepeval", "deepseek-harness", "pytorch", "sglang", "tensorrt-llm", "vllm"]);
  assert.deepEqual(comparison.projects, ["tensorrt-llm", "vllm", "sglang"]);
  const valid = structuredClone(atlas);
  valid.research.chapters.deepeval.sections[0].sources[0].start = 0;
  assert.throws(() => validateAtlas(valid), /Invalid research source: deepeval/u);
  const invalid = structuredClone(atlas);
  invalid.research.comparison.projects[0] = "deepeval";
  assert.throws(() => validateAtlas(invalid), /Invalid inference research comparison/u);
});

test("script JSON escapes markup", async () => {
  const template = await read("src/index.html");
  const example = { ...atlas, projects: [{ ...projects[0], name: "</script>" }] };
  const built = renderPage(template, "", "", "", example);
  const embedded = built.match(/id="atlas-data" type="application\/json">([^<]+)<\/script>/u);
  assert.equal(JSON.parse(embedded[1]).projects[0].name, "</script>");
  assert.doesNotMatch(built, /<!-- DATA -->/u);
});

test("each chapter has a full flow and a well-formed visual tied to a section", () => {
  assert.doesNotThrow(() => validateAtlas(atlas));
  const shortened = structuredClone(atlas);
  shortened.research.chapters.deepeval.flow.pop();
  assert.throws(() => validateAtlas(shortened), /Invalid research visual: deepeval/u);
  const invalidBudget = structuredClone(atlas);
  invalidBudget.research.chapters.vllm.visual.slices[0][1] = -1;
  assert.throws(() => validateAtlas(invalidBudget), /Invalid research visual: vllm/u);
  const invalidBranch = structuredClone(atlas);
  invalidBranch.research.chapters.sglang.visual.after = 0;
  assert.throws(() => validateAtlas(invalidBranch), /Invalid research visual: sglang/u);
});

test("TensorRT-LLM has a six-step learning path with linked visual examples", () => {
  const chapter = atlas.research.chapters["tensorrt-llm"];
  assert.equal(chapter.flow.length, 6);
  assert.ok(chapter.sections.every(({ title }) => title.endsWith("？")));
  assert.deepEqual([chapter.visual, ...chapter.visuals].map(({ after }) => after).sort(), [2, 3, 6]);
  const incomplete = structuredClone(atlas);
  incomplete.research.chapters["tensorrt-llm"].sections[0].feature = "";
  assert.throws(() => validateAtlas(incomplete), /Incomplete beginner learning path: tensorrt-llm/u);
  assert.deepEqual(chapter.architecture.phases.map(({ title }) => title), ["服务启动", "在线推理"]);
  assert.equal(chapter.architecture.modules.length, 9);
  const invalidSource = structuredClone(atlas);
  invalidSource.research.chapters["tensorrt-llm"].architecture.modules[0].source.path = "../openai_server.py";
  assert.throws(() => validateAtlas(invalidSource), /Invalid research architecture: tensorrt-llm/u);
  const invalidDirectory = structuredClone(atlas);
  const tree = invalidDirectory.research.chapters["tensorrt-llm"].architecture.directories;
  assert.ok(tree.some(({ path }) => path === "tensorrt_llm/_torch/pyexecutor/scheduler"));
  tree.find(({ path }) => path === "tensorrt_llm/_torch/pyexecutor/scheduler").path = "tensorrt_llm/unknown/scheduler";
  assert.throws(() => validateAtlas(invalidDirectory), /Invalid research architecture: tensorrt-llm/u);
});

test("TensorRT-LLM includes the complete pinned directory tree with hidden paths", () => {
  const snapshot = atlas.research.directoryTrees["tensorrt-llm"];
  assert.equal(snapshot.revision, projects.find(({ id }) => id === "tensorrt-llm").architecture.sha);
  const paths = new Set(snapshot.directories.map(([path]) => path));
  assert.equal(paths.size, 2050);
  assert.equal([...paths].filter((path) => !path.includes("/")).length, 20);
  for (const path of [".github/workflows", "3rdparty", "tensorrt_llm/_torch/pyexecutor/scheduler", "triton_backend"]) {
    assert.ok(paths.has(path), path);
  }
  const invalid = structuredClone(atlas);
  invalid.research.directoryTrees["tensorrt-llm"].directories = snapshot.directories.filter(([path]) => path !== ".github");
  assert.throws(() => validateAtlas(invalid), /Invalid repository directory tree: tensorrt-llm/u);
});

test("PyTorch maps to runtime components and keeps submodules pinned independently", () => {
  const [project] = getVisibleProjects(projects, "inference", "pytorch torchinductor");
  assert.equal(project.id, "pytorch");
  assert.deepEqual(projectArchitectureNodes(project), ["runner", "device"]);
  const snapshot = atlas.research.directoryTrees.pytorch;
  assert.equal(snapshot.revision, project.architecture.sha);
  assert.equal(snapshot.directories.length, 1400);
  assert.equal(snapshot.submodules.length, 36);
  assert.ok(snapshot.submodules.some(([path, repository, revision]) => path === "third_party/XNNPACK" &&
    repository === "https://github.com/google/XNNPACK" && revision === "51a0103656eff6fc9bfd39a4597923c4b542c883"));
  const invalid = structuredClone(atlas);
  invalid.research.directoryTrees.pytorch.submodules[0][2] = "main";
  assert.throws(() => validateAtlas(invalid), /Invalid repository directory tree: pytorch/u);
});

test("global search reaches projects outside the active category", () => {
  assert.deepEqual(getVisibleProjects(projects, null, "torchinductor").map(({ id }) => id), ["pytorch"]);
  assert.deepEqual(getVisibleProjects(projects, "harness", "torchinductor"), []);
});
