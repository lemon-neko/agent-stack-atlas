export const projectGroups = {
  "harness": [
    [
      "通用 Agent Harness",
      [
        "deepseek-harness",
        "goose"
      ]
    ],
    [
      "编码 Agent",
      [
        "codex",
        "opencode",
        "gemini-cli",
        "cline",
        "pi",
        "qwen-code"
      ]
    ],
    [
      "Harness SDK",
      [
        "deepagents",
        "openhands"
      ]
    ]
  ],
  "evaluation": [
    [
      "任务与环境评测",
      [
        "inspect-ai",
        "harbor"
      ]
    ],
    [
      "回归与指标评测",
      [
        "promptfoo",
        "deepeval",
        "ragas"
      ]
    ]
  ],
  "inference": [
    [
      "服务器推理",
      [
        "vllm",
        "sglang",
        "tensorrt-llm"
      ]
    ],
    [
      "本地与端侧推理",
      [
        "llama-cpp",
        "ollama",
        "mlx-lm"
      ]
    ]
  ]
};
const subgroupByProject = new Map(Object.values(projectGroups).flatMap((groups) =>
  groups.flatMap(([label, ids]) => ids.map((id) => [id, label]))
));
export const categoryLabels = {"harness":"Agent Harness","evaluation":"Agent 评测","inference":"本地部署与推理"};

export function getVisibleProjects(projects, moduleKey, query) {
  const searchTerms = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  return projects.filter((project) => {
    if (project.module !== moduleKey) return false;
    const haystack = [
      project.name, project.role, project.summary, project.repo, categoryLabels[project.module], subgroupByProject.get(project.id), ...project.tags,
      ...project.flow, ...project.highlights.flat(), ...Object.values(project.architecture.nodes).flat().filter((item) => typeof item === "string"),
    ].join(" ").toLowerCase();
    return searchTerms.every((term) => haystack.includes(term));
  });
}

export function validateAtlas(atlas) {
  const { modules, projects, patterns } = atlas;
  const moduleKeys = new Set(modules.map(({ key }) => key));
  const projectIds = new Set(projects.map(({ id }) => id));
  const referenceDate = /^\d{4}-\d{2}-\d{2}$/u;
  if (moduleKeys.size !== modules.length || projectIds.size !== projects.length) {
    throw new Error("Module keys and project IDs must be unique");
  }
  for (const module of modules) {
    if (!module.name || !module.description || !module.metrics || module.layers.length !== 4) {
      throw new Error("Incomplete module: " + module.key);
    }
    if (!projects.some((project) => project.module === module.key)) {
      throw new Error("Empty module: " + module.key);
    }
  }
  for (const project of projects) {
    if (!moduleKeys.has(project.module) || !/^[a-z0-9-]+$/u.test(project.id)) {
      throw new Error("Invalid module or ID: " + project.id);
    }
    const required = ["name", "summary", "role", "fit", "tradeoff", "docLabel"];
    if (required.some((field) => !project[field]?.trim()) || project.flow.length !== 4 ||
        project.highlights.length < 2 || !project.tags.length || !referenceDate.test(project.verified)) {
      throw new Error("Incomplete project: " + project.id);
    }
    for (const link of [project.repo, project.doc]) {
      if (new URL(link).protocol !== "https:") throw new Error("URL must use HTTPS: " + link);
    }
  }
  if (!patterns.every((pattern) => pattern.length === 3 && pattern.every(Boolean))) {
    throw new Error("Incomplete design note");
  }
  if (atlas.research) validateResearch(atlas.research, projects);
}

function validateResearch({ chapters, comparison }, projects) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  for (const [id, chapter] of Object.entries(chapters)) {
    if (!/^[a-f0-9]{40}$/u.test(byId.get(id)?.architecture.sha ?? "") ||
        !chapter.question || !chapter.answer || !chapter.example || !chapter.sections.length ||
        !chapter.lab?.goal || chapter.lab.steps.length < 2 || !chapter.lab.observe ||
        !Array.isArray(chapter.lab.check) || chapter.lab.check.length !== 2 || chapter.lab.check.some((part) => !part)) {
      throw new Error("Incomplete research chapter: " + id);
    }
    if (chapter.flow?.length !== chapter.sections.length || !chapter.flow.every(isTextPair) ||
        ![chapter.visual, ...(chapter.visuals ?? [])].every((visual) => validChapterVisual(visual, chapter.sections.length))) {
      throw new Error("Invalid research visual: " + id);
    }
    if (chapter.start && (!chapter.start.title || !chapter.start.text ||
        !chapter.start.terms?.length || !chapter.start.terms.every(isTextPair) ||
        !chapter.sections.every(({ feature, example }) => feature?.trim() && example?.trim()))) {
      throw new Error("Incomplete beginner learning path: " + id);
    }
    for (const { title, text, sources } of chapter.sections) {
      if (!title || !text || !sources.length || sources.some(({ label, path, start, end }) =>
        !label || !/^[\w.-]+(?:\/[\w.-]+)*$/u.test(path) || /(?:^|\/)\.\.(?:\/|$)/u.test(path) ||
        !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start)) {
        throw new Error("Invalid research source: " + id);
      }
    }
  }
  const ids = comparison.projects;
  if (ids.length < 2 || new Set(ids).size !== ids.length ||
      ids.some((id) => !chapters[id] || byId.get(id)?.module !== "inference") ||
      !comparison.benchmark || !comparison.rows.length ||
      comparison.rows.some((row) => row.length !== ids.length + 1 || row.some((cell) => !cell))) {
    throw new Error("Invalid inference research comparison");
  }
}

function isTextPair(pair) {
  return Array.isArray(pair) && pair.length === 2 &&
    pair.every((value) => typeof value === "string" && value.trim());
}

function validChapterVisual(visual, maxStep) {
  if (!visual?.title || !Number.isInteger(visual.after) || visual.after < 1 || visual.after > maxStep) return false;
  switch (visual.type) {
    case "table":
      return visual.columns?.length >= 2 && visual.columns.every(Boolean) &&
        visual.rows?.length >= 2 && visual.rows.every((row) =>
          row.length === visual.columns.length && row.every(Boolean));
    case "budget":
      return visual.slices?.length >= 2 && visual.slices.every(([label, count]) =>
        label && Number.isSafeInteger(count) && count > 0);
    case "tree":
      return isTextPair(visual.root) && visual.branches?.length >= 2 && visual.branches.every(isTextPair);
    default:
      return false;
  }
}
