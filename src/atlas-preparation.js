function preparationLabel(text, control) {
  const label = atlasElement("label", undefined, "prep-field");
  label.append(atlasElement("span", text), control);
  return label;
}

function preparationOptions(choices, value) {
  const select = atlasElement("select");
  for (const choice of choices) {
    const option = atlasElement("option", String(choice));
    option.value = choice;
    select.append(option);
  }
  select.value = value;
  return select;
}

function preparationChoice(text, current, action, className) {
  const button = atlasButton(text, action, className);
  button.setAttribute("aria-pressed", String(current));
  return button;
}

function preparationLink(label, url) {
  const link = atlasElement("a", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function preparationTable(label, columns, rows) {
  const scroller = atlasElement("div", undefined, "prep-table-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", label);
  const table = atlasElement("table");
  const head = table.createTHead().insertRow();
  for (const title of columns) {
    const cell = atlasElement("th", title);
    cell.scope = "col";
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      cell.append(value);
    }
  }
  scroller.append(table);
  return scroller;
}

function renderPreparationTransformer(container, state, openTopic) {
  const tools = atlasElement("div", undefined, "prep-controls");
  const diagram = atlasElement("div", undefined, "prep-transformer");
  const detail = atlasElement("div", undefined, "prep-detail");

  function componentButton(id) {
    return preparationChoice(preparationComponents[id][0], id === state.component, (event) => {
      state.component = id;
      for (const button of diagram.querySelectorAll("[data-component]")) {
        button.setAttribute("aria-pressed", String(button.dataset.component === id));
      }
      renderDetail();
      event.currentTarget.focus();
    });
  }

  function flow(ids) {
    const list = atlasElement("ol", undefined, "prep-flow");
    for (const id of ids) {
      const item = atlasElement("li");
      const button = componentButton(id);
      button.dataset.component = id;
      item.append(button);
      list.append(item);
    }
    return list;
  }

  function renderDetail() {
    const [label, note, shape, config] = preparationComponents[state.component];
    const tensors = preparationTensorSamples.filter(({ componentId, sharedBy }) =>
      componentId === state.component || sharedBy.includes(state.component));
    detail.replaceChildren(atlasElement("h5", label), atlasElement("p", note),
      atlasKeyValues([["输入 → 输出", shape], ["配置参数", config]]));
    const sourceId = { attention: "attention", ffn: "dense", moe: "expert" }[state.component] ?? "llama";
    const implementation = atlasElement("div", undefined, "prep-links");
    implementation.append(preparationLink(...preparationSources[sourceId]));
    detail.append(implementation);
    if (state.component === "attention") {
      const next = atlasElement("details", undefined, "prep-disclosure");
      next.append(atlasElement("summary", "Attention 机制入口"),
        atlasElement("p", "可沿源码阅读 Q/K/V 投影、RoPE、因果掩码和注意力输出。交互计算属于后续机制专题。"));
      detail.append(next);
    }
    for (const tensor of tensors) {
      detail.append(atlasButton("查看 " + tensor.name, () => {
        state.file = "weights";
        state.tensor = tensor.name;
        openTopic("model-artifacts");
      }, "prep-tensor-link"));
    }
  }

  function renderDiagram() {
    const disclosure = atlasElement("details", undefined, "prep-block");
    disclosure.open = state.blockOpen;
    disclosure.append(atlasElement("summary", "展开单个 Transformer Block"));
    disclosure.addEventListener("toggle", () => { state.blockOpen = disclosure.open; });
    const inner = atlasElement("div", undefined, "prep-block-inner");
    for (const [output, child] of [["x + Attention(norm(x))", "attention"], ["y + FFN(norm(y))", state.variant === "Dense" ? "ffn" : "moe"]]) {
      const row = atlasElement("div", undefined, "prep-residual");
      row.append(flow(["preNorm", child, "residual"]), atlasElement("code", output.replace("FFN", child === "moe" ? "MoE" : "FFN")));
      if (child === "moe") {
        const route = atlasElement("ol", undefined, "prep-flow prep-experts");
        for (const label of ["Router", "Top-k 专家并行", "加权汇合"]) route.append(atlasElement("li", label));
        row.append(route, atlasElement("p", "结构对照 · SmolLM2 示例使用 Dense FFN。"));
      }
      inner.append(row);
    }
    disclosure.append(inner);
    const down = atlasElement("span", "↓", "prep-flow-down");
    down.setAttribute("aria-hidden", "true");
    diagram.replaceChildren(flow(["ids", "embedding", "block"]), disclosure, down, flow(["finalNorm", "head", "logits"]));
    renderDetail();
  }

  const variant = preparationOptions(["Dense", "MoE"], state.variant);
  variant.addEventListener("change", () => {
    state.variant = variant.value;
    state.blockOpen = true;
    if (["ffn", "moe"].includes(state.component)) state.component = state.variant === "Dense" ? "ffn" : "moe";
    renderDiagram();
  });
  tools.append(preparationLabel("前馈结构", variant));
  container.append(atlasElement("h4", "Pre-Norm Decoder-only Transformer"),
    atlasElement("p", preparationCheckpoint + " · B = 批量，T = 序列长度。不同模型可改变归一化、注意力或前馈层实现。"),
    tools, diagram, detail);
  renderDiagram();
}

function renderPreparationFiles(container, state, openTopic) {
  const layout = atlasElement("div", undefined, "prep-files");
  const tree = atlasElement("nav", undefined, "prep-file-tree");
  tree.setAttribute("aria-label", "模型文件浏览器");
  const detail = atlasElement("div", undefined, "prep-detail");
  const buttons = new Map();

  function openFile(id, focus = false) {
    state.file = id;
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(id === key));
    renderDetail();
    if (focus) buttons.get(id).focus();
  }

  function renderDetail() {
    const file = preparationFiles.find(({ id }) => id === state.file);
    const related = atlasElement("div", undefined, "prep-links");
    for (const id of file.related) {
      const target = preparationFiles.find((item) => item.id === id);
      related.append(atlasButton(target.name, () => openFile(id, true)));
    }
    detail.replaceChildren(atlasElement("h5", file.name), atlasElement("p", file.purpose),
      atlasKeyValues([["格式", file.type], ["工程阶段", file.stage], ["来源", file.folder]]),
      atlasElement("pre", file.sample), related);
    if (file.tensors) {
      detail.append(atlasElement("h5", "张量 → 模型组件"),
        atlasElement("p", "用参考模型配置与 Llama 命名推导的 BF16 首层切片。存储为十进制字节估算。LM Head 共享 Embedding，示例中只计一次。"),
        preparationTable("张量示例", ["Tensor Name", "Shape", "Dtype", "参数数", "估算字节", "结构位置"], preparationTensorSamples.map((tensor) => {
          const name = atlasElement("code", tensor.name);
          if (tensor.name === state.tensor) name.setAttribute("data-mapped", "");
          const links = atlasElement("div", undefined, "prep-links");
          for (const id of [tensor.componentId, ...tensor.sharedBy]) {
            links.append(atlasButton(preparationComponents[id][0], () => {
              state.component = id;
              if (id === "ffn") state.variant = "Dense";
              state.blockOpen = true;
              openTopic("model-architecture");
            }));
          }
          return [name, tensor.shape.join(" × "), tensor.dtype, tensor.parameters.toLocaleString("en-US"),
            tensor.bytes.toLocaleString("en-US"), links];
        })));
    }
  }

  for (const folder of ["参考检查点", "可选打包形式"]) {
    const group = atlasElement("details");
    group.open = true;
    group.append(atlasElement("summary", folder));
    for (const file of preparationFiles.filter((item) => item.folder === folder)) {
      const button = preparationChoice(file.name, file.id === state.file, () => openFile(file.id));
      buttons.set(file.id, button);
      group.append(button);
    }
    tree.append(group);
  }
  layout.append(tree, detail);
  const comparison = atlasElement("details", undefined, "prep-disclosure");
  comparison.append(atlasElement("summary", "比较 Safetensors 与 GGUF"),
    preparationTable("文件格式对比", ["维度", "Safetensors", "GGUF"], preparationFormatComparison));
  container.append(atlasElement("h4", "Model File Explorer"),
    atlasElement("p", "目录用参考模型说明文件关系。右侧为教学摘录与示意片段。真实检查点按模型与运行时选择资产。"),
    layout, comparison);
  const terms = atlasElement("details", undefined, "prep-disclosure");
  terms.append(atlasElement("summary", "理清 Checkpoint、Weights 与 Tensor"),
    atlasKeyValues([
      ["Checkpoint", "某一组可恢复的模型状态；发布版通常提供推理所需资产，训练检查点还可能包含优化器状态。"],
      ["Model Weights", "训练得到的参数集合，例如一层的投影矩阵。"],
      ["Tensor", "带形状和元素类型的多维数组。一个权重文件可以装多个命名张量。"],
      ["Model Configuration", "结构构造参数与默认行为，例如层数和隐藏维度。"],
      ["Serialization Format", "定义数据怎样写入磁盘，包括头部、索引和数据区。量化算法决定参数怎样近似表示。"],
    ]));
  container.append(terms);
  renderDetail();
}

function renderPreparationTokenizer(container, state) {
  const input = atlasElement("textarea");
  input.rows = 2;
  input.maxLength = 180;
  input.value = state.text;
  const path = atlasElement("ol", undefined, "prep-flow prep-io-path");
  for (const label of ["Messages", "Chat Template", "Tokenizer", "Token IDs", "Embedding"]) {
    path.append(atlasElement("li", label));
  }
  const code = atlasElement("div", undefined, "prep-io-grid");
  const messages = atlasElement("pre");
  const template = atlasElement("pre");
  const decoded = atlasElement("pre");
  const ids = atlasElement("pre");
  const tokens = atlasElement("ul", undefined, "prep-tokens");
  tokens.setAttribute("aria-label", "分词片段及其 Token IDs");
  const count = atlasElement("p", undefined, "prep-token-count");
  count.setAttribute("aria-live", "polite");
  for (const [name, output] of [["Messages · 对象数组", messages], ["Chat Template · 字符串", template],
    ["Token IDs · 整数数组", ids], ["Detokenization · 还原文本", decoded]]) {
    const section = atlasElement("section");
    section.append(atlasElement("h5", name), output);
    code.append(section);
  }

  function paint() {
    const result = prepareTeachingTokens(input.value);
    messages.textContent = JSON.stringify(result.messages, null, 2);
    template.textContent = result.rendered;
    ids.textContent = JSON.stringify(result.ids);
    decoded.textContent = result.decoded;
    count.textContent = `${result.ids.length} Tokens · ${result.tokens.filter(({ special }) => special).length} 个特殊 Token · Embedding 将查表得到 [B, ${result.ids.length}, H]`;
    tokens.replaceChildren(...result.tokens.map(({ piece, ids: tokenIds, special }) => {
      const chip = atlasElement("li");
      chip.toggleAttribute("data-special", special);
      chip.append(atlasElement("code", piece === "\n" ? "↵" : piece === " " ? "␠" : piece),
        atlasElement("small", tokenIds.join(" · ")));
      return chip;
    }));
  }
  input.addEventListener("input", () => { state.text = input.value; paint(); });
  container.append(atlasElement("h4", "Tokenizer Explorer"),
    atlasElement("p", "教学编码 · 聊天串采用参考模型的用户 / 系统消息格式。示例 Tokenizer 将每个 UTF-8 字节作为一个 ID（0–255），模板边界使用 ID 256、257。这里的整数不能送入真实 SmolLM2。"),
    path, preparationLabel("用户文本 · 最多 180 字符", input), code, count, tokens,
    atlasElement("p", "普通片段按可读字符分组，一个字符可能含多个字节 Token。高亮边界由模板加入。解码去掉模板标记，保留文本与角色。"));
  paint();
}

function renderPreparationPrecision(container, state, stagePackage) {
  const controls = atlasElement("div", undefined, "prep-controls");
  const plan = state.plan;
  const size = preparationOptions(preparationSizes, plan.parametersB);
  const precision = preparationOptions(Object.keys(preparationPrecisions), plan.precision);
  const backend = preparationOptions(["CUDA", "Metal", "CPU"], plan.backend);
  const capacity = atlasElement("input");
  capacity.type = "number";
  capacity.min = "1";
  capacity.max = "512";
  capacity.step = "0.5";
  capacity.required = true;
  capacity.value = plan.capacityGB;
  controls.append(preparationLabel("模型参数量 (B)", size), preparationLabel("权重精度", precision),
    preparationLabel("目标内存 (GB)", capacity), preparationLabel("目标后端", backend));
  const summary = atlasElement("p", undefined, "prep-precision-summary");
  summary.setAttribute("role", "status");
  const meter = atlasElement("meter");
  meter.setAttribute("aria-label", "理论权重占目标内存比例");
  meter.max = 1;
  meter.low = .8;
  meter.high = .98;
  meter.optimum = 0;
  const comparison = atlasElement("div", undefined, "prep-weight-chart");
  const decision = atlasElement("p", undefined, "prep-deployment-result");
  decision.setAttribute("role", "status");
  const apply = atlasButton("带入部署模拟配置", () => {
    stagePackage(createDeploymentPackage(plan));
    decision.textContent = "已填入画布右上方的模拟参数。应用并重启后生效，当前执行进度已保留。";
  });
  const packageDetails = atlasElement("details", undefined, "prep-disclosure");
  packageDetails.append(atlasElement("summary", "模型包与部署计划的数据接口"));
  const packageOutput = atlasElement("pre");
  packageDetails.append(atlasElement("p", "referenceModel 记录参考检查点资产。deploymentPlan 是独立的容量实验，目标量化算法留待选型。"), packageOutput);

  function paint() {
    const capacityGB = capacity.valueAsNumber;
    const valid = capacity.validity.valid && Number.isFinite(capacityGB);
    Object.assign(plan, { parametersB: Number(size.value), precision: precision.value, backend: backend.value });
    if (valid) plan.capacityGB = capacityGB;
    const selected = estimatePreparationWeight(plan.parametersB, plan.precision) / 1e9;
    apply.disabled = !valid;
    const difference = valid ? capacityGB - selected : 0;
    summary.textContent = valid
      ? `${plan.parametersB}B × ${preparationPrecisions[plan.precision]} bit ÷ 8 = ${selected} GB · ${difference < 0 ? "仅权重已超出" : "仅权重预算余量"} ${Math.abs(difference).toFixed(2)} GB`
      : "请输入 1–512 GB，步长为 0.5 GB。";
    meter.hidden = !valid;
    summary.toggleAttribute("data-over-budget", valid && difference < 0);
    if (valid) {
      meter.value = Math.min(1, selected / capacityGB);
      meter.setAttribute("aria-valuetext", `权重需使用目标内存的 ${(selected / capacityGB * 100).toFixed(1)}%`);
    }
    comparison.replaceChildren(...Object.keys(preparationPrecisions).map((key) => {
      const row = atlasElement("div", undefined, "prep-weight-row");
      const gb = estimatePreparationWeight(plan.parametersB, key) / 1e9;
      const bar = atlasElement("span");
      bar.style.setProperty("--weight-share", preparationPrecisions[key] / 32 * 100 + "%");
      bar.setAttribute("aria-hidden", "true");
      row.toggleAttribute("data-selected", key === plan.precision);
      row.append(atlasElement("code", key), bar, atlasElement("strong", gb + " GB"));
      return row;
    }));
    packageOutput.textContent = valid ? JSON.stringify(createDeploymentPackage(plan), null, 2) : "等待有效内存设置";
    decision.textContent = "";
  }

  controls.addEventListener("input", paint);
  container.append(atlasElement("h4", "Model Precision Lab"), controls, summary, meter, comparison,
    atlasElement("p", "理论权重以十进制 GB（10⁹ bytes）计算。量化元数据、KV Cache、激活、运行时缓冲和设备兼容性需单独核对。FP16 和 BF16 同为 16 bit，指数范围和尾数精度不同。"),
    apply, decision, packageDetails);
  renderPreparationQuantization(container, state);
  paint();
}

function renderPreparationQuantization(container, state) {
  const section = atlasElement("section", undefined, "prep-quantization");
  const bits = preparationOptions([4, 8], state.quantBits);
  const value = atlasElement("input");
  value.type = "range";
  value.min = "-2";
  value.max = "2";
  value.step = "0.05";
  value.value = state.quantValue;
  const output = atlasElement("div");
  function paint() {
    state.quantBits = Number(bits.value);
    state.quantValue = Number(value.value);
    const { scale, zeroPoint, limit, rows } = symmetricPreparationQuantization([-.94, -.3, state.quantValue, .72, 1.05], state.quantBits);
    output.replaceChildren(
      atlasElement("p", `Scale = max(|w|) / ${limit} = ${scale.toFixed(6)} · Zero Point = ${zeroPoint} · 编码范围 [−${limit}, ${limit}]`),
      preparationTable("量化和反量化示例", ["浮点权重", "整数编码", "反量化近似值", "绝对误差"],
        rows.map(({ value: original, code, restored, error }) =>
          [original.toFixed(3), String(code), restored.toFixed(6), error.toFixed(6)])),
      atlasElement("p", `5 个权重的理论数据位数 · FP32 为 160 bit，INT${state.quantBits} 为 ${5 * state.quantBits} bit。实际文件另有对齐与 Scale 等元数据。`));
  }
  bits.addEventListener("change", paint);
  value.addEventListener("input", paint);
  section.append(atlasElement("h4", "量化实验 · 对称均匀量化"),
    atlasElement("p", "拖动第三个权重，观察整组 Scale 是否改变。编码 = round(w / Scale) 后裁剪到范围；反量化 = 编码 × Scale。全零时用 Scale = 1。"),
    preparationLabel("整数位宽 (bit)", bits), preparationLabel("第三个浮点权重", value), output,
    atlasKeyValues([
      ["PTQ", "模型训练完成后做量化。依方案使用少量校准样本衡量输出误差。"],
      ["GPTQ", "借助校准数据与近似二阶信息补偿逐步量化带来的权重误差。"],
      ["AWQ", "用激活统计找出敏感权重通道，通过缩放降低量化损失。"],
      ["Mixed Precision", "重要或敏感的张量保留更高精度，其他部位用低比特表示。"],
      ["GGUF Conversion", "把支持的检查点转换为 GGUF 容器。浮点转换、选量化类型与验证质量各有独立检查项。"],
    ]));
  container.append(section);
  paint();
}

function createAtlasKnowledge(container, { projects, showProject, openTopic, openNode, stagePackage }) {
  const state = {
    component: "embedding", file: "config", tensor: null, variant: "Dense", blockOpen: false,
    text: "Hello, Atlas!", plan: { ...preparationLabDefaults }, quantBits: 4, quantValue: .4,
  };
  const labRenderers = {
    transformer: (element) => renderPreparationTransformer(element, state, openTopic),
    files: (element) => renderPreparationFiles(element, state, openTopic),
    tokenizer: (element) => renderPreparationTokenizer(element, state),
    precision: (element) => renderPreparationPrecision(element, state, stagePackage),
  };

  function linkedNodes(nodeIds) {
    const links = atlasElement("div", undefined, "prep-links");
    for (const nodeId of nodeIds) {
      links.append(atlasButton(atlasNodes[nodeId].label, () => openNode(nodeId)));
    }
    return links;
  }

  function renderModules(domain, activeId) {
    const modules = technicalDomains[domain];
    const region = atlasElement("section", undefined, "prep-module-index");
    const heading = atlasElement("h3", domain === "inference" ? "本地部署与推理 · 技术地图" : "技术内容框架");
    const intro = domain === "inference"
      ? "先准备模型资产，再部署成可用服务，随后处理在线请求。资源与硬件同时支撑部署和推理。"
      : domain === "evaluation"
        ? "评测横切在线观测、异步评分与离线验证。下列模块已映射到架构节点。"
        : "围绕任务执行与控制组织知识模块。下列模块已映射到架构节点。";
    region.append(heading, atlasElement("p", intro));
    const groups = domain === "inference"
      ? [["模型生命周期", modules.filter(({ kind }) => kind === "lifecycle")],
        ["部署与推理共用支撑", modules.filter(({ kind }) => kind === "support")]]
      : [["规划模块", modules]];
    for (const [label, items] of groups) {
      const group = atlasElement("div", undefined, "prep-module-group");
      const row = atlasElement("div", undefined, "prep-module-row");
      group.append(atlasElement("h4", label), row);
      for (const item of items) {
        const button = preparationChoice(item.title, item.id === activeId, () => openTopic(item.id));
        button.setAttribute("aria-controls", "atlas-knowledge-content");
        row.append(button);
      }
      region.append(group);
    }
    return region;
  }

  function renderOverview(parent, module) {
    parent.append(atlasElement("h4", module.title), atlasElement("p", module.responsibility), linkedNodes(module.nodeIds));
    if (module.topics) parent.append(atlasChips(module.topics, "atlas-chips prep-roadmap"));
    if (module.contentStatus !== "implemented") {
      parent.append(atlasElement("p", module.contentStatus === "confirmed"
        ? "目录已确定。可在上方画布查看相关机制与执行。"
        : "内容规划中。可先查看关联架构节点。"));
    }
  }

  function renderSources(parent, topic) {
    const footer = atlasElement("footer", undefined, "prep-sources");
    const projectsList = atlasElement("div", undefined, "atlas-related prep-project-links");
    for (const id of topic.implementationRefs) {
      const project = projects.find((item) => item.id === id);
      const [name, role, url] = preparationProjects[id];
      const item = project ? atlasButton(project.name, () => showProject(project)) : preparationLink(name, url);
      item.title = role;
      projectsList.append(item);
    }
    const sourceList = atlasElement("div", undefined, "source-links prep-links");
    for (const key of topic.sourceRefs) sourceList.append(preparationLink(...preparationSources[key]));
    footer.append(atlasElement("h5", "开源实现与来源"), projectsList, sourceList);
    parent.append(footer);
  }

  function renderPreparation(parent, topic) {
    const module = technicalDomains.inference[0];
    const nav = atlasElement("nav", undefined, "prep-tabs");
    nav.setAttribute("aria-label", "模型准备子模块");
    for (const id of module.children) {
      const item = preparationTopics[id];
      const button = preparationChoice(item.title, topic?.id === id, () => openTopic(id));
      button.append(atlasElement("small", item.subtitle));
      nav.append(button);
    }
    parent.append(atlasElement("h4", "Model Preparation"), nav);

    if (!topic) {
      const chain = atlasElement("ol", undefined, "prep-handoff");
      for (const [title, note] of [["Repository / Checkpoint", "源资产"], ["Model Preparation", "核对结构、权重、分词与精度"],
        ["Deployment-ready Model Package", "交付逻辑模型包"], ["Model Deployment", "加载到目标设备"]]) {
        const item = atlasElement("li");
        item.append(atlasElement("strong", title), atlasElement("small", note));
        chain.append(item);
      }
      parent.append(chain, atlasElement("p", "四个子模块可以独立查阅。它们共同确定模型配置、权重、Tokenizer、聊天模板、生成默认值与精度元数据。"));
      return;
    }

    const title = atlasElement("h4", topic.description, "prep-question");
    title.tabIndex = -1;
    title.id = "atlas-preparation-question";
    const lab = atlasElement("div", undefined, "prep-lab");
    labRenderers[topic.visualizationType](lab);
    const notes = atlasElement("details", undefined, "prep-disclosure");
    notes.append(atlasElement("summary", "职责、输入输出与工程取舍"), atlasKeyValues([
      ["What", topic.responsibility], ["Why", topic.why], ["How", topic.how], ["Trade-offs", topic.tradeoffs],
      ["输入", topic.inputs], ["输出", topic.outputs],
    ]), linkedNodes(topic.nodeIds));
    parent.append(title, lab, notes);
    renderSources(parent, topic);
  }

  return {
    render(domain, id) {
      container.hidden = !domain;
      if (!domain) {
        container.replaceChildren();
        return;
      }
      const topic = preparationTopics[id];
      const activeId = topic?.parentId ?? id;
      const module = technicalDomains[domain].find((item) => item.id === activeId);
      const content = atlasElement("div", undefined, "prep-content");
      content.id = "atlas-knowledge-content";
      content.hidden = !module;
      if (activeId === "model-preparation") renderPreparation(content, topic);
      else if (module) renderOverview(content, module);
      container.replaceChildren(renderModules(domain, activeId), content);
    },
  };
}
