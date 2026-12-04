function atlasElement(tag, label, className) {
  const element = document.createElement(tag);
  if (label !== undefined) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function atlasButton(label, handler, className) {
  const button = atlasElement("button", label, className);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function atlasVector(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

const atlasStatusLabels = {
  idle: "待执行", queued: "排队", running: "执行中", completed: "完成", failed: "失败", skipped: "已跳过",
};

function createAtlasGraph({ viewport, world, mobile, mobileNodes, openDomain, openNode }) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const domainElements = new Map();
  const nodeElements = new Map();
  const nodeShortcuts = new Map();
  const mobileDomains = new Map();
  const paths = new Map();
  const lengthByEdge = new Map();
  const movingDots = new Map();
  let domain = null;
  let hovered = null;
  let selected = null;
  let highlighted = new Set();
  let camera = { x: 0, y: 0, scale: 1 };
  let pointer;
  let frame;

  function box(element, [x, y, width, height]) {
    Object.assign(element.style, { left: x + "px", top: y + "px", width: width + "px", height: height + "px" });
  }

  const svg = atlasVector("svg", { viewBox: `0 0 ${atlasWorld.width} ${atlasWorld.height}`, "aria-hidden": true, class: "atlas-edges" });
  const defs = atlasVector("defs");
  for (const kind of Object.keys(atlasFlowKinds)) {
    const marker = atlasVector("marker", {
      id: "atlas-arrow-" + kind, viewBox: "0 0 8 8", markerWidth: 8, markerHeight: 8, refX: 7, refY: 4, orient: "auto",
    });
    marker.dataset.flow = kind;
    marker.append(atlasVector("path", { d: "M 1 1 L 7 4 L 1 7", class: "atlas-arrow" }));
    defs.append(marker);
  }
  svg.append(defs);
  world.style.width = atlasWorld.width + "px";
  world.style.height = atlasWorld.height + "px";

  for (const [id, info] of Object.entries(atlasDomains)) {
    const area = atlasElement("section", undefined, "atlas-area");
    area.dataset.domain = id;
    area.setAttribute("aria-label", info.label);
    box(area, info.box);
    const heading = atlasButton(undefined, () => openDomain(id), "atlas-area-title");
    heading.setAttribute("aria-label", "展开 " + info.label);
    heading.append(atlasElement("strong", info.label), atlasElement("small", info.subtitle));
    area.append(heading);
    area.addEventListener("pointerenter", () => setHover(id));
    area.addEventListener("pointerleave", () => setHover(null));
    heading.addEventListener("focus", () => setHover(id));
    heading.addEventListener("blur", () => setHover(null));
    domainElements.set(id, area);
    world.append(area);
  }

  for (const group of atlasGroups) {
    const area = atlasElement("div", undefined, "atlas-group");
    area.append(atlasElement("strong", group.label), atlasElement("span", group.note));
    box(area, group.box);
    world.append(area);
  }

  for (const [id, edge] of Object.entries(atlasEdges)) {
    const path = atlasVector("path", { d: edge.d, "marker-end": `url(#atlas-arrow-${edge.kind})`, class: "atlas-edge" });
    path.dataset.flow = edge.kind;
    path.dataset.edge = id;
    paths.set(id, path);
    svg.append(path);
  }
  const packets = atlasVector("g");
  svg.append(packets);
  world.append(svg);

  for (const [id, info] of Object.entries(atlasNodes)) {
    const node = atlasButton(undefined, () => openNode(id), "atlas-node");
    node.dataset.node = id;
    node.dataset.domain = info.domain;
    node.toggleAttribute("data-compact", info.box[3] < 36);
    node.append(atlasElement("strong", info.label), atlasElement("small", info.code));
    node.setAttribute("aria-controls", "explorer-detail");
    box(node, info.box);
    node.addEventListener("pointerenter", () => setHover(info.domain === "app" ? null : info.domain));
    node.addEventListener("pointerleave", () => setHover(null));
    nodeElements.set(id, node);
    world.append(node);
    if (info.domain === "app") continue;
    const shortcut = atlasButton(info.label, () => openNode(id), "atlas-node-shortcut");
    shortcut.dataset.shortcut = id;
    shortcut.dataset.domain = info.domain;
    nodeShortcuts.set(id, shortcut);
    mobileNodes.append(shortcut);
  }

  const mobileApp = atlasButton("User / Application", () => openNode("app"), "atlas-mobile-app");
  mobile.append(mobileApp);
  for (const [id, info] of Object.entries(atlasDomains)) {
    const item = atlasButton(undefined, () => openDomain(id), "atlas-mobile-domain");
    item.dataset.domain = id;
    item.append(atlasElement("strong", info.label), atlasElement("small", info.subtitle), atlasElement("span", "查看子系统"));
    mobileDomains.set(id, item);
    mobile.append(item);
  }

  function setHover(id) {
    hovered = id;
    paintFocus();
  }

  function paintFocus() {
    const focus = domain || hovered;
    for (const [id, area] of domainElements) {
      area.toggleAttribute("data-focused", id === focus);
      area.toggleAttribute("data-muted", Boolean(focus && id !== focus));
    }
    for (const [id, button] of nodeElements) {
      const info = atlasNodes[id];
      button.toggleAttribute("data-muted", Boolean(focus && info.domain !== focus && info.domain !== "app" && id !== selected));
      button.toggleAttribute("data-match", highlighted.has(id));
      button.setAttribute("aria-pressed", String(id === selected));
      button.tabIndex = domain && domain !== info.domain && id !== selected ? -1 : 0;
      const shortcut = nodeShortcuts.get(id);
      if (shortcut) {
        shortcut.hidden = info.domain !== domain;
        shortcut.setAttribute("aria-pressed", String(id === selected));
      }
    }
    for (const [id, path] of paths) {
      const edge = atlasEdges[id];
      path.toggleAttribute("data-muted", Boolean(focus && atlasNodes[edge.source].domain !== focus && atlasNodes[edge.target].domain !== focus));
    }
  }

  function applyCamera(animate) {
    world.toggleAttribute("data-transition", animate && !reducedMotion.matches);
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
    viewport.dataset.zoom = String(Math.round(camera.scale * 100));
  }

  function fit(target = domain, animate = true, node) {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    const bounds = target ? atlasDomains[target].box : [0, 0, atlasWorld.width, atlasWorld.height];
    const [x, y, w, h] = bounds;
    const inset = target ? 18 : 10;
    const scale = Math.min((width - inset * 2) / w, (height - inset * 2) / h, target ? 1.56 : 1.15);
    const [nx, ny, nw, nh] = node ? atlasNodes[node].box : bounds;
    const marginX = Math.max(0, (w * scale - width) / 2);
    const marginY = Math.max(0, (h * scale - height) / 2);
    const offsetX = Math.max(-marginX, Math.min(marginX, (x + w / 2 - nx - nw / 2) * scale));
    const offsetY = Math.max(-marginY, Math.min(marginY, (y + h / 2 - ny - nh / 2) * scale));
    camera = { x: width / 2 - (x + w / 2) * scale + offsetX, y: height / 2 - (y + h / 2) * scale + offsetY, scale };
    applyCamera(animate);
  }

  function zoom(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2, animate = true) {
    const scale = Math.max(.25, Math.min(2.8, camera.scale * factor));
    const ratio = scale / camera.scale;
    camera = { scale, x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio };
    applyCamera(animate);
  }

  viewport.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * .004), event.clientX - rect.left, event.clientY - rect.top, false);
  }, { passive: false });

  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    viewport.setPointerCapture(event.pointerId);
    viewport.setAttribute("data-drag", "");
  });

  viewport.addEventListener("pointermove", (event) => {
    if (!pointer || event.pointerId !== pointer.id) return;
    camera.x += event.clientX - pointer.x;
    camera.y += event.clientY - pointer.y;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    applyCamera(false);
  });

  viewport.addEventListener("lostpointercapture", () => {
    pointer = undefined;
    viewport.removeAttribute("data-drag");
  });

  viewport.addEventListener("keydown", (event) => {
    if (event.target !== viewport) return;
    const offsets = { ArrowUp: [0, 35], ArrowDown: [0, -35], ArrowLeft: [35, 0], ArrowRight: [-35, 0] };
    if (!offsets[event.key]) return;
    event.preventDefault();
    camera.x += offsets[event.key][0];
    camera.y += offsets[event.key][1];
    applyCamera(false);
  });

  const observer = new ResizeObserver(() => fit(domain, false));
  observer.observe(viewport);

  function setFocus(nextDomain, nextNode, animate = true) {
    const changed = nextDomain !== domain;
    domain = nextDomain;
    selected = nextNode;
    hovered = null;
    paintFocus();
    if (changed || !viewport.dataset.zoom) fit(domain, animate, selected);
  }

  function paintState(nextFrame) {
    frame = nextFrame;
    const activeEdges = new Set(frame.active.map(({ edgeId }) => edgeId));
    for (const [id, button] of [...nodeElements, ...nodeShortcuts]) {
      button.dataset.status = frame.nodes[id] ?? "idle";
      button.setAttribute("aria-label", atlasNodes[id].label + " · " + atlasStatusLabels[button.dataset.status]);
    }
    mobileApp.dataset.status = frame.nodes.app ?? "idle";
    for (const [id, button] of mobileDomains) {
      const active = frame.active.some(({ domainId }) => domainId === id);
      button.toggleAttribute("data-running", active);
      const last = frame.event?.domainId === id ? frame.event.title : atlasDomains[id].subtitle;
      button.querySelector("small").textContent = last;
    }
    for (const [id, path] of paths) {
      path.toggleAttribute("data-active", activeEdges.has(id));
      path.toggleAttribute("data-passed", frame.completedEdges.has(id));
    }
  }

  function paintMotion(time) {
    const events = reducedMotion.matches ? [] : frame?.active ?? [];
    const present = new Set();
    for (const event of events) {
      const edge = atlasEdges[event.edgeId];
      if (!edge || edge.kind === "dependency") continue;
      const path = paths.get(event.edgeId);
      const key = event.eventId;
      present.add(key);
      let mark = movingDots.get(key);
      if (!mark) {
        const group = atlasVector("g");
        group.dataset.flow = edge.kind;
        const tail = atlasVector("path", { class: "atlas-packet-tail" });
        const point = atlasVector("circle", { r: 2.45, class: "atlas-packet" });
        group.append(tail, point);
        packets.append(group);
        mark = { group, tail, point };
        movingDots.set(key, mark);
      }
      if (!lengthByEdge.has(event.edgeId)) lengthByEdge.set(event.edgeId, path.getTotalLength());
      const length = lengthByEdge.get(event.edgeId);
      const progress = Math.min(1, Math.max(0, (time - event.timestamp) / event.duration));
      const head = path.getPointAtLength(length * progress);
      const tail = path.getPointAtLength(Math.max(0, length * progress - 9));
      mark.point.setAttribute("cx", head.x);
      mark.point.setAttribute("cy", head.y);
      mark.tail.setAttribute("d", `M ${tail.x} ${tail.y} L ${head.x} ${head.y}`);
    }
    for (const [id, mark] of movingDots) {
      if (present.has(id)) continue;
      mark.group.remove();
      movingDots.delete(id);
    }
  }

  reducedMotion.addEventListener("change", () => paintMotion(frame?.time ?? 0));
  paintFocus();
  return {
    fit, zoom, setFocus, paintState, paintMotion,
    highlight(ids) { highlighted = new Set(ids); paintFocus(); },
    focusNode(id) {
      const shortcut = nodeShortcuts.get(id);
      const inhabitant = shortcut?.getClientRects().length ? shortcut : nodeElements.get(id);
      inhabitant?.focus({ preventScroll: true });
    },
  };
}
