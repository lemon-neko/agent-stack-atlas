export const explorerScopes = {
  app: "应用",
  harness: "Harness",
  tools: "工具",
  inference: "推理",
  compute: "算力",
  evaluation: "评测旁路",
};

export const atlasWorld = { width: 1060, height: 626 };

export const atlasDomains = {
  harness: { label: "Agent Harness", subtitle: "组装上下文 · 驱动任务循环", box: [24, 88, 718, 164] },
  inference: { label: "本地部署与推理", subtitle: "把模型变成服务 · 调度在线请求", box: [24, 272, 718, 334] },
  evaluation: { label: "Agent Evaluation", subtitle: "在线采集 · 异步评分 · 离线测试", box: [766, 88, 270, 518] },
};

export const atlasGroups = [
  { domain: "inference", label: "Deployment", note: "启动前准备", box: [42, 322, 210, 264] },
  { domain: "inference", label: "Inference Runtime", note: "服务就绪后处理请求", box: [268, 322, 456, 264] },
];

function component(label, code, domain, box, description, mechanism, projects = []) {
  return { label, code, domain, box, description, mechanism, projects };
}

const harnessProjects = ["deepseek-harness", "codex", "deepagents", "openhands"];
const servingProjects = ["tensorrt-llm", "vllm", "sglang", "llama-cpp", "ollama", "mlx-lm"];

export const atlasNodes = {
  app: component("User / Application", "请求入口 · 流式输出", "app", [274, 14, 220, 48], "提交任务并接收流式输出。评测数据集也可以从同一个应用边界发起请求。"),
  context: component("Context Builder", "构造模型输入", "harness", [48, 144, 159, 48], "组织系统提示词、用户消息、历史、工具定义和当前观察。", "context", harnessProjects),
  loop: component("Agent Loop", "调用与决策", "harness", [268, 144, 160, 48], "解析模型输出，选择执行工具或结束。把工具观察放回上下文后发起下一轮模型调用。", "loop", harnessProjects),
  tools: component("Tools", "接口与参数", "harness", [536, 133, 158, 42], "将结构化调用路由到已允许的工具。可通过 MCP、内置适配器或外部 API 执行。", "loop", ["deepseek-harness", "goose", "opencode", "codex"]),
  sandbox: component("Sandbox", "隔离执行环境", "harness", [536, 199, 158, 39], "在需要隔离的工具操作中限制权限并执行。纯对话可以跳过该路径。", "loop", ["openhands", "codex", "deepagents"]),
  memory: component("State & Memory", "保存会话与观察", "harness", [268, 207, 160, 32], "保存工具观察、消息与运行状态，供后续循环使用。", "context", ["deepseek-harness", "goose", "deepagents", "openhands"]),
  weights: component("模型权重", "Checkpoint", "inference", [56, 357, 182, 33], "获取权重、配置与分词器。权重是部署输入。", "loading", servingProjects),
  backend: component("硬件与后端", "Backend", "inference", [56, 402, 182, 33], "根据设备和引擎支持选择运行后端。示例只估算内存与并发条件。", "loading", servingProjects),
  precision: component("精度选择", "Precision", "inference", [56, 447, 182, 33], "核对已有权重的存储精度及设备兼容性。", "loading", servingProjects),
  loader: component("模型加载", "Model Loading", "inference", [56, 492, 182, 33], "将所选精度的权重加载到设备可用内存，校验运行空间预算。", "loading", servingProjects),
  init: component("运行时初始化", "Runtime Init", "inference", [56, 537, 182, 33], "预留运行空间并完成服务启动。后续请求复用已启动的运行时。", "loading", servingProjects),
  api: component("Serving API", "接入与参数校验", "inference", [287, 357, 124, 44], "接收生成请求并维护请求标识，进入引擎的编码与调度路径。", "scheduler", servingProjects),
  tokenizer: component("Tokenizer", "文本与 Token", "inference", [436, 357, 124, 44], "在进入调度前把输入编码成 Token，流式输出时将生成 Token 解码。", "tokens", ["tensorrt-llm", "vllm", "sglang", "llama-cpp"]),
  scheduler: component("Scheduler", "队列与动态合批", "inference", [585, 357, 124, 44], "根据运行槽位及 KV 预算接纳请求，回收结束的请求，再补入等待队列。", "scheduler", ["tensorrt-llm", "vllm", "sglang"]),
  runner: component("Model Runner", "Prefill / Decode", "inference", [585, 441, 124, 46], "使用模型权重和可用计算资源执行前向计算，分别处理输入序列和续写迭代。", "tokens", [...servingProjects, "pytorch"]),
  sampling: component("Sampling", "逐个选出 Token", "inference", [436, 441, 124, 46], "从模型输出分布选择下一个 Token，再传往流式输出或用于下一轮计算。", "tokens", ["tensorrt-llm", "vllm", "sglang", "llama-cpp"]),
  stream: component("Streaming", "增量回传", "inference", [287, 441, 124, 46], "按请求把已生成的 Token 组织成有序增量，返回给 Harness 或应用。", "tokens", ["tensorrt-llm", "vllm", "sglang", "ollama"]),
  device: component("计算设备", "GPU / CPU", "inference", [436, 530, 124, 37], "提供算子计算与设备内存。虚线表示模型执行依赖这项资源。", "loading", [...servingProjects, "pytorch"]),
  cache: component("KV Cache", "分页分配 / 回收", "inference", [585, 530, 124, 37], "保存注意力 K/V。按页为序列分配，随生成增长，请求结束后释放。", "cache", ["tensorrt-llm", "vllm", "sglang", "llama-cpp"]),
  trace: component("Trace", "运行遥测", "evaluation", [787, 143, 228, 51], "从应用、Harness 和推理服务异步收集结构化事件及时长。", "evaluation", ["inspect-ai", "deepeval", "harbor"]),
  dataset: component("Dataset", "离线样本", "evaluation", [787, 230, 228, 48], "提供固定输入与参考断言，用于驱动可重复的离线执行。", "evaluation", ["inspect-ai", "deepeval", "promptfoo", "ragas"]),
  evaluator: component("Evaluator", "质量评分", "evaluation", [787, 315, 228, 48], "用规则、指标或评审模型评估结果，产出断言与可读理由。", "evaluation", ["deepeval", "inspect-ai", "ragas", "promptfoo"]),
  metrics: component("Metrics", "汇总信号", "evaluation", [787, 400, 228, 48], "汇总任务质量、错误率及推理时长等信号，作为问题定位依据。", "evaluation", ["deepeval", "inspect-ai", "ragas"]),
  regression: component("Regression", "版本对照", "evaluation", [787, 485, 228, 48], "将同一数据集上的当前结果与基线比较，定位新增失败样本。", "evaluation", ["promptfoo", "deepeval", "inspect-ai"]),
};

export const atlasFlowKinds = {
  request: { label: "请求", style: "实线" },
  response: { label: "响应", style: "实线" },
  control: { label: "控制", style: "长虚线" },
  observation: { label: "观测", style: "点线" },
  dependency: { label: "资源依赖", style: "短虚线" },
};

// Routing lanes stay distinct where the online and deployment paths meet.
function edge(source, target, kind, d, label) {
  return { source, target, kind, d, label };
}

export const atlasEdges = {
  enter: edge("app", "context", "request", "M 350 62 V 74 H 110 V 142", "任务"),
  assemble: edge("context", "loop", "request", "M 207 168 H 266"),
  adapt: edge("loop", "tools", "control", "M 428 164 H 477 V 154 H 534", "工具分支"),
  isolated: edge("tools", "sandbox", "control", "M 615 175 V 197"),
  observation: edge("sandbox", "memory", "response", "M 536 223 H 430"),
  recall: edge("memory", "context", "control", "M 268 223 H 125 V 194", "再组装"),
  submit: edge("loop", "api", "request", "M 428 180 H 459 V 314 H 349 V 355", "模型请求"),
  artifact: edge("weights", "backend", "control", "M 147 390 V 400"),
  choose: edge("backend", "precision", "control", "M 147 435 V 445"),
  load: edge("precision", "loader", "control", "M 147 480 V 490"),
  initialize: edge("loader", "init", "control", "M 147 525 V 535"),
  ready: edge("init", "api", "dependency", "M 238 553 H 260 V 379 H 285", "服务就绪"),
  tokenize: edge("api", "tokenizer", "request", "M 411 379 H 434"),
  queue: edge("tokenizer", "scheduler", "request", "M 560 379 H 583"),
  dispatch: edge("scheduler", "runner", "control", "M 647 401 V 439"),
  logits: edge("runner", "sampling", "response", "M 585 455 H 562"),
  iterate: edge("sampling", "runner", "control", "M 560 475 H 583"),
  emit: edge("sampling", "stream", "response", "M 436 464 H 413"),
  result: edge("stream", "loop", "response", "M 349 441 V 418 H 275 V 307 H 446 V 187 H 430"),
  delivery: edge("loop", "app", "response", "M 382 144 V 64", "回复"),
  cacheUse: edge("runner", "cache", "dependency", "M 647 487 V 528"),
  compute: edge("device", "runner", "dependency", "M 560 549 H 573 V 477 H 583"),
  harnessTrace: edge("loop", "trace", "observation", "M 409 144 V 123 H 752 V 157 H 785", "Agent 轨迹"),
  servingTrace: edge("api", "trace", "observation", "M 411 366 H 422 V 352 H 753 V 181 H 785", "推理遥测"),
  traceCheck: edge("trace", "evaluator", "observation", "M 1015 169 H 1025 V 339 H 1017"),
  traceMetrics: edge("trace", "metrics", "observation", "M 1015 183 H 1030 V 434 H 1017"),
  datasetCheck: edge("dataset", "evaluator", "control", "M 899 278 V 313"),
  datasetRun: edge("dataset", "app", "control", "M 1015 254 H 1047 V 38 H 496", "离线任务"),
  measure: edge("evaluator", "metrics", "observation", "M 899 363 V 398"),
  compare: edge("metrics", "regression", "control", "M 899 448 V 483"),
};

export const atlasMechanisms = {
  context: { label: "上下文组装", node: "context" },
  loop: { label: "Agent Loop", node: "loop" },
  loading: { label: "模型加载与内存", node: "loader" },
  scheduler: { label: "排队与连续批处理", node: "scheduler" },
  tokens: { label: "Prefill / Decode", node: "runner" },
  cache: { label: "KV Cache 分页", node: "cache" },
  evaluation: { label: "Trace 与回归评测", node: "evaluator" },
};

export function projectExplorerScopes(project) {
  if (project.module === "inference") return ["inference", "compute"];
  if (project.module === "evaluation") return ["evaluation"];
  return ["harness", "tools"];
}

export function projectArchitectureNodes(project) {
  const matches = Object.entries(atlasNodes).filter(([, node]) => node.projects.includes(project.id)).map(([id]) => id);
  if (matches.length) return matches;
  return { harness: ["context", "loop", "tools"], inference: ["api", "runner"], evaluation: ["dataset", "evaluator"] }[project.module] ?? [];
}
