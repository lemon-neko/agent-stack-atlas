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
  let selectedScenario = "tools";
  let systemScenario = selectedScenario;
  let view = "system";
  let trace;
  let index = 0;
  let activeNode;
  let pinnedNode;
  let projectPreview;
  let locatedProject;
  let playing = false;
  let complete = false;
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

  const scenarioButtons = Object.entries(explorerScenarios).map(([id, scenario]) => {
    const item = action(undefined, () => openScene(id, scenario.view), "explorer-scenario-button");
    item.dataset.scenario = id;
    item.append(element("strong", scenario.label), element("small", scenario.short));
    return item;
  });
  const viewButtons = Object.entries(explorerViews).map(([id, { label }]) => {
    const item = action(label, () => openView(id));
    item.dataset.view = id;
    return item;
  });

  function openView(id) {
    if (id === view) return;
    openScene(id === "system" ? systemScenario : "concurrency", id);
  }

  function openScene(id, level) {
    if (trace && selectedScenario === id && view === level) return;
    const wasOpen = Boolean(trace);
    pause();
    complete = false;
    remaining = undefined;
    if (level === "system") systemScenario = id;
    selectedScenario = id;
    view = level;
    locatedProject = undefined;
    const scenario = explorerScenarios[id];
    trace = getExplorerTrace(scenario, level);
    get("explorer-scenario").textContent = level === "batching" ? explorerViews[level].label : scenario.label;
    get("explorer-task").textContent = level === "batching" ? "观察 B 完成后，C 如何加入仍在运行的批次。" : scenario.task;
    get("explorer-trace").textContent = "模拟轨迹 / " + id;
    for (const item of scenarioButtons) item.setAttribute("aria-pressed", String(item.dataset.scenario === id));
    for (const item of viewButtons) item.setAttribute("aria-pressed", String(item.dataset.view === level));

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
    showStep(0);
    updatePlayback();
    drawEdges();
    paintHighlight();
    if (wasOpen && !reducedMotion.matches) {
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
    const middle = (startX + endX) / 2;
    return `M ${startX} ${a.y + offset} C ${middle} ${a.y + offset} ${middle} ${b.y + offset} ${endX} ${b.y + offset}`;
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
    if (playing) emitParticles();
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
    for (const edge of trace.timeline[index].flows) {
      const path = paths.get(explorerEdgeKey(edge));
      if (!path) continue;
      const count = edge.kind === "response" ? 3 : 1;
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
        ], { duration: 820, delay: i * 115, easing: "linear", fill: "both" });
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
    if (!findNode()) openScene(scope === "evaluation" ? "evaluation" : "tools", "system");
    const match = findNode();
    if (!match) return;
    locatedProject = project;
    previewProject();
    inspectNode(match[0]);
    match[1].focus({ preventScroll: true });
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
    for (const [i, entry] of [...timeline.children].entries()) {
      if (i === index) entry.setAttribute("aria-current", "step");
      else entry.removeAttribute("aria-current");
    }
    root.dataset.eventKind = event.kind;
    root.dataset.eventNode = event.node;
    for (const [id, item] of nodes) item.toggleAttribute("data-executing", id === activeNode);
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
    if (animate) emitParticles();
  }

  function updatePlayback() {
    play.textContent = playing ? "暂停" : complete ? "重播" : index > 0 ? "继续" : "播放";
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
      showStep(0);
    }
    playing = true;
    updatePlayback();
    if (particles.length) particles.forEach((animation) => animation.play());
    else emitParticles();
    scheduleStep();
  }

  get("explorer-scenarios").append(...scenarioButtons);
  get("explorer-views").append(...viewButtons);
  for (const [kind, { label }] of Object.entries(explorerKinds)) {
    const item = element("span", label);
    item.dataset.kind = kind;
    get("explorer-legend").append(item);
  }
  play.addEventListener("click", togglePlayback);
  back.addEventListener("click", () => jump(index - 1));
  next.addEventListener("click", () => jump(index + 1));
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
