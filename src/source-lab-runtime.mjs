export function cpuGpuTimeline(synchronous) {
  const tasks = [
    { id: "K1", label: "add", duration: 4 },
    { id: "K2", label: "mul", duration: 3 },
    { id: "K3", label: "matmul", duration: 6 },
  ];
  let cpuEnd = 0;
  let gpuEnd = 0;
  const cpu = [];
  const gpu = [];
  for (const task of tasks) {
    const launch = { id: task.id, label: "提交 " + task.label, start: cpuEnd, end: cpuEnd + 1, kind: "submit" };
    cpu.push(launch);
    const start = Math.max(launch.end, gpuEnd);
    gpuEnd = start + task.duration;
    gpu.push({ ...task, start, end: gpuEnd, submitted: launch.end, kind: "compute" });
    if (synchronous) cpu.push({ id: task.id, label: "等待 " + task.label, start: launch.end, end: gpuEnd, kind: "wait" });
    cpuEnd = synchronous ? gpuEnd : launch.end;
  }
  return { cpu, gpu, duration: gpuEnd };
}

export function scheduleStreamKernels(tasks, slots) {
  const available = Array(slots).fill(0);
  const streamEnds = new Map();
  const taskEnds = new Map();
  return tasks.map((task, index) => {
    const slot = available.indexOf(Math.min(...available));
    const submitted = index + 1;
    const start = Math.max(submitted, available[slot], streamEnds.get(task.stream) ?? 0, taskEnds.get(task.dependsOn) ?? 0);
    const end = start + task.duration;
    available[slot] = end;
    streamEnds.set(task.stream, end);
    taskEnds.set(task.id, end);
    return { ...task, start, end, submitted, slot, label: task.id, kind: "compute" };
  });
}

export function queueCudaEvent(events, progress, id, stream, block) {
  const tail = events.reduce((last, event) => event.stream === stream ? Math.max(last, event.readyAt) : last, progress[stream]);
  return { id, stream, readyAt: tail + 1, block };
}

export function pollCudaEvents(events, progress, strategy = "per-stream") {
  const queues = new Map();
  for (const event of events) {
    const key = strategy === "per-stream" ? event.stream : "all";
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key).push(event);
  }
  const queried = [];
  const completed = [];
  for (const queue of queues.values()) {
    for (const event of queue) {
      queried.push(event.id);
      if (event.readyAt <= progress[event.stream]) completed.push(event);
      else if (strategy !== "scan") break;
    }
  }
  const seen = new Set(queried);
  const blocked = events.filter((event) => !seen.has(event.id) && event.readyAt <= progress[event.stream]);
  return { queried, completed, blocked };
}

export function tensorSizeTrace(dimension) {
  const all = dimension === "all";
  const result = all ? "torch.Size([2, 3])" : String([2, 3][Number(dimension)]);
  return {
    result,
    steps: [
      { runtime: "Python", name: all ? "a.size()" : "a.size(" + dimension + ")", input: "torch.Tensor a",
        output: "进入 size 扩展方法", ref: "size-registration" },
      { runtime: "CPython → C++", name: "THPVariable_Unpack", input: "PyObject* self",
        output: "const at::Tensor& · 借用已有句柄", ref: "tensor-unpack" },
      { runtime: "C++", name: "PythonArgParser::parse", input: all ? "无显式 dim" : "dim = " + dimension,
        output: all ? "dim 为 None，走全尺寸分支" : "读取整数维度", ref: "size-parse" },
      { runtime: "C++", name: all ? "THPSize_NewFromSymSizes → sym_sizes" : "at::Tensor::sym_size",
        input: all ? "TensorImpl 的形状" : "TensorImpl 的形状 + dim",
        output: all ? "(2, 3)" : result, ref: all ? "size-vector" : "size-dimension" },
      { runtime: "C++ → Python", name: all ? "THPSize_NewFromSymSizes" : "torch::toPyObject",
        input: all ? "尺寸序列" : "具体尺寸 " + result,
        output: result, ref: all ? "size-vector" : "size-dimension" },
    ],
  };
}

export function addVariantDemo(variant, alpha) {
  const a = [1, 2, 3];
  const b = [4, 5, 6];
  const sum = a.map((value, index) => value + alpha * b[index]);
  if (variant === "in-place") return { a: sum, b, c: null, result: "a" };
  if (variant === "out") return { a, b, c: sum, result: "c" };
  return { a, b, c: sum, result: "新 Tensor" };
}
