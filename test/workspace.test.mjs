import assert from "node:assert/strict";
import { test } from "node:test";
import { atlasDomainForHash, atlasPageForHash } from "../src/workspace.mjs";

test("primary navigation and existing deep links route to the relevant page", () => {
  for (const [hash, page] of [
    ["", "overview"], ["#top", "overview"], ["#patterns", "overview"],
    ["#stack-map", "explorer"], ["#stack-map/evaluation", "explorer"],
    ["#catalog", "catalog"], ["#compare-engines", "catalog"],
    ["#source-lab", "source"], ["#study/tensorrt-llm/architecture", "source"],
    ["#study/pytorch/source-lab/tensor/views", "source"],
  ]) assert.equal(atlasPageForHash(hash), page, hash);
});

test("only recognized workspace domains can be selected by hash", () => {
  assert.equal(atlasDomainForHash("#stack-map/harness"), "harness");
  assert.equal(atlasDomainForHash("#catalog/inference"), "inference");
  assert.equal(atlasDomainForHash("#stack-map/missing"), undefined);
  assert.equal(atlasDomainForHash("#study/pytorch/source-lab"), undefined);
});
