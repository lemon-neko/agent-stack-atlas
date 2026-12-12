(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const atlas = JSON.parse(byId("atlas-data").textContent);
  validateAtlas(atlas);
  const { modules, projects, patterns, research, sourceLab } = atlas;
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
  const chapterArchitectureTitle = "模块职责与代码结构";
  let activeModule = modules[0].key;
  let activeChapter;
  let activePage;
  const pages = {
    overview: [byId("overview-page"), "hero-title"],
    explorer: [byId("stack-map"), "explorer-title"],
    catalog: [byId("catalog"), "catalog-title"],
    source: [byId("source-lab"), "source-index-title"],
  };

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
    const ids = Object.keys(chapters);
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


  function renderSourceIndex() {
    const index = byId("source-index");
    if (sourceLab) {
      const featured = node("article", undefined, "source-index-feature");
      featured.append(
        node("p", "PYTORCH SOURCE LAB", "atlas-kicker"),
        node("h2", sourceLab.recommendation.title),
        node("p", sourceLab.recommendation.description),
        link("打开学习路线 →", sourceLabPath, "primary"),
      );
      index.append(featured);
    }
    const list = node("div", undefined, "source-index-list");
    for (const module of modules) {
      const group = node("section", undefined, "source-index-group");
      group.dataset.module = module.key;
      group.append(node("h2", categoryLabels[module.key]));
      for (const [id, chapter] of Object.entries(chapters)) {
        const project = projectsById.get(id);
        if (project.module !== module.key) continue;
        const entry = link(undefined, "#study/" + id + (chapter.architecture ? "/architecture" : ""), "source-index-entry");
        const arrow = node("span", "↗");
        arrow.setAttribute("aria-hidden", "true");
        entry.append(node("strong", project.name), node("span", chapter.question), arrow);
        group.append(entry);
      }
      list.append(group);
    }
    index.append(list);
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
      const cell = node("th");
      cell.scope = "row";
      cell.append(label);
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

  function chapterDirectoryTree(project, annotatedDirectories, snapshot) {
    const revision = project.architecture.sha;
    const submodules = snapshot?.submodules ?? [];
    const directories = snapshot ? [
      ...snapshot.directories.map(([path, fileCount, files]) => ({ path, fileCount, files })),
      ...submodules.map(([path, repository, commit]) => ({ path, repository, commit })),
    ] : annotatedDirectories;
    const notes = new Map(annotatedDirectories.map((directory) => [directory.path, directory]));
    const order = new Map(annotatedDirectories.map(({ path }, index) => [path, index]));
    const figure = node("figure", undefined, "lesson-figure source-tree-figure");
    const layout = node("div", undefined, "source-tree-layout");
    const tree = node("div", undefined, "source-tree-pane");
    const detail = node("section", undefined, "source-tree-detail");
    detail.setAttribute("aria-label", "目录功能设计");
    detail.setAttribute("aria-live", "polite");
    const children = new Map();
    const controls = new Map();
    let selectedPath;
    let selected;

    for (const directory of directories) {
      const parent = directory.path.split("/").slice(0, -1).join("/");
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(directory);
    }
    for (const siblings of children.values()) {
      siblings.sort((a, b) => (order.get(a.path) ?? order.size) - (order.get(b.path) ?? order.size));
    }
    const initialDirectory = children.get("")[0];

    function selectDirectory(directory, control) {
      selected?.removeAttribute("aria-current");
      controls.get(selectedPath)?.removeAttribute("aria-current");
      selectedPath = directory.path;
      selected = control;
      selected.setAttribute("aria-current", "true");
      controls.get(selectedPath)?.setAttribute("aria-current", "true");
      const note = notes.get(directory.path);
      const links = node("div", undefined, "source-links");
      detail.replaceChildren(node("h3", directory.path + "/"));
      if (directory.repository) {
        detail.append(
          node("p", `Git 子模块 · 固定提交 ${directory.commit.slice(0, 7)}，源码由独立仓库管理。`),
          links,
        );
        links.append(source("GitHub 子模块 ↗", `${directory.repository}/tree/${directory.commit}`));
        return;
      }
      links.append(source("GitHub 目录 ↗", `${project.repo}/tree/${revision}/${directory.path}`));
      for (const file of note?.files ?? directory.files) {
        links.append(source(file, `${project.repo}/blob/${revision}/${directory.path}/${file}`));
      }
      if (snapshot) {
        const count = children.get(directory.path)?.length ?? 0;
        const childLabel = submodules.length ? "个直属子目录或子模块" : "个直属子目录";
        detail.append(node("p", `${count} ${childLabel} · ${directory.fileCount} 个直属文件`));
      }
      if (note) {
        detail.append(node("h4", "目录职责"), node("p", note.work), node("h4", "设计边界"), node("p", note.boundary));
      }
      detail.append(links);
    }

    function connectDirectory(directory, control) {
      control.title = directory.path + "/";
      if (directory.path === selectedPath) control.setAttribute("aria-current", "true");
      control.addEventListener("click", () => selectDirectory(directory, control));
      return control;
    }

    function branch(parent) {
      const list = node("ul", undefined, "source-tree-branches");
      for (const directory of children.get(parent)) {
        const item = node("li");
        const name = directory.path.split("/").at(-1) + "/";
        let control;
        if (children.has(directory.path)) {
          const group = node("details");
          group.open = !snapshot && directory === initialDirectory;
          control = node("summary", name);
          group.append(control);
          if (group.open) group.append(branch(directory.path));
          group.addEventListener("toggle", () => {
            if (group.open && group.childElementCount === 1) group.append(branch(directory.path));
          });
          item.append(group);
        } else {
          control = button(name);
          item.append(control);
        }
        connectDirectory(directory, control);
        controls.set(directory.path, control);
        list.append(item);
      }
      return list;
    }

    const root = source(project.repo.split("/").slice(-2).join("/") + "/", `${project.repo}/tree/${revision}`);
    root.className = "source-tree-root";
    const header = node("div", undefined, "source-tree-header");
    const search = node("input", undefined, "source-tree-search");
    search.type = "search";
    search.placeholder = "搜索目录路径";
    search.setAttribute("aria-label", "搜索源码目录路径");
    header.append(root, search);
    const status = node("p", undefined, "source-tree-status");
    status.setAttribute("role", "status");
    const matches = node("ul", undefined, "source-tree-results");
    matches.hidden = true;
    const browsing = branch("");
    search.addEventListener("input", () => {
      const query = search.value.trim().replace(/^\/+|\/+$/gu, "").toLowerCase();
      matches.hidden = !query;
      browsing.hidden = Boolean(query);
      if (!query) {
        status.textContent = "";
        matches.replaceChildren();
        return;
      }
      const results = directories.filter(({ path }) => path.toLowerCase().includes(query));
      const limit = 50;
      status.textContent = results.length
        ? `找到 ${results.length} 个目录${results.length > limit ? `，显示前 ${limit} 个` : ""}`
        : "没有匹配的目录";
      matches.replaceChildren(...results.slice(0, limit).map((directory) => {
        const item = node("li");
        item.append(connectDirectory(directory, button(directory.path + "/")));
        return item;
      }));
    });
    tree.append(header, status, browsing, matches);
    layout.append(tree, detail);
    const caption = node("figcaption", "源码目录图");
    const directoryCount = directories.length - submodules.length;
    const submoduleCount = submodules.length ? ` · ${submodules.length} 个子模块` : "";
    caption.append(node("span", `${directoryCount.toLocaleString("zh-CN")} 个目录${submoduleCount}`, "source-tree-total"));
    figure.append(caption, layout);
    selectDirectory(initialDirectory, controls.get(initialDirectory.path));
    return figure;
  }

  function chapterArchitecture(project, architecture, headingId) {
    const block = node("section", undefined, "study-section study-architecture");
    const heading = node("h2", chapterArchitectureTitle);
    heading.id = headingId;
    heading.tabIndex = -1;
    const linkedTitle = ({ title, source: { path, start, end } }) =>
      source(title, codeURL(project, path, start, end));
    const phases = architecture.phases.map((phase) => [linkedTitle(phase), phase.work]);
    const modules = architecture.modules.map((module) => [linkedTitle(module), module.work, module.boundary]);
    block.append(heading, node("p", architecture.intro));
    const directoryTree = research.directoryTrees?.[project.id];
    if (architecture.directories || directoryTree) {
      block.append(chapterDirectoryTree(project, architecture.directories ?? [], directoryTree));
    }
    block.append(
      readingTable("准备与执行", ["阶段", "执行职责"], phases),
      readingTable("模块分工与源码入口", ["模块 · 点击查看源码", "负责什么", "为什么独立拆分"], modules),
      readingTable("交接数据与运行状态", ["对象", "跨模块传递的信息"], architecture.handoffs),
      node("p", architecture.note, "study-example"),
    );
    return block;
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
    if (project.id === sourceLab?.projectId) {
      const actions = node("div", undefined, "source-lab-actions");
      actions.append(link("PyTorch Source Lab 学习路线 →", sourceLabPath));
      header.append(actions);
    }

    const nav = node("nav", undefined, "study-toc");
    nav.setAttribute("aria-label", "本章目录");
    const contents = node("ol");
    const article = node("article", undefined, "study-article");
    if (chapter.architecture) {
      const location = path + "/architecture";
      const item = node("li");
      item.append(link(chapterArchitectureTitle, location));
      contents.append(item);
      article.append(chapterArchitecture(project, chapter.architecture, location.slice(1)));
    }
    if (chapter.start) {
      const start = node("section", undefined, "study-start");
      const heading = node("h2", chapter.start.title);
      heading.id = path.slice(1) + "/start";
      heading.tabIndex = -1;
      const item = node("li");
      item.append(link(chapter.start.title, path + "/start"));
      contents.append(item);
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
      heading.id = path.slice(1) + "/" + id;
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
    labHeading.id = path.slice(1) + "/lab";
    labHeading.tabIndex = -1;
    const last = node("li");
    last.append(link(labHeading.textContent, path + "/lab"));
    contents.append(last);
    nav.append(node("h2", "本章目录"));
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
    if (research.comparison.projects.includes(project.id)) footer.append(link("查看三套引擎对照", "#compare-engines"));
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

  function renderLocation({ type } = {}) {
    const hash = location.hash;
    const page = atlasPageForHash(hash);
    const domain = atlasDomainForHash(hash);
    const pageChanged = activePage !== page;
    activePage = page;
    home.dataset.page = page;
    for (const entry of document.querySelectorAll(".masthead [data-page]")) {
      if (entry.dataset.page === page) entry.setAttribute("aria-current", "page");
      else entry.removeAttribute("aria-current");
    }
    if (page !== "explorer") explorer.pause();
    const { projectId: id, section, lab: labView, chapter: labChapter } = parseStudyRoute(hash, sourceLab) ?? {};
    const project = projectsById.get(id);
    const chapter = chapters[id];
    if (project && chapter) {
      if (dialog.open) dialog.close();
      if (activeModule !== project.module) {
        search.value = "";
        chooseModule(project.module);
      }
      const readerKey = labView ? sourceLabPath + (labChapter ? "/" + labChapter.id : "") : id;
      if (activeChapter !== readerKey) {
        reader.dataset.module = project.module;
        reader.toggleAttribute("data-source-lab", Boolean(labView));
        if (labView) buildSourceLab(reader, sourceLab, project, labChapter);
        else buildChapter(project, chapter);
      }
      activeChapter = readerKey;
      home.hidden = true;
      reader.hidden = false;
      const firstSection = chapter.architecture ? "architecture" : chapter.start ? "start" : "step-1";
      const labFirst = labChapter?.sections?.[0].id ?? (labChapter ? "questions" : "route");
      byId("skip-link").href = labView ? readerKey + "/" + labFirst : "#study/" + id + "/" + firstSection;
      byId("skip-link").textContent = "跳到章节正文";
      document.title = labView ? (labChapter?.title ?? "PyTorch Source Lab") + " · Agent Stack Atlas" :
        project.name + " · Agent Stack Atlas";
      const targetHash = labView && section ? readerKey + "/" + section : location.hash;
      for (const entry of reader.querySelectorAll(".study-toc a")) {
        if (entry.getAttribute("href") === targetHash) entry.setAttribute("aria-current", "location");
        else entry.removeAttribute("aria-current");
      }
      const target = (section && byId(targetHash.slice(1))) || byId("study-title");
      target.focus({ preventScroll: true });
      if (section) target.scrollIntoView();
      else window.scrollTo(0, 0);
    } else {
      const returning = Boolean(activeChapter);
      activeChapter = undefined;
      home.hidden = false;
      reader.hidden = true;
      for (const [key, [view]] of Object.entries(pages)) view.hidden = key !== page;
      byId("patterns").hidden = page !== "overview";
      const [, titleId] = pages[page];
      const title = byId(titleId);
      byId("skip-link").href = "#" + titleId;
      byId("skip-link").textContent = "跳到正文";
      document.title = page === "overview" ? "Agent Stack Atlas" :
        { explorer: "架构探索器", catalog: "开源项目目录", source: "源码实验室" }[page] + " · Agent Stack Atlas";
      if (page === "explorer" && domain) explorer.openDomain(domain);
      if (page === "catalog" && domain) {
        search.value = "";
        chooseModule(domain);
      }
      if (hash === "#compare-engines" && research?.comparison) {
        if (activeModule !== "inference" || search.value.trim()) {
          search.value = "";
          chooseModule("inference");
        }
        const compare = byId("compare-engines");
        compare.open = true;
        compare.querySelector("summary").focus({ preventScroll: true });
        compare.scrollIntoView();
      } else if (hash === "#patterns") {
        byId("patterns").scrollIntoView();
      } else if (pageChanged || returning || domain) {
        if (type === "hashchange") title.focus({ preventScroll: true });
        window.scrollTo(0, 0);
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
    const locate = link("在拓扑中定位", "#stack-map");
    locate.addEventListener("click", () => {
      dialog.close();
      explorer.locateProject(project);
    });
    sources.append(locate);
    const technicalTopics = Object.values(preparationTopics).filter(({ implementationRefs }) => implementationRefs.includes(project.id));
    for (const topic of technicalTopics) {
      const entry = link("模型准备 · " + topic.subtitle, "#stack-map");
      entry.addEventListener("click", (event) => {
        event.preventDefault();
        dialog.close();
        if (activePage !== "explorer") {
          history.pushState(null, "", "#stack-map");
          renderLocation({ type: "hashchange" });
        }
        explorer.openTopic(topic.id);
      });
      sources.append(entry);
    }
    if (chapters[project.id]) sources.append(link("阅读通俗解析", "#study/" + project.id));
    if (chapters[project.id]?.architecture) sources.append(link(chapterArchitectureTitle, "#study/" + project.id + "/architecture"));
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
    const locate = link("定位拓扑", "#stack-map", "detail-button locate-project");
    locate.setAttribute("aria-label", "在拓扑中定位 " + project.name);
    locate.addEventListener("click", () => explorer.locateProject(project));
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
    actions.append(locate, details, compareLabel);
    article.dataset.project = project.id;
    const copy = node("div", undefined, "card-copy");
    const scope = node("div", undefined, "project-scope");
    for (const id of projectExplorerScopes(project)) scope.append(node("span", explorerScopes[id]));
    copy.append(node("h4", project.name), node("p", project.summary), scope);
    article.append(copy, actions);
    article.addEventListener("pointerenter", () => explorer.previewProject(project));
    article.addEventListener("pointerleave", () => {
      if (!article.contains(document.activeElement)) explorer.previewProject();
    });
    article.addEventListener("focusin", () => explorer.previewProject(project));
    article.addEventListener("focusout", (event) => {
      if (!article.contains(event.relatedTarget) && !article.matches(":hover")) explorer.previewProject();
    });
    return article;
  }

  function groupSection(module, matching, showCategory) {
    const section = node("section", undefined, "project-group");
    section.dataset.module = module.key;
    section.setAttribute("aria-label", categoryLabels[module.key] + "项目列表");
    if (showCategory) section.append(node("h2", categoryLabels[module.key], "project-category"));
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
    explorer.previewProject();
    const hasQuery = Boolean(search.value.trim());
    const visible = getVisibleProjects(projects, hasQuery ? null : activeModule, search.value);
    byId("count").textContent = hasQuery ? "跨分类 · " + visible.length + " 个项目" : visible.length + " 个项目";
    byId("reading-shelf").hidden = hasQuery;
    if (visible.length) {
      const matching = new Set(visible.map((project) => project.id));
      const groups = hasQuery ? modules.filter(({ key }) => visible.some(({ module }) => module === key)) :
        [modulesByKey.get(activeModule)];
      projectList.replaceChildren(...groups.map((module) => groupSection(module, matching, hasQuery)));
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
      search.value = "";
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
  const explorer = initExplorer({
    projects,
    showProject,
    openCatalog: (key) => { location.hash = "#catalog/" + key; },
  });
  chooseModule(activeModule);
  window.addEventListener("hashchange", renderLocation);
  byId("skip-link").addEventListener("click", (event) => {
    const target = byId(event.currentTarget.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    target.tabIndex = -1;
    target.focus();
    target.scrollIntoView({ block: "start" });
  });
  if (sourceLab) renderSourceLabRecommendation(byId("source-lab-recommendation"), sourceLab);
  renderSourceIndex();
  renderLocation();
})();
