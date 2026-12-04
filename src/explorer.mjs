export const explorerKinds = {
  request: { label: "请求", code: "REQUEST" },
  tool: { label: "工具与状态", code: "TOOL / STATE" },
  response: { label: "响应", code: "RESPONSE" },
  trace: { label: "评测与观测", code: "TRACE / EVAL" },
  retry: { label: "重试", code: "RETRY" },
};

export const explorerScopes = {
  app: "应用",
  harness: "Harness",
  tools: "工具",
  inference: "推理",
  compute: "算力",
  evaluation: "评测旁路",
};

export const explorerNodes = {
  app: ["用户应用", "Application", "app", "接收用户请求，管理交互和会话，把流式事件逐段显示为答案。"],
  harness: ["Agent Harness", "Context · Loop", "harness", "组装上下文，决定调用模型还是执行工具，并管理下一轮需要的状态。"],
  engine: ["推理服务", "Inference Server", "inference", "把模型请求转换为可调度的生成任务，组织 KV 缓存，再流式返回 token。"],
  gpu: ["模型与算力", "Model · GPU", "compute", "设备运行模型前向计算。Prefill 读取输入，Decode 利用已有缓存继续生成。"],
  tool: ["工具服务", "Tool Adapter", "tools", "把模型给出的工具调用解析成一次实际操作，通过适配器运行工具并返回结果。"],
  state: ["会话状态", "State Store", "harness", "保存消息、工具结果或目标进度，使下一轮推理能读到本轮已发生的事。"],
  observe: ["评测旁路", "Trace · Metrics", "evaluation", "独立采集输出、轨迹或服务指标。后台分析与离线评测可以使用这些数据。"],
  retrieval: ["知识检索", "Retrieval Index", "tools", "按查询匹配知识库中的片段，返回内容及来源，交给 Harness 注入上下文。"],
  workerA: ["架构研究员", "Worker A", "harness", "接收调度者下发的架构子任务，提交结构化的研究结果。"],
  workerB: ["部署研究员", "Worker B", "harness", "并行执行部署子任务，在自己的上下文里生成一份结果。"],
  dataset: ["测试集", "Dataset", "evaluation", "组织固定的输入、参考信息和预期条件，使版本之间的评测可以重复。"],
  runner: ["执行器", "Evaluation Runner", "harness", "用测试集驱动被测 Agent，记录回答和轨迹。"],
  judge: ["评分器", "Scoring", "evaluation", "把实际输出提交给断言、指标函数或评审模型，返回得分与解释。"],
  report: ["评测报告", "Report", "evaluation", "汇总样本得分和失败原因，帮助定位改动带来的行为变化。"],
  api: ["服务入口", "API · Tokenizer", "inference", "解析生成参数，将输入文本分词，并把内部请求提交给调度器。"],
  queue: ["请求队列", "Waiting Queue", "inference", "保存还未进入本轮计算的请求，等待调度资源和 KV 空间。"],
  scheduler: ["批次调度器", "Scheduler", "inference", "在每个调度轮次决定运行哪些请求，并分配需要的 KV 缓存。"],
  cache: ["KV 缓存", "KV Cache", "compute", "复用已经计算过的注意力中间状态。释放已结束请求的缓存可以接纳新请求。"],
  stream: ["流式输出", "Stream", "inference", "将同一批的输出按请求拆分、解码，并发回各客户端。"],
  waiting: ["等待队列", "Waiting Requests", "inference", "还没拿到运行槽位的新请求在这里等待下一轮调度。"],
  batch: ["运行中的批次", "Active Batch", "inference", "由本轮准备执行的请求组成。每轮可以移除已结束请求，并加入新请求。"],
  finished: ["已完成请求", "Finished Requests", "inference", "达到结束条件后离开批次，输出可以完成回传，缓存可以回收。"],
  weights: ["模型权重", "Checkpoint", "inference", "获取指定版本的权重、配置和分词器。三者需要与推理引擎兼容。"],
  device: ["硬件适配", "Device · Runtime", "compute", "核对设备能力、可用显存、驱动和推理后端支持的精度。"],
  quant: ["精度选择", "Precision", "inference", "根据显存和质量要求选择权重精度。量化配置要与设备及引擎支持匹配。"],
  load: ["加载模型", "Model Loader", "inference", "读取 checkpoint，初始化计算设备并将权重加载到对应的内存空间。"],
  reserve: ["分配显存", "Memory Pools", "compute", "为 KV 缓存和推理运行时预留空间，并保留可用余量。"],
};

export const explorerViews = {
  deploy: { label: "模型部署", positions: {
    weights: [17, 19], device: [50, 19], quant: [83, 19],
    load: [83, 50], reserve: [50, 50], engine: [50, 81],
  } },
  system: { label: "系统总览", positions: {
    app: [50, 14], harness: [50, 38], engine: [50, 62], gpu: [50, 86],
    tool: [17, 38], state: [17, 62], observe: [83, 50], retrieval: [17, 38],
    workerA: [17, 62], workerB: [83, 62],
    dataset: [17, 32], runner: [50, 32], judge: [83, 32], report: [83, 73],
  } },
  inference: { label: "推理组件", positions: {
    api: [50, 14], queue: [50, 38], scheduler: [50, 62], gpu: [50, 86],
    cache: [17, 62], stream: [83, 62],
  } },
  batching: { label: "连续批处理", positions: {
    waiting: [50, 14], batch: [50, 38], gpu: [50, 62], finished: [83, 38], cache: [17, 38],
  } },
};

function exampleEvent(node, kind, title, ms, input, output, flows = [], tokens = 0, state = {}) {
  return { node, kind, title, ms, input, output, flows, tokens, state };
}

const send = (from, to, kind = "request") => ({ from, to, kind });
const tokenEvents = (input, output, pieces = []) => [
  exampleEvent("gpu", "request", "Prefill 读取输入", 142, input, "填充 KV 缓存，产出首个 token。", [send("engine", "gpu")], 1, { cacheBlocks: [5, 0], pieces: pieces.slice(0, 1) }),
  exampleEvent("gpu", "response", "Decode 逐步生成", 367, "上一轮 token 与 KV 缓存", output, [], pieces.length ? pieces.length - 1 : 43, { cacheBlocks: [5, 3], pieces }),
  exampleEvent("harness", "response", "模型流式回传", 38, "GPU 产生的 token", "合并为文本增量，并转交应用。", [send("gpu", "engine", "response"), send("engine", "harness", "response")]),
  exampleEvent("app", "response", "应用显示答案", 21, "文本增量", output, [send("harness", "app", "response"), send("engine", "observe", "trace")]),
];

export const explorerScenarios = {
  deployment: {
    label: "把模型变成可调用的服务", short: "Build & Deploy", view: "deploy",
    task: "用一台带 16 GB 显存的设备，部署一个 7B 级模型。",
    events: [
      exampleEvent("weights", "request", "准备权重与分词器", 1600, "7B 级模型仓库", "权重、配置和分词器就位。", [], 0, { deviceMemory: [0, 0, 0], precision: "BF16 权重" }),
      exampleEvent("device", "request", "核对设备与后端", 380, "16 GB GPU、驱动与推理引擎", "确认引擎支持设备和 INT8 权重格式。", [send("weights", "device")]),
      exampleEvent("quant", "request", "选择 INT8 权重方案", 640, "约 14 GB 的 BF16 权重及兼容的量化版本", "示例选用约 7 GB 的 INT8 权重，为运行留出空间。", [send("device", "quant")], 0, { precision: "INT8 权重" }),
      exampleEvent("load", "request", "将权重加载到 GPU", 2200, "量化权重与模型配置", "示例中 GPU 已载入约 7 GB 权重。", [send("quant", "load")], 0, { deviceMemory: [7, 0, 0] }),
      exampleEvent("reserve", "request", "分配运行空间", 720, "已加载权重与显存预算", "预留 4 GB KV 池、2 GB 运行空间，余下 3 GB。", [send("load", "reserve")], 0, { deviceMemory: [7, 4, 2] }),
      exampleEvent("engine", "response", "预热并接受请求", 980, "模型、缓存与 API 配置", "执行一次预热，服务进入就绪状态。", [send("reserve", "engine", "response")], 0, { ready: true }),
    ],
  },
  tools: {
    label: "Agent 工具调用", short: "Tool calling", view: "system",
    task: "比较 vLLM 和 TensorRT-LLM 的部署侧重点。",
    events: [
      exampleEvent("app", "request", "收到比较请求", 13, "比较 vLLM 和 TensorRT-LLM 的部署侧重点", "交出用户消息和会话标识。", [send("app", "harness")], 0, { context: ["用户问题"] }),
      exampleEvent("harness", "request", "组织首轮上下文", 25, "用户消息、会话历史、工具 schema", "发送首轮模型请求。", [send("harness", "engine")], 0, { context: ["系统指令", "用户问题", "工具定义"], turn: 1 }),
      exampleEvent("gpu", "request", "模型选择查询工具", 192, "问题和可用工具", 'tool_call: search_docs({query: "vLLM TensorRT-LLM"})', [send("engine", "gpu")], 28),
      exampleEvent("harness", "tool", "收到结构化调用", 19, "模型返回 tool_call", "校验工具名与参数，准备发起查询。", [send("gpu", "engine", "response"), send("engine", "harness", "response")]),
      exampleEvent("tool", "tool", "查询部署资料", 126, 'search_docs("vLLM TensorRT-LLM")', "本次查询超时，工具还没有返回资料。", [send("harness", "tool", "tool")], 0, { toolStatus: "只读工具 · 查询超时" }),
      exampleEvent("tool", "retry", "重试一次查询", 94, "同一个只读查询，剩余重试次数 1", "重试成功，返回两条带来源的文档摘要。", [send("harness", "tool", "retry")], 0, { toolStatus: "只读工具 · 重试成功" }),
      exampleEvent("state", "tool", "工具结果写入会话", 12, "文档摘要与工具调用 ID", "追加 tool observation 到会话。", [send("tool", "state", "tool")], 0, { toolStatus: "会话 · 已保存工具结果" }),
      exampleEvent("harness", "tool", "读取状态，开始第二轮", 26, "原问题、首轮调用、工具结果", "把工具结果加入上下文，重新请求模型。", [send("state", "harness", "tool"), send("harness", "engine")], 0, { context: ["系统指令", "用户问题", "工具定义", "工具结果"], turn: 2 }),
      ...tokenEvents("第二轮上下文，包含两条资料", "vLLM 关注通用高吞吐服务。TensorRT-LLM 提供面向 NVIDIA GPU 的优化路径。", ["vLLM", " 关注", "通用高吞吐", "服务。", "TensorRT-LLM", " 提供", "面向 NVIDIA GPU", " 的优化路径。"]),
      exampleEvent("observe", "trace", "旁路归档轨迹", 17, "两轮模型调用、一次工具调用及其重试", "采集首 token 延迟和工具执行结果，供后续评估。", [send("harness", "observe", "trace")]),
    ],
  },
  chat: {
    label: "普通 LLM 对话", short: "Chat", view: "system", task: "用一句话解释 KV 缓存。",
    events: [
      exampleEvent("app", "request", "发送聊天消息", 12, "用一句话解释 KV 缓存", "将用户消息交给对话运行层。", [send("app", "harness")]),
      exampleEvent("harness", "request", "拼装对话上下文", 22, "系统指令与历史消息", "发送生成请求，携带采样参数。", [send("harness", "engine")]),
      exampleEvent("engine", "request", "请求进入调度队列", 35, "输入文本与生成参数", "完成分词并安排进入生成批次。"),
      ...tokenEvents("对话输入 token", "KV 缓存保存已算过的注意力中间状态，让模型续写时少重复计算。"),
    ],
  },
  rag: {
    label: "RAG 知识检索", short: "Retrieval", view: "system", task: "查部署手册，解释为什么服务会排队。",
    events: [
      exampleEvent("app", "request", "发送知识库查询", 12, "为什么服务会排队？", "交给检索增强工作流。", [send("app", "harness")]),
      exampleEvent("retrieval", "tool", "查询知识索引", 98, "部署服务排队与批次调度", "召回部署手册中有关资源和调度的段落。", [send("harness", "retrieval", "tool")]),
      exampleEvent("harness", "tool", "组织引用上下文", 24, "问题、相关段落及文档索引", "把可引用的内容放入模型上下文。", [send("retrieval", "harness", "tool"), send("harness", "engine")]),
      ...tokenEvents("用户问题与检索片段", "请求会等待可用的计算和缓存资源，然后由调度器安排进批次。"),
    ],
  },
  concurrency: {
    label: "高并发模型推理", short: "Serving", view: "inference", task: "三个请求先后进入服务，观察调度器如何分配批次。",
    events: [
      exampleEvent("api", "request", "接收并分词", 16, "请求 A、B", "提交两条内部请求。", [send("api", "queue")]),
      exampleEvent("queue", "request", "等待可用槽位", 74, "waiting: [A, B]", "有资源后，将 A、B 送给调度器。", [send("queue", "scheduler")]),
      exampleEvent("scheduler", "request", "分配 KV 空间", 23, "请求长度、可用页和 token 预算", "为 A、B 保留所需缓存。", [send("scheduler", "cache")]),
      exampleEvent("gpu", "request", "执行首轮批量计算", 126, "batch: [A, B]", "完成 Prefill，返回首个输出 token。", [send("scheduler", "gpu")], 2),
      exampleEvent("scheduler", "request", "新请求进入调度", 43, "A、B 仍在生成，新到请求 C", "检查槽位和缓存，准备在下一轮加入 C。", [send("queue", "scheduler")]),
      exampleEvent("gpu", "response", "运行更新后的批次", 164, "batch: [A, B, C]", "在示例中的同一调度轮次处理已有生成任务和新请求。", [send("scheduler", "gpu")], 18),
      exampleEvent("stream", "response", "按请求分别回传", 21, "A、B、C 的 token 增量", "解码并分别发回对应客户端。", [send("gpu", "stream", "response")]),
    ],
    detail: [
      exampleEvent("waiting", "request", "A、B 等待首轮调度", 25, "waiting: [A, B]", "把 A、B 加入运行批次。", [send("waiting", "batch")], 0, { batch: ["等待", "等待", "—"] }),
      exampleEvent("gpu", "request", "第 1 轮读取提示词", 110, "active: [A, B]", "A、B 执行 Prefill，各自生成首个 token。", [send("batch", "gpu")], 2, { batch: ["P", "P", "—"] }),
      exampleEvent("finished", "response", "B 离开批次", 15, "后续 Decode 中，B 先产生 EOS", "标记 B 完成，留出一个运行槽位。", [send("batch", "finished", "response")], 0, { batch: ["D", "结束", "等待"] }),
      exampleEvent("cache", "request", "回收 B 的缓存", 14, "B 持有的 KV 块", "释放可复用的缓存空间。", [send("batch", "cache")], 0, { batch: ["D", "释放", "等待"] }),
      exampleEvent("batch", "request", "C 进入空出的槽位", 31, "waiting: [C] · active: [A]", "active: [A, C]", [send("waiting", "batch")], 0, { batch: ["D", "—", "加入"] }),
      exampleEvent("gpu", "response", "同一轮执行 A、C", 125, "active: [A, C]", "A 继续 Decode，C 执行 Prefill。", [send("batch", "gpu")], 2, { batch: ["D", "—", "P"] }),
    ],
  },
  agents: {
    label: "Multi-Agent 协作", short: "Parallel agents", view: "system", task: "让两个研究员分别调查架构与部署，再汇总。",
    events: [
      exampleEvent("app", "request", "接收研究任务", 15, "调研架构设计与部署要求", "将目标交给 Supervisor。", [send("app", "harness")]),
      exampleEvent("harness", "request", "Supervisor 并行派工", 72, "总目标和两个 Worker 的能力", "同时分派架构与部署子任务。", [send("harness", "workerA", "tool"), send("harness", "workerB", "tool")]),
      exampleEvent("workerA", "tool", "收集架构结果", 169, "架构子任务", "Worker A 返回组件及依赖。", [send("workerA", "harness", "tool")]),
      exampleEvent("workerB", "tool", "收集部署结果", 45, "两个任务已同时启动，B 稍晚返回", "Worker B 返回部署条件。", [send("workerB", "harness", "tool")]),
      exampleEvent("harness", "tool", "合并子任务状态", 27, "A、B 两份独立结果", "整理共识与待验证问题，再交给模型整合。", [send("harness", "engine")]),
      ...tokenEvents("两份 Worker 报告", "合并报告包含组件职责、连接方式和部署要求。"),
    ],
  },
  evaluation: {
    label: "用执行轨迹验证回答", short: "Observe & Evaluate", view: "system", task: "回看同一条比较请求，用固定规则检查回答覆盖了哪些要点。",
    events: [
      exampleEvent("dataset", "trace", "加载参考样本", 22, "比较请求和三条覆盖规则", "定义可以重复执行的检查项。", [send("dataset", "runner", "trace")]),
      exampleEvent("runner", "trace", "读取旁路归档的 Trace", 30, "已完成的模型调用、工具结果和回答", "将同一条运行记录交给评测。", [], 0, { showTrace: true }),
      exampleEvent("judge", "trace", "逐项核对回答", 105, "实际回答和三条参考要点", "命中 2 项，缺少部署前核对兼容性的说明。", [send("runner", "judge", "trace")], 0, { scored: true }),
      exampleEvent("report", "trace", "保留回归样本", 24, "单样本 2 / 3 与缺项原因", "保存问题、轨迹与评分，供后续版本对比。", [send("judge", "report", "trace")]),
    ],
  },
};

export const lifecyclePhases = [
  { id: "deployment", label: "模型部署", scope: "inference" },
  { id: "tools", label: "Agent 与推理", scope: "harness" },
  { id: "evaluation", label: "评测与验证", scope: "evaluation" },
];

export function getExplorerTrace(scenario, view) {
  const events = view === "batching" ? scenario.detail : scenario.events;
  const edgeMap = new Map();
  const nodes = new Set();
  let elapsed = 0;
  let tokens = 0;
  let state = {};
  const timeline = events.map((event) => {
    nodes.add(event.node);
    for (const edge of event.flows) {
      nodes.add(edge.from);
      nodes.add(edge.to);
      edgeMap.set(explorerEdgeKey(edge), edge);
    }
    const start = elapsed;
    elapsed += event.ms;
    tokens += event.tokens;
    state = { ...state, ...event.state };
    return { ...event, state, start, elapsed, totalTokens: tokens };
  });
  return { nodes: [...nodes], edges: [...edgeMap.values()], timeline, elapsed };
}

export function explorerEdgeKey({ from, to, kind }) {
  return from + ">" + to + ":" + kind;
}

export function projectExplorerScopes(project) {
  if (project.module === "inference") return ["inference", "compute"];
  if (project.module === "evaluation") return ["evaluation"];
  return ["harness", "tools"];
}
