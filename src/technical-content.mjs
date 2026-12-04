function technicalModule(id, domainId, title, responsibility, nodeIds, contentStatus = "planned", kind) {
  return { id, parentId: domainId, domainId, title, responsibility, nodeIds, contentStatus, kind };
}

export const technicalDomains = {
  harness: [
    technicalModule("agent-interface", "harness", "Agent Interface", "接收任务与返回执行结果", ["app", "loop"]),
    technicalModule("context-engineering", "harness", "Context Engineering", "组装提示词、历史与工具定义", ["context"]),
    technicalModule("agent-runtime", "harness", "Agent Runtime", "推进决策、模型调用与工具循环", ["loop"]),
    technicalModule("tool-system", "harness", "Tool System", "定义工具接口、校验参数与路由调用", ["tools"]),
    technicalModule("sandbox", "harness", "Sandbox", "隔离工具执行与约束权限", ["sandbox"]),
    technicalModule("state-memory", "harness", "State & Memory", "保存任务状态与会话观察", ["memory"]),
    technicalModule("execution-reliability", "harness", "Execution Reliability", "管理失败、重试与恢复边界", ["loop", "memory"]),
    technicalModule("multi-agent", "harness", "Multi-Agent", "划分协作角色与协调任务交接", ["loop", "memory"]),
  ],
  evaluation: [
    technicalModule("evaluation-specification", "evaluation", "Evaluation Specification", "定义任务目标与通过条件", ["dataset", "evaluator"]),
    technicalModule("dataset-benchmark", "evaluation", "Dataset & Benchmark", "组织测试样本、参考答案与基准", ["dataset"]),
    technicalModule("evaluation-harness", "evaluation", "Evaluation Harness", "从数据集驱动可复现的任务执行", ["dataset", "app"]),
    technicalModule("observability", "evaluation", "Observability", "采集 Trace、Span 与运行遥测", ["trace"]),
    technicalModule("evaluators-scoring", "evaluation", "Evaluators & Scoring", "运行评分器与结构化断言", ["evaluator"]),
    technicalModule("agent-quality", "evaluation", "Agent Quality", "衡量任务结果与执行过程质量", ["evaluator", "metrics"]),
    technicalModule("performance-evaluation", "evaluation", "Performance Evaluation", "分析时延、吞吐与错误率", ["trace", "metrics"]),
    technicalModule("regression-analysis", "evaluation", "Regression & Analysis", "对比基线并定位新增失败", ["regression"]),
  ],
  inference: [
    { ...technicalModule("model-preparation", "inference", "Model Preparation", "把检查点、模型配置与分词资产整理成可供引擎读取的模型包。", ["weights", "precision"], "implemented", "lifecycle"),
      children: ["model-architecture", "model-artifacts", "model-io", "model-optimization"] },
    { ...technicalModule("model-deployment", "inference", "Model Deployment", "选择设备与后端，加载权重，初始化服务直至就绪。", ["backend", "precision", "loader", "init"], "confirmed", "lifecycle"),
      topics: ["Hardware & Backend", "Deployment Configuration", "Model Loading & Device Placement", "Runtime Initialization", "Serving Readiness"] },
    { ...technicalModule("inference-runtime", "inference", "Inference Runtime", "服务就绪后接收请求、调度计算，采样并流式返回。", ["api", "tokenizer", "scheduler", "runner", "sampling", "stream"], "confirmed", "lifecycle"),
      topics: ["Request Lifecycle", "Input Processing", "Scheduler & Batching", "Model Forward", "Prefill & Decode", "Sampling & Streaming"] },
    { ...technicalModule("resource-management", "inference", "Resource Management", "为模型权重、请求状态和缓存提供分配与回收策略。", ["weights", "loader", "cache"], "confirmed", "support"),
      topics: ["Model Weights Memory", "KV Cache", "Memory Allocation", "Paged Attention", "Prefix Caching", "Offloading"] },
    { ...technicalModule("hardware-acceleration", "inference", "Hardware & Acceleration", "以设备、后端、算子和执行策略支撑部署与推理。", ["backend", "runner", "device"], "confirmed", "support"),
      topics: ["Hardware Architecture", "Compute Backend", "Operators & Kernels", "Parallelism & Communication", "Speculative Decoding"] },
  ],
};

export const preparationSources = {
  model: ["SmolLM2-135M-Instruct · 模型库", "https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/main"],
  config: ["SmolLM2 · config.json", "https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/blob/main/config.json"],
  tokenizer: ["SmolLM2 · 模板与特殊 Token", "https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/blob/main/tokenizer_config.json"],
  template: ["Transformers · Chat Templates", "https://huggingface.co/docs/transformers/chat_templating"],
  llama: ["Transformers · Llama Pre-Norm Block", "https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/llama/modeling_llama.py#L626"],
  attention: ["Transformers · LlamaAttention", "https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/llama/modeling_llama.py#L275"],
  dense: ["Transformers · LlamaMLP", "https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/llama/modeling_llama.py#L229"],
  expert: ["Transformers · Mixtral 稀疏专家示例", "https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/mixtral/modeling_mixtral.py#L610"],
  tensor: ["Safetensors · 格式规范", "https://github.com/safetensors/safetensors#format"],
  gguf: ["GGML · GGUF 格式规范", "https://github.com/ggml-org/ggml/blob/master/docs/gguf.md"],
  conversion: ["llama.cpp · HF → GGUF", "https://github.com/ggml-org/llama.cpp/blob/master/convert_hf_to_gguf.py"],
  quantization: ["LLM Compressor · 算法与实现", "https://docs.vllm.ai/projects/llm-compressor/en/latest/"],
  tokenizers: ["Tokenizers · Encode / Decode", "https://huggingface.co/docs/tokenizers/main/en/api/tokenizer"],
};

export const preparationProjects = {
  transformers: ["Transformers", "模型结构、模型加载与聊天模板", "https://github.com/huggingface/transformers"],
  safetensors: ["Safetensors", "读取张量头部和权重数据", "https://github.com/huggingface/safetensors"],
  tokenizers: ["Tokenizers", "编码、解码与特殊 Token", "https://github.com/huggingface/tokenizers"],
  "llama-cpp": ["llama.cpp", "GGUF 转换与加载", "https://github.com/ggml-org/llama.cpp"],
  "llm-compressor": ["LLM Compressor", "部署前的量化与校准", "https://github.com/vllm-project/llm-compressor"],
};

export const preparationTopics = Object.fromEntries([
  {
    id: "model-architecture", title: "Model Architecture", subtitle: "模型结构",
    description: "给模型一串 Token ID，里面经历了什么才得到下一词的候选分数？",
    responsibility: "描述模型怎样把 Token ID 变成 Logits。",
    inputs: "模型配置、Token IDs、权重张量", outputs: "词表维度上的 Logits",
    why: "结构、配置与权重形状必须吻合，引擎才能正确还原模型计算。",
    how: "从 Embedding 开始，依次执行带残差的 Decoder Blocks，再由 LM Head 投影到词表。",
    tradeoffs: "GQA 让多组查询头共享 K/V。Dense 的执行路径固定，MoE 用路由和专家容量换取稀疏计算，增加调度与部署复杂度。",
    nodeIds: ["weights", "runner"], dependencies: ["model-artifacts", "model-io"],
    implementationRefs: ["transformers"], sourceRefs: ["config", "llama", "expert"], visualizationType: "transformer",
  },
  {
    id: "model-artifacts", title: "Model Artifacts", subtitle: "模型资产",
    description: "打开一个模型仓库，怎样快速判断哪些文件决定结构、权重和输入格式？",
    responsibility: "核对检查点中模型构造、权重加载、分词与生成所需的文件。",
    inputs: "模型仓库或 Checkpoint", outputs: "可定位的配置、张量、分词与模板资产",
    why: "仅拿到权重通常不足以搭建完整的聊天服务，引擎还需要知道如何构造模型与解释输入输出。",
    how: "先读配置，再找到权重文件或分片索引，并保留配套的 tokenizer 与生成配置。",
    tradeoffs: "独立文件便于组合与检查。GGUF 常把元数据和张量合在一个交付件中，引擎需要支持相应架构和量化类型。",
    nodeIds: ["weights", "loader"], dependencies: ["model-architecture"],
    implementationRefs: ["transformers", "safetensors", "llama-cpp"], sourceRefs: ["model", "tensor", "gguf"], visualizationType: "files",
  },
  {
    id: "model-io", title: "Input & Output", subtitle: "输入输出",
    description: "一句聊天消息怎么变成整数序列，模型产生的整数又怎样变回文字？",
    responsibility: "定义消息渲染、分词、特殊 Token 与解码的边界。",
    inputs: "带角色的 Messages、模板与分词资产", outputs: "Token IDs；生成序列可经解码得到文本",
    why: "角色标记和词表必须与模型期望一致，同一句用户内容在不同聊天格式下可能形成不同输入。",
    how: "模板先生成有角色边界的文本，Tokenizer 再编码为整数序列。Embedding 根据 ID 查找向量，进入前向计算。",
    tradeoffs: "模板和词表需要配套。自动再加一次特殊 Token 可能重复模板已有的标记。",
    nodeIds: ["tokenizer", "context", "stream"], dependencies: ["model-artifacts"],
    implementationRefs: ["transformers", "tokenizers", "llama-cpp"], sourceRefs: ["tokenizer", "template", "tokenizers"], visualizationType: "tokenizer",
  },
  {
    id: "model-optimization", title: "Model Optimization", subtitle: "精度与转换",
    description: "同一个 7B 模型换成 INT4 为什么变小，哪些成本和约束还在？",
    responsibility: "确定部署前的权重表示、量化方案及交付格式。",
    inputs: "原始权重、目标精度、设备条件；部分 PTQ 方法需要校准数据", outputs: "目标格式与精度的权重及其元数据",
    why: "设备内存有限，模型质量、兼容性与计算成本需要同时评估。",
    how: "先预算理论字节，再验证零点、Scale、布局、校准方式和引擎算子支持。",
    tradeoffs: "压缩会增加数值近似误差。真实速度还依赖访存、硬件、内核实现和反量化开销。",
    nodeIds: ["precision", "weights", "backend"], dependencies: ["model-artifacts", "hardware-acceleration"],
    implementationRefs: ["llm-compressor", "safetensors", "llama-cpp"], sourceRefs: ["quantization", "conversion", "gguf"], visualizationType: "precision",
  },
].map((topic) => [topic.id, { parentId: "model-preparation", domainId: "inference", contentStatus: "implemented", children: [], ...topic }]));

export function preparationTopicsForNode(nodeId) {
  return Object.values(preparationTopics).filter(({ nodeIds }) => nodeIds.includes(nodeId));
}
