function sourceLabTimeline(rows, duration, cursor = duration) {
  const chart = atlasElement("div", undefined, "source-lab-gpu-chart");
  chart.setAttribute("role", "group");
  chart.setAttribute("aria-label", "教学执行时间轴，单位 Tick");
  for (const [label, bars] of rows) {
    const row = atlasElement("div", undefined, "source-lab-gpu-row");
    const track = atlasElement("div", undefined, "source-lab-gpu-track");
    track.style.setProperty("--ticks", duration);
    track.style.setProperty("--cursor", 100 * cursor / duration + "%");
    for (const bar of bars) {
      const marker = atlasElement("span", bar.label, "source-lab-gpu-bar");
      marker.style.setProperty("--start", 100 * bar.start / duration + "%");
      marker.style.setProperty("--extent", 100 * (bar.end - bar.start) / duration + "%");
      marker.dataset.kind = bar.kind;
      marker.dataset.future = String(bar.start > cursor);
      marker.title = bar.label + " · " + bar.start + "–" + bar.end + " Tick";
      track.append(marker);
    }
    row.append(atlasElement("strong", label), track);
    chart.append(row);
  }
  return chart;
}

function sourceLabCpuGpu(figure, inspect) {
  const space = atlasElement("div");
  const output = sourceLabReadout("source-lab-formula");
  const controls = atlasElement("div", undefined, "source-lab-controls");
  let synchronous = false;
  let tick = 0;
  let timer;
  const modes = sourceLabTabs([["async", "异步提交"], ["sync", "同步提交"]], (mode) => {
    stop();
    synchronous = mode === "sync";
    tick = 0;
    render();
    inspect("stream-python");
  });
  const next = atlasButton("推进一 Tick", () => {
    stop();
    tick++;
    render();
  });
  const playback = atlasButton("播放", () => {
    if (timer) {
      stop();
      return;
    }
    if (tick === cpuGpuTimeline(synchronous).duration) tick = 0;
    playback.textContent = "暂停";
    timer = window.setInterval(() => {
      if (!figure.isConnected || figure.closest("[hidden]")) {
        stop();
        return;
      }
      tick++;
      render();
      if (tick === cpuGpuTimeline(synchronous).duration) stop();
    }, 480);
    render();
  });
  function stop() {
    window.clearInterval(timer);
    timer = undefined;
    playback.textContent = "播放";
  }
  function render() {
    modes.select(synchronous ? "sync" : "async");
    const { cpu, gpu, duration } = cpuGpuTimeline(synchronous);
    const queued = gpu.filter(({ submitted, start }) => submitted <= tick && tick < start);
    const waits = gpu.filter(({ submitted, start }) => submitted < start)
      .map((task) => ({ ...task, label: task.id, start: task.submitted, end: task.start, kind: "queued" }));
    const cpuWaiting = cpu.filter(({ kind }) => kind === "wait").reduce((sum, { end, start }) => sum + Math.max(0, Math.min(end, tick) - start), 0);
    const overlap = cpu.some(({ start, end, kind }) => kind === "submit" && start <= tick && tick < end) &&
      gpu.some(({ start, end }) => start <= tick && tick < end);
    output.textContent = tick + " / " + duration + " Tick · CPU 累计等待 " + cpuWaiting +
      " Tick · 排队 " + (queued.map(({ label }) => label).join(", ") || "—") + (overlap ? " · CPU 提交与 GPU 执行重叠" : "");
    const queuedRows = waits.map((wait) => ["排队 " + wait.id, [wait]]);
    space.replaceChildren(sourceLabTimeline([["CPU", cpu], ...queuedRows, ["GPU 执行", gpu]], duration, tick));
    next.disabled = tick >= duration;
  }
  controls.append(next, playback, atlasButton("重置", () => { stop(); tick = 0; render(); }));
  const example = sourceLabCode("a = torch.randn(1024, 1024, device='cuda')\nb = a + 1\nc = b * 2\nd = c @ a");
  figure.append(example, modes.group, controls, space, output);
  render();
}

function sourceLabMultiStream(figure, inspect) {
  const streams = ["A", "B", "C"];
  const space = atlasElement("div");
  const output = sourceLabReadout("source-lab-formula");
  let tasks = [];
  let dependency = false;
  let slots = 2;
  const dependencyMode = sourceLabSelect("新任务依赖", [["free", "仅同流顺序"], ["previous", "等待上一提交"]], (mode) => {
    dependency = mode === "previous";
    inspect(dependency ? "stream-wait" : "stream-native");
  });
  const resources = sourceLabSelect("GPU 执行槽", [["2", "2 槽"], ["1", "1 槽"]], (value) => {
    slots = Number(value);
    render();
    inspect("stream-pool");
  });
  const controls = atlasElement("div", undefined, "source-lab-controls");
  const buttons = streams.map((stream, index) => atlasButton("提交 Kernel " + stream, () => {
    tasks.push({ id: stream + tasks.filter((task) => task.stream === stream).length, stream, duration: 4 + index,
      dependsOn: dependency ? tasks.at(-1)?.id : undefined });
    render();
    inspect(dependency ? "stream-wait" : "stream-native");
  }));
  controls.append(...buttons, atlasButton("清空", () => { tasks = []; render(); }));
  function render() {
    const schedule = scheduleStreamKernels(tasks, slots);
    const duration = Math.max(1, ...schedule.map(({ end }) => end));
    const host = schedule.map(({ id, submitted }) =>
      ({ label: id, start: submitted - 1, end: submitted, kind: "submit" }));
    const lanes = streams.map((stream) => ["Stream " + stream, schedule.filter((task) => task.stream === stream)]);
    const gpu = Array.from({ length: slots }, (_, index) => ["GPU 槽 " + (index + 1), schedule.filter(({ slot }) => slot === index)]);
    space.replaceChildren(sourceLabTimeline([["Host Thread", host], ...lanes, ...gpu], duration));
    output.textContent = schedule.length ? schedule.map(({ id, dependsOn, start, end }) =>
      id + (dependsOn ? " 等待 " + dependsOn : "") + " · " + start + "–" + end).join("  /  ") : "点选一个 Stream 提交任务。";
    for (const button of buttons) button.disabled = tasks.length >= 12;
  }
  figure.append(dependencyMode.field, "　", resources.field, controls, space, output);
  render();
}

function sourceLabEventQueue(figure, inspect) {
  const view = atlasElement("div");
  const output = sourceLabReadout("source-lab-formula");
  const comparison = sourceLabReadout("source-lab-formula");
  const options = atlasElement("div", undefined, "source-lab-controls");
  const controls = atlasElement("div", undefined, "source-lab-controls");
  const streams = sourceLabSelect("当前 Stream", [], () => {});
  const strategies = sourceLabSelect("查询策略", [["per-stream", "分组 FIFO"], ["global", "全局 FIFO"], ["scan", "全量扫描"]], () => render());
  let progress;
  let queue;
  let nextId;
  function addEvent(stream) {
    const id = "E" + nextId++;
    queue.push(queueCudaEvent(queue, progress, id, stream, "Block " + id));
  }
  function reset(bulk = false) {
    progress = { A: 0, B: 0, C: 0 };
    queue = [];
    nextId = 1;
    for (let i = 0; i < (bulk ? 100 : 2); i++) for (const stream of Object.keys(progress)) addEvent(stream);
    if (!bulk) progress.B = 1;
    output.textContent = bulk ? "已载入三条流各 100 个未完成 Event。" : "B 的队首已完成，A 与 C 未完成。";
    render();
  }
  const addStream = atlasButton("创建 Stream", () => {
    progress["S" + (Object.keys(progress).length + 1)] = 0;
    render();
  });
  const add = atlasButton("添加 Event", () => {
    addEvent(streams.select.value);
    render();
  });
  controls.append(addStream, add, atlasButton("推进当前流", () => {
    progress[streams.select.value]++;
    render();
  }), atlasButton("Poll 一次", () => {
    const report = pollCudaEvents(queue, progress, strategies.select.value);
    const consumed = new Set(report.completed.map(({ id }) => id));
    queue = queue.filter(({ id }) => !consumed.has(id));
    output.textContent = "本轮 Query " + report.queried.length + " 次 · 回收 " + new Set(report.completed.map(({ block }) => block)).size +
      " 个独立 Block · 被全局队首挡住的已完成 Event " + report.blocked.length;
    render();
    inspect("process-events");
  }), atlasButton("恢复演示", () => reset()), atlasButton("3 × 100 压力示例", () => reset(true)));
  function render() {
    const selected = streams.select.value;
    streams.select.replaceChildren();
    for (const [stream, tick] of Object.entries(progress)) {
      const option = atlasElement("option", stream + " · 进度 " + tick);
      option.value = stream;
      streams.select.append(option);
    }
    if (Object.hasOwn(progress, selected)) streams.select.value = selected;
    const report = pollCudaEvents(queue, progress, strategies.select.value);
    const blocked = new Set(report.blocked.map(({ id }) => id));
    const shown = atlasElement("div", undefined, "source-lab-queue");
    for (const stream of Object.keys(progress)) {
      const entries = queue.filter((event) => event.stream === stream);
      const lane = atlasElement("div", undefined, "source-lab-queue-row");
      lane.append(atlasElement("strong", stream + " · " + entries.length));
      for (const event of entries.slice(0, 8)) {
        const state = blocked.has(event.id) ? "blocked" : event.readyAt <= progress[stream] ? "ready" : "waiting";
        const token = atlasElement("span", event.id + (state === "blocked" ? " 阻塞" : state === "ready" ? " 完成" : " 等待"));
        token.dataset.eventState = state;
        lane.append(token);
      }
      if (entries.length > 8) lane.append(atlasElement("span", "另 " + (entries.length - 8) + " 个"));
      shown.append(lane);
    }
    view.replaceChildren(shown);
    const count = (strategy) => pollCudaEvents(queue, progress, strategy).queried.length;
    comparison.textContent = "当前队列若立刻查询 · 全局 FIFO " + count("global") + " 次 / 全量 " +
      count("scan") + " 次 / 分组 FIFO " + count("per-stream") + " 次";
    addStream.disabled = Object.keys(progress).length >= 8;
    add.disabled = queue.length >= 400;
  }
  options.append(strategies.field, streams.field);
  figure.append(atlasElement("p", "每个 Event 表示一个独立 Block。GPU 推进只更新进度，Poll 才处理完成的 Event。"),
    options, controls, view, comparison, output);
  reset();
}

function sourceLabSizeCall(figure, inspect) {
  const output = atlasElement("div");
  const controls = atlasElement("div", undefined, "source-lab-controls");
  const stages = atlasElement("div", undefined, "source-lab-controls");
  let index = 0;
  let mode = "0";
  const choices = sourceLabTabs([["0", "a.size(0)"], ["1", "a.size(1)"], ["all", "a.size()"]], (value) => {
    mode = value;
    selectStep(0);
  });
  const back = atlasButton("上一步", () => selectStep(index - 1));
  const next = atlasButton("下一步", () => selectStep(index + 1));
  controls.append(back, next);
  function selectStep(position, showEvidence = true) {
    index = position;
    const { result, steps } = tensorSizeTrace(mode);
    const step = steps[index];
    choices.select(mode);
    const points = steps.map((entry, stepIndex) => {
      const button = atlasButton(String(stepIndex + 1), () => {
        selectStep(stepIndex);
        stages.children[stepIndex].focus();
      });
      button.setAttribute("aria-label", "第 " + (stepIndex + 1) + " 步 " + entry.name);
      button.setAttribute("aria-pressed", String(stepIndex === index));
      return button;
    });
    stages.replaceChildren(...points);
    output.replaceChildren(sourceLabTerms([
      ["运行时", step.runtime], ["当前入口", step.name], ["输入", step.input],
      ["输出", step.output], ["底层数据复制", "0 B · 读取已有 Tensor 的元数据"], ["最终返回", result],
    ]));
    back.disabled = index === 0;
    next.disabled = index === steps.length - 1;
    if (showEvidence) inspect(step.ref);
  }
  figure.append(choices.group, stages, output, controls);
  selectStep(0, false);
}

const schemaInspectorFields = {
  func: ["算子 Schema", "带类型的签名字符串", "解析名称、参数和重载，供 API 与绑定生成使用。", "运行调用遵循该接口契约。"],
  device_check: ["设备检查策略", "策略枚举", "按策略生成包装里的设备检查。", "TensorIterator 等实现也可负责相应检查。"],
  variants: ["函数 / 方法形式", "形式列表", "选择生成的函数与 Tensor 方法入口。", "决定可以从哪些公开入口调用。"],
  dispatch: ["后端映射", "DispatchKey → 实现名", "生成或汇集相应后端的注册信息。", "Dispatcher 可按执行条件查找已注册的实现。"],
  tags: ["语义标签", "标签集合", "保留算子属性，供生成器和框架工具消费。", "供需要这些属性的组件读取。"],
  structured_delegate: ["结构化委托", "关联算子名", "由相关变体生成共用的元数据与实现接口。", "在适用后端复用结构化实现。"],
  python_module: ["Python 模块", "模块名称", "在指定模块中生成 Python 绑定。", "决定该入口的 Python 模块位置。"],
};

function sourceLabSchema(figure, inspect, refs) {
  const choices = [["relu-schema", "relu"], ["add-schema", "add.Tensor"], ["linear-schema", "linear"]];
  const fields = atlasElement("div", undefined, "source-lab-controls");
  const output = atlasElement("div");
  const code = atlasElement("pre", undefined, "source-lab-code source-lab-yaml");
  code.tabIndex = 0;
  function choose(ref, active = "func", showEvidence = true, focus = false) {
    operators.select(ref);
    const lines = refs[ref].code.split("\n");
    const keys = lines.map((line) => line.match(/^(?:- | {2})(\w+):/u)?.[1]).filter((key) => schemaInspectorFields[key]);
    const buttons = keys.map((key) => {
      const button = atlasButton(key, () => choose(ref, key, true, true));
      button.setAttribute("aria-pressed", String(key === active));
      return button;
    });
    fields.replaceChildren(...buttons);
    if (focus) fields.querySelector('[aria-pressed="true"]').focus();
    code.replaceChildren();
    let current;
    for (const line of lines) {
      current = line.match(/^(?:- | {2})(\w+):/u)?.[1] ?? current;
      const row = atlasElement("span", line + "\n");
      row.dataset.highlight = String(current === active);
      code.append(row);
    }
    const [label, type, generated, runtime] = schemaInspectorFields[active];
    output.replaceChildren(sourceLabTerms([["字段", active + " · " + label],
      ["数据类型", type], ["生成目标", generated], ["运行期", runtime]]));
    if (showEvidence) inspect(ref);
  }
  const operators = sourceLabTabs(choices, choose);
  figure.append(operators.group, fields, code, output);
  choose("relu-schema", "func", false);
}

function sourceLabVariants(figure, inspect) {
  const output = atlasElement("div");
  const alphaInput = sourceLabSelect("alpha", [["1", "1"], ["2", "2"], ["3", "3"]], () => render(variant));
  const configs = {
    functional: ["torch.add(a, b)", "add-schema", "add.Tensor → add.out"],
    "in-place": ["a.add_(b)", "add-inplace", "add_.Tensor → add.out"],
    out: ["torch.add(a, b, out=c)", "add-out", "add.out · Tensor(a!) out"],
  };
  let variant = "functional";
  const controls = sourceLabTabs(Object.entries(configs).map(([id, [label]]) => [id, label]), render);
  function render(value, showEvidence = true) {
    variant = value;
    controls.select(value);
    const { a, b, c, result } = addVariantDemo(value, Number(alphaInput.select.value));
    output.replaceChildren(sourceLabTerms([
      ["a", "[" + a.join(", ") + "]"], ["b", "[" + b.join(", ") + "]"],
      [value === "out" ? "c" : "新结果缓冲区", c ? "[" + c.join(", ") + "]" : "—"],
      ["返回对象", result], ["结构化关系", configs[value][2]],
    ]));
    if (showEvidence) inspect(configs[value][1]);
  }
  figure.append(controls.group, alphaInput.field, output);
  render("functional", false);
}

function sourceLabCodegen(figure, inspect, refs) {
  const stages = [
    ["声明", "add-out", "从结构化 add.out 与 ufunc_inner_loop 获取接口和循环信息。"],
    ["模型", "native-model", "NativeFunction 记录算子描述，BackendIndex 索引可用的后端实现。"],
    ["手写语义", "add-math", "保留单元素数学，生成器处理可复用包装。"],
    ["Python Binding", "python-gen", "按签名生成方法与函数入口。"],
    ["后端注册", "registration-gen", "根据生成目标输出 m.impl 调用。"],
    ["CPU / CUDA", "ufunc-files", "按构建模板派生 CPU wrapper、CPU kernel 与 CUDA wrapper 名。"],
  ];
  const area = atlasElement("div");
  const generated = atlasElement("div");
  const nameLabel = atlasElement("label", "算子名 ");
  const name = atlasElement("input");
  name.value = "add";
  name.maxLength = 28;
  nameLabel.append(name);
  name.addEventListener("input", updateGenerated);
  const backend = sourceLabSelect("后端", [["CPU", "CPU"], ["CUDA", "CUDA"]], updateGenerated);
  const form = atlasElement("div", undefined, "source-lab-controls");
  form.append(nameLabel, backend.field);
  const controls = sourceLabTabs(stages.map(([label], index) => [index, (index + 1) + " " + label]), activate);
  function activate(index, showEvidence = true) {
    const [title, key, description] = stages[index];
    controls.select(index);
    area.replaceChildren(atlasElement("h4", title), atlasElement("p", description));
    if (refs[key].code) area.append(atlasElement("p", "固定提交源码摘录", "source-lab-kicker"), sourceLabCode(refs[key].code));
    if (showEvidence) inspect(key);
  }
  function updateGenerated() {
    if (!/^[a-z_][a-z0-9_]{0,27}$/u.test(name.value)) {
      generated.replaceChildren(atlasElement("p", "算子名需使用小写字母、数字或下划线，且以字母或下划线开头。"));
      return;
    }
    const op = name.value;
    const target = backend.select.value.toLowerCase();
    generated.replaceChildren(sourceLabCode(
      "// 教学示意 · 接口与注册的关联\n" +
      "- func: " + op + ".Tensor(Tensor self, Tensor other) -> Tensor\n" +
      "  dispatch:\n    " + backend.select.value + ": " + op + "_" + target + "\n\n" +
      'm.impl("' + op + '.Tensor", TORCH_FN(' + op + "_" + target + "));",
    ));
  }
  figure.append(controls.group, area, atlasElement("h4", "模板推导实验"),
    atlasElement("p", "改算子名和后端，观察声明如何对应到注册示意。此示例只生成教学文本。"), form, generated);
  activate(0, false);
  updateGenerated();
}

function sourceLabBuildRuntime(figure, inspect) {
  const columns = atlasElement("div", undefined, "source-lab-object-branches");
  for (const [title, entries] of [
    ["Build Time", [["Schema", "add-schema"], ["TorchGen", "yaml-parse"], ["生成并编译接口 / 注册", "registration-gen"]]],
    ["Runtime", [["Python → C++ Operator API", "python-gen"], ["Dispatcher", "dispatcher-entry"],
      ["已注册实现 → 设备执行", "aten-sources"]]],
  ]) {
    const column = atlasElement("div", undefined, "source-lab-object-lane");
    column.append(atlasElement("strong", title), ...entries.map(([label, key]) => atlasButton(label, () => inspect(key))));
    columns.append(column);
  }
  figure.append(columns, atlasElement("p", "编译的注册代码将算子和实现加入分发表。运行期查表并执行。"));
}
