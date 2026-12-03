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
}
