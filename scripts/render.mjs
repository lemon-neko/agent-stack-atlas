export function renderPage(template, style, catalog, client, atlas) {
  const safeJson = JSON.stringify(atlas).replaceAll("<", "\\u003c");
  const values = new Map([
    ["/* STYLE */", style],
    ["/* CLIENT */", catalog + "\n" + client],
    ["<!-- DATA -->", safeJson],
  ]);

  for (const [placeholder, value] of values) {
    if (!template.includes(placeholder)) throw new Error("Missing placeholder: " + placeholder);
    template = template.replace(placeholder, () => value);
  }
  return template;
}
