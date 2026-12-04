(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const atlas = JSON.parse(byId("atlas-data").textContent);
  validateAtlas(atlas);
  const { modules, projects, patterns, research } = atlas;
  byId("hero-count").textContent = projects.length + " 个项目 / " + modules.length + " 类工程职责";
  const referenceDate = projects.map((project) => project.verified).sort().at(-1);
  byId("reference-date").textContent = "源码核对日期 " + referenceDate;
  const modulesByKey = new Map(modules.map((module) => [module.key, module]));
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const selected = new Set();
  const compareLimit = 3;
  const search = byId("search");
  const projectList = byId("projects");
  const filters = byId("filters");
  const dialog = byId("dialog");
  const dialogBody = byId("dialog-body");
  const reader = byId("study-reader");
  const home = byId("top");
  const chapters = research?.chapters ?? {};
  let activeModule = modules[0].key;
  let activeChapter;

  function node(tag, label, className) {
    const element = document.createElement(tag);
    if (label !== undefined) element.textContent = label;
    if (className) element.className = className;
    return element;
  }

  function button(label, className) {
    const element = node("button", label, className);
    element.type = "button";
    return element;
  }

  function source(label, href) {
    const element = node("a", label);
    element.href = href;
    element.target = "_blank";
    element.rel = "noopener noreferrer";
    return element;
  }

  function link(label, href, className) {
    const element = node("a", label, className);
    element.href = href;
    return element;
  }

  function codeURL(project, path, start, end) {
    return `${project.repo}/blob/${project.architecture.sha}/${path}#L${start}-L${end}`;
  }

  function steps(items) {
    const list = node("ol", undefined, "steps");
    for (const [label, description] of items) {
      const step = node("li");
      step.append(node("strong", label));
      if (description) step.append(node("small", description));
      list.append(step);
    }
    return list;
  }

  function chooseModule(key) {
    activeModule = key;
    for (const item of filters.children) {
      item.setAttribute("aria-pressed", String(item.dataset.module === key));
    }
    renderModule();
    renderReadingShelf();
    renderProjects();
  }

  function initStackMap() {
    const map = byId("stack-map");
    const controls = [...map.querySelectorAll("[data-stack-module]")];
    const readout = byId("stack-readout");
    const catalog = byId("stack-catalog");
    const play = byId("stack-play");
    const next = byId("stack-next");
    const status = byId("stack-status");
    const layers = [...map.querySelectorAll(".stack-layer")];
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const responsibilities = {
      harness: ["让模型持续完成任务", "用会话和上下文组织步骤，调用模型、工具与执行环境。", "查看 Harness 项目"],
      inference: ["让模型稳定地提供推理服务", "统一请求入口，管理批次、KV 缓存和 GPU 计算，流式返回 token。", "查看推理项目"],
      evaluation: ["验证效果，定位退化", "把应用结果、执行轨迹和推理指标变成可对照的测试与回归信号。", "查看评测项目"],
    };

    for (const control of controls) {
      control.disabled = false;
      control.addEventListener("click", () => {
        const key = control.dataset.stackModule;
        const [title, description, linkLabel] = responsibilities[key];
        map.dataset.active = key;
        readout.dataset.module = key;
        for (const item of controls) item.setAttribute("aria-pressed", String(item === control));
        byId("stack-responsibility-title").textContent = title;
        byId("stack-responsibility").textContent = description;
        catalog.textContent = linkLabel;
      });
    }
    catalog.hidden = false;
    catalog.addEventListener("click", () => {
      search.value = "";
      chooseModule(map.dataset.active);
      [...filters.children].find((item) => item.dataset.module === map.dataset.active)?.focus({ preventScroll: true });
    });

    const requestSteps = [
      { layer: 0, title: "应用发送请求", description: "用户输入「帮我总结这段文字」，应用把问题和原文发给 Agent。" },
      { layer: 1, title: "Harness 组装上下文", description: "把系统指令、对话历史和原文放进模型请求，同时声明可用的工具。" },
      { layer: 2, title: "推理服务安排批次", description: "请求进入队列。调度器参考 GPU 的可用资源，把可以一起算的请求放进同一批次。" },
      { layer: 3, title: "GPU 读取输入（Prefill）", description: "模型处理输入 token，也就是切分后的文本片段，缓存中间结果并生成首个输出 token。" },
      { layer: 3, title: "模型逐步续写（Decode）", description: "模型利用已有的缓存，一次计算下一个 token，逐步拼出总结。" },
      { layer: 2, sample: "metrics", title: "推理服务流式回传", description: "服务边生成边发送 token，评测可从旁采集首字延迟和生成速度。" },
      { layer: 1, sample: "trace", title: "Harness 处理模型输出", description: "普通文本转交应用。如果模型要求用工具，Harness 会执行工具，并可把结果送回模型继续处理。" },
      { layer: 0, sample: "output", title: "应用逐段显示答案", description: "用户可以边生成边阅读。评测可以另行取样，检查总结有没有遗漏原文重点。" },
    ];
    const progress = requestSteps.map(() => node("span"));
    const lastStep = requestSteps.length - 1;
    let currentStep = 0;
    let timer;

    function showStep(index, announce = false) {
      currentStep = index;
      const { layer, sample, title, description } = requestSteps[index];
      map.dataset.stage = String(index + 1);
      map.dataset.direction = sample ? "up" : "down";
      map.dataset.sample = sample ?? "";
      map.style.setProperty("--flow-position", (layer / (layers.length - 1)) * 100 + "%");
      for (const [position, item] of layers.entries()) item.toggleAttribute("data-executing", position === layer);
      for (const [position, item] of progress.entries()) item.toggleAttribute("data-reached", position <= index);
      byId("stack-step-count").textContent = "步骤 " + (index + 1) + " / " + requestSteps.length;
      byId("stack-step-title").textContent = title;
      byId("stack-step-copy").textContent = description;
      next.textContent = index === lastStep ? "从头开始" : "下一步";
      if (announce) status.textContent = "步骤 " + (index + 1) + "。" + title + "。" + description;
    }

    function stopPlayback() {
      window.clearInterval(timer);
      timer = undefined;
      delete map.dataset.playing;
      play.textContent = currentStep === lastStep ? "重播请求" : currentStep === 0 ? "播放请求" : "继续播放";
    }

    byId("stack-progress").append(...progress);
    showStep(0);
    byId("stack-execution").hidden = false;
    play.hidden = motion.matches;
    motion.addEventListener("change", () => {
      stopPlayback();
      play.hidden = motion.matches;
    });
    next.addEventListener("click", () => {
      showStep(currentStep === lastStep ? 0 : currentStep + 1, true);
      stopPlayback();
    });
    play.addEventListener("click", () => {
      if (timer !== undefined) return stopPlayback();
      if (currentStep === lastStep) showStep(0);
      status.textContent = "";
      map.dataset.playing = "true";
      play.textContent = "暂停";
      timer = window.setInterval(() => {
        showStep(currentStep + 1);
        if (currentStep === lastStep) {
          stopPlayback();
          status.textContent = "演示完成。应用收到回答，评测可以在旁路采样。";
        }
      }, 1420);
    });
  }

  function renderModule() {
    const detail = byId("module-detail");
    const module = modulesByKey.get(activeModule);
    detail.hidden = !module;
    detail.open = false;
    detail.replaceChildren();
    if (!module) return;
    detail.dataset.module = module.key;
    detail.append(
      node("summary", "查看 " + categoryLabels[module.key] + " 参考架构"),
      steps(module.layers),
      node("p", "观察指标　" + module.metrics),
    );
  }

  function renderEngineComparison() {
    const { projects: ids, rows, benchmark } = research.comparison;
    const panel = node("details", undefined, "engine-comparison");
    panel.id = "compare-engines";

    const headings = ids.map((id) => link(projectsById.get(id).name, "#study/" + id));
    const table = readingTable("同一条请求走进三套引擎", ["观察点", ...headings], rows);
    panel.append(node("summary", "对照三套推理引擎"), table, node("h4", "怎么做公平比较"), node("p", benchmark));
    return panel;
  }

  function renderReadingShelf() {
    const shelf = byId("reading-shelf");
    const ids = activeModule === "inference" ? research?.comparison.projects ?? [] : Object.keys(chapters);
    const matching = ids.filter((id) => projectsById.get(id).module === activeModule);
    shelf.replaceChildren();
    if (!matching.length) return;
    const section = node("section", undefined, "reading-shelf");
    section.dataset.module = activeModule;
    section.append(node("h3", "源码细研"));
    const grid = node("ul", undefined, "reading-grid");
    for (const id of matching) {
      const item = node("li");
      const entry = link(undefined, "#study/" + id, "reading-entry");
      entry.append(node("strong", projectsById.get(id).name), node("span", chapters[id].question));
      item.append(entry);
      grid.append(item);
    }
    section.append(grid);
    if (activeModule === "inference" && research?.comparison) section.append(renderEngineComparison());
    shelf.append(section);
  }


  function readingTable(caption, columns, rows) {
    const scroll = node("div", undefined, "table-scroll reading-table");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", caption);
    const table = node("table");
    table.append(node("caption", caption));
    const header = table.createTHead().insertRow();
    for (const value of columns) {
      const cell = node("th");
      cell.scope = "col";
      cell.append(value);
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [label, ...values] of rows) {
      const row = body.insertRow();
      const cell = node("th", label);
      cell.scope = "row";
      row.append(cell);
      for (const value of values) row.insertCell().textContent = value;
    }
    scroll.append(table);
    return scroll;
  }

  function chapterFlow(path, flow) {
    const figure = node("figure", undefined, "lesson-figure flow-figure");
    const extended = flow.length > 4;
    const list = node("ol", undefined, extended ? "lesson-flow lesson-flow--extended" : "lesson-flow");
    for (const [index, [title, context]] of flow.entries()) {
      const step = node("li");
      const jump = link(undefined, path + "/step-" + (index + 1));
      if (extended) {
        const order = node("span", String(index + 1).padStart(2, "0"), "lesson-order");
        order.setAttribute("aria-hidden", "true");
        jump.append(order);
      }
      jump.append(node("strong", title), node("span", context));
      step.append(jump);
      list.append(step);
    }
    figure.append(node("figcaption", extended ? "沿一条请求学习" : "一次请求怎么走"), list);
    return figure;
  }

  function budgetChart(slices) {
    const total = slices.reduce((sum, [, value]) => sum + value, 0);
    const list = node("ul", undefined, "budget-chart");
    for (const [label, value] of slices) {
      const item = node("li");
      const bar = node("span", undefined, "budget-fill");
      bar.style.inlineSize = (100 * value / total) + "%";
      const track = node("span", undefined, "budget-track");
      track.setAttribute("aria-hidden", "true");
      track.append(bar);
      item.append(node("span", label), node("strong", value + " / " + total), track);
      list.append(item);
    }
    return list;
  }

  function prefixTree({ root, branches }) {
    const tree = node("ul", undefined, "prefix-tree");
    const common = node("li");
    common.append(node("strong", root[0]), node("span", root[1]));
    const children = node("ul");
    for (const [label, prompt] of branches) {
      const child = node("li");
      child.append(node("strong", label), node("span", prompt));
      children.append(child);
    }
    common.append(children);
    tree.append(common);
    return tree;
  }

  function chapterVisual(visual) {
    const figure = node("figure", undefined, "lesson-figure");
    figure.append(node("figcaption", visual.title));
    if (visual.type === "table") figure.append(readingTable(visual.title, visual.columns, visual.rows));
    if (visual.type === "budget") figure.append(budgetChart(visual.slices));
    if (visual.type === "tree") figure.append(prefixTree(visual));
    if (visual.note) figure.append(node("p", visual.note, "lesson-note"));
    return figure;
  }

  function buildChapter(project, chapter) {
    const path = "#study/" + project.id;
    const header = node("header", undefined, "study-header");
    const title = node("h1", project.name);
    title.id = "study-title";
    title.tabIndex = -1;
    const breadcrumb = node("nav", undefined, "study-breadcrumb");
    breadcrumb.setAttribute("aria-label", "当前位置");
    const separator = node("span", "/");
    separator.setAttribute("aria-hidden", "true");
    breadcrumb.append(link("项目目录", "#catalog"), separator, node("span", categoryLabels[project.module], "study-category"));
    header.append(breadcrumb, title, node("p", chapter.question, "study-question"), node("p", chapter.answer, "study-answer"));

    const nav = node("nav", undefined, "study-toc");
    nav.setAttribute("aria-label", "本章目录");
    const contents = node("ol");
    const article = node("article", undefined, "study-article");
    if (chapter.start) {
      const start = node("section", undefined, "study-start");
      const heading = node("h2", chapter.start.title);
      heading.id = "start";
      heading.tabIndex = -1;
      const terms = node("dl", undefined, "study-terms");
      for (const [term, meaning] of chapter.start.terms) {
        const pair = node("div");
        pair.append(node("dt", term), node("dd", meaning));
        terms.append(pair);
      }
      start.append(heading, node("p", chapter.start.text), terms);
      article.append(start);
    }
    article.append(node("h2", "先看个例子"), node("p", chapter.example), chapterFlow(path, chapter.flow));
    const visuals = [chapter.visual, ...(chapter.visuals ?? [])];
    for (const [index, section] of chapter.sections.entries()) {
      const id = "step-" + (index + 1);
      const item = node("li");
      item.append(link(section.feature ? chapter.flow[index][0] : section.title, path + "/" + id));
      contents.append(item);
      const block = node("section", undefined, "study-section");
      const heading = node("h2", section.title);
      heading.id = id;
      heading.tabIndex = -1;
      const refs = node("details", undefined, "study-sources");
      const list = node("ul");
      for (const { label, path: file, start, end } of section.sources) {
        const li = node("li");
        li.append(source(label, codeURL(project, file, start, end)));
        list.append(li);
      }
      refs.append(node("summary", "对照源码"), list);
      block.append(heading);
      if (section.feature) block.append(node("p", section.feature, "study-feature"));
      block.append(node("p", section.text));
      if (section.example) block.append(node("p", section.example, "study-example"));
      for (const visual of visuals) {
        if (visual.after === index + 1) block.append(chapterVisual(visual));
      }
      block.append(refs);
      article.append(block);
    }
    const labHeading = node("h2", "动手试一试");
    labHeading.id = "lab";
    labHeading.tabIndex = -1;
    const last = node("li");
    last.append(link(labHeading.textContent, path + "/lab"));
    contents.append(last);
    nav.append(node("h2", "本章目录"));
    if (chapter.start) nav.append(link(chapter.start.title, path + "/start", "study-toc-start"));
    nav.append(contents);

    const lab = node("section", undefined, "study-lab");
    const steps = node("ol");
    for (const step of chapter.lab.steps) steps.append(node("li", step));
    const check = node("details", undefined, "study-sources");
    const [question, answer] = chapter.lab.check;
    check.append(node("summary", question), node("p", answer));
    lab.append(labHeading, node("p", chapter.lab.goal), steps, node("p", chapter.lab.observe), check);
    article.append(lab);

    const footer = node("footer", undefined, "study-footer");
    footer.append(source("本章对应的源码版本", `${project.repo}/commit/${project.architecture.sha}`));
    if (project.module === "inference") footer.append(link("查看三套引擎对照", "#compare-engines"));
    article.append(footer);
    const layout = node("div", undefined, "study-layout");
    const rail = node("aside", undefined, "study-rail");
    const related = Object.keys(chapters).filter((id) => projectsById.get(id).module === project.module);
    if (related.length > 1) {
      const bookNav = node("nav", undefined, "study-neighbors");
      bookNav.setAttribute("aria-label", "同类章节");
      const list = node("ul");
      for (const id of related) {
        const item = node("li");
        const entry = link(projectsById.get(id).name, "#study/" + id);
        if (id === project.id) entry.setAttribute("aria-current", "page");
        item.append(entry);
        list.append(item);
      }
      bookNav.append(node("h2", "同类章节"), list);
      rail.append(bookNav);
    }
    rail.append(nav);
    layout.append(rail, article);
    reader.replaceChildren(header, layout);
  }

  function renderStudyLocation() {
    const [, id, section] = location.hash.match(/^#study\/([a-z0-9-]+)(?:\/(start|step-\d+|lab))?$/u) ?? [];
    const project = projectsById.get(id);
    const chapter = chapters[id];
    if (project && chapter) {
      if (dialog.open) dialog.close();
      if (activeModule !== project.module) {
        search.value = "";
        chooseModule(project.module);
      }
      if (activeChapter !== id) {
        reader.dataset.module = project.module;
        buildChapter(project, chapter);
      }
      activeChapter = id;
      home.hidden = true;
      reader.hidden = false;
      byId("skip-link").href = `#study/${id}/${chapter.start ? "start" : "step-1"}`;
      byId("skip-link").textContent = "跳到章节正文";
      document.title = project.name + " · Agent Stack Atlas";
      for (const entry of reader.querySelectorAll(".study-toc a")) {
        if (entry.getAttribute("href") === location.hash) entry.setAttribute("aria-current", "location");
        else entry.removeAttribute("aria-current");
      }
      const target = (section && byId(section)) || byId("study-title");
      target.focus({ preventScroll: true });
      if (section) target.scrollIntoView();
      else window.scrollTo(0, 0);
    } else {
      const returning = Boolean(activeChapter);
      activeChapter = undefined;
      home.hidden = false;
      reader.hidden = true;
      byId("skip-link").href = "#catalog";
      byId("skip-link").textContent = "跳到项目目录";
      document.title = "Agent Stack Atlas";
      if (location.hash === "#compare-engines" && research?.comparison) {
        if (activeModule !== "inference" || search.value.trim()) {
          search.value = "";
          chooseModule("inference");
        }
        const compare = byId("compare-engines");
        compare.open = true;
        compare.querySelector("summary").focus({ preventScroll: true });
        compare.scrollIntoView();
      } else if (returning) {
        const destination = ["#catalog", "#patterns"].includes(location.hash) ? location.hash.slice(1) : "top";
        byId(destination).scrollIntoView();
      }
    }
    updateComparison();
  }


  const vector = (tag) => document.createElementNS("http://www.w3.org/2000/svg", tag);
  let diagramObserver;

  function architecture(project) {
    const design = project.architecture;
    const box = node("div", undefined, "architecture");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", project.name + " 源码架构图");
    const arrows = vector("svg");
    arrows.classList.add("architecture-arrows");
    arrows.setAttribute("aria-hidden", "true");
    const cards = new Map();
    const sourceList = node("ul");

    function addReference(label, path, start, end) {
      const linkUrl = codeURL(project, path, start, end);
      const link = source(label, linkUrl);
      const entry = node("li");
      entry.append(link, document.createTextNode(" "), node("code", path + ":" + start, "architecture-file"));
      sourceList.append(entry);
      return linkUrl;
    }

    box.append(arrows);
    for (const ids of design.rows) {
      const row = node("div", undefined, "architecture-row");
      if (ids.filter((id) => id !== ".").length === 1) row.classList.add("architecture-row--single");
      ids.forEach((id, column) => {
        if (id === ".") return;
        const [label, description, file, start, end] = design.nodes[id];
        const path = design.files[file];
        const url = addReference(label, path, start, end);
        const link = source("", url);
        link.className = "architecture-node";
        link.style.gridColumnStart = row.classList.contains("architecture-row--single") ? "" : String(column + 1);
        link.title = path + ":" + start;
        link.setAttribute("aria-label", label + " · " + description + " · 打开源码");
        link.append(node("strong", label), node("span", description));
        row.append(link);
        cards.set(id, link);
      });
      box.append(row);
    }

    for (const [label, file, start, end] of design.extra || []) {
      addReference(label, design.files[file], start, end);
    }
    const references = node("details", undefined, "architecture-references");
    const commit = source(design.sha.slice(0, 12), project.repo + "/commit/" + design.sha);
    references.append(node("summary", "全部源码文件与行号"), sourceList);
    const meta = node("div", undefined, "graph-meta");
    meta.append(node("span", "点击节点打开源码"), commit);
    commit.setAttribute("aria-label", "GitHub 固定提交 " + design.sha);

    function drawArrows() {
      const viewport = box.getBoundingClientRect();
      if (!viewport.width || !viewport.height) return;
      arrows.setAttribute("viewBox", "0 0 " + viewport.width + " " + viewport.height);
      const svgShape = document.createDocumentFragment();

      function addPath(d, edgeClass) {
        const path = vector("path");
        path.setAttribute("d", d);
        if (edgeClass) path.classList.add(edgeClass);
        svgShape.append(path);
      }

      const positions = new Map();
      for (const [id, element] of cards) {
        const bounds = element.getBoundingClientRect();
        const left = bounds.left - viewport.left;
        const top = bounds.top - viewport.top;
        positions.set(id, {
          left, top, right: left + bounds.width, bottom: top + bounds.height,
          x: left + bounds.width / 2, y: top + bounds.height / 2,
        });
      }

      for (const edge of design.edges) {
        const [from, finish] = edge.split(">");
        const [to, route] = finish.split(":");
        const a = positions.get(from);
        const b = positions.get(to);
        let d, tipX, tipY, directionX = 0, directionY = 0;
        let edgeClass = route === "A" ? "architecture-association" : "";
        if (route === "L" || route === "R") {
          const sign = route === "L" ? 1 : -1;
          const gutter = route === "L" ? 6 : viewport.width - 6;
          if (b.top > a.top && Math.abs(a.x - b.x) > 20) {
            const entry = b.top - 6;
            tipX = b.x;
            tipY = b.top - 2;
            directionY = 1;
            d = "M" + a[sign > 0 ? "left" : "right"] + " " + a.y +
              " H" + gutter + " V" + entry + " H" + tipX + " V" + tipY;
          } else {
            tipX = sign > 0 ? b.left - 2 : b.right + 2;
            tipY = b.y;
            directionX = sign;
            d = "M" + a[sign > 0 ? "left" : "right"] + " " + a.y +
              " H" + gutter + " V" + b.y + " H" + tipX;
          }
          if (b.top < a.top) edgeClass = "architecture-loop";
        } else if (Math.abs(a.y - b.y) < 2) {
          const rightward = b.x > a.x;
          tipX = rightward ? b.left - 1 : b.right + 1;
          tipY = b.y;
          directionX = rightward ? 1 : -1;
          d = "M" + (rightward ? a.right : a.left) + " " + a.y + " H" + tipX;
        } else {
          tipX = b.x;
          tipY = b.top - 2;
          directionY = 1;
          const middle = a.bottom + (tipY - a.bottom) / 2;
          d = "M" + a.x + " " + a.bottom + " V" + middle + " H" + tipX + " V" + tipY;
        }
        addPath(d, edgeClass);
        if (route !== "A") {
          const x = tipX - 4 * directionX;
          const y = tipY - 4 * directionY;
          addPath("M" + (x - 2.4 * directionY) + " " + (y - 2.4 * directionX) +
            " L" + tipX + " " + tipY + " L" + (x + 2.4 * directionY) + " " + (y + 2.4 * directionX));
        }
      }
      arrows.replaceChildren(svgShape);
    }

    diagramObserver?.disconnect();
    diagramObserver = new ResizeObserver(drawArrows);
    diagramObserver.observe(box);
    for (const element of cards.values()) diagramObserver.observe(element);

    const section = node("section");
    const note = node("p", design.note.replaceAll("`", ""), "architecture-note");
    section.append(meta, box, note, references);
    return section;
  }

  dialog.addEventListener("close", () => diagramObserver?.disconnect());

  function showProject(project) {
    const body = node("article");
    body.dataset.module = project.module;
    const title = node("h2", project.name);
    title.id = "dialog-title";
    const highlights = node("dl");
    for (const [label, description] of project.highlights) {
      highlights.append(node("dt", label), node("dd", description));
    }
    highlights.append(node("dt", "适用场景"), node("dd", project.fit));
    highlights.append(node("dt", "工程取舍"), node("dd", project.tradeoff));
    const sources = node("div", undefined, "source-links");
    sources.append(source("GitHub 源码", project.repo), source(project.docLabel, project.doc));
    if (chapters[project.id]) sources.append(link("阅读通俗解析", "#study/" + project.id));
    body.append(
      node("span", project.role, "role"), title, node("p", project.summary),
      node("h3", "源码架构"), architecture(project),
      node("h3", "技术亮点"), highlights, sources,
    );
    byId("dialog-context").textContent = categoryLabels[project.module];
    dialogBody.replaceChildren(body);
    dialog.scrollTop = 0;
    dialog.showModal();
  }

  function card(project) {
    const article = node("article", undefined, "card");
    article.dataset.module = project.module;
    const actions = node("div", undefined, "card-actions");
    const details = button("源码架构", "detail-button");
    details.setAttribute("aria-label", "查看 " + project.name + " 源码架构");
    details.setAttribute("aria-haspopup", "dialog");
    details.addEventListener("click", () => showProject(project));
    const compareLabel = node("label");
    const checkbox = node("input");
    checkbox.type = "checkbox";
    checkbox.value = project.id;
    checkbox.setAttribute("aria-label", "对照 " + project.name);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked && selected.size < compareLimit) selected.add(project.id);
      if (!checkbox.checked) selected.delete(project.id);
      updateComparison();
    });
    compareLabel.append(checkbox, "加入对照");
    actions.append(details, compareLabel);
    article.dataset.project = project.id;
    const copy = node("div", undefined, "card-copy");
    copy.append(node("h4", project.name), node("p", project.summary));
    article.append(copy, actions);
    return article;
  }

  function groupSection(module, matching) {
    const section = node("section", undefined, "project-group");
    section.dataset.module = module.key;
    section.setAttribute("aria-label", categoryLabels[module.key] + "项目列表");
    for (const [label, ids] of projectGroups[module.key]) {
      const filtered = ids.filter((id) => matching.has(id));
      if (!filtered.length) continue;
      const subgroup = node("div", undefined, "project-subgroup");
      const grid = node("div", undefined, "project-grid");
      grid.append(...filtered.map((id) => card(projectsById.get(id))));
      subgroup.append(node("h3", label), grid);
      section.append(subgroup);
    }
    return section;
  }

  function renderProjects() {
    const visible = getVisibleProjects(projects, activeModule, search.value);
    const module = modulesByKey.get(activeModule);
    const total = projects.filter((project) => project.module === activeModule).length;
    const hasQuery = Boolean(search.value.trim());
    byId("count").textContent = hasQuery ? visible.length + " / " + total + " 个项目" : total + " 个项目";
    byId("reading-shelf").hidden = hasQuery;
    if (visible.length) {
      projectList.replaceChildren(groupSection(module, new Set(visible.map((project) => project.id))));
    } else {
      const empty = node("div", undefined, "empty");
      const reset = button("清除搜索");
      reset.addEventListener("click", () => {
        search.value = "";
        renderProjects();
        search.focus();
      });
      empty.append(node("p", "没有符合条件的项目"), reset);
      projectList.replaceChildren(empty);
    }
    updateComparison();
  }

  function updateComparison() {
    byId("compare-dock").hidden = Boolean(activeChapter) || selected.size === 0;
    byId("compare-count").textContent = "已选 " + selected.size + " / " + compareLimit + " 个项目";
    byId("compare-names").textContent = [...selected].map((id) => projectsById.get(id).name).join(" · ");
    byId("compare").disabled = selected.size < 2;
    for (const checkbox of projectList.querySelectorAll("input[type=checkbox]")) {
      checkbox.checked = selected.has(checkbox.value);
      checkbox.disabled = !checkbox.checked && selected.size === compareLimit;
    }
  }

  function showComparison() {
    const comparison = [...selected].map((id) => projectsById.get(id));
    if (comparison.length < 2) return;
    const title = node("h2", "项目架构对照");
    title.id = "dialog-title";
    const scroll = node("div", undefined, "table-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("aria-label", "可横向滚动的对照表");
    const table = node("table");
    const head = table.createTHead().insertRow();
    for (const label of ["维度", ...comparison.map((project) => project.name)]) {
      const cell = node("th", label);
      cell.scope = "col";
      head.append(cell);
    }
    const data = [
      ["职责", (project) => project.role],
      ["核心链路", (project) => project.flow.join(" → ")],
      ["技术亮点", (project) => project.highlights.map(([label]) => label).join("、")],
      ["适用场景", (project) => project.fit],
      ["工程取舍", (project) => project.tradeoff],
      ["来源", (project) => source(project.docLabel, project.doc)],
    ];
    const body = table.createTBody();
    for (const [label, getValue] of data) {
      const row = body.insertRow();
      const header = node("th", label);
      header.scope = "row";
      row.append(header);
      for (const project of comparison) row.insertCell().append(getValue(project));
    }
    scroll.append(table);
    byId("dialog-context").textContent = comparison.length + " 个项目";
    dialogBody.replaceChildren(title, scroll);
    dialog.scrollTop = 0;
    dialog.showModal();
  }

  for (const module of modules) {
    const filter = button(categoryLabels[module.key]);
    filter.dataset.module = module.key;
    filter.addEventListener("click", () => {
      if (module.key !== activeModule) search.value = "";
      chooseModule(module.key);
    });
    filters.append(filter);
  }

  for (const [title, description, examples] of patterns) {
    const item = node("article", undefined, "pattern");
    item.append(node("h3", title), node("p", description), node("small", examples));
    byId("pattern-list").append(item);
  }

  search.addEventListener("input", renderProjects);
  byId("compare").addEventListener("click", showComparison);
  byId("clear-compare").addEventListener("click", () => {
    selected.clear();
    updateComparison();
    projectList.querySelector("input[type=checkbox]")?.focus();
  });
  initStackMap();
  chooseModule(activeModule);
  window.addEventListener("hashchange", renderStudyLocation);
  renderStudyLocation();
})();
