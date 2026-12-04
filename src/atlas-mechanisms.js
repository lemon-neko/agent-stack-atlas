function formatAtlasGiB(value) {
  return value.toFixed(value >= 1 ? 2 : 3) + " GiB";
}

function atlasKeyValues(entries, className = "atlas-keyvals") {
  const list = atlasElement("dl", undefined, className);
  for (const [key, value] of entries) {
    list.append(atlasElement("dt", key), atlasElement("dd", value));
  }
  return list;
}

function atlasChips(values, className = "atlas-chips", fallback = "等待执行") {
  const list = atlasElement("ul", undefined, className);
  if (!values.length) list.append(atlasElement("li", fallback, "atlas-empty-chip"));
  for (const value of values) list.append(atlasElement("li", value));
  return list;
}

function renderAtlasSpans(container, frame, onEvent, domainFilter = "all", capturedOnly = false) {
  const { run, time } = frame;
  const titles = { app: "应用", harness: "Harness", inference: "推理与部署", evaluation: "评测旁路" };
  const events = run.events.filter((event) => (!capturedOnly || event.timestamp <= time) &&
    (domainFilter === "all" || event.domainId === domainFilter));
  const fragment = document.createDocumentFragment();
  for (const [domain, title] of Object.entries(titles)) {
    const relevant = events.filter(({ domainId }) => domainId === domain);
    if (!relevant.length) continue;
    const row = atlasElement("div", undefined, "atlas-span-row");
    row.dataset.domain = domain;
    row.append(atlasElement("span", title));
    const lanes = [];
    for (const event of relevant) {
      let lane = lanes.find(({ end }) => end <= event.timestamp);
      if (!lane) {
        lane = { track: atlasElement("div", undefined, "atlas-span-track"), end: 0 };
        lanes.push(lane);
      }
      lane.end = event.end;
      const item = atlasButton(undefined, () => onEvent(event), "atlas-span");
      item.dataset.span = event.eventId;
      item.setAttribute("aria-label", `${event.title}，模拟时长 ${event.duration} 毫秒`);
      item.title = `${event.title} · ${event.timestamp}–${event.end} ms`;
      item.style.setProperty("--at", event.timestamp * 100 / run.totalMs + "%");
      item.style.setProperty("--span", event.duration * 100 / run.totalMs + "%");
      item.toggleAttribute("data-future", event.timestamp > time);
      item.toggleAttribute("data-active", event.timestamp <= time && time < event.end);
      lane.track.append(item);
    }
    row.append(...lanes.map(({ track }) => track));
    fragment.append(row);
  }
  container.replaceChildren(fragment);
}

function renderAtlasMechanism(container, mechanism, frame, onEvent) {
  container.hidden = !mechanism;
  if (!mechanism) return;
  const { data, run, kvBlocks, used } = frame;
  const { config, estimate } = run;
  const heading = atlasElement("header", undefined, "atlas-mechanism-heading");
  heading.append(atlasElement("h3", atlasMechanisms[mechanism].label), atlasElement("span", "与执行时间轴同步"));
  const fragment = document.createDocumentFragment();
  fragment.append(heading);

  if (mechanism === "context") {
    const length = config.inputTokens + (data.turn > 1 ? 64 : 0);
    fragment.append(atlasKeyValues([["当前轮次", data.turn ? String(data.turn) : "等待请求"], ["示例输入长度", length + " Token"]]));
    const stack = atlasElement("ol", undefined, "atlas-context-stack");
    for (const field of ["系统提示词", "会话历史", "用户问题", "工具定义", "工具观察"]) {
      const item = atlasElement("li");
      item.toggleAttribute("data-present", data.context.includes(field));
      item.append(atlasElement("strong", field), atlasElement("span", data.context.includes(field) ? "已组装" : "未加入"));
      stack.append(item);
    }
    fragment.append(stack);
  }

  if (mechanism === "loop") {
    const turns = atlasElement("ol", undefined, "atlas-loop-steps");
    for (const [id, label, subtitle] of [
      ["context", "组装上下文", "系统提示词与当前状态"],
      ["loop", "调用模型 / 判断", "直接回复或进入工具分支"],
      ["sandbox", "工具与隔离执行", "返回结构化 Observation"],
      ["memory", "更新会话状态", "下一轮重新读取上下文"],
    ]) {
      const item = atlasElement("li");
      item.dataset.status = frame.nodes[id] ?? "idle";
      item.append(atlasElement("strong", label), atlasElement("small", subtitle), atlasElement("span", atlasStatusLabels[item.dataset.status]));
      turns.append(item);
    }
    fragment.append(atlasKeyValues([["模型轮次", String(data.turn)], ["工具", data.tool || "尚未调用"]]), turns,
      atlasElement("p", "工具结果写回 State & Memory 后，会沿控制流回到 Context Builder。", "atlas-mechanism-note"));
  }

  if (mechanism === "loading") {
    const segments = [["权重", data.loaded], ["运行空间", data.reserve], ["KV", kvBlocks * estimate.pageGiB]];
    const meter = atlasElement("div", undefined, "atlas-memory-meter");
    meter.setAttribute("role", "img");
    meter.setAttribute("aria-label", formatAtlasGiB(used) + " 已使用，总容量 " + config.capacity + " GiB");
    for (const [id, [, size]] of segments.entries()) {
      const part = atlasElement("span");
      part.dataset.segment = String(id);
      part.style.width = Math.min(100, size * 100 / config.capacity) + "%";
      meter.append(part);
    }
    fragment.append(atlasKeyValues([
      ["设备与精度", config.backend + " · " + config.precision],
      ["运行时", data.modelReady ? "就绪" : "未就绪"],
      ["预算", formatAtlasGiB(used) + " / " + config.capacity + " GiB"],
      ["权重估算", `${config.parameters}B × ${simulationPrecisions[config.precision]} bit ÷ 8`],
    ]), meter, atlasChips(segments.map(([label, value]) => label + " " + formatAtlasGiB(value))), atlasElement("p", "估算使用 GiB。运行空间是教学预留值，KV 按已占用页计入。", "atlas-mechanism-note"));
    if (data.error) fragment.append(atlasElement("p", data.error, "atlas-error"));
  }

  if (mechanism === "scheduler") {
    const queues = atlasElement("div", undefined, "atlas-queues");
    for (const [label, ids, mode] of [["等待", data.queue, "queued"], ["运行中", data.batch, "running"], ["已完成", data.finished, "completed"]]) {
      const lane = atlasElement("section");
      lane.dataset.status = mode;
      const requests = ids.map((id) => id + (data.work?.[id] && mode === "running" ? " · " + data.work[id] : ""));
      lane.append(atlasElement("h4", label + " · " + ids.length), atlasChips(requests, "atlas-queue-items", "空"));
      queues.append(lane);
    }
    fragment.append(atlasKeyValues([["调度迭代", data.iteration ? String(data.iteration) : "—"], ["可用运行槽", String(estimate.slots)]]), queues,
      atlasElement("p", "P 表示 Prefill，D 表示 Decode。每轮可接纳新请求，并回收已完成序列的缓存页。", "atlas-mechanism-note"));
  }

  if (mechanism === "tokens") {
    const ordinal = data.stage === "Decode" ? "Decode" : data.stage;
    const intro = "输入长度 " + (config.inputTokens + (data.turn > 1 ? 64 : 0)) + " Token";
    const output = data.emitted.length ? data.emitted.join("") : "等待流式输出";
    fragment.append(atlasKeyValues([["执行阶段", ordinal], ["输入", intro], ["已采样", String(data.generated)], ["已回传", String(data.streamed)]]));
    const samples = atlasElement("div", undefined, "atlas-token-line");
    samples.append(atlasElement("span", "生成片段"), atlasChips(data.emitted, "atlas-token-pieces", "尚未生成"), atlasElement("p", output));
    fragment.append(samples, atlasElement("p", "每个片段代表一次教学采样事件。实际模型的切分由分词器决定。", "atlas-mechanism-note"));
  }

  if (mechanism === "cache") {
    fragment.append(atlasKeyValues([
      ["已分配", kvBlocks + " 页 · " + formatAtlasGiB(kvBlocks * estimate.pageGiB)],
      ["页大小", estimate.pageTokens + " Token"],
      ["单 Token KV", (estimate.kvBytesPerToken / 1024).toFixed(0) + " KiB"],
    ]));
    const strip = atlasElement("div", undefined, "atlas-cache-strip");
    const allocations = Object.entries(data.pages);
    const stride = Math.max(1, Math.ceil(kvBlocks / 20));
    for (const [id, allocation] of allocations) {
      const row = atlasElement("div");
      const blocks = atlasElement("div", undefined, "atlas-cache-blocks");
      const amount = Math.ceil(allocation.blocks / stride);
      for (let i = 0; i < amount; i++) blocks.append(atlasElement("span"));
      row.append(atlasElement("span", `${id} · ${allocation.tokens} Token · ${allocation.blocks} 页`), blocks);
      strip.append(row);
    }
    if (!allocations.length) strip.append(atlasElement("p", "当前无占用页"));
    fragment.append(strip, atlasElement("p", `每格最多代表 ${stride} 页。估算假设 K/V 为 BF16，按参考结构的层数、KV 头数及头维度计算。`, "atlas-mechanism-note"));
  }

  if (mechanism === "evaluation") {
    const { verdict } = data;
    const trace = atlasElement("div", undefined, "atlas-mechanism-trace");
    fragment.append(
      atlasKeyValues([["Trace", run.traceId], ["任务评分", verdict ? `${verdict.score} / ${verdict.total}` : "等待评分"], ["回归对照", verdict?.compared ? `基线 ${verdict.baseline} / ${verdict.total} → 当前 ${verdict.score} / ${verdict.total}` : "离线评测场景提供基线"]]),
      trace,
      verdict ? atlasChips(verdict.checks.map(({ label, passed }) => (passed ? "通过 · " : "缺失 · ") + label))
        : atlasElement("p", "Trace 随执行到达，评分与汇总可在旁路异步进行。", "atlas-mechanism-note"),
    );
    renderAtlasSpans(trace, frame, onEvent, "all", true);
    if (!trace.childElementCount) trace.append(atlasElement("p", "等待采样事件", "atlas-mechanism-note"));
  }

  container.replaceChildren(fragment);
}
