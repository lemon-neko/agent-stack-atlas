import { atlasEdges, atlasNodes } from "./explorer.mjs";
import { preparationPrecisions } from "./model-preparation.mjs";

export const simulationScenarios = {
  cold: { label: "冷启动 · 全链路", description: "加载模型、运行带工具的 Agent，再从旁路采集轨迹。" },
  chat: { label: "普通对话", description: "复用已启动的模型服务，观察首个 Token 与流式回复。" },
  tools: { label: "Agent Tool Calling", description: "同一个请求经历两轮模型调用和一次隔离工具执行。" },
  concurrency: { label: "多请求并发", description: "观察排队、连续批处理和 KV 页回收。" },
  evaluation: { label: "Agent Evaluation", description: "由数据集驱动 Agent，读取 Trace 并对照回归基线。" },
};

export const simulationProfiles = {
  small: { label: "小型 GQA", layers: 24, heads: 4, headDim: 128 },
  gqa: { label: "典型 GQA", layers: 32, heads: 8, headDim: 128 },
  large: { label: "大型 GQA", layers: 80, heads: 8, headDim: 128 },
  mha: { label: "MHA 对照", layers: 32, heads: 32, headDim: 128 },
};

export const simulationPrecisions = preparationPrecisions;
export const simulationBackends = {
  CUDA: { slots: 2, reserve: 1.25, memory: "设备显存" },
  Metal: { slots: 2, reserve: 1, memory: "统一内存" },
  CPU: { slots: 1, reserve: .5, memory: "主存" },
};

export const defaultSimulationConfig = {
  scenario: "cold", parameters: 7, precision: "INT4", backend: "CUDA", capacity: 12,
  inputTokens: 512, outputTokens: 8, concurrency: 3, profile: "gqa",
};

const pageTokens = 16;
const gibibyte = 2 ** 30;
const deploymentNodes = ["weights", "backend", "precision", "loader", "init"];
const runtimeNodes = ["api", "tokenizer", "scheduler", "runner", "sampling", "stream", "device", "cache"];

function clampSimulation(value, min, max, fallback, integer = true) {
  const number = Number(value);
  if (value === null || value === "" || !Number.isFinite(number)) return fallback;
  const bounded = Math.min(max, Math.max(min, number));
  return integer ? Math.round(bounded) : bounded;
}

export function normalizeSimulationConfig(input = {}) {
  const defaults = defaultSimulationConfig;
  return {
    scenario: Object.hasOwn(simulationScenarios, input.scenario) ? input.scenario : defaults.scenario,
    precision: Object.hasOwn(simulationPrecisions, input.precision) ? input.precision : defaults.precision,
    backend: Object.hasOwn(simulationBackends, input.backend) ? input.backend : defaults.backend,
    profile: Object.hasOwn(simulationProfiles, input.profile) ? input.profile : defaults.profile,
    parameters: clampSimulation(input.parameters, .1, 400, defaults.parameters, false),
    capacity: clampSimulation(input.capacity, .25, 512, defaults.capacity, false),
    inputTokens: clampSimulation(input.inputTokens, 1, 32768, defaults.inputTokens),
    outputTokens: clampSimulation(input.outputTokens, 1, 64, defaults.outputTokens),
    concurrency: clampSimulation(input.concurrency, 1, 8, defaults.concurrency),
  };
}

export function estimateSimulation(config) {
  const precision = simulationPrecisions[config.precision];
  const profile = simulationProfiles[config.profile];
  const backend = simulationBackends[config.backend];
  const weights = config.parameters * 1e9 * precision / 8 / gibibyte;
  const kvBytesPerToken = 2 * profile.layers * profile.heads * profile.headDim * 2;
  const pageGiB = kvBytesPerToken * pageTokens / gibibyte;
  // Reserve for the maximum two-turn context in the tool scenario, including a toy tool result.
  const toolContext = ["cold", "tools", "evaluation"].includes(config.scenario) ? 64 : 0;
  const sequencePages = Math.ceil((config.inputTokens + toolContext + config.outputTokens) / pageTokens);
  const required = weights + backend.reserve + sequencePages * pageGiB;
  const slots = Math.max(0, Math.min(backend.slots, Math.floor((config.capacity - weights - backend.reserve) / (sequencePages * pageGiB))));
  return { weights, kvBytesPerToken, pageGiB, pageTokens, sequencePages, required, slots, reserve: backend.reserve, memory: backend.memory, profile };
}

const examplePieces = ["先", "核对", "推理", "后端", "与", "可用", "显存", "。", "再", "检查", "权重", "精度", "与", "缓存", "预算", "。"];
const samplePiece = (index) => examplePieces[index % examplePieces.length];

export function buildSimulationRun(input = {}) {
  const config = normalizeSimulationConfig(input);
  const estimate = estimateSimulation(config);
  const cold = config.scenario === "cold";
  const offline = config.scenario === "evaluation";
  const hasTools = cold || offline || config.scenario === "tools";
  const traceId = "atlas-" + config.scenario;
  const rootSpan = traceId + "-root";
  const events = [];
  const spans = [];
  let parentSpanId = rootSpan;
  let clock = 1;

  const fitWeights = estimate.weights + estimate.reserve <= config.capacity;
  const ready = !cold && fitWeights;
  const initial = {
    modelReady: ready, loaded: ready ? estimate.weights : 0, reserve: ready ? estimate.reserve : 0,
    context: [], turn: 0, tool: "", queue: [], batch: [], finished: [], pages: {}, emitted: [],
    generated: 0, streamed: 0, stage: "等待执行", verdict: null, error: "",
  };

  function add(eventType, target, title, duration, options = {}) {
    const { at = clock, edgeId, input = "", output = "", patch = {}, result = "completed" } = options;
    const relatedEdge = atlasEdges[edgeId];
    if (edgeId && !relatedEdge) throw new Error("Unknown simulation edge " + edgeId);
    const targetNodeId = relatedEdge?.target ?? target;
    const eventId = traceId + "-" + (events.length + 1);
    const event = {
      eventId, timestamp: at, end: at + duration, duration, eventType, title,
      domainId: eventType.startsWith("evaluation.") ? "evaluation" : atlasNodes[targetNodeId].domain, sourceNodeId: relatedEdge?.source ?? targetNodeId,
      targetNodeId, payload: { input, output, patch }, traceId, parentSpanId, edgeId, result,
    };
    events.push(event);
    if (options.at === undefined) clock = event.end + 1;
    return event;
  }

  function span(name, callback) {
    const group = { id: traceId + "-span-" + (spans.length + 1), parentSpanId, name, start: clock };
    spans.push(group);
    parentSpanId = group.id;
    callback();
    group.end = clock - 1;
    parentSpanId = group.parentSpanId;
  }

  function finish() {
    events.sort((a, b) => a.timestamp - b.timestamp);
    const totalMs = Math.max(...events.map(({ end }) => end));
    spans.unshift({ id: rootSpan, parentSpanId: null, name: simulationScenarios[config.scenario].label, start: 0, end: totalMs });
    const steps = [...new Set([0, ...events.map(({ timestamp }) => timestamp), totalMs])];
    const boundaries = [...new Set([...steps, ...events.map(({ end }) => end)])].sort((a, b) => a - b);
    const cue = [{ time: 0, playMs: 0 }];
    for (const [i, time] of steps.entries()) {
      if (!i) continue;
      const previous = cue[i - 1];
      const gap = time - previous.time;
      cue.push({ time, playMs: previous.playMs + Math.max(130, Math.min(780, gap * 2.5)) });
    }
    return { config, estimate, traceId, events, spans, initial, steps, boundaries, cue, totalMs, totalPlayMs: cue.at(-1).playMs };
  }

  function allocation(pairs) {
    return Object.fromEntries(pairs.map(([id, tokens]) => [id, { tokens, blocks: Math.ceil(tokens / pageTokens) }]));
  }

  function failure(node, message, output) {
    add("resource.failed", node, message, 520, {
      result: "failed", input: `${config.capacity} GiB ${estimate.memory}`, output,
      patch: { error: output, stage: "内存预算不足" },
    });
  }

  if (cold) {
    span("模型部署", () => {
      add("deployment.weights", "weights", "获取模型权重", 410, { input: config.parameters + "B 参数", output: "权重、配置和分词器" });
      add("deployment.backend", "backend", "选择硬件与后端", 180, { edgeId: "artifact", input: config.backend, output: `${config.capacity} GiB ${estimate.memory}` });
      add("deployment.precision", "precision", "确定权重精度", 160, { edgeId: "choose", input: config.precision, output: `理论权重 ${estimate.weights.toFixed(2)} GiB` });
      if (!fitWeights) {
        failure("loader", "无法加载模型", "权重与运行空间超出容量。可降低权重精度、选择更小的模型或增加可用内存。");
        return;
      }
      add("deployment.load", "loader", "加载权重到设备", 570, { edgeId: "load", input: config.precision + " 权重", output: "权重驻留设备内存", patch: { loaded: estimate.weights } });
      add("deployment.init", "init", "初始化运行时", 370, { edgeId: "initialize", input: "已加载权重", output: "运行空间准备完成，服务就绪", patch: { reserve: estimate.reserve, modelReady: true } });
      add("deployment.ready", "api", "发布就绪信号", 190, { edgeId: "ready", input: "运行时就绪", output: "可接收后续请求", patch: { stage: "服务就绪" } });
    });
  } else if (!fitWeights) {
    failure("loader", "配置下无法复用服务", "理论权重与运行空间超出容量。可降低权重精度或增加可用内存。");
  }
  if (!fitWeights) return finish();
  if (!estimate.slots) {
    failure("scheduler", "请求的 KV 缓存超出预算", "服务有足够空间加载权重，但无法容纳一条完整序列。可缩短输入或输出、选择更小的 KV 结构，或增加内存。");
    return finish();
  }

  function queueModel(contextTokens, label) {
    add("inference.request", "api", label, 130, { edgeId: "submit", input: `${contextTokens} 个输入 Token`, output: "生成请求已进入服务" });
    add("inference.tokenize", "tokenizer", "编码输入 Token", 85, { edgeId: "tokenize", input: "模型上下文", output: `${contextTokens} 个示例 Token` });
    add("inference.queue", "scheduler", "请求排队", 110, { edgeId: "queue", result: "queued", output: "请求 A 等待调度", patch: { queue: ["A"], stage: "等待调度" } });
    add("inference.prefill", "runner", "Prefill 读取输入", 220, { edgeId: "dispatch", input: `${contextTokens} 个输入 Token`, output: "批次 A 进入前向计算", patch: { queue: [], batch: ["A"], pages: allocation([["A", contextTokens]]), stage: "Prefill" } });
    add("inference.cache.allocate", "cache", "记录输入 KV 页", 105, { edgeId: "cacheUse", input: "Prefill 的注意力中间状态", output: `${Math.ceil(contextTokens / pageTokens)} 页` });
  }

  function runAgent() {
    const prompt = "比较本地推理部署的两个关键约束";
    const userContext = ["用户问题"];
    const fullContext = ["系统提示词", "会话历史", ...userContext, ...(hasTools ? ["工具定义"] : [])];
    add("request.arrive", "context", "接收用户请求", 145, { edgeId: "enter", input: prompt, patch: { context: userContext } });
    const assembled = add("agent.context", "loop", "组装第 1 轮上下文", 135, { edgeId: "assemble", input: "消息、历史与系统约束", output: fullContext.join(" · "), patch: { context: fullContext, turn: 1 } });
    add("trace.agent", "trace", "旁路采集 Agent 轨迹", 390, { at: assembled.timestamp + 50, edgeId: "harnessTrace", output: "异步记录上下文事件" });
    if (hasTools) {
      span("模型调用 · 第 1 轮", () => {
        queueModel(config.inputTokens, "发起第 1 轮模型调用");
        add("agent.tool_decision", "sampling", "模型选择只读工具", 160, { edgeId: "logits", output: "lookup_docs({ topic: '部署' })", patch: { stage: "工具决策" } });
        add("inference.tool_stream", "stream", "返回结构化调用", 115, { edgeId: "emit", output: "工具名和参数" });
        add("agent.tool_handoff", "loop", "解析工具调用", 115, { edgeId: "result", patch: { pages: {}, batch: [] }, output: "释放首轮请求的 KV 页" });
      });
      span("工具执行", () => {
        add("agent.tool_call", "tools", "调用只读资料查询", 145, { edgeId: "adapt", input: "lookup_docs", output: "工具参数已校验", patch: { tool: "已校验 · 等待执行" } });
        add("agent.sandbox", "sandbox", "隔离执行工具", 260, { edgeId: "isolated", output: "示例资料查询完成", patch: { tool: "在隔离环境中运行" } });
        add("agent.observe", "memory", "保存 Observation", 115, { edgeId: "observation", input: "两条本地示例资料", output: "Observation 写入会话", patch: { tool: "Observation 已保存" } });
      });
      add("agent.recall", "context", "读取工具结果", 125, { edgeId: "recall", output: "准备第 2 轮上下文" });
      add("agent.context", "loop", "组装第 2 轮上下文", 135, { edgeId: "assemble", input: "原任务与工具结果", patch: { context: [...fullContext, "工具观察"], turn: 2 } });
    }
    const inputTokens = config.inputTokens + (hasTools ? 64 : 0);
    const emitted = [];
    span("模型调用 · " + (hasTools ? "第 2 轮" : "第 1 轮"), () => {
      queueModel(inputTokens, hasTools ? "用工具结果再次调用模型" : "用已启动服务生成回答");
      const servingStart = clock;
      for (let i = 0; i < config.outputTokens; i++) {
        if (i > 0) add("inference.decode", "runner", "Decode · 第 " + (i + 1) + " 个 Token", 38, {
          edgeId: "iterate", input: "上一 Token 与已有 KV", patch: { stage: "Decode", pages: allocation([["A", inputTokens + i]]) },
        });
        add("inference.sample", "sampling", "采样 Token " + (i + 1), 42, { edgeId: "logits", output: samplePiece(i), patch: { generated: i + 1 } });
        emitted.push(samplePiece(i));
        const packet = add("inference.stream", "stream", "流式输出 Token " + (i + 1), 65, { edgeId: "emit", output: samplePiece(i) });
        add("agent.stream", "loop", "Harness 接收增量", 43, { at: packet.timestamp + 9, edgeId: "result", output: samplePiece(i) });
        add("app.stream", "app", "应用显示第 " + (i + 1) + " 个片段", 38, {
          at: packet.timestamp + 23, edgeId: "delivery", output: samplePiece(i), patch: { emitted: [...emitted], streamed: i + 1 },
        });
      }
      add("trace.inference", "trace", "并行采集推理遥测", 230, { at: servingStart + 12, edgeId: "servingTrace", output: "记录生成事件和时长" });
      add("agent.model_result", "loop", "汇总模型回复", 132, { edgeId: "result", patch: { stage: "回复完成" } });
      add("app.response", "app", "将回复交给应用", 154, { edgeId: "delivery", output: emitted.join("") });
      add("inference.cache.release", "cache", "回收请求的 KV 页", 126, { input: "请求 A 已完成", output: "缓存页可重新分配", patch: { pages: {}, batch: [], finished: ["A"] } });
    });
    return emitted.join("");
  }

  function runBatch() {
    const requests = Array.from({ length: config.concurrency }, (_, i) => ({
      id: String.fromCharCode(65 + i), emitted: 0,
      target: i % 2 === 1 ? Math.max(1, Math.ceil(config.outputTokens / 2)) : config.outputTokens,
    }));
    let waiting = [...requests];
    let active = [];
    const completed = [];
    let generated = 0;
    const stride = Math.ceil(config.outputTokens / 12);
    const batchIds = (items) => items.map(({ id }) => id);
    const state = () => ({
      queue: batchIds(waiting), batch: batchIds(active), finished: batchIds(completed),
      pages: allocation(active.map(({ id, emitted }) => [id, config.inputTokens + emitted])), generated,
    });
    add("inference.tokenize", "tokenizer", "接收并编码多条请求", 125, { edgeId: "tokenize", input: batchIds(requests).join(" · ") });
    add("inference.queue", "scheduler", "请求进入队列", 140, { edgeId: "queue", result: "queued", patch: state() });
    const start = clock;
    for (let round = 1; waiting.length || active.length; round++) {
      const newcomers = waiting.splice(0, estimate.slots - active.length);
      active.push(...newcomers);
      if (newcomers.length) add("inference.batch.admit", "scheduler", "加入批次 · " + batchIds(newcomers).join("、"), 145, {
        output: "运行批次 " + batchIds(active).join("、"), patch: { ...state(), stage: "连续批处理" },
      });
      const work = Object.fromEntries(active.map(({ id }) => [id, newcomers.some((request) => request.id === id) ? "P" : "D"]));
      add("inference.batch.tick", "runner", "调度迭代 " + round, newcomers.length ? 164 : 70, {
        edgeId: "dispatch", input: Object.keys(work).join(" · "), output: newcomers.length ? "新请求 Prefill，留存请求 Decode" : "批次内请求继续 Decode",
        patch: { ...state(), work, iteration: round },
      });
      let produced = 0;
      for (const request of active) {
        const tokens = Math.min(stride, request.target - request.emitted);
        request.emitted += tokens;
        produced += tokens;
      }
      generated += produced;
      add("inference.batch.sample", "sampling", "批次采样 · " + produced + " 个 Token", 45, {
        edgeId: "logits", patch: state(),
      });
      add("inference.batch.stream", "stream", "按请求分发生成增量", 55, {
        edgeId: "emit", output: batchIds(active).join(" · "), patch: { streamed: generated },
      });
      add("inference.batch.stream", "stream", "分发本轮 Token", 61, { edgeId: "emit", output: batchIds(active).join(" · "), patch: state() });
      const done = active.filter(({ emitted, target }) => emitted === target);
      if (done.length) {
        completed.push(...done);
        active = active.filter(({ emitted, target }) => emitted < target);
        add("inference.cache.release", "cache", "完成并释放 · " + batchIds(done).join("、"), 125, {
          output: "释放已完成序列的 KV 页", patch: { ...state(), work: {} },
        });
      }
    }
    add("trace.inference", "trace", "异步收集服务指标", 370, { at: start + 30, edgeId: "servingTrace", output: "记录队列与服务运行轨迹" });
  }

  if (!fitWeights) return finish();
  if (!estimate.slots) {
    failure("scheduler", "可用空间不足以接纳单条请求", "模型可加载，但单条序列的 KV 预算超出剩余空间。可缩短输入或输出长度，也可增加可用内存。");
    return finish();
  }

  if (offline) {
    add("evaluation.dataset", "dataset", "载入离线数据集", 170, { input: "固定的部署比较样本", output: "为同一输入定义 3 条断言" });
    add("evaluation.dispatch", "app", "数据集驱动任务", 135, { edgeId: "datasetRun", output: "通过应用入口执行样本" });
  }
  if (config.scenario === "concurrency") {
    span("并发服务", runBatch);
    add("evaluation.metrics", "metrics", "汇总并发服务指标", 150, {
      edgeId: "traceMetrics", input: "已采集的服务运行轨迹", output: "汇总各请求输出、调度轮次和 KV 回收",
    });
    return finish();
  }
  let response;
  span("Agent 任务", () => { response = runAgent(); });
  const checks = [
    { label: "说明推理后端", passed: response.includes("后端") },
    { label: "提到显存容量", passed: response.includes("显存") },
    { label: "给出显存估算", passed: /\d\s*(?:GB|GiB)/u.test(response) },
  ];
  const verdict = { score: checks.filter(({ passed }) => passed).length, total: checks.length, baseline: 1, checks };

  const evaluationOrigin = Math.max(2, clock - (offline ? 0 : 105));
  add("evaluation.score", "evaluator", "基于 Trace 异步评分", 230, {
    at: evaluationOrigin, edgeId: "traceCheck", input: "执行 Trace 与参考断言", output: `通过 ${verdict.score} / ${verdict.total} 项`,
    patch: { verdict },
  });
  add("evaluation.metrics", "metrics", "聚合任务指标", 150, { at: evaluationOrigin + 231, edgeId: "measure", output: "保留逐项评分和失败原因" });
  if (offline) add("evaluation.regression", "regression", "与基线运行比较", 190, {
    at: evaluationOrigin + 382, edgeId: "compare", input: `基线 ${verdict.baseline} / 3、当前 ${verdict.score} / 3`, output: "已保留逐项断言结果",
    patch: { verdict: { ...verdict, compared: true } },
  });
  return finish();
}

export function readSimulationFrame(run, time) {
  const data = { ...run.initial };
  const nodes = {};
  const completedEdges = new Set();
  const active = [];
  let event;
  if (run.config.scenario !== "cold") for (const id of deploymentNodes) nodes[id] = "skipped";
  for (const item of run.events) {
    if (item.timestamp > time) break;
    Object.assign(data, item.payload.patch);
    event = item;
    const running = time < item.end && item.result !== "failed" && item.result !== "queued";
    nodes[item.targetNodeId] = running ? "running" : item.result;
    if (running) active.push(item);
    if (item.edgeId && time >= item.end) completedEdges.add(item.edgeId);
  }
  if (data.error) {
    for (const id of runtimeNodes) nodes[id] ??= "skipped";
  }
  for (const item of active) nodes[item.targetNodeId] = "running";
  const kvBlocks = Object.values(data.pages).reduce((sum, { blocks }) => sum + blocks, 0);
  const used = data.loaded + data.reserve + kvBlocks * run.estimate.pageGiB;
  return { time, data, nodes, active, completedEdges, event, kvBlocks, used };
}

function lastAtOrBefore(items, needle) {
  let low = 0;
  let high = items.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (items[middle] <= needle) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function createSimulationEngine(initialRun) {
  let run = initialRun;
  let time = 0;
  let playMs = 0;
  let speed = 1;
  let playing = false;
  let boundary = -1;
  let snapshot;
  let cueTimes;
  let cuePlays;

  function load(next) {
    run = next;
    cueTimes = run.cue.map(({ time }) => time);
    cuePlays = run.cue.map(({ playMs }) => playMs);
    seek(0);
    playing = false;
    boundary = -1;
  }

  function seek(nextTime) {
    time = Math.max(0, Math.min(run.totalMs, nextTime));
    const i = lastAtOrBefore(cueTimes, time);
    const a = run.cue[i];
    const b = run.cue[i + 1];
    playMs = b ? a.playMs + (b.playMs - a.playMs) * (time - a.time) / (b.time - a.time) : a.playMs;
  }

  function advance(realMs) {
    if (!playing) return;
    playMs = Math.min(run.totalPlayMs, playMs + Math.max(0, realMs) * speed);
    const i = lastAtOrBefore(cuePlays, playMs);
    const a = run.cue[i];
    const b = run.cue[i + 1];
    time = b ? a.time + (b.time - a.time) * (playMs - a.playMs) / (b.playMs - a.playMs) : a.time;
    if (time >= run.totalMs) playing = false;
  }

  function step(direction) {
    const i = lastAtOrBefore(run.steps, time);
    const next = i + Math.sign(direction);
    seek(run.steps[Math.max(0, Math.min(run.steps.length - 1, next))]);
  }

  function read() {
    const nextBoundary = lastAtOrBefore(run.boundaries, time);
    if (nextBoundary !== boundary) {
      snapshot = readSimulationFrame(run, time);
      boundary = nextBoundary;
    }
    return { ...snapshot, time, playMs, playing, run, boundary, speed };
  }

  load(initialRun);
  return {
    load, seek, advance, step, read,
    play: () => { if (time < run.totalMs) playing = true; },
    pause: () => { playing = false; },
    setSpeed: (value) => { speed = clampSimulation(value, .5, 4, 1, false); },
  };
}
