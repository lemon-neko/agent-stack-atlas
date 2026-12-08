# Agent Stack Atlas

[在线浏览图谱](https://lemon-neko.github.io/agent-stack-atlas/)

面向 AI 工程师的交互式架构图谱。首页默认展示完整的系统架构。可进入 Harness、评测或本地推理子系统，再下钻到七种机制。五种场景共享一条时间轴，切换视图时保留进度，参数面板可调整权重、KV 参考结构、内存预算和请求规模。项目详情可以反查拓扑组件。

收录 22 个项目，覆盖 Agent Harness、Agent 评测和本地部署与推理。每个项目提供源码架构图、工程取舍和官方资料。点击源码图中的节点可以打开固定提交的对应代码行。探索器的耗时与 token 数用于教学演示。

| 模块 | 收录项目 | 主要观察 |
| --- | --- | --- |
| Agent Harness | DeepSeek Harness、Goose、Codex CLI、OpenCode、Gemini CLI、Cline、Pi Coding Agent、Qwen Code、Deep Agents、OpenHands Software Agent SDK | Agent 循环、会话与上下文、工具与工作区 |
| Agent 评测 | Inspect AI、Promptfoo、DeepEval、Harbor、Ragas | 任务组织、轨迹、验证与回归 |
| 本地推理 | vLLM、SGLang、TensorRT-LLM、llama.cpp、Ollama、MLX LM、PyTorch | 服务调度、KV cache、量化、张量执行与图编译 |

## 源码细研

从一个问题和具体例子开始，再跳到固定版本的源码。每章附一个练习。

章节组织参考[《深入理解 AI Agent》](https://bojieli.github.io/ai-agent-book/astro/)。

- Agent Harness：[DeepSeek Harness](https://lemon-neko.github.io/agent-stack-atlas/#study/deepseek-harness)
- Agent 评测：[DeepEval](https://lemon-neko.github.io/agent-stack-atlas/#study/deepeval)
- 本地推理：[TensorRT-LLM](https://lemon-neko.github.io/agent-stack-atlas/#study/tensorrt-llm)、[vLLM](https://lemon-neko.github.io/agent-stack-atlas/#study/vllm)、[SGLang](https://lemon-neko.github.io/agent-stack-atlas/#study/sglang)

## 本地运行

需要 Node.js 22 或更高版本。项目没有第三方运行依赖。

```sh
npm test
npm run build
```

用浏览器打开 `dist/index.html`。目录默认显示 Agent Harness，搜索范围是当前分类，可跨分类对照最多三个项目。将 `dist/` 交给静态托管即可部署。

## 目录

| 路径 | 用途 |
| --- | --- |
| `data/atlas.json` | 项目资料、模块参考架构、设计笔记 |
| `data/research.json` | 源码细研章节、练习与推理引擎对照 |
| `data/source-trees.json` | 固定提交的源码目录和 Git 子模块索引 |
| `src/` | 页面模板、样式、筛选与交互 |
| `src/explorer.mjs` | 拓扑布局、职责映射和模拟执行事件 |
| `scripts/` | 资料校验和静态构建 |
| `test/` | 数据、筛选和构建回归检查 |
| `docs/architecture.md` | 架构、收录原则和自研衔接 |

每个项目标注独立的资料核对日期。架构图展示所列 GitHub 提交中的主要调用路径和关键分支。

见 [贡献指南](CONTRIBUTING.md) 和 [MIT 许可](LICENSE)。
