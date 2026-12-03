import { readFile, mkdir, writeFile } from "node:fs/promises";
import { validateAtlas } from "../src/catalog.mjs";
import { renderPage } from "./render.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [template, style, catalogSource, client, data, research] = await Promise.all([
  read("src/index.html"),
  read("src/styles.css"),
  read("src/catalog.mjs"),
  read("src/client.js"),
  read("data/atlas.json"),
  read("data/research.json"),
]);

const atlas = JSON.parse(data);
atlas.research = JSON.parse(research);
validateAtlas(atlas);
const catalog = catalogSource.replace(/^export (?=(function|const) )/gmu, "");
const fragment = renderPage(template, style, catalog, client, atlas);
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
