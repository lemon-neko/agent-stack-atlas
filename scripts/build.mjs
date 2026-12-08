import { readFile, mkdir, writeFile } from "node:fs/promises";
import { validateAtlas } from "../src/catalog.mjs";
import { renderPage } from "./render.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [template, style, explorerStyle, preparationStyle, catalogSource, explorerSource, simulationSource, technicalContent, preparationSource, graphUI, mechanismsUI, preparationUI, explorerUI, client, data, research, sourceTrees] = await Promise.all([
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
]);

const atlas = JSON.parse(data);
atlas.research = JSON.parse(research);
atlas.research.directoryTrees = JSON.parse(sourceTrees);
validateAtlas(atlas);
const shared = [catalogSource, explorerSource, technicalContent, preparationSource, simulationSource].map((source) =>
  source.replace(/^import .*;\n/gmu, "").replace(/^export (?=(function|const) )/gmu, "")).join("\n");
const fragment = renderPage(template, [style, explorerStyle, preparationStyle].join("\n"), shared, [graphUI, mechanismsUI, preparationUI, explorerUI, client].join("\n"), atlas);
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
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
