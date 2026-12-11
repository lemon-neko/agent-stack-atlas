const sourceLabStatus = { ready: "已完成", preview: "待深入", planned: "Planned" };

function sourceLabLink(label, href, className) {
  const link = atlasElement("a", label, className);
  link.href = href;
  return link;
}

function sourceLabNumber(index) {
  return String(index + 1).padStart(2, "0");
}

function sourceLabRouteList(lab, current, questions = true) {
  const list = atlasElement("ol", undefined, "source-lab-route");
  lab.chapters.forEach((chapter, index) => {
    const item = atlasElement("li");
    item.dataset.status = chapter.status;
    const entry = chapter.status === "planned" ? atlasElement("div") :
      sourceLabLink(undefined, sourceLabPath + "/" + chapter.id);
    if (current === chapter) entry.setAttribute("aria-current", "page");
    entry.append(
      atlasElement("span", sourceLabNumber(index), "source-lab-number"),
      atlasElement("strong", chapter.title),
      atlasElement("span", sourceLabStatus[chapter.status], "source-lab-status"),
    );
    item.append(entry);
    if (questions) item.append(atlasElement("p", chapter.question));
    list.append(item);
  });
  return list;
}

function renderSourceLabRecommendation(container, lab) {
  const intro = atlasElement("div");
  const title = atlasElement("h2", lab.recommendation.title);
  title.id = "source-lab-recommendation-title";
  const actions = atlasElement("div", undefined, "source-lab-actions");
  actions.append(
    sourceLabLink("开始源码探索 →", sourceLabPath + "/" + lab.chapters[0].id),
    sourceLabLink("查看学习路线", sourceLabPath),
  );
  intro.append(atlasElement("p", "不知道从哪里开始？", "source-lab-kicker"), title,
    atlasElement("p", lab.recommendation.description), actions);
  const progress = atlasElement("div", undefined, "source-lab-home-route");
  const completed = lab.chapters.filter(({ status }) => status === "ready").length;
  const planned = lab.chapters.filter(({ status }) => status === "planned").length;
  progress.append(atlasElement("p", completed + " / " + lab.chapters.length + " 章已完成", "source-lab-kicker"),
    sourceLabRouteList({ chapters: lab.chapters.filter(({ status }) => status !== "planned") }, null, false),
    atlasElement("p", planned + " 章 Planned · 在学习路线中查看"));
  container.replaceChildren(intro, progress);
  container.hidden = false;
}

function sourceLabCode(code) {
  const pre = atlasElement("pre", undefined, "source-lab-code");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", "代码，可横向滚动");
  const body = atlasElement("code");
  const tokens = /\/\/[^\n]*|^[ \t]*#[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\b(?:auto|bool|const|def|del|float|for|from|if|import|int|int64_t|return|size_t|struct|void|in|assert)\b|\b\d+(?:\.\d+)?\b/gmu;
  let position = 0;
  for (const token of code.matchAll(tokens)) {
    const value = token[0];
    const first = value.trimStart()[0];
    const type = first === "/" || first === "#" ? "comment" :
      first === '"' || first === "'" ? "string" : /\d/u.test(first) ? "number" : "keyword";
    body.append(code.slice(position, token.index), atlasElement("span", value, "source-code-" + type));
    position = token.index + value.length;
  }
  body.append(code.slice(position));
  pre.append(body);
  return pre;
}

function sourceLabTerms(entries, className = "source-lab-terms") {
  const list = atlasElement("dl", undefined, className);
  for (const [label, value] of entries) {
    const item = atlasElement("div");
    item.append(atlasElement("dt", label), atlasElement("dd", value));
    list.append(item);
  }
  return list;
}

function sourceLabItems(items, ordered = false) {
  const list = atlasElement(ordered ? "ol" : "ul");
  for (const item of items) list.append(atlasElement("li", item));
  return list;
}

function sourceLabReadout(className) {
  const output = atlasElement("p", undefined, className);
  output.setAttribute("role", "status");
  return output;
}

function sourceLabTabs(items, handle, className = "source-lab-controls") {
  const group = atlasElement("div", undefined, className);
  const tabs = new Map();
  items.forEach(([key, label]) => {
    const control = atlasButton(label, () => handle(key));
    group.append(control);
    tabs.set(key, control);
  });
  return { group, select(key) {
    for (const [id, control] of tabs) control.setAttribute("aria-pressed", String(id === key));
  } };
}

function sourceLabSelect(label, choices, onChange) {
  const field = atlasElement("label", label + " ");
  const select = atlasElement("select");
  for (const [value, text] of choices) {
    const option = atlasElement("option", text);
    option.value = value;
    select.append(option);
  }
  select.addEventListener("change", () => onChange(select.value));
  field.append(select);
  return { field, select };
}

function sourceLabListTensor(figure, inspect) {
  const panel = atlasElement("div", undefined, "source-lab-comparison");
  function render(mode) {
    tabs.select(mode);
    panel.replaceChildren();
    if (mode === "list") {
      const rows = atlasElement("div", undefined, "source-lab-object-branches");
      for (const [index, values] of [[1, 2, 3], [4, 5, 6]].entries()) {
        rows.append(sourceLabTerms([["行 List [" + index + "]", values.map((value) => "→ " + value).join("　")]]));
      }
      panel.append(
        atlasElement("p", "外层 List · 两个行对象引用 ↓", "source-lab-flowline"),
        rows,
        atlasElement("p", "数字表示整数对象，箭头表示 List 保存的引用。"),
      );
    } else {
      panel.append(
        atlasElement("p", "Tensor Metadata → Storage → [1, 2, 3, 4, 5, 6]", "source-lab-flowline"),
        sourceLabTerms([["Shape", "(2, 3)"], ["Stride", "(3, 1)"], ["Dtype / Device", "FP32 / CPU"], ["示例数据缓冲区", "6 × 4 = 24 B"]]),
      );
    }
    inspect("tensor-design");
  }
  const tabs = sourceLabTabs([["list", "Python List"], ["tensor", "连续 Tensor"]], render);
  figure.append(tabs.group, panel);
  render("list");
}

function sourceLabTensorMemory(figure, inspect) {
  const metrics = atlasElement("div");
  const matrix = atlasElement("div", undefined, "source-lab-matrix");
  matrix.setAttribute("role", "group");
  matrix.setAttribute("aria-label", "逻辑矩阵元素，使用零起始索引");
  const cells = atlasElement("div", undefined, "source-lab-buffer");
  const storage = tensorStorage.map((value, index) => {
    const cell = atlasElement("span");
    cell.append(atlasElement("small", String(index)), atlasElement("strong", String(value)));
    cells.append(cell);
    return cell;
  });
  const formula = sourceLabReadout("source-lab-formula");
  const events = atlasElement("ol", undefined, "source-lab-mini-timeline");
  const timeline = atlasElement("details", undefined, "study-sources");
  timeline.append(atlasElement("summary", "View 变换时间轴"), events);
  let viewId = "original";
  let row = 0;
  let column = 0;
  function selectCell(i, j) {
    row = i;
    column = j;
    const { stride, offset, source } = tensorViews[viewId];
    const { index, value, byteOffset } = getTensorCell(viewId, row, column);
    storage.forEach((cell, slot) => { cell.dataset.highlight = String(slot === index); });
    Array.from(matrix.children).forEach((control) => {
      control.setAttribute("aria-pressed", String(control.dataset.row === String(row) && control.dataset.column === String(column)));
    });
    formula.textContent = "[" + row + ", " + column + "] → " + offset + " + " + row + " × " + stride[0] +
      " + " + column + " × " + stride[1] + " = " + index + " · 值 " + value + " · 基址 + " + byteOffset + " B";
    inspect(source);
  }
  function showView(key) {
    viewId = key;
    tabs.select(key);
    const { label, shape, stride, offset } = tensorViews[key];
    metrics.replaceChildren(sourceLabTerms([["Shape", "(" + shape.join(", ") + ")"],
      ["Stride", "(" + stride.join(", ") + ")"], ["Storage Offset", String(offset)]]));
    matrix.style.setProperty("--matrix-columns", shape[1]);
    matrix.replaceChildren();
    for (let i = 0; i < shape[0]; i++) {
      for (let j = 0; j < shape[1]; j++) {
        const value = getTensorCell(key, i, j).value;
        const cell = atlasButton(String(value), () => selectCell(i, j));
        cell.setAttribute("aria-label", "[" + i + ", " + j + "] 值 " + value);
        cell.dataset.row = i;
        cell.dataset.column = j;
        matrix.append(cell);
      }
    }
    events.append(atlasElement("li", label + " · Shape (" + shape.join(", ") + ") · Offset " + offset));
    if (events.children.length > 8) events.firstChild.remove();
    selectCell(Math.min(row, shape[0] - 1), Math.min(column, shape[1] - 1));
  }
  const tabs = sourceLabTabs(Object.entries(tensorViews).map(([key, view]) => [key, view.label]), showView);
  figure.append(tabs.group, metrics, atlasElement("p", "逻辑矩阵 · 选中一个元素", "source-lab-kicker"), matrix,
    atlasElement("p", "同一份 Storage · 上行为元素偏移", "source-lab-kicker"), cells, formula, timeline);
  showView("original");
}

function sourceLabTensorObjects(figure, inspect) {
  const graph = atlasElement("div", undefined, "source-lab-object-graph");
  const controls = [];
  function component(label, ref) {
    const control = atlasButton(label, () => {
      for (const entry of controls) entry.setAttribute("aria-pressed", String(entry === control));
      inspect(ref);
    });
    control.dataset.source = ref;
    controls.push(control);
    return control;
  }
  function branch(suffix) {
    const lane = atlasElement("div", undefined, "source-lab-object-lane");
    lane.append(component("Tensor " + suffix, "tensor-handle"),
      component("TensorImpl " + suffix, "tensor-fields"), component("Storage " + suffix, "storage-handle"));
    return lane;
  }
  const branches = atlasElement("div", undefined, "source-lab-object-branches");
  branches.append(branch("A"), branch("B"));
  const shared = atlasElement("div", undefined, "source-lab-object-lane");
  shared.append(component("StorageImpl · 共享", "storage-impl"), component("DataPtr", "data-ptr"), atlasElement("span", "原始字节缓冲区"));
  graph.append(branches, atlasElement("span", "两条所有权路径汇合 ↓", "source-lab-object-join"), shared);
  const wrapper = atlasElement("div", undefined, "source-lab-object-lane source-lab-language-chain");
  wrapper.append(component("Python 类型 · torch.Tensor", "python-tensor"),
    atlasElement("span", "继承 ↓"), component("扩展基类 · torch._C.TensorBase", "extension-type"),
    atlasElement("span", "同一个 Python 实例的扩展对象布局 ↓"),
    component("THPVariable", "thp-variable"), atlasElement("span", "内嵌成员 · at::Tensor cdata ↓"),
    component("C++ Tensor / TensorBase", "tensor-handle"), atlasElement("span", "intrusive_ptr 持有 TensorImpl ↓"));
  wrapper.hidden = true;
  const tabs = sourceLabTabs([["cpp", "C++ Runtime"], ["python", "Python Runtime"]], (mode) => {
    wrapper.hidden = mode === "cpp";
    tabs.select(mode);
    inspect(mode === "cpp" ? "tensor-handle" : "python-tensor");
  });
  tabs.select("cpp");
  figure.append(tabs.group, wrapper, graph);
}

function sourceLabReferences(figure, inspect) {
  const controls = atlasElement("div", undefined, "source-lab-controls");
  const readout = sourceLabReadout("source-lab-formula");
  const events = atlasElement("ol", undefined, "source-lab-mini-timeline");
  const nodes = atlasElement("div", undefined, "source-lab-reference-graph");
  const handles = ["a", "b", "c"].map((label) => atlasElement("span", "TensorImpl " + label));
  nodes.append(...handles);
  const storage = atlasElement("p", "StorageImpl · 共享", "source-lab-flowline");
  let present = [true, true, true];
  const buttons = ["a", "b", "c"].map((label, index) => atlasButton("删除 " + label, () => {
    present[index] = false;
    show("删除 " + label, tensorOwnership(present).released ? "storage-release" : "tensor-release");
    (buttons.find((control) => !control.disabled) ?? reset).focus();
  }));
  const reset = atlasButton("重置", () => {
    present = [true, true, true];
    events.replaceChildren();
    show("重置", "view-base");
  });
  function show(event, key) {
    const { strong, released } = tensorOwnership(present);
    buttons.forEach((control, index) => {
      control.disabled = !present[index];
      control.textContent = (present[index] ? "删除 " : "已删 ") + ["a", "b", "c"][index];
      handles[index].dataset.released = String(!present[index]);
      handles[index].textContent = "TensorImpl " + ["a", "b", "c"][index] + (present[index] ? " ↓" : " 已释放");
    });
    storage.textContent = "StorageImpl · " + (released ? "已释放" : "共享");
    const count = "StorageImpl 强引用 " + strong;
    readout.textContent = count + " · " + (released ? "DataPtr 资源已交还分配器" : "共享缓冲区仍可访问");
    events.append(atlasElement("li", event + " → " + count));
    inspect(key);
  }
  controls.append(...buttons, reset);
  figure.append(atlasElement("p", "教学假设 · a、b、c 各持有一个 TensorImpl，忽略 Autograd base 与其他引用。"),
    controls, nodes, storage, readout, events);
  show("初始化三个 TensorImpl", "view-base");
}

function sourceLabSmartPointer(figure, inspect) {
  const layouts = atlasElement("div", undefined, "source-lab-object-branches");
  layouts.append(
    sourceLabTerms([["shared_ptr", "句柄 → 对象 + 控制块"], ["计数位置", "外置控制块"]]),
    sourceLabTerms([["intrusive_ptr", "句柄 → 目标对象"], ["计数位置", "目标对象内 combined_refcount_"]]),
  );
  const output = sourceLabReadout("source-lab-formula");
  let strong = 1;
  let weak = 1;
  const releaseStrong = atlasButton("释放强引用", () => {
    strong = 0;
    render("strong-drop");
  });
  const releaseWeak = atlasButton("释放外部弱引用", () => {
    weak = 0;
    render("weak-drop");
  });
  const controls = atlasElement("div", undefined, "source-lab-controls");
  controls.append(releaseStrong, releaseWeak, atlasButton("重置", () => {
    strong = 1;
    weak = 1;
    render("refcounts");
  }));
  function render(key) {
    const stage = smartPointerStage(strong, weak);
    releaseStrong.disabled = strong === 0;
    releaseWeak.disabled = weak === 0;
    output.textContent = "强 " + strong + " · 外部弱 " + weak + " · 内部弱计数 " + stage.weakCounter +
      " · 资源" + (stage.resources ? "保留" : "已释放") + " · 目标对象" + (stage.object ? "保留" : "已销毁");
    inspect(key);
  }
  figure.append(layouts, controls, output,
    atlasElement("p", "先释放强引用，观察资源离开但对象保留。重置后先释放弱引用，比较最后一个强引用离开时的状态。"));
  render("refcounts");
}

function sourceLabUnits(bytes, divisor) {
  const scaled = (bytes * 1000n + divisor / 2n) / divisor;
  const fraction = (scaled % 1000n).toString().padStart(3, "0").replace(/0+$/u, "");
  if (bytes > 0n && scaled === 0n) return "< 0.001";
  return (scaled / 1000n).toLocaleString("zh-CN") + (fraction ? "." + fraction : "");
}

function sourceLabCalculator(figure, inspect) {
  const form = atlasElement("div", undefined, "source-lab-controls");
  const dimensions = atlasElement("div", undefined, "source-lab-dimensions");
  const dtypeLabel = atlasElement("label", "数据类型 ");
  const dtype = atlasElement("select");
  for (const [name, bits] of Object.entries(tensorDtypes).sort((a, b) => b[1] - a[1])) {
    const option = atlasElement("option", name === "INT4" ? "INT4（理想紧凑）" : name);
    option.value = name;
    dtype.append(option);
  }
  dtype.value = "FP32";
  dtypeLabel.append(dtype);
  const output = sourceLabReadout("source-lab-formula");
  const add = atlasButton("增加维度", () => {
    appendDimension("1");
    update();
    dimensions.lastChild.querySelector("input").focus();
  });
  function appendDimension(value) {
    const row = atlasElement("div");
    const label = atlasElement("label");
    const labelText = atlasElement("span");
    const input = atlasElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "1000000000";
    input.step = "1";
    input.required = true;
    input.value = value;
    input.addEventListener("input", update);
    label.append(labelText, input);
    const remove = atlasButton("删除", () => {
      row.remove();
      update();
      add.focus();
    });
    row.append(label, remove);
    dimensions.append(row);
  }
  function update() {
    for (const [index, row] of Array.from(dimensions.children).entries()) {
      row.querySelector("span").textContent = "维度 " + (index + 1);
      const remove = row.querySelector("button");
      remove.disabled = dimensions.children.length === 1;
      remove.setAttribute("aria-label", "删除维度 " + (index + 1));
    }
    add.disabled = dimensions.children.length >= 8;
    const inputs = Array.from(dimensions.querySelectorAll("input"));
    const result = inputs.every((input) => input.validity.valid)
      ? tensorMemorySize(inputs.map((input) => input.valueAsNumber), dtype.value) : null;
    if (!result) {
      output.textContent = "每一维请输入 0 到 10 亿之间的整数。";
      return;
    }
    const { bytes, elements } = result;
    const quantity = [[1024n, "KiB"], [1024n ** 2n, "MiB"], [1024n ** 3n, "GiB"], [1000000000n, "GB"]]
      .map(([divisor, unit]) => sourceLabUnits(bytes, divisor) + " " + unit);
    output.textContent = elements.toLocaleString("zh-CN") + " 元素 × " + tensorDtypes[dtype.value] +
      " bit ÷ 8 向上取整 = " + bytes.toLocaleString("zh-CN") + " B · " + quantity.join(" / ");
    inspect("storage-impl");
  }
  dtype.addEventListener("change", update);
  ["1024", "1024", "1024"].forEach(appendDimension);
  form.append(dtypeLabel, add);
  const weights = atlasElement("details", undefined, "study-sources");
  weights.append(atlasElement("summary", "对照 7B 模型的理论权重占用"),
    sourceLabTerms(Object.keys(preparationPrecisions).map((name) => [name, estimatePreparationWeight(7, name) / 1e9 + " GB"])));
  figure.append(form, dimensions, output, weights);
  update();
}

function sourceLabAllocator(figure, inspect) {
  const summary = atlasElement("div");
  const memory = atlasElement("div", undefined, "source-lab-segments");
  const timeline = atlasElement("ol", undefined, "source-lab-timeline");
  const output = sourceLabReadout("source-lab-formula");
  const form = atlasElement("form", undefined, "source-lab-controls");
  const sizeLabel = atlasElement("label", "申请大小（MiB） ");
  const size = atlasElement("input");
  size.type = "number";
  size.min = "1";
  size.max = String(allocatorBudgetMiB);
  size.step = "1";
  size.value = "3072";
  size.required = true;
  sizeLabel.append(size);
  const submit = atlasElement("button", "Allocate · 申请");
  submit.type = "submit";
  const controls = atlasElement("div", undefined, "source-lab-controls");
  const streamControls = atlasElement("div", undefined, "source-lab-controls");
  const streamLabel = atlasElement("label", "当前 Stream ");
  const stream = atlasElement("select");
  streamLabel.append(stream);
  const selectionDetail = atlasElement("div", undefined, "source-lab-block-detail");
  const events = atlasElement("div");
  const presetLabel = atlasElement("label", "初始缓存 ");
  const preset = atlasElement("select");
  for (const label of ["三段 · 2 / 4 / 8 GiB", "单段 · 4 GiB"]) preset.append(atlasElement("option", label));
  presetLabel.append(preset);
  let history = [initialAllocatorFrame()];
  let cursor = 0;
  let selectedBlock;
  function showFrame(index, focus = false) {
    cursor = index;
    selectedBlock = history[cursor].selected[0] ?? selectedBlock;
    render();
    const selected = timeline.querySelector('[aria-current="step"]');
    const item = selected.getBoundingClientRect();
    const list = timeline.getBoundingClientRect();
    if (item.top < list.top) timeline.scrollTop -= list.top - item.top;
    if (item.bottom > list.bottom) timeline.scrollTop += item.bottom - list.bottom;
    if (focus) selected.focus({ preventScroll: true });
  }
  function perform(action) {
    history = appendAllocatorAction(history, cursor, action);
    showFrame(history.length - 1);
  }
  function reset() {
    history = [initialAllocatorFrame(preset.selectedIndex === 1)];
    selectedBlock = undefined;
    showFrame(0);
  }
  const back = atlasButton("上一步", () => showFrame(cursor - 1));
  const forward = atlasButton("下一步", () => showFrame(cursor + 1));
  controls.append(presetLabel, atlasButton("归还空闲缓存", () => perform({ type: "clear" })),
    atlasButton("重置", reset), back, forward);
  streamControls.append(streamLabel, atlasButton("创建 Stream", () => perform({ type: "add-stream" })),
    atlasButton("推进当前 Stream", () => perform({ type: "advance", stream: stream.value })),
    atlasButton("Poll Events", () => perform({ type: "poll" })));
  stream.addEventListener("change", renderSelection);
  preset.addEventListener("change", reset);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    perform({ type: "allocate", size: size.valueAsNumber, stream: stream.value });
  });
  form.append(sizeLabel, submit);
  const unit = (value) => value % 1024 ? value + " MiB" : value / 1024 + " GiB";
  const stateLabels = { active_allocated: "Active Allocated", active_awaiting_free: "Active Awaiting Free", inactive: "Inactive" };
  function renderSelection() {
    const state = history[cursor].state;
    let block;
    let segmentId;
    for (const segment of state.segments) {
      block = segment.blocks.find((entry) => blockKey(segment.id, entry.offset) === selectedBlock);
      if (block) {
        segmentId = segment.id;
        break;
      }
    }
    selectionDetail.replaceChildren();
    if (!block) {
      selectionDetail.append(atlasElement("p", "选择一个 Block 查看所属 Stream 和状态。"));
      return;
    }
    const pending = state.events.filter((event) => event.block === selectedBlock);
    const information = sourceLabTerms([["Block", selectedBlock + " · " + unit(block.size)], ["Block State", stateLabels[allocatorBlockState(block)]],
      ["Allocation Stream", block.stream], ["Recorded Streams", block.recorded.join(", ") || "—"],
      ["allocated", String(block.allocated)], ["event_count", String(block.eventCount)],
      ["Pending Events", pending.map((event) => event.id + "@" + event.stream).join(", ") || "—"]]);
    selectionDetail.append(information);
    if (block.allocated) {
      const actions = atlasElement("div", undefined, "source-lab-controls");
      const act = (type) => {
        perform({ type, segmentId, offset: block.offset, stream: stream.value });
        stream.focus({ preventScroll: true });
      };
      actions.append(atlasButton("Record Stream · " + stream.value, () => act("record")),
        atlasButton("Free Block · 释放", () => act("free")));
      selectionDetail.append(actions);
    }
  }
  function render() {
    const frame = history[cursor];
    const { allocated, reserved, free, largest, active, inactive, split, awaiting } = allocatorStats(frame.state);
    const previousStream = stream.value;
    stream.replaceChildren();
    for (const [id, completed] of Object.entries(frame.state.streams)) {
      const option = atlasElement("option", id + " · 进度 " + completed);
      option.value = id;
      stream.append(option);
    }
    if (Object.hasOwn(frame.state.streams, previousStream)) stream.value = previousStream;
    summary.replaceChildren(sourceLabTerms([
      ["Allocated", unit(allocated)], ["Reserved", unit(reserved)], ["Free in Pool", unit(free)],
      ["Largest Free Block", unit(largest)], ["Active Blocks", String(active)],
      ["Inactive Blocks", String(inactive)], ["Inactive Split", unit(split)], ["Awaiting Free", unit(awaiting)],
    ], "source-lab-stat-grid"));
    memory.replaceChildren();
    for (const { id, size: capacity, blocks } of frame.state.segments) {
      const row = atlasElement("div", undefined, "source-lab-segment");
      const track = atlasElement("div", undefined, "source-lab-blocks");
      for (const block of blocks) {
        const key = blockKey(id, block.offset);
        const status = allocatorBlockState(block);
        const label = id + " · +" + block.offset + " MiB · " + unit(block.size) + " · " + stateLabels[status];
        const control = atlasButton(unit(block.size) + " · " + block.stream, () => {
          selectedBlock = key;
          memory.querySelectorAll("[aria-pressed]").forEach((entry) => entry.setAttribute("aria-pressed", String(entry === control)));
          renderSelection();
          inspect(block.eventCount ? "insert-events" : "block");
        });
        control.setAttribute("aria-label", label);
        control.dataset.allocated = block.allocated;
        control.dataset.blockState = status;
        control.dataset.highlight = frame.selected.includes(key);
        control.setAttribute("aria-pressed", String(key === selectedBlock));
        control.style.setProperty("--block-size", block.size);
        track.append(control);
      }
      row.append(atlasElement("span", "Segment " + id + " · " + unit(capacity)), track);
      memory.append(row);
    }
    if (!frame.state.segments.length) memory.append(atlasElement("p", "缓存池为空。下一笔申请将新增 Segment。"));
    renderSelection();
    events.replaceChildren();
    if (frame.state.events.length) {
      events.append(atlasElement("h4", "待处理 Event"),
        sourceLabItems(frame.state.events.map((event) => event.id + " · " + event.stream + " · Block " + event.block + " · " +
          (event.readyAt <= frame.state.streams[event.stream] ? "已完成，等待 Poll" : "GPU 尚未完成"))));
    }
    timeline.replaceChildren();
    for (const [index, entry] of history.entries()) {
      const item = atlasElement("li");
      const button = atlasButton(undefined, () => showFrame(index, true));
      button.append(atlasElement("strong", sourceLabNumber(index) + " " + entry.type), atlasElement("span", entry.detail));
      if (index === cursor) button.setAttribute("aria-current", "step");
      item.append(button);
      timeline.append(item);
    }
    output.textContent = frame.type + " · " + frame.detail;
    back.disabled = cursor === 0;
    forward.disabled = cursor === history.length - 1;
    inspect(frame.ref);
  }
  const eventHeading = atlasElement("h4", "分配操作时间轴");
  timeline.setAttribute("aria-label", "分配操作时间轴");
  figure.append(atlasElement("p", "3072 MiB = 3 GiB。选中已分配的块后可释放，或切换当前 Stream 并登记一次额外使用。"),
    form, streamControls, controls, summary, memory, selectionDetail, events, output, eventHeading, timeline);
  render();
}

const sourceLabRenderDemos = {
  "list-tensor": [sourceLabListTensor, "List vs Tensor"],
  "tensor-memory": [sourceLabTensorMemory, "Tensor Memory Explorer"],
  "tensor-objects": [sourceLabTensorObjects, "Tensor Object Inspector"],
  references: [sourceLabReferences, "Reference Count Simulator"],
  "smart-pointer": [sourceLabSmartPointer, "Smart Pointer Architecture"],
  calculator: [sourceLabCalculator, "Tensor Memory Calculator"],
  allocator: [sourceLabAllocator, "CUDA Allocator Playground"],
  "cpu-gpu": [sourceLabCpuGpu, "CPU / GPU Execution Timeline"],
  "multi-stream": [sourceLabMultiStream, "Multi-stream Timeline"],
  "event-queue": [sourceLabEventQueue, "Event Queue Explorer"],
  "size-call": [sourceLabSizeCall, "Python / C++ Call Explorer"],
  schema: [sourceLabSchema, "Operator Schema Inspector"],
  variants: [sourceLabVariants, "Operator Variants Explorer"],
  codegen: [sourceLabCodegen, "Operator Codegen Pipeline"],
  "build-runtime": [sourceLabBuildRuntime, "构建期 / 运行期"],
};

function buildSourceLab(reader, lab, project, chapter) {
  const pageHash = sourceLabPath + (chapter ? "/" + chapter.id : "");
  const index = lab.chapters.indexOf(chapter);
  const header = atlasElement("header", undefined, "study-header");
  const title = atlasElement("h1", chapter?.title ?? "PyTorch Source Lab");
  title.id = "study-title";
  title.tabIndex = -1;
  const breadcrumb = atlasElement("nav", undefined, "study-breadcrumb");
  breadcrumb.setAttribute("aria-label", "当前位置");
  breadcrumb.append(sourceLabLink("项目目录", "#catalog"), " / ",
    sourceLabLink("PyTorch", "#study/pytorch"), " / ", sourceLabLink("Source Lab", sourceLabPath));
  if (chapter) breadcrumb.append(" / " + sourceLabNumber(index) + " " + sourceLabStatus[chapter.status]);
  header.append(breadcrumb, title, atlasElement("p", chapter?.question ?? lab.recommendation.description, "study-question"));
  if (chapter?.prerequisites) header.append(atlasElement("p", chapter.prerequisites, "study-answer"));

  const article = atlasElement("article", undefined, "study-article");
  const rail = atlasElement("aside", undefined, "study-rail source-lab-rail");
  if (chapter) {
    const nav = atlasElement("nav");
    nav.setAttribute("aria-label", "学习路线");
    const published = { chapters: lab.chapters.filter(({ status }) => status !== "planned") };
    nav.append(atlasElement("h2", "学习路线"), sourceLabRouteList(published, chapter, false),
      sourceLabLink("查看全部 " + lab.chapters.length + " 章", sourceLabPath, "source-lab-all-chapters"));
    rail.append(nav);
  } else {
    rail.append(atlasElement("h2", "PyTorch 原有细研"));
  }
  const directoryLinks = atlasElement("div", undefined, "source-lab-reading-links");
  directoryLinks.append(sourceLabLink("PyTorch 源码目录树", "#study/pytorch/architecture"),
    sourceLabLink("nn.Linear 全局执行案例", "#study/pytorch/start"));
  rail.append(directoryLinks);

  const inspector = atlasElement("aside", undefined, "source-lab-inspector");
  inspector.setAttribute("aria-label", "源码 Inspector");
  const inspectorHeading = atlasElement("h2", "源码 Inspector");
  const card = atlasElement("div");
  card.setAttribute("aria-live", "polite");
  inspector.append(inspectorHeading, card);
  function renderEvidence(target, key) {
    const ref = lab.refs[key];
    const href = project.repo + "/blob/" + lab.revision + "/" + ref.path + "#L" + ref.start + "-L" + ref.end;
    const link = sourceLabLink("在 GitHub 查看 ↗", href);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    target.replaceChildren(atlasElement("h3", ref.label), atlasElement("p", ref.detail),
      atlasElement("p", ref.path + ":" + ref.start + "–" + ref.end, "source-lab-location"), link);
    if (ref.code) target.append(atlasElement("p", "固定提交源码摘录 · 部分上下文省略", "source-lab-kicker"), sourceLabCode(ref.code));
  }
  function evidenceSection(title, id, firstRef) {
    const block = atlasElement("section", undefined, "study-section source-lab-lesson");
    const heading = atlasElement("h2", title);
    heading.id = pageHash.slice(1) + "/" + id;
    heading.tabIndex = -1;
    const inline = atlasElement("aside", undefined, "source-lab-inline");
    inline.setAttribute("aria-label", "本节源码 Inspector");
    let lastRef = firstRef;
    function inspect(key) {
      lastRef = key;
      for (const selected of article.querySelectorAll("[data-evidence-active]")) selected.removeAttribute("data-evidence-active");
      block.dataset.evidenceActive = "";
      for (const control of block.querySelectorAll("[data-source]")) {
        control.setAttribute("aria-pressed", String(control.dataset.source === key));
      }
      renderEvidence(card, key);
      renderEvidence(inline, key);
    }
    heading.addEventListener("focus", () => inspect(lastRef));
    block.append(heading);
    return { block, inline, inspect };
  }
  function addSources(block, ids, inspect) {
    const list = atlasElement("div", undefined, "source-lab-controls source-lab-source-select");
    for (const key of ids) {
      const button = atlasButton(lab.refs[key].label, () => inspect(key));
      button.dataset.source = key;
      button.setAttribute("aria-pressed", "false");
      list.append(button);
    }
    block.append(list);
  }

  if (!chapter) {
    const completed = lab.chapters.filter(({ status }) => status === "ready").length;
    const heading = atlasElement("h2", "学习路线 · " + completed + " 章已完成");
    heading.id = pageHash.slice(1) + "/route";
    heading.tabIndex = -1;
    article.append(heading, sourceLabRouteList(lab, null),
      atlasElement("p", "从已完成章节进入阅读与实验。待深入章节提供预习问题和已定位的源码。"));
  } else if (chapter.status === "preview") {
    const { block, inline, inspect } = evidenceSection("下一轮共读的问题", "questions", chapter.refs[0]);
    block.append(sourceLabItems(chapter.questions));
    addSources(block, chapter.refs, inspect);
    block.append(inline);
    article.append(block);
    inspect(chapter.refs[0]);
  } else {
    const toc = atlasElement("nav", undefined, "study-toc");
    toc.setAttribute("aria-label", "本章内容");
    const items = atlasElement("ol");
    for (const lesson of [...chapter.sections, { id: "experiment", title: "最小可复现实验" }]) {
      const item = atlasElement("li");
      item.append(sourceLabLink(lesson.title, pageHash + "/" + lesson.id));
      items.append(item);
    }
    toc.append(atlasElement("h2", "本章内容"), items);
    rail.append(toc);
    let firstInspect;
    for (const lesson of chapter.sections) {
      const { block, inline, inspect } = evidenceSection(lesson.title, lesson.id, lesson.refs[0]);
      block.append(atlasElement("p", lesson.question, "study-feature"),
        atlasElement("p", lesson.reasoning), atlasElement("p", lesson.implementation));
      if (lesson.demo) {
        const [render, caption] = sourceLabRenderDemos[lesson.demo];
        const figure = atlasElement("figure", undefined, "lesson-figure source-lab-demo");
        figure.append(atlasElement("figcaption", caption));
        block.append(figure);
        render(figure, inspect, lab.refs);
      }
      block.append(atlasElement("p", lesson.tradeoff, "study-example"));
      addSources(block, lesson.refs, inspect);
      if (lesson.links) {
        const links = atlasElement("div", undefined, "source-lab-actions");
        for (const [label, path] of lesson.links) links.append(sourceLabLink(label + " →", sourceLabPath + "/" + path));
        block.append(links);
      }
      block.append(inline);
      article.append(block);
      firstInspect ??= () => inspect(lesson.refs[0]);
    }
    firstInspect();
    const experiment = atlasElement("section", undefined, "study-lab");
    const heading = atlasElement("h2", "最小可复现实验");
    heading.id = pageHash.slice(1) + "/experiment";
    heading.tabIndex = -1;
    experiment.append(heading, atlasElement("p", chapter.experiment.intro), sourceLabCode(chapter.experiment.code),
      atlasElement("p", chapter.experiment.observe));
    article.append(experiment);
  }

  const footer = atlasElement("footer", undefined, "source-lab-chapter-footer");
  if (chapter?.nextQuestion) footer.append(atlasElement("p", chapter.nextQuestion));
  const pageLinks = atlasElement("div", undefined, "source-lab-actions");
  if (index > 0) pageLinks.append(sourceLabLink("← " + lab.chapters[index - 1].title, sourceLabPath + "/" + lab.chapters[index - 1].id));
  const next = lab.chapters[index + 1];
  if (next && next.status !== "planned") pageLinks.append(sourceLabLink(next.title + " →", sourceLabPath + "/" + next.id));
  pageLinks.append(sourceLabLink("固定源码版本 " + lab.revision.slice(0, 7), project.repo + "/commit/" + lab.revision));
  footer.append(pageLinks);
  article.append(footer);
  const layout = atlasElement("div", undefined, "source-lab-layout");
  layout.append(rail, article);
  if (chapter) layout.append(inspector);
  reader.replaceChildren(header, layout);
}
