# 项目架构

```mermaid
flowchart LR
  Sources["官方文档与源码"] --> Catalog["目录数据"]
  Catalog --> Build["校验与静态构建"]
  UI["HTML、CSS、JavaScript"] --> Build
  Build --> Page["独立 HTML"]
```

## 内容与页面

`data/atlas.json` 保存模块参考链路、项目架构、源码位置和工程取舍。`src/catalog.mjs` 维护分类内的用途分组。构建阶段校验项目 ID、模块引用和基础来源字段，然后将数据、样式和脚本写入 `dist/index.html`。

浏览器负责检索、筛选、详情与对照。项目目录同一时间只显示一个分类，项目卡片以稳定 ID 保留跨分类的对照状态。页面可离线打开，官方来源链接需要网络。

## V4 架构探索与执行模拟

| 模块 | 职责 |
| --- | --- |
| `src/explorer.mjs` | 固定拓扑、领域与组件边界、数据流和依赖、机制及目录项目关联 |
| `src/simulation.mjs` | 参数归一化、教学估算、场景编译、事件与 Span、可回放运行状态 |
| `src/atlas-graph.js` | 同一画布的聚焦、缩放、平移、边路径粒子和手机总览 |
| `src/atlas-mechanisms.js` | Agent 循环、上下文、模型加载、调度、Token、KV 页与评测视图 |
| `src/explorer.js` | 运行控制、事件过滤、时间轴擦洗、Inspector 与项目目录联动 |

部署区域通过就绪依赖连接 Serving API。热启动场景初始化为已就绪，跳过权重准备和加载。请求和响应经过 Harness 与推理服务，计算设备和 KV 缓存画成运行依赖。评测平面接收异步遥测，离线数据集可以通过应用入口驱动一次可重复的运行。

每条事件保存 `eventId`、`timestamp`、`eventType`、`domainId`、`sourceNodeId`、`targetNodeId`、`payload`、`traceId` 和 `parentSpanId`。时间轴按模拟时间定位。状态由截至该时间点的事件前缀重建，活动路径来自仍在运行时间区间内的事件。回放速度只改变动画时钟到模拟时间的映射。相同时间点在各层级读取相同的节点状态、KV 页和评分。

### 估算与边界

- 权重 GiB 约为参数量 × 权重位数 ÷ 8 ÷ 2³⁰。量化元数据、张量对齐和算子工作区以简化的运行空间预留表示。
- 每个 Token 的 KV 字节数为 2 × 层数 × KV 头数 × 头维度 × 每元素字节数。默认 K/V 使用 BF16，按每页 16 个 Token 向上取整。模型结构预设可独立于参数量切换。
- 教学调度器以设备上限和预计序列页数限制运行槽，排队请求在槽释放后进入。工具场景为示例 Observation 预留 64 个上下文 Token。高输出的并发演示把多个 Token 合成一个调度刻度。
- 用固定工具输出与确定性断言演示 Trace 和回归。设备、时长和样本结果都是模拟数据，适用于解释机制。真实模型的执行轨迹、实际内核、分布式切分和精确显存基准需要另外接入。

## 技术内容 Phase 01

首页的系统总览和运行图沿用 V4。展开技术领域后，使用「查看技术地图」进入知识模块，也可从节点 Inspector 直达对应实验。Harness 和 Evaluation 各有八个规划模块。推理域的 Model Preparation、Model Deployment、Inference Runtime 对应生命周期。Resource Management 与 Hardware & Acceleration 作为部署与推理共用的支撑体系。

| 文件 | 职责 |
| --- | --- |
| `src/technical-content.mjs` | 知识模块与现有节点 ID、内容状态、来源和多对多项目映射 |
| `src/model-preparation.mjs` | 单一参考模型、可核对的张量和文件示例、精度计算及部署接口 |
| `src/atlas-preparation.js` | 结构、文件、输入输出与精度四个实验及导航 |
| `src/atlas-preparation.css` | 延续现有配色的局部布局和响应式样式 |

四个实验使用独立的浏览器内参数。切换组件或技术视图保留实验输入，通过事件时间轴获取运行态的 V4 机制仍使用同一个 Simulation Engine。模型准备示例采用 [SmolLM2-135M-Instruct 的结构配置](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/blob/main/config.json)。张量形状依据该配置与 [Transformers Llama 实现](https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/llama/modeling_llama.py) 推导。MoE 结构对照采用 [Mixtral 路由实现](https://github.com/huggingface/transformers/blob/v4.46.3/src/transformers/models/mixtral/modeling_mixtral.py#L610)。模型资产示例区分原仓库文件和可选打包方式。格式对照参考 [Safetensors](https://github.com/safetensors/safetensors#format) 与 [GGUF](https://github.com/ggml-org/ggml/blob/master/docs/gguf.md) 规范。

Tokenizer Explorer 用参考模型的聊天串格式展示模板职责，编码与解码采用可复现的 UTF-8 字节教学规则。模型原生 BPE 词表仍在其 [官方资产](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/main)。精度实验展示十进制 GB，容量预算只覆盖理论权重。对称均匀量化实验独立于部署计划中的目标精度，便于比较数值误差。实际量化方法及校准流程可查 [LLM Compressor](https://docs.vllm.ai/projects/llm-compressor/en/latest/)。

### Model Deployment 的输入接口

`createDeploymentPackage(plan)` 返回 `schemaVersion: 1` 的逻辑模型包。它包含两部分。

- `referenceModel` 保存示例检查点、模型配置、参数量、权重格式及精度、分词资产、聊天模板位置和生成配置。
- `deploymentPlan` 保存容量规划所用的参数量、精度、理论字节数、量化目标和设备条件。算法待选时为 `null`。此计划可以使用不同于参考检查点的模型规模和精度。

`deploymentSimulationFields(package)` 把目标参数量、精度、后端和容量适配到当前模拟表单，容量由字节转成 GiB。KV 结构预设仍由模拟表单独立控制。适配只填写草稿，用户应用后才创建新的运行。后续部署模块可以消费同一模型包来演示资产校验、设备放置和服务就绪。

## PyTorch Source Lab

Source Lab 从首页推荐进入，保留 PyTorch 原有的目录树和 nn.Linear 全局执行案例。学习路线在 #study/pytorch/source-lab，正式章节还支持按章节和小节定位，例如 #study/pytorch/source-lab/tensor/views。路线中的 Planned 条目只显示题目与状态。

- [内容数据](../data/pytorch-source-lab.json)独立声明章节、问题、实验与源码证据。构建核对引用结构、实验标识和项目固定提交的一致性。
- [逻辑模块](../src/source-lab.mjs)提供路由解析、Strided Tensor 索引、对象生命期、内存估算和显存缓存模型。页面只负责把这些状态映射成控件、Inspector 和时间轴。
- [阅读界面](../src/atlas-source-lab.js)沿用图谱的 hash 导航、静态构建与样式变量。窄屏证据随选中知识点就地显示。

Allocator Playground 将申请、切分、释放、合并和归还记录为事件快照。从过去状态重新操作时，时间轴沿该快照继续。模型采用单设备、单 Pool、整数 MiB 和 24 GiB 预算。分配流参与 Best Fit，额外使用流产生待处理 Event。推进 Stream 只改变 Event 的完成状态，Poll 或后续分配才处理完成事件。Awaiting Free 的 Block 仍算 Active，不参加查找、合并或归还。模型省略真实 CUDA Graph 行为、大小对齐和 OOM 重试。

[运行时教学逻辑](../src/source-lab-runtime.mjs)提供 CPU/GPU 时序、Stream 资源槽、Event 查询策略、size 参数分支和 add 变体。[后续实验界面](../src/atlas-source-lab-runtime.js)复用统一的源码 Inspector。ATen 实验中的生成片段标注为教学示意，推导的文件名来自固定提交的模板。源码路径与区间沿用项目固定提交，更换提交时同时复核实验室引用和原有源码目录快照。

## 收录原则

- 项目有公开源码与可核对的官方材料，且能代表一个清晰的工程职责。
- Harness 关注模型外的会话、上下文、工具与环境协议。评测关注任务定义、执行、评分与回归。推理模块覆盖自建 GPU 服务、端侧引擎与本地模型管理入口。
- 架构图聚焦固定提交的主要调用路径。节点指向对应的源码文件和代码行，`verified` 记录查阅日期。适用场景和取舍是基于架构的编辑归纳。
- 项目顺序用于阅读，无热度或性能排名。引入跑分时，记录版本和可复现实验条件。

## 自研衔接

如果后续开发系统，可先实现最小闭环。Harness 跑一次有工具调用的任务，评测层读取运行事件和最终产物，推理调用经服务接口替换。先保留任务 ID、运行 ID、模型配置和时间戳，再决定是否需要调度、工作器或持久化。

| 边界 | 未来可独立演进的接口 |
| --- | --- |
| Harness | 输入任务，输出运行事件与产物 |
| 评测 | 输入版本化用例与运行记录，输出单样本评分及聚合 |
| 推理 | 输入标准化请求，输出流式 token 与延迟、吞吐指标 |
