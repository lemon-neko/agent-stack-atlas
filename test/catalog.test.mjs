import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { getVisibleProjects, projectGroups, validateAtlas } from "../src/catalog.mjs";
import { renderPage } from "../scripts/render.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const atlas = JSON.parse(await read("data/atlas.json"));
const { projects } = atlas;

test("catalog has unique records and traceable sources", () => {
  assert.doesNotThrow(() => validateAtlas(atlas));
  const invalid = { ...atlas, projects: [...projects, projects[0]] };
  assert.throws(() => validateAtlas(invalid), /unique/u);
});

test("search combines module and case-insensitive technology keywords", () => {
  assert.deepEqual(getVisibleProjects(projects, "inference", " gguF  METAL ").map(({ id }) => id), ["llama-cpp"]);
  assert.equal(getVisibleProjects(projects, "evaluation", "gguf").length, 0);
  assert.equal(getVisibleProjects(projects, "inference", " ").length, 5);
  assert.equal(getVisibleProjects(projects, "all", " ").length, 0);
});

test("each project belongs to exactly one subgroup within its category", () => {
  for (const { key } of atlas.modules) {
    const grouped = projectGroups[key].flatMap(([, ids]) => ids);
    const expected = projects.filter(({ module }) => module === key).map(({ id }) => id);
    assert.deepEqual(grouped.sort(), expected.sort());
  }
});

test("script JSON escapes markup", async () => {
  const template = await read("src/index.html");
  const example = { ...atlas, projects: [{ ...projects[0], name: "</script>" }] };
  const built = renderPage(template, "", "", "", example);
  const embedded = built.match(/id="atlas-data" type="application\/json">([^<]+)<\/script>/u);
  assert.equal(JSON.parse(embedded[1]).projects[0].name, "</script>");
  assert.doesNotMatch(built, /<!-- DATA -->/u);
});
