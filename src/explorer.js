function initExplorer({ projects, showProject, openCatalog }) {
  const byId = (id) => document.getElementById(id);
  const root = byId("stack-map");
  const timeline = byId("explorer-events");
  const seek = byId("explorer-seek");
  const play = byId("stack-play");
  const previous = byId("explorer-back");
  const next = byId("stack-next");
  const rate = byId("explorer-rate");
  const scenarioField = byId("atlas-scenario");
  const eventFilter = byId("atlas-timeline-filter");
  const settings = byId("atlas-config");
  const inspector = byId("atlas-inspector");
  const followButton = byId("explorer-follow");
  const mechanismPanel = byId("atlas-mechanism");
  const knowledgePanel = byId("atlas-knowledge");
  const knowledge = createAtlasKnowledge(knowledgePanel, { projects, showProject, openTopic, openNode: selectNode, stagePackage });
  const engine = createSimulationEngine(buildSimulationRun());
  const graph = createAtlasGraph({
    viewport: byId("atlas-viewport"), world: byId("atlas-world"),
    mobile: byId("atlas-mobile-map"), mobileNodes: byId("atlas-mobile-nodes"),
    openDomain: (id) => navigate(id),
    openNode: selectNode,
  });
  let domain = null;
  let mechanism = null;
  let selectedNode = null;
  let selectedTopic = null;
  let selectedEvent = null;
  let pinnedProject = null;
  let following = false;
  let boundary = -1;
  let previousTick;
  let animationFrame;
  let visibleEventButtons = [];
  let projectPreview;

  function option(value, label) {
    const option = atlasElement("option", label);
    option.value = value;
    return option;
  }

  for (const [id, { label }] of Object.entries(simulationScenarios)) {
    scenarioField.append(option(id, label));
  }

  for (const [kind, { label, style }] of Object.entries(atlasFlowKinds)) {
    const legend = atlasElement("span", label);
    legend.dataset.flow = kind;
    legend.title = style;
    byId("atlas-legend").append(legend);
  }

  const fields = [
    ["parameters", "模型参数量 (B)", [.1, 400, .1]],
    ["precision", "权重精度", simulationPrecisions],
    ["backend", "硬件后端", simulationBackends],
    ["capacity", "可用内存 (GiB)", [.25, 512, "any"]],
    ["profile", "KV 参考结构", simulationProfiles],
    ["inputTokens", "输入 Token", [1, 32768, 1]],
    ["outputTokens", "输出 Token", [1, 64, 1]],
    ["concurrency", "并发请求", [1, 8, 1]],
  ];

  for (const [name, label, choices] of fields) {
    const field = atlasElement("label");
    field.append(atlasElement("span", label));
    let input;
    if (Array.isArray(choices)) {
      input = atlasElement("input");
      input.type = "number";
      [input.min, input.max, input.step] = choices;
      input.required = true;
    } else {
      input = atlasElement("select");
      for (const [id, choice] of Object.entries(choices)) input.append(option(id, choice.label ?? id));
    }
    input.name = name;
    input.value = defaultSimulationConfig[name];
    field.append(input);
    byId("atlas-config-fields").append(field);
  }

  function pendingConfig() {
    return normalizeSimulationConfig({ ...Object.fromEntries(new FormData(settings)), scenario: scenarioField.value });
  }

  function showEstimate() {
    const pending = pendingConfig();
    const estimate = estimateSimulation(pending);
    const { layers, heads, headDim } = estimate.profile;
    byId("atlas-config-estimate").textContent =
      `理论估算 · 权重 ${formatAtlasGiB(estimate.weights)} · KV ${(estimate.kvBytesPerToken / 1024).toFixed(0)} KiB/Token（${layers} 层 × ${heads} KV 头 × ${headDim} 维，K/V 用 BF16）· 运行槽 ${estimate.slots}。` +
      (estimate.slots ? "" : ` 单条序列最低需要约 ${formatAtlasGiB(estimate.required)}。`);
  }

  function stagePackage(modelPackage) {
    for (const [name, value] of Object.entries(deploymentSimulationFields(modelPackage))) {
      settings.elements.namedItem(name).value = value;
    }
    settings.closest("details").open = true;
    showEstimate();
  }

  function openTopic(id) {
    const owner = preparationTopics[id]?.domainId ??
      Object.keys(technicalDomains).find((key) => technicalDomains[key].some((item) => item.id === id));
    if (!owner) return;
    following = false;
    navigate(owner, null, owner === domain ? selectedNode : null, id);
    const target = byId("atlas-preparation-question") ?? byId("atlas-knowledge-content");
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }

  function paintProject() {
    const project = projectPreview ?? pinnedProject;
    graph.highlight(project ? projectArchitectureNodes(project) : []);
    const caption = byId("explorer-highlight");
    caption.hidden = !project;
    caption.textContent = project ? project.name + " · 已标出相关组件" : "";
  }

  function navigate(nextDomain, nextMechanism = null, node = null, topic = null) {
    domain = nextDomain;
    mechanism = nextMechanism;
    selectedNode = node;
    const knowledgeChanged = selectedTopic !== topic || knowledgePanel.dataset.domain !== (domain ?? "");
    selectedTopic = topic;
    selectedEvent = null;
    const preparationTopic = preparationTopics[topic];
    const contentLabel = preparationTopic?.title ?? technicalDomains[domain]?.find(({ id }) => id === topic)?.title;
    byId("explorer-title").textContent = domain ? atlasDomains[domain].label : "系统架构总览";
    byId("atlas-overview").hidden = !domain;
    byId("atlas-domain-parent").hidden = !(mechanism || contentLabel);
    byId("atlas-domain-parent").textContent = domain ? atlasDomains[domain].label : "";
    byId("atlas-preparation-parent").hidden = !preparationTopic;
    byId("atlas-current-level").hidden = !(mechanism || contentLabel);
    byId("atlas-current-level").textContent = contentLabel ?? (mechanism ? atlasMechanisms[mechanism].label : "");
    byId("atlas-knowledge-jump").hidden = !domain;
    root.dataset.level = mechanism || preparationTopic ? "3" : domain ? "2" : "1";
    if (domain) root.dataset.domain = domain;
    else delete root.dataset.domain;
    graph.setFocus(domain, selectedNode);
    if (knowledgeChanged) {
      knowledgePanel.dataset.domain = domain ?? "";
      knowledge.render(domain, topic);
    }
    paintProject();
    render(true);
  }

  function selectNode(id) {
    const node = atlasNodes[id];
    const nextDomain = node.domain === "app" ? null : node.domain;
    const nextMechanism = nextDomain && domain === nextDomain ? node.mechanism ?? null : null;
    following = false;
    pinnedProject = null;
    inspector.open = true;
    navigate(nextDomain, nextMechanism, id);
    if (nextMechanism) mechanismPanel.scrollIntoView({ block: "nearest" });
  }

  function eventFocus(event, focusDomain = true) {
    pause();
    engine.seek(event.timestamp);
    following = false;
    const id = event.targetNodeId;
    const targetDomain = atlasNodes[id].domain;
    if (focusDomain) {
      navigate(targetDomain === "app" ? null : targetDomain, targetDomain === domain ? mechanism : null,
        id, targetDomain === domain ? selectedTopic : null);
      graph.fit(domain, true, id);
    }
    else {
      selectedNode = id;
      graph.setFocus(domain, id);
    }
    selectedEvent = event;
    inspector.open = true;
    render(true);
  }

  function renderInspector(frame) {
    const event = following ? frame.event : selectedEvent;
    const id = following ? frame.event?.targetNodeId : selectedNode;
    const node = atlasNodes[id];
    const detail = byId("explorer-detail");
    followButton.setAttribute("aria-pressed", String(following));
    byId("atlas-inspector-summary").textContent = node ? node.label + " · " + atlasStatusLabels[frame.nodes[id] ?? "idle"] : "选择架构节点";
    detail.replaceChildren();
    if (!node) {
      detail.append(atlasElement("p", "点选画布节点查看职责，或开启跟随执行。"));
      return;
    }
    const current = event ?? [...frame.run.events].reverse().find((item) => item.timestamp <= frame.time && item.targetNodeId === id);
    detail.append(atlasElement("h4", node.label), atlasElement("p", node.description));
    if (current) detail.append(atlasKeyValues([
      ["事件", current.title], ["输入", current.payload.input || "—"], ["输出", current.payload.output || "—"],
      ["模拟起点", current.timestamp + " ms"], ["模拟跨度", current.duration + " ms"],
      ["父 Span", frame.run.spans.find(({ id }) => id === current.parentSpanId)?.name ?? frame.run.traceId],
    ]));
    const summaries = {
      inference: [["已用内存", formatAtlasGiB(frame.used)], ["已分配 KV", frame.kvBlocks + " 页"], ["已回传 Token", String(frame.data.streamed)]],
      harness: [["运行轮次", String(frame.data.turn)], ["工具状态", frame.data.tool || "—"]],
      evaluation: [["Trace", frame.run.traceId], ["评分", frame.data.verdict ? frame.data.verdict.score + " / " + frame.data.verdict.total : "—"]],
    };
    if (summaries[node.domain]) detail.append(atlasKeyValues(summaries[node.domain]));
    if (node.mechanism && mechanism !== node.mechanism) {
      detail.append(atlasButton("查看机制", () => {
        following = false;
        navigate(node.domain, node.mechanism, id);
        byId("atlas-current-level").scrollIntoView({ block: "nearest" });
      }));
    }
    const contentLinks = preparationTopicsForNode(id);
    if (contentLinks.length) {
      const links = atlasElement("div", undefined, "atlas-related");
      links.append(atlasElement("span", "模型准备"));
      for (const topic of contentLinks) links.append(atlasButton(topic.subtitle, () => openTopic(topic.id)));
      detail.append(links);
    }
    const related = projects.filter((project) => projectArchitectureNodes(project).includes(id));
    if (!related.length || node.domain === "app") return;
    const links = atlasElement("div", undefined, "atlas-related");
    links.append(atlasElement("span", "开源项目"));
    for (const project of related.slice(0, 4)) {
      links.append(atlasButton(project.name, () => showProject(project)));
    }
    const catalog = atlasElement("a", "浏览该分类");
    catalog.href = "#catalog/" + node.domain;
    catalog.addEventListener("click", (event) => {
      event.preventDefault();
      openCatalog(node.domain);
    });
    links.append(catalog);
    detail.append(links);
  }

  function renderEvents(run) {
    visibleEventButtons = run.events.filter((event) => eventFilter.value === "all" || event.domainId === eventFilter.value).map((event) => {
      const item = atlasButton(undefined, () => eventFocus(event), "atlas-event");
      item.dataset.event = event.eventId;
      item.dataset.type = event.eventType;
      item.dataset.domain = event.domainId;
      item.append(atlasElement("small", event.timestamp + " ms"), atlasElement("strong", event.title));
      return { event, item };
    });
    timeline.replaceChildren(...visibleEventButtons.map(({ item }) => item));
    if (!visibleEventButtons.length) timeline.append(atlasElement("p", "该场景暂无此领域的事件"));
    timeline.scrollLeft = 0;
  }

  function render(force = false) {
    const frame = engine.read();
    const { run, time, playMs, playing } = frame;
    seek.value = String(Math.round(time));
    byId("explorer-metrics").textContent = `模拟 ${Math.floor(time)} / ${run.totalMs} ms · 动画 ${(playMs / 1000).toFixed(1)} s`;
    byId("explorer-now").textContent = frame.event?.title ?? "等待播放";
    root.dataset.status = frame.data.error ? "failed" : time >= run.totalMs ? "completed" : playing ? "running" : "idle";
    root.dataset.time = String(Math.floor(time));
    play.textContent = playing ? "暂停" : time >= run.totalMs ? "重播" : time > 0 ? "继续" : "播放";
    previous.disabled = time <= 0;
    next.disabled = time >= run.totalMs;
    if (force || frame.boundary !== boundary) {
      boundary = frame.boundary;
      const failure = byId("atlas-run-error");
      failure.hidden = !frame.data.error;
      failure.textContent = frame.data.error;
      seek.setAttribute("aria-valuetext", Math.floor(time) + " 毫秒，" + (frame.event?.title ?? "等待播放"));
      graph.paintState(frame);
      if (following) graph.setFocus(domain, frame.event?.targetNodeId);
      const currentEvent = selectedEvent ?? frame.event;
      let visibleCurrent;
      for (const { event, item } of visibleEventButtons) {
        if (event === currentEvent) {
          item.setAttribute("aria-current", "step");
          visibleCurrent = item;
        } else {
          item.removeAttribute("aria-current");
        }
        item.toggleAttribute("data-past", event.end <= time);
      }
      if (visibleCurrent && playing && (visibleCurrent.offsetLeft < timeline.scrollLeft ||
          visibleCurrent.offsetLeft + visibleCurrent.offsetWidth > timeline.scrollLeft + timeline.clientWidth)) {
        timeline.scrollLeft = visibleCurrent.offsetLeft - 8;
      }
      renderInspector(frame);
      renderAtlasSpans(byId("atlas-spans"), frame, eventFocus, eventFilter.value);
      renderAtlasMechanism(mechanismPanel, mechanism, frame, (event) => eventFocus(event, false));
    }
    graph.paintMotion(time);
  }

  function tick(now) {
    if (previousTick !== undefined) engine.advance(Math.min(now - previousTick, 100));
    previousTick = now;
    render();
    if (engine.read().playing) animationFrame = requestAnimationFrame(tick);
    else {
      animationFrame = undefined;
      byId("explorer-announcement").textContent = engine.read().data.error || "模拟已完成，保留最终状态。";
    }
  }

  function pause() {
    engine.pause();
    if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
    previousTick = undefined;
    render();
  }

  function startRun(nextConfig) {
    pause();
    engine.load(buildSimulationRun(nextConfig));
    const { run } = engine.read();
    selectedEvent = null;
    seek.max = String(run.totalMs);
    scenarioField.value = run.config.scenario;
    byId("atlas-scene-note").textContent = simulationScenarios[run.config.scenario].description;
    renderEvents(run);
    showEstimate();
    render(true);
  }

  function jump(direction) {
    pause();
    selectedEvent = null;
    engine.step(direction);
    render(true);
    byId("explorer-announcement").textContent = seek.getAttribute("aria-valuetext");
  }

  play.addEventListener("click", () => {
    const frame = engine.read();
    if (frame.playing) return pause();
    if (frame.time >= frame.run.totalMs) engine.seek(0);
    selectedEvent = null;
    engine.play();
    render(true);
    previousTick = undefined;
    animationFrame = requestAnimationFrame(tick);
  });
  previous.addEventListener("click", () => jump(-1));
  next.addEventListener("click", () => jump(1));
  byId("explorer-reset").addEventListener("click", () => startRun(engine.read().run.config));
  rate.addEventListener("change", () => engine.setSpeed(Number(rate.value)));
  seek.addEventListener("input", () => {
    const target = Number(seek.value);
    pause();
    selectedEvent = null;
    engine.seek(target);
    render(true);
  });
  scenarioField.addEventListener("change", () => startRun({ ...engine.read().run.config, scenario: scenarioField.value }));
  settings.addEventListener("input", showEstimate);
  settings.addEventListener("submit", (event) => {
    event.preventDefault();
    startRun(pendingConfig());
    settings.closest("details").open = false;
  });
  eventFilter.addEventListener("change", () => {
    renderEvents(engine.read().run);
    render(true);
  });
  byId("atlas-overview").addEventListener("click", () => {
    navigate(null);
    byId("explorer-title").focus({ preventScroll: true });
  });
  byId("atlas-domain-parent").addEventListener("click", () => {
    navigate(domain);
    byId("explorer-title").focus({ preventScroll: true });
  });
  byId("atlas-preparation-parent").addEventListener("click", () => openTopic("model-preparation"));
  byId("atlas-knowledge-jump").addEventListener("click", () => {
    knowledgePanel.focus({ preventScroll: true });
    knowledgePanel.scrollIntoView({ block: "start" });
  });
  byId("atlas-fit").addEventListener("click", () => graph.fit());
  byId("atlas-zoom-in").addEventListener("click", () => graph.zoom(1.2));
  byId("atlas-zoom-out").addEventListener("click", () => graph.zoom(1 / 1.2));
  followButton.addEventListener("click", () => {
    following = !following;
    if (!following) selectedNode = engine.read().event?.targetNodeId ?? selectedNode;
    graph.setFocus(domain, selectedNode);
    render(true);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) previousTick = undefined; });

  root.hidden = false;
  startRun(defaultSimulationConfig);

  return {
    pause,
    openTopic,
    openDomain: (id) => navigate(id),
    previewProject(project) {
      projectPreview = project;
      paintProject();
    },
    locateProject(project) {
      const candidates = projectArchitectureNodes(project);
      const preferred = { harness: "loop", inference: "runner", evaluation: "evaluator" }[project.module];
      const target = candidates.includes(preferred) ? preferred : candidates[0];
      if (!target) return;
      pinnedProject = project;
      following = false;
      inspector.open = true;
      navigate(atlasNodes[target].domain, null, target);
      graph.focusNode(target);
    },
  };
}
