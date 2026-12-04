export const preparationCheckpoint = "HuggingFaceTB/SmolLM2-135M-Instruct";
export const preparationModelConfig = {
  architectures: ["LlamaForCausalLM"],
  model_type: "llama",
  hidden_size: 576,
  intermediate_size: 1536,
  num_hidden_layers: 30,
  num_attention_heads: 9,
  num_key_value_heads: 3,
  vocab_size: 49152,
  max_position_embeddings: 8192,
  rms_norm_eps: 1e-5,
  rope_theta: 100000,
  hidden_act: "silu",
  tie_word_embeddings: true,
  torch_dtype: "bfloat16",
};

const { hidden_size: hidden, vocab_size: vocabulary, intermediate_size: intermediate,
  num_attention_heads: queryHeads, num_key_value_heads: kvHeads } = preparationModelConfig;
const headSize = hidden / queryHeads;

export const preparationComponents = {
  ids: ["Input Token IDs", "整数序列标记已编码的文本。", "[B, T] 整数 → [B, T] 整数", "vocab_size 决定 ID 上界"],
  embedding: ["Token Embedding", "按每个 Token ID 从权重表中取出一行向量。", `[B, T] → [B, T, ${hidden}]`, "vocab_size · hidden_size"],
  block: ["Transformer Blocks × 30", "每层在原有表示上加入注意力与前馈更新。形状不变，内容逐层变化。", `[B, T, ${hidden}] → [B, T, ${hidden}]`, "num_hidden_layers"],
  preNorm: ["Pre-Norm", "RMSNorm 在子层计算前调整向量尺度。第二处 RMSNorm 位于注意力残差与 FFN 之间。", `[B, T, ${hidden}] → [B, T, ${hidden}]`, "hidden_size · rms_norm_eps"],
  attention: ["Self-Attention", "Q 与可见位置的 K 比较，再对 V 加权聚合。因果掩码限制模型读取未来位置，RoPE 为 Q/K 编入位置。", `Q [B, ${queryHeads}, T, ${headSize}] · K/V [B, ${kvHeads}, T, ${headSize}] → [B, T, ${hidden}]`, "num_attention_heads · num_key_value_heads · rope_theta"],
  residual: ["Residual Add", "把子层输出逐元素加回子层之前的表示。注意力与 FFN 分别有一条这样的旁接路径。", `[B, T, ${hidden}] + [B, T, ${hidden}] → [B, T, ${hidden}]`, "hidden_size"],
  ffn: ["FFN / SwiGLU", "上投影经门控激活后做逐元素乘法，再下投影回隐藏维度。Dense 示例对每个 Token 使用同一组权重。", `[B, T, ${hidden}] → [B, T, ${intermediate}] → [B, T, ${hidden}]`, "intermediate_size · hidden_act"],
  moe: ["Router + Experts", "路由根据每个 Token 的向量选出 Top-k 专家，仅计算被选中的专家并加权汇合。", "[B, T, H] → 路由分数 [B, T, E] → [B, T, H]", "专家数 E · 每 Token 专家数 k（对照结构）"],
  finalNorm: ["Final Normalization", "所有 Decoder Blocks 结束后，再做一次 RMSNorm。", `[B, T, ${hidden}] → [B, T, ${hidden}]`, "rms_norm_eps"],
  head: ["LM Head", "把每个位置的隐藏向量投影为词表分数。本例重用 Embedding 权重，推理时通常取目标位置的分数供采样。", `[B, T, ${hidden}] → [B, T, ${vocabulary}]`, "tie_word_embeddings · vocab_size"],
  logits: ["Logits", "模型给每个候选 Token 的未归一化分数。后续采样选择下一个 Token。", `[B, T, ${vocabulary}] 分数`, "vocab_size"],
};

export const preparationTensorSamples = [
  ["model.embed_tokens.weight", [vocabulary, hidden], "embedding", ["head"]],
  ["model.layers.0.input_layernorm.weight", [hidden], "preNorm"],
  ["model.layers.0.self_attn.q_proj.weight", [queryHeads * headSize, hidden], "attention"],
  ["model.layers.0.self_attn.k_proj.weight", [kvHeads * headSize, hidden], "attention"],
  ["model.layers.0.mlp.up_proj.weight", [intermediate, hidden], "ffn"],
  ["model.norm.weight", [hidden], "finalNorm"],
].map(([name, shape, componentId, sharedBy = []]) => {
  const parameters = shape.reduce((total, dimension) => total * dimension, 1);
  return { name, shape, componentId, sharedBy, dtype: "BF16", parameters, bytes: parameters * 2 };
});

export const preparationPrecisions = { FP32: 32, FP16: 16, BF16: 16, INT8: 8, INT4: 4 };
export const preparationSizes = [1, 7, 14, 32, 70];
export const preparationLabDefaults = { parametersB: 7, precision: "BF16", capacityGB: 16, backend: "CUDA" };

export function estimatePreparationWeight(parametersB, precision) {
  return parametersB * 1e9 * preparationPrecisions[precision] / 8;
}

const preparationExampleParameterCount = vocabulary * hidden + hidden +
  preparationModelConfig.num_hidden_layers * (2 * hidden * (queryHeads + kvHeads) * headSize +
    3 * hidden * intermediate + 2 * hidden);

export function createDeploymentPackage(plan = preparationLabDefaults) {
  const { parametersB, precision, capacityGB, backend } = plan;
  return {
    schemaVersion: 1,
    referenceModel: {
      checkpoint: preparationCheckpoint,
      configuration: { ...preparationModelConfig },
      parameterCount: preparationExampleParameterCount,
      weights: { files: ["model.safetensors"], format: "safetensors", precision: "BF16", quantization: null },
      tokenizerAssets: ["tokenizer.json", "tokenizer_config.json"],
      chatTemplate: { file: "tokenizer_config.json", field: "chat_template" },
      generationConfiguration: "generation_config.json",
    },
    deploymentPlan: {
      kind: "theoretical",
      parameterCount: parametersB * 1e9,
      weightPrecision: precision,
      estimatedWeightBytes: estimatePreparationWeight(parametersB, precision),
      quantization: preparationPrecisions[precision] < 16 ? { algorithm: null, bits: preparationPrecisions[precision] } : null,
      targetDevice: { backend, capacityBytes: capacityGB * 1e9 },
    },
  };
}

export function symmetricPreparationQuantization(values, bits) {
  const limit = 2 ** (bits - 1) - 1;
  const max = Math.max(0, ...values.map(Math.abs));
  const scale = max ? max / limit : 1;
  const rows = values.map((value) => {
    const code = Math.max(-limit, Math.min(limit, Math.round(value / scale)));
    const restored = code * scale;
    return { value, code, restored, error: Math.abs(restored - value) };
  });
  return { scale, zeroPoint: 0, limit, rows };
}

const preparationSpecialTokens = { "<|im_start|>": 256, "<|im_end|>": 257 };

export function prepareTeachingTokens(text) {
  const messages = [{ role: "system", content: "Reply briefly." }, { role: "user", content: text }];
  // Keep user text in a literal segment. The toy tokenizer reserves role delimiters for the template.
  const segments = messages.flatMap(({ role, content }) => [
    ["<|im_start|>", true], [role + "\n" + content, false], ["<|im_end|>", true], ["\n", false],
  ]);
  segments.push(["<|im_start|>", true], ["assistant\n", false]);
  const encoder = new TextEncoder();
  const tokens = segments.flatMap(([content, special]) => {
    if (special) return [{ piece: content, ids: [preparationSpecialTokens[content]], special }];
    return Array.from(content, (piece) => ({ piece, ids: [...encoder.encode(piece)], special }));
  });
  const ids = tokens.flatMap((token) => token.ids);
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const decoded = decoder.decode(Uint8Array.from(tokens.flatMap((token) => token.special ? [] : token.ids)));
  return { messages, rendered: segments.map(([value]) => value).join(""), tokens, ids, decoded };
}

const preparationTensorHeader = {
  "model.embed_tokens.weight": { dtype: "BF16", shape: [vocabulary, hidden], data_offsets: [0, 2 * vocabulary * hidden] },
};

export const preparationFiles = [
  {
    id: "config", name: "config.json", type: "JSON", folder: "参考检查点",
    purpose: "告诉引擎使用哪种模型类，以及怎样构造每层的维度和注意力头。",
    stage: "准备校验 · 部署构造模型", related: ["weights"],
    sample: JSON.stringify(preparationModelConfig, null, 2),
  },
  {
    id: "weights", name: "model.safetensors", type: "Safetensors", folder: "参考检查点",
    purpose: "保存模型张量。文件开头记录 JSON 头长度，头部记录张量的 dtype、形状和相对数据偏移。",
    stage: "校验权重 · 部署加载", related: ["config"],
    sample: JSON.stringify(preparationTensorHeader, null, 2), tensors: true,
  },
  {
    id: "tokenizer", name: "tokenizer.json", type: "Tokenizers JSON", folder: "参考检查点",
    purpose: "记录分词管线、词表和合并规则，定义文本和 ID 的转换。",
    stage: "准备配套校验 · 在线编码和解码", related: ["tokenizer-config"],
    sample: JSON.stringify({ model: { type: "BPE", vocab: "…", merges: "…" }, pre_tokenizer: "…", decoder: "…" }, null, 2),
  },
  {
    id: "tokenizer-config", name: "tokenizer_config.json", type: "JSON", folder: "参考检查点",
    purpose: "记录分词器加载选项、特殊 Token 与聊天模板。本例的模板在 chat_template 字段中。",
    stage: "准备核对 · 运行时格式化 Messages", related: ["tokenizer", "template"],
    sample: JSON.stringify({ chat_template: "<|im_start|>{{ role }}\n{{ content }}<|im_end|>\n…", eos_token: "<|im_end|>" }, null, 2),
  },
  {
    id: "generation", name: "generation_config.json", type: "JSON", folder: "参考检查点",
    purpose: "提供生成默认值，例如停止 Token 或采样设置。请求可在引擎允许的范围内覆盖。",
    stage: "加载默认生成配置 · 在线采样", related: ["config", "tokenizer-config"],
    sample: JSON.stringify({ bos_token_id: 1, eos_token_id: 2, pad_token_id: 2 }, null, 2),
  },
  {
    id: "index", name: "model.safetensors.index.json", type: "JSON", folder: "可选打包形式",
    purpose: "依靠 weight_map 定位每个张量所在分片。此处沿用同一个模型的张量名模拟拆分。",
    stage: "部署定位分片", related: ["shard-one", "shard-two"],
    sample: JSON.stringify({ weight_map: {
      "model.embed_tokens.weight": "model-00001-of-00002.safetensors",
      "model.norm.weight": "model-00002-of-00002.safetensors",
    } }, null, 2),
  },
  {
    id: "shard-one", name: "model-00001-of-00002.safetensors", type: "Safetensors 分片", folder: "可选打包形式",
    purpose: "保存部分张量。拆分是文件组织策略，分片中的张量仍然按 Safetensors 格式存放。",
    stage: "部署分片加载", related: ["index", "shard-two"],
    sample: JSON.stringify(preparationTensorHeader, null, 2),
  },
  {
    id: "shard-two", name: "model-00002-of-00002.safetensors", type: "Safetensors 分片", folder: "可选打包形式",
    purpose: "保存另一部分张量。相对数据偏移从各自文件的数据区起点算起。",
    stage: "部署分片加载", related: ["index", "shard-one"],
    sample: JSON.stringify({ "model.norm.weight": { dtype: "BF16", shape: [hidden], data_offsets: [0, hidden * 2] } }, null, 2),
  },
  {
    id: "template", name: "chat_template.jinja", type: "Jinja", folder: "可选打包形式",
    purpose: "一些仓库把聊天格式单独存成 Jinja 文件。加载时要确认引擎或框架会读取哪个位置。",
    stage: "准备模板 · 在线请求格式化", related: ["tokenizer-config"],
    sample: "{% for message in messages %}\n<|im_start|>{{ message.role }}\n{{ message.content }}<|im_end|>\n{% endfor %}",
  },
  {
    id: "gguf", name: "smollm2-135m-instruct.gguf", type: "GGUF 容器", folder: "可选打包形式",
    purpose: "交付给支持 GGUF 的工具。容器中可携带结构、Tokenizer 元数据及不同类型的张量。",
    stage: "模型转换 · GGUF 运行时加载", related: ["config", "weights", "tokenizer"],
    sample: "general.architecture = llama\nllama.embedding_length = 576\nllama.block_count = 30\ntokenizer.ggml.tokens = […]\ntensors = […]",
  },
];

export const preparationFormatComparison = [
  ["文件组织", "独立权重文件，可通过 JSON 索引分片", "同一容器可打包结构、张量和分词元数据，也支持分片交付"],
  ["张量存储", "JSON 头记录 dtype、shape 与数据偏移", "张量描述符记录维度、GGML 类型与偏移"],
  ["模型元数据", "少量字符串元数据，模型结构通常读外部 config.json", "规格定义带类型的键值元数据，含架构或上下文长度等"],
  ["Tokenizer", "一般随独立 JSON 或词表文件交付", "可随容器保存词表、特殊 Token 或聊天模板等元数据"],
  ["运行时", "Transformers 与多种 HF 检查点推理引擎", "llama.cpp 及其他支持对应 GGUF 类型的引擎"],
  ["量化", "容器存放张量，具体算法、打包布局和量化元数据由工具约定", "支持 GGML 的多种块量化类型，转换时可选浮点或量化权重"],
];

// Keep the live simulation untouched. Its form accepts capacity in GiB, while the plan stores bytes.
export function deploymentSimulationFields({ deploymentPlan }) {
  return {
    parameters: deploymentPlan.parameterCount / 1e9,
    precision: deploymentPlan.weightPrecision,
    backend: deploymentPlan.targetDevice.backend,
    capacity: deploymentPlan.targetDevice.capacityBytes / 2 ** 30,
  };
}
