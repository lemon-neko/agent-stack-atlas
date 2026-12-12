import { readFile, mkdir, writeFile } from "node:fs/promises";
import { validateAtlas } from "../src/catalog.mjs";
import { validateSourceLab } from "../src/source-lab.mjs";
import { renderPage } from "./render.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [template, style, explorerStyle, preparationStyle, catalogSource, explorerSource, simulationSource, technicalContent,
  preparationSource, graphUI, mechanismsUI, preparationUI, explorerUI, client, data, research, sourceTrees,
  labData, labLogic, labRuntime, labUI, labRuntimeUI, labStyle, workspaceStyle, workspaceLogic, brand] = await Promise.all([
  read("src/index.html"),
  read("src/styles.css"),
  read("src/explorer.css"),
  read("src/atlas-preparation.css"),
  read("src/catalog.mjs"),
  read("src/explorer.mjs"),
  read("src/simulation.mjs"),
  read("src/technical-content.mjs"),
  read("src/model-preparation.mjs"),
  read("src/atlas-graph.js"),
  read("src/atlas-mechanisms.js"),
  read("src/atlas-preparation.js"),
  read("src/explorer.js"),
  read("src/client.js"),
  read("data/atlas.json"),
  read("data/research.json"),
  read("data/source-trees.json"),
  read("data/pytorch-source-lab.json"),
  read("src/source-lab.mjs"),
  read("src/source-lab-runtime.mjs"),
  read("src/atlas-source-lab.js"),
  read("src/atlas-source-lab-runtime.js"),
  read("src/atlas-source-lab.css"),
  read("src/workspace.css"),
  read("src/workspace.mjs"),
  read("docs/assets/atlas-mark.svg"),
]);

const atlas = JSON.parse(data);
atlas.research = JSON.parse(research);
atlas.research.directoryTrees = JSON.parse(sourceTrees);
atlas.sourceLab = JSON.parse(labData);
validateAtlas(atlas);
validateSourceLab(atlas.sourceLab, atlas.projects.find(({ id }) => id === atlas.sourceLab.projectId));
const shared = [catalogSource, explorerSource, technicalContent, preparationSource, simulationSource, labRuntime, labLogic, workspaceLogic].map((source) =>
  source.replace(/^import .*;\n/gmu, "").replace(/^export (?=(function|const) )/gmu, "")).join("\n");
const fragment = renderPage(template.replace("<!-- BRAND -->", brand.trim()), [style, explorerStyle, preparationStyle, labStyle, workspaceStyle].join("\n"), shared,
  [graphUI, mechanismsUI, preparationUI, explorerUI, labRuntimeUI, labUI, client].join("\n"), atlas);
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0c0f13">
  <link rel="icon" href="data:image/svg+xml,${encodeURIComponent(brand.trim())}">
  <title>Agent Stack Atlas</title>
</head>
<body>
${fragment}</body>
</html>
`;
const output = new URL("../dist/", import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL("index.html", output), html);
console.log("Built dist/index.html with " + atlas.projects.length + " projects.");
