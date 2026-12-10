# Agent Stack Atlas

[![CI](https://github.com/lemon-neko/agent-stack-atlas/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/lemon-neko/agent-stack-atlas/actions/workflows/ci.yml)

面向 AI 工程开发者的交互式架构图谱。从一次 Agent 请求出发，理解应用如何组织上下文和工具调用、推理引擎如何生成 Token，以及评测如何验证执行结果。

[在线体验](https://lemon-neko.github.io/agent-stack-atlas/) · [项目目录](https://lemon-neko.github.io/agent-stack-atlas/#catalog) · [贡献指南](CONTRIBUTING.md)

## 从哪里开始

1. **看全局架构。** 打开系统架构图，点进一个领域，查看组件职责、依赖和关联开源项目。[打开架构图](https://lemon-neko.github.io/agent-stack-atlas/#stack-map)
2. **跟一条请求。** 选择「Agent Tool Calling」，沿时间轴看两轮模型调用之间发生了什么。可以单步推进、回退或切换组件继续观察。同一套回放也覆盖冷启动、普通对话、多请求并发和离线评测。
3. **深入一个机制。** 在「本地部署与推理 → 查看技术地图 → Model Preparation」探索 Transformer 结构、模型文件、聊天模板与分词，以及精度对理论权重占用的影响。精度实验的部署计划可以带入模拟表单。
4. **回到源码。** 在项目目录按领域检索，从架构节点打开固定提交的对应代码行。需要选型时，可对照最多三个项目。

耗时、显存与评测结果用于教学模拟。权重和 KV Cache 以简化公式估算，Tokenizer 实验采用可复现的 UTF-8 字节编码示例。计算口径见[估算与边界](docs/architecture.md#估算与边界)和[模型准备说明](docs/architecture.md#技术内容-phase-01)。

## 源码细研

每章从一个具体问题切入，配有调用流程、源码链接和动手练习。TensorRT-LLM 与 PyTorch 另外提供从仓库根目录展开的可搜索目录树。

| 领域 | 关注的问题 | 阅读入口 |
| --- | --- | --- |
| Agent Harness | 谁组织上下文、选择工具并维护任务状态？ | [DeepSeek Harness](https://lemon-neko.github.io/agent-stack-atlas/#study/deepseek-harness) |
| Agent 评测 | 如何把一次回答变成可评分、可回归的样本？ | [DeepEval](https://lemon-neko.github.io/agent-stack-atlas/#study/deepeval) |
| 本地部署与推理 | 请求如何排队、批处理并生成输出？ | [TensorRT-LLM](https://lemon-neko.github.io/agent-stack-atlas/#study/tensorrt-llm/architecture) · [vLLM](https://lemon-neko.github.io/agent-stack-atlas/#study/vllm) · [SGLang](https://lemon-neko.github.io/agent-stack-atlas/#study/sglang) |
| 本地部署与推理 · 张量运行时 | 一次模型前向如何走到 CPU 或 CUDA 算子？ | [PyTorch](https://lemon-neko.github.io/agent-stack-atlas/#study/pytorch/architecture) |

## 本地开发

需要 Git 和 **Node.js 22 或更新版本**。仓库使用原生 HTML、CSS 和 JavaScript，可直接运行构建与测试。

```sh
git clone https://github.com/lemon-neko/agent-stack-atlas.git
cd agent-stack-atlas
npm test
npm run build
```

用浏览器打开 `dist/index.html`。构建将数据、样式和脚本合并到单个 HTML 文件，页面可离线运行，外部源码链接需要网络。

推送或提交 PR 时，CI 会执行测试和构建。`main` 的 [GitHub Pages 工作流](.github/workflows/pages.yml) 在测试与构建通过后发布 `dist/`。

## 仓库结构

| 路径 | 维护内容 |
| --- | --- |
| [data/atlas.json](data/atlas.json) | 项目目录、分类参考架构、源码节点与工程取舍 |
| [data/research.json](data/research.json) | 源码细研章节、练习与推理引擎对照 |
| [data/source-trees.json](data/source-trees.json) | 固定提交的目录及 Git 子模块快照 |
| [src/](src/) | 页面交互、拓扑、执行模拟和技术实验 |
| [scripts/](scripts/) · [test/](test/) | 数据校验、静态构建与回归测试 |
| [docs/architecture.md](docs/architecture.md) | 系统设计、模拟口径、模型准备和收录原则 |

## 贡献与维护

欢迎补充项目、修正调用路径或更新上游来源。提交新项目时请带上官方仓库、文档及对应实现。发现链接失效或说明不符时，附上页面位置和可核对的源码版本。[报告问题](https://github.com/lemon-neko/agent-stack-atlas/issues) · [查看贡献与核对流程](CONTRIBUTING.md)

## 许可与致谢

本仓库采用 [MIT License](LICENSE)。目录中的上游项目遵循各自的许可证。

源码细研的章节组织参考 [《深入理解 AI Agent》](https://bojieli.github.io/ai-agent-book/astro/)。
