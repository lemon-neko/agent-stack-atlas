export function atlasPageForHash(hash) {
  if (/^#stack-map(?:\/|$)/u.test(hash)) return "explorer";
  if (/^#catalog(?:\/|$)/u.test(hash) || hash === "#compare-engines") return "catalog";
  if (hash === "#source-lab" || hash.startsWith("#study/")) return "source";
  return "overview";
}

export function atlasDomainForHash(hash) {
  return hash.match(/^#(?:stack-map|catalog)\/(harness|evaluation|inference)$/u)?.[1];
}
