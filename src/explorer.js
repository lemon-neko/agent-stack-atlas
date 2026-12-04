function initExplorer({ projects, showProject, openCatalog }) {
  const get = (id) => document.getElementById(id);
  const root = get("stack-map");
  const canvas = get("explorer-graph");
  const edgeLayer = get("explorer-edges");
  const particleLayer = get("explorer-particles");
  const nodeLayer = get("explorer-nodes");
  const timeline = get("explorer-events");
  const seek = get("explorer-seek");
  const inspector = get("explorer-detail");
  const dataPanel = get("explorer-data");
  const mechanism = get("explorer-mechanism");
  const follow = get("explorer-follow");
  const play = get("stack-play");
  const rate = get("explorer-rate");
  const back = get("explorer-back");
  const next = get("stack-next");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const catalogModuleByScope = { harness: "harness", tools: "harness", inference: "inference", compute: "inference", evaluation: "evaluation" };
  const drilldown = { engine: "inference", scheduler: "batching" };
  const nodes = new Map();
  const paths = new Map();
  let selectedScenario = lifecyclePhases[0].id;
  let view = "deploy";
  let trace;
  let index = 0;
  let activeNode;
  let pinnedNode;
  let projectPreview;
  let locatedProject;
  let playing = false;
  let complete = false;
  let wholeLifecycle = false;
  let timer;
  let deadline;
  let remaining;
  let particles = [];
  let sceneTransition;

  function element(tag, text, className) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function action(text, onClick, className) {
    const item = element("button", text, className);
    item.type = "button";
    item.addEventListener("click", onClick);
    return item;
  }

  function svg(tag, attributes) {
    const shape = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    return shape;
  }

  const phaseButtons = lifecyclePhases.map(({ id, label, scope }, i) => {
    const item = action(undefined, () => openScene(id, explorerScenarios[id].view), "explorer-phase");
    item.dataset.scenario = id;
    item.dataset.scope = scope;
    item.append(element("small", String(i + 1).padStart(2, "0")), element("strong", label));
    return item;
  });
  const scenarioButtons = Object.entries(explorerScenarios).filter(([id]) => !lifecyclePhases.some((phase) => phase.id === id)).map(([id, scenario]) => {
    const item = action(undefined, () => openScene(id, scenario.view), "explorer-scenario-button");
    item.dataset.scenario = id;
    item.append(element("strong", scenario.label), element("small", scenario.short));
    return item;
  });
  const viewButtons = Object.entries(explorerViews).filter(([id]) => id === "inference" || id === "batching").map(([id, { label }]) => {
    const item = action(label, () => openView(id));
    item.dataset.view = id;
    return item;
  });

  function openView(id) {
    if (id === view) return;
    openScene("concurrency", id);
  }

  function openScene(id, level, resume = false) {
    if (trace && selectedScenario === id && view === level) return;
    const wasOpen = Boolean(trace);
    if (!resume) {
      pause();
      wholeLifecycle = false;
    }
    complete = false;
    remaining = undefined;
    selectedScenario = id;
    view = level;
    locatedProject = undefined;
    const scenario = explorerScenarios[id];
    trace = getExplorerTrace(scenario, level);
    root.dataset.view = level;
    root.dataset.scenario = id;
    index = 0;
    get("explorer-scenario").textContent = level === "batching" ? explorerViews[level].label : scenario.label;
    get("explorer-task").textContent = level === "batching" ? "观察 B 完成后，C 如何加入仍在运行的批次。" : scenario.task;
    get("explorer-trace").textContent = "教学模拟";
    for (const item of [...phaseButtons, ...scenarioButtons]) item.setAttribute("aria-pressed", String(item.dataset.scenario === id));
    for (const item of viewButtons) item.setAttribute("aria-pressed", String(item.dataset.view === level));
    const legend = new Set(trace.edges.map(({ kind }) => kind));
    get("explorer-legend").replaceChildren(...Object.entries(explorerKinds).filter(([kind]) => legend.has(kind)).map(([kind, { label }]) => {
      const item = element("span", level === "deploy" && kind === "request" ? "部署流程" : label);
      item.dataset.kind = kind;
      return item;
    }));

    nodes.clear();
    nodeLayer.replaceChildren();
    for (const id of trace.nodes) {
      const [title, subtitle, scope] = explorerNodes[id];
      const [x, y] = explorerViews[level].positions[id];
      const item = action(undefined, () => {
        locatedProject = undefined;
        paintHighlight();
        inspectNode(id);
      }, "explorer-node");
      item.dataset.node = id;
      item.dataset.scope = scope;
      item.setAttribute("aria-controls", "explorer-detail");
      item.style.setProperty("--x", x + "%");
      item.style.setProperty("--y", y + "%");
      item.append(element("strong", title), element("small", subtitle));
      if (drilldown[id]) {
        const mark = element("span", "+", "explorer-drill-mark");
        mark.setAttribute("aria-hidden", "true");
        item.append(mark);
      }
      nodes.set(id, item);
      nodeLayer.append(item);
    }
    seek.max = String(trace.timeline.length - 1);
    timeline.replaceChildren(...trace.timeline.map((event, position) => {
      const item = action(undefined, () => jump(position), "explorer-event");
      item.dataset.kind = event.kind;
      item.dataset.event = String(position);
      item.append(element("span", "+" + event.start + "ms"), element("strong", event.title));
      return item;
    }));
    timeline.scrollLeft = 0;
    pinnedNode = undefined;
    get("explorer-announcement").textContent = "";
    drawEdges();
    showStep(0, resume);
    updatePlayback();
    paintHighlight();
    if (wasOpen && !resume && !reducedMotion.matches) {
      sceneTransition?.cancel();
      sceneTransition = canvas.animate([{ opacity: .45 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
    }
  }

  function connector(edge, positions) {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    const dx = b.x - a.x;
    if (Math.abs(dx) < 1) {
      const direction = Math.sign(b.y - a.y);
      const offset = edge.kind === "response" ? 9 : -9;
      const x = a.x + offset;
      return `M ${x} ${a.y + direction * a.height / 2} V ${b.y - direction * (b.height / 2 + 3)}`;
    }
    const direction = Math.sign(dx);
    const offset = direction * (edge.kind === "retry" ? 15 : 6);
    const startX = a.x + direction * a.width / 2;
    const endX = b.x - direction * (b.width / 2 + 3);
    const endY = edge.to === "observe" ? Math.max(b.y - b.height / 2 + 14, Math.min(a.y, b.y + b.height / 2 - 14)) : b.y + offset;
    const middle = (startX + endX) / 2;
    return `M ${startX} ${a.y + offset} C ${middle} ${a.y + offset} ${middle} ${endY} ${endX} ${endY}`;
  }

  function drawEdges() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const positions = new Map([...nodes].map(([id, item]) => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return [id, { x: x + width / 2 - box.x, y: y + height / 2 - box.y, width, height }];
    }));
    edgeLayer.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const defs = svg("defs", {});
    for (const kind of Object.keys(explorerKinds)) {
      const marker = svg("marker", { id: "explorer-arrow-" + kind, viewBox: "0 0 8 8", markerWidth: 7, markerHeight: 7, refX: 7, refY: 4, orient: "auto" });
      marker.dataset.kind = kind;
      marker.append(svg("path", { d: "M 1 1 L 7 4 L 1 7", class: "explorer-arrow" }));
      defs.append(marker);
    }
    paths.clear();
    edgeLayer.replaceChildren(defs);
    for (const edge of trace.edges) {
      const path = svg("path", { d: connector(edge, positions), class: "explorer-edge", "marker-end": `url(#explorer-arrow-${edge.kind})` });
      path.dataset.kind = edge.kind;
      path.dataset.edge = explorerEdgeKey(edge);
      paths.set(path.dataset.edge, path);
      edgeLayer.append(path);
    }
    clearParticles();
    paintActiveEdges();
  }

  function paintActiveEdges() {
    const active = new Set(trace.timeline[index].flows.map(explorerEdgeKey));
    for (const [key, path] of paths) path.toggleAttribute("data-active", active.has(key));
  }

  function clearParticles() {
    particles.forEach((animation) => animation.cancel());
    particles = [];
    particleLayer.replaceChildren();
  }

  function emitParticles() {
    if (reducedMotion.matches) return;
    const velocity = Number(rate.value);
    const flows = trace.timeline[index].flows;
    for (const [edgeIndex, edge] of flows.entries()) {
      const path = paths.get(explorerEdgeKey(edge));
      if (!path) continue;
      const count = edge.kind === "response" ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const item = element("span", undefined, "explorer-particle");
        item.dataset.kind = edge.kind;
        item.style.offsetPath = 'path("' + path.getAttribute("d") + '")';
        particleLayer.append(item);
        const animation = item.animate([
          { offsetDistance: "0%", opacity: 0 },
          { opacity: 1, offset: .16 },
          { opacity: 1, offset: .82 },
          { offsetDistance: "100%", opacity: 0 },
        ], { duration: edge.kind === "trace" ? 440 : edge.kind === "retry" ? 360 : 550, delay: edgeIndex * 420 + i * 105, easing: "linear", fill: "both" });
        animation.updatePlaybackRate(velocity);
        particles.push(animation);
      }
    }
  }

  function inspectNode(id) {
    pause();
    pinnedNode = id;
    renderInspector();
  }

  function renderInspector() {
    const event = trace.timeline[index];
    const id = pinnedNode ?? activeNode;
    const [label, subtitle, scope, responsibility] = explorerNodes[id];
    const status = id === event.node ? explorerKinds[event.kind].code : subtitle;
    follow.setAttribute("aria-pressed", String(!pinnedNode));
    for (const [key, item] of nodes) item.setAttribute("aria-pressed", String(key === id));
    const heading = element("div", undefined, "explorer-detail-title");
    heading.append(element("span", status, "explorer-code"), element("h4", label), element("p", responsibility));
    inspector.replaceChildren(heading);
    if (id === event.node) {
      const io = element("dl", undefined, "explorer-io");
      io.dataset.kind = event.kind;
      for (const [key, value] of [["输入", event.input], ["输出", event.output]]) {
        io.append(element("dt", key), element("dd", value));
      }
      inspector.append(element("p", event.title, "explorer-current-event"), io);
    }
    if (drilldown[id]) {
      const level = drilldown[id];
      inspector.append(action("展开" + explorerViews[level].label, () => {
        openView(level);
        nodes.get(level === "batching" ? "batch" : "scheduler")?.focus({ preventScroll: true });
      }, "explorer-detail-action"));
    }
    const related = projects.filter((project) => projectExplorerScopes(project).includes(scope));
    if (!related.length) return;
    const links = element("div", undefined, "explorer-project-links");
    links.append(element("h5", "相关项目"));
    for (const project of related.slice(0, 3)) {
      links.append(action(project.name, () => {
        pause();
        showProject(project);
      }));
    }
    const catalog = element("a", "浏览该分类");
    catalog.href = "#catalog";
    catalog.addEventListener("click", () => {
      pause();
      openCatalog(catalogModuleByScope[scope]);
    });
    links.append(catalog);
    inspector.append(links);
  }

  function paintHighlight() {
    const project = projectPreview ?? locatedProject;
    const scopes = project ? projectExplorerScopes(project) : [];
    let matches = false;
    for (const item of nodes.values()) {
      const match = scopes.includes(item.dataset.scope);
      item.toggleAttribute("data-matched", match);
      matches ||= match;
    }
    const caption = get("explorer-highlight");
    caption.hidden = !project;
    caption.textContent = project ? project.name + (matches ? " · 已标出相关节点" : " · 可在系统总览中定位") : "";
  }

  function previewProject(project) {
    projectPreview = project;
    paintHighlight();
  }

  function locateProject(project) {
    const scope = projectExplorerScopes(project)[0];
    const findNode = () => [...nodes].find(([, item]) => item.dataset.scope === scope);
    if (!findNode()) {
      const id = scope === "evaluation" ? "evaluation" : scope === "inference" ? "deployment" : "tools";
      openScene(id, explorerScenarios[id].view);
    }
    const match = findNode();
    if (!match) return;
    locatedProject = project;
    previewProject();
    inspectNode(match[0]);
    match[1].focus({ preventScroll: true });
  }

  function renderState(event, animate) {
    const { state } = event;
    dataPanel.replaceChildren();
    mechanism.replaceChildren();
    mechanism.hidden = true;
    if (state.deviceMemory) {
      const [weights, cache, runtime] = state.deviceMemory;
      const used = weights + cache + runtime;
      const title = element("div", undefined, "state-heading");
      title.append(element("strong", "显存分配"), element("small", `${used} / 16 GB`));
      const segments = [["权重", weights], ["KV 池", cache], ["运行空间", runtime], ["空闲", 16 - used]];
      const track = element("div", undefined, "memory-track");
      track.setAttribute("aria-hidden", "true");
      const list = element("ul", undefined, "memory-labels");
      for (const [i, [label, value]] of segments.entries()) {
        const part = element("span");
        part.dataset.segment = String(i);
        part.style.flexGrow = String(value);
        track.append(part);
        list.append(element("li", label + " " + value + " GB"));
      }
      dataPanel.append(title, track, list, element("p", state.precision + (state.ready ? " · 服务已就绪" : " · 服务准备中"), "state-note"));
      const previous = trace.timeline[index - 1]?.state.deviceMemory;
      if (animate && previous && previous !== state.deviceMemory && !reducedMotion.matches) {
        const motion = track.animate([{ opacity: .45 }, { opacity: 1 }], { delay: 420, duration: 320, fill: "both" });
        motion.updatePlaybackRate(Number(rate.value));
        particles.push(motion);
      }
    } else if (state.context || state.cacheBlocks) {
      if (state.context && !state.cacheBlocks) {
        dataPanel.append(element("strong", state.turn ? "上下文 · 第 " + state.turn + " 轮" : "上下文"));
        const stack = element("ul", undefined, "context-stack");
        for (const field of state.context) stack.append(element("li", field));
        dataPanel.append(stack);
        if (state.toolStatus) dataPanel.append(element("p", state.toolStatus, "state-note"));
      }
      if (state.cacheBlocks) {
        const [input, output] = state.cacheBlocks;
        dataPanel.append(element("strong", "KV 缓存块"));
        const blocks = element("div", undefined, "cache-blocks");
        blocks.setAttribute("role", "img");
        blocks.setAttribute("aria-label", `输入占用 ${input} 块，继续生成使用 ${output} 块，其余空闲`);
        for (let n = 0; n < 12; n++) {
          const block = element("span");
          if (n < input + output) block.dataset.used = n < input ? "input" : "output";
          blocks.append(block);
        }
        dataPanel.append(blocks, element("p", `输入 ${input} · 生成 ${output} · 空闲 ${12 - input - output}`, "state-note"));
      }
      if (state.pieces?.length) {
        const stream = element("p", undefined, "token-stream");
        stream.setAttribute("aria-label", "模拟输出片段");
        for (const [i, text] of state.pieces.entries()) {
          const piece = element("span", text);
          stream.append(piece);
          if (animate && event.node === "gpu" && event.kind === "response" && !reducedMotion.matches) {
            const motion = piece.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 125, delay: i * 105, fill: "both" });
            motion.updatePlaybackRate(Number(rate.value));
            particles.push(motion);
          }
        }
        dataPanel.append(stream);
      }
    } else if (selectedScenario === "evaluation") {
      dataPanel.append(element("strong", "评测结果"));
      if (state.scored) {
        dataPanel.append(element("p", "2 / 3 · 待复核", "score-value"));
        const checks = element("ul", undefined, "score-checks");
        checks.append(element("li", "✓ 说明通用推理服务"), element("li", "✓ 说明 NVIDIA GPU 优化"), element("li", "○ 补充硬件与后端兼容性"));
        dataPanel.append(checks);
      } else {
        dataPanel.append(element("p", "等待基于样本规则评分", "state-note"));
      }
      if (state.showTrace) renderWaterfall();
    }
    if (view === "batching") renderBatch();
    dataPanel.hidden = !dataPanel.childElementCount;
  }

  function renderBatch() {
    const table = element("table", undefined, "batch-table");
    const header = table.createTHead().insertRow();
    for (const text of ["请求", "等候", "首轮", "B 结束", "回收", "C 加入", "再计算"]) {
      const cell = element("th", text);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [rowIndex, request] of ["A", "B", "C"].entries()) {
      const row = body.insertRow();
      const name = element("th", request);
      name.scope = "row";
      row.append(name);
      trace.timeline.forEach(({ state }, i) => {
        const cell = row.insertCell();
        const value = i <= index ? state.batch[rowIndex] : "·";
        cell.textContent = value;
        cell.toggleAttribute("data-current", i === index);
        cell.dataset.work = value;
      });
    }
    mechanism.append(element("h3", "连续批处理调度"), table, element("p", "P 为 Prefill，D 为 Decode。当前列随时间轴更新。", "state-note"));
    mechanism.hidden = false;
  }

  function renderWaterfall() {
    const run = getExplorerTrace(explorerScenarios.tools, "system");
    mechanism.append(element("h3", "执行轨迹 · 比较部署侧重点"));
    for (const step of run.timeline.filter(({ node }) => ["gpu", "tool", "state"].includes(node))) {
      const row = element("details", undefined, "waterfall-row");
      const summary = element("summary");
      const track = element("span", undefined, "waterfall-track");
      track.setAttribute("aria-hidden", "true");
      const span = element("i");
      span.style.setProperty("--start", step.start * 100 / run.elapsed + "%");
      span.style.setProperty("--duration", step.ms * 100 / run.elapsed + "%");
      span.dataset.kind = step.kind;
      track.append(span);
      summary.append(element("span", step.title), track, element("small", step.ms + " ms"));
      row.append(summary, element("p", "输入 · " + step.input), element("p", "输出 · " + step.output));
      mechanism.append(row);
    }
    mechanism.hidden = false;
  }

  function showStep(position, animate = false, announce = false) {
    const event = trace.timeline[position];
    index = position;
    activeNode = event.node;
    clearParticles();
    const visited = new Set(trace.timeline.slice(0, position).map((step) => step.node));
    for (const [id, item] of nodes) {
      item.toggleAttribute("data-executing", id === activeNode);
      item.toggleAttribute("data-visited", visited.has(id));
    }
    root.dataset.eventKind = event.kind;
    root.dataset.eventNode = event.node;
    for (const [number, item] of [...timeline.children].entries()) {
      item.toggleAttribute("data-passed", number < index);
      if (number === index) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    }
    seek.value = String(position);
    seek.setAttribute("aria-valuetext", `第 ${position + 1} 步，共 ${trace.timeline.length} 步，${event.title}`);
    get("explorer-metrics").textContent = `${position + 1}/${trace.timeline.length} · ${event.elapsed}/${trace.elapsed} ms${event.totalTokens ? " · " + event.totalTokens + " tokens" : ""}`;
    get("explorer-now").textContent = event.title;
    back.disabled = position === 0;
    next.disabled = position === trace.timeline.length - 1;
    const item = timeline.children[position];
    if (item.offsetLeft < timeline.scrollLeft || item.offsetLeft + item.offsetWidth > timeline.scrollLeft + timeline.clientWidth) {
      timeline.scrollLeft = item.offsetLeft - 8;
    }
    if (announce) get("explorer-announcement").textContent = seek.getAttribute("aria-valuetext") + "。输出：" + event.output;
    paintActiveEdges();
    renderInspector();
    renderState(event, animate);
    if (animate) emitParticles();
  }

  function updatePlayback() {
    if (playing) play.textContent = "暂停";
    else if (complete) play.textContent = wholeLifecycle ? "重播全过程" : "重播本阶段";
    else if (remaining !== undefined || index > 0) play.textContent = "继续";
    else play.textContent = selectedScenario === "deployment" ? "运行全过程" : "播放本阶段";
    root.toggleAttribute("data-playing", playing);
  }

  function pause() {
    if (playing) remaining = Math.max(0, deadline - performance.now());
    window.clearTimeout(timer);
    particles.forEach((animation) => animation.pause());
    playing = false;
    updatePlayback();
  }

  function jump(position) {
    pause();
    remaining = undefined;
    complete = position === trace.timeline.length - 1;
    showStep(position, true, true);
    updatePlayback();
  }

  function scheduleStep() {
    const duration = remaining ?? (1110 + Math.min(420, trace.timeline[index].ms)) / Number(rate.value);
    remaining = undefined;
    deadline = performance.now() + duration;
    timer = window.setTimeout(() => {
      if (index === trace.timeline.length - 1) {
        const phase = lifecyclePhases[lifecyclePhases.findIndex(({ id }) => id === selectedScenario) + 1];
        if (wholeLifecycle && phase) {
          openScene(phase.id, explorerScenarios[phase.id].view, true);
          scheduleStep();
          return;
        }
        complete = true;
        pause();
        remaining = undefined;
        get("explorer-announcement").textContent = "执行回放完成。";
        return;
      }
      showStep(index + 1, true);
      scheduleStep();
    }, duration);
  }

  function togglePlayback() {
    if (playing) return pause();
    if (complete) {
      complete = false;
      if (wholeLifecycle) openScene(lifecyclePhases[0].id, "deploy");
      else showStep(0);
    }
    if (selectedScenario === "deployment") wholeLifecycle = true;
    playing = true;
    updatePlayback();
    if (particles.length) particles.forEach((animation) => animation.play());
    else emitParticles();
    scheduleStep();
  }

  get("explorer-phases").append(...phaseButtons);
  get("explorer-scenarios").append(...scenarioButtons);
  get("explorer-views").append(...viewButtons);
  play.addEventListener("click", togglePlayback);
  back.addEventListener("click", () => jump(index - 1));
  next.addEventListener("click", () => jump(index + 1));
  get("explorer-reset").addEventListener("click", () => {
    pause();
    complete = false;
    remaining = undefined;
    pinnedNode = undefined;
    showStep(0);
    updatePlayback();
  });
  seek.addEventListener("input", () => jump(Number(seek.value)));
  follow.addEventListener("click", () => { pinnedNode = undefined; renderInspector(); });
  reducedMotion.addEventListener("change", () => {
    sceneTransition?.cancel();
    clearParticles();
  });
  let previousRate = Number(rate.value);
  rate.addEventListener("change", () => {
    const newRate = Number(rate.value);
    if (playing) {
      remaining = Math.max(0, deadline - performance.now()) * previousRate / newRate;
      window.clearTimeout(timer);
      scheduleStep();
    } else if (remaining !== undefined) {
      remaining *= previousRate / newRate;
    }
    previousRate = newRate;
    particles.forEach((animation) => animation.updatePlaybackRate(newRate));
  });
  root.hidden = false;
  openScene(selectedScenario, view);
  new ResizeObserver(drawEdges).observe(canvas);
  return { locateProject, previewProject, pause };
}
