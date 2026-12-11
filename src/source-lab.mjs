import { preparationPrecisions } from "./model-preparation.mjs";
import { pollCudaEvents, queueCudaEvent } from "./source-lab-runtime.mjs";

export const sourceLabPath = "#study/pytorch/source-lab";

export function parseStudyRoute(hash, lab) {
  const standard = hash.match(/^#study\/([a-z0-9-]+)(?:\/(start|architecture|step-\d+|lab))?$/u);
  if (standard) return { projectId: standard[1], section: standard[2] };
  if (!lab) return null;
  if (hash === sourceLabPath) return { projectId: lab.projectId, lab: true };
  if (hash === sourceLabPath + "/route") return { projectId: lab.projectId, lab: true, section: "route" };
  if (!hash.startsWith(sourceLabPath + "/")) return null;
  const suffix = hash.slice(sourceLabPath.length + 1);
  const route = suffix.match(/^([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/u);
  if (!route) return null;
  const [, id, requestedSection] = route;
  const chapter = lab.chapters.find((entry) => entry.id === id && entry.status !== "planned");
  if (!chapter) return null;
  const section = chapter.aliases?.[requestedSection] ?? requestedSection;
  const sections = chapter.status === "preview" ? ["questions"] : [...chapter.sections.map((entry) => entry.id), "experiment"];
  if (section && !sections.includes(section)) return null;
  return { projectId: lab.projectId, lab: true, chapter, section };
}

const sourceLabDemos = new Set([
  "list-tensor", "tensor-memory", "tensor-objects", "references", "smart-pointer", "calculator", "allocator",
  "cpu-gpu", "multi-stream", "event-queue", "size-call", "schema", "variants", "codegen", "build-runtime",
]);

export function validateSourceLab(lab, project) {
  if (lab?.projectId !== "pytorch" || project?.id !== lab.projectId ||
      lab.revision !== project.architecture?.sha || !/^[a-f0-9]{40}$/u.test(lab.revision) ||
      !lab.recommendation?.title || !lab.recommendation?.description) throw new Error("Invalid Source Lab metadata");

  const usedRefs = new Set();
  const usedDemos = new Set();
  const slugs = new Set();
  const linkedRefs = (ids) => Array.isArray(ids) && ids.length > 0 && ids.every((id) => {
    if (!Object.hasOwn(lab.refs, id)) return false;
    usedRefs.add(id);
    return true;
  });

  for (const [id, ref] of Object.entries(lab.refs)) {
    if (!ref.label || !ref.detail || !/^[\w.-]+(?:\/[\w.-]+)*$/u.test(ref.path) ||
        ref.path.split("/").some((part) => part === ".." || part === ".") ||
        !Number.isInteger(ref.start) || !Number.isInteger(ref.end) ||
        ref.start < 1 || ref.end < ref.start || (ref.code !== undefined && !ref.code.trim())) {
      throw new Error("Invalid Source Lab reference: " + id);
    }
  }
  for (const chapter of lab.chapters) {
    const { id, title, question, status, prerequisites, sections, experiment, nextQuestion } = chapter;
    if (slugs.has(id) || !/^[a-z][a-z0-9-]*$/u.test(id) || !title || !question ||
        !["ready", "preview", "planned"].includes(status)) throw new Error("Invalid Source Lab chapter: " + id);
    slugs.add(id);
    if (status === "planned") {
      if (sections || experiment || chapter.refs) throw new Error("Planned chapter contains unpublished content: " + id);
      continue;
    }
    if (status === "preview") {
      if (sections || experiment || !prerequisites || !chapter.questions?.length || !linkedRefs(chapter.refs)) {
        throw new Error("Invalid Source Lab preview: " + id);
      }
      continue;
    }
    const sectionIds = new Set(sections?.map((entry) => entry.id));
    if (!prerequisites || !sections?.length || sectionIds.size !== sections.length || sectionIds.has("experiment") ||
        !experiment?.intro || !experiment.code || !experiment.observe || !nextQuestion) {
      throw new Error("Incomplete Source Lab chapter: " + id);
    }
    for (const section of sections) {
      if (!/^[a-z][a-z0-9-]*$/u.test(section.id) || !section.title || !section.question ||
          !section.reasoning || !section.implementation || !section.tradeoff || !linkedRefs(section.refs)) {
        throw new Error("Incomplete Source Lab section: " + section.id);
      }
      if (section.demo) {
        if (!sourceLabDemos.has(section.demo) || usedDemos.has(section.demo)) {
          throw new Error("Unknown or duplicate Source Lab demo: " + section.demo);
        }
        usedDemos.add(section.demo);
      }
    }
    for (const [from, to] of Object.entries(chapter.aliases ?? {})) {
      if (!/^[a-z][a-z0-9-]*$/u.test(from) || sectionIds.has(from) || !sectionIds.has(to)) {
        throw new Error("Invalid Source Lab section alias: " + from);
      }
    }
    for (const section of sections) {
      for (const [label, destination] of section.links ?? []) {
        if (!label || !parseStudyRoute(sourceLabPath + "/" + destination, lab)?.lab) {
          throw new Error("Invalid Source Lab lesson link: " + destination);
        }
      }
    }
  }
  if (usedRefs.size !== Object.keys(lab.refs).length || usedDemos.size !== sourceLabDemos.size ||
      lab.chapters[0]?.status !== "ready") throw new Error("Incomplete Source Lab coverage");
}

export const tensorStorage = [1, 2, 3, 4, 5, 6];
export const tensorViews = {
  original: { label: "原始矩阵 a", shape: [2, 3], stride: [3, 1], offset: 0, source: "tensor-fields" },
  transpose: { label: "Transpose b", shape: [3, 2], stride: [1, 3], offset: 0, source: "transpose" },
  slice: { label: "Slice c", shape: [2, 2], stride: [3, 1], offset: 1, source: "slice" },
};

export function getTensorCell(viewId, row, column) {
  const { shape, stride, offset } = tensorViews[viewId];
  if (!Number.isInteger(row) || row < 0 || row >= shape[0] ||
      !Number.isInteger(column) || column < 0 || column >= shape[1]) return null;
  const index = offset + row * stride[0] + column * stride[1];
  return { index, value: tensorStorage[index], byteOffset: index * 4 };
}

export function tensorOwnership(views) {
  const strong = views.filter(Boolean).length;
  return { strong, released: strong === 0 };
}

export function smartPointerStage(strong, weak) {
  return { resources: strong > 0, object: strong > 0 || weak > 0, weakCounter: weak + Number(strong > 0) };
}

export const tensorDtypes = { FP64: 64, ...preparationPrecisions, FP8: 8 };

export function tensorMemorySize(dimensions, dtype) {
  if (!dimensions.length || dimensions.some((dim) => !Number.isSafeInteger(dim) || dim < 0) ||
      !Object.hasOwn(tensorDtypes, dtype)) return null;
  const elements = dimensions.reduce((product, dim) => product * BigInt(dim), 1n);
  return { elements, bytes: (elements * BigInt(tensorDtypes[dtype]) + 7n) / 8n };
}

export const allocatorBudgetMiB = 24 * 1024;
const freeBlock = (offset, size, stream) => ({ offset, size, stream, allocated: false, recorded: [], eventCount: 0 });
const allocatorSegment = (id, size, stream = "S0") => ({ id, size, blocks: [freeBlock(0, size, stream)] });
const blockKey = (id, offset) => id + ":" + offset;

export function allocatorBlockState(block) {
  if (block.allocated) return "active_allocated";
  return block.eventCount > 0 ? "active_awaiting_free" : "inactive";
}

const isInactiveBlock = (block) => allocatorBlockState(block) === "inactive";

export function initialAllocatorFrame(singleSegment = false) {
  const segments = singleSegment ? [allocatorSegment("B", 4096)] :
    [allocatorSegment("A", 2048), allocatorSegment("B", 4096), allocatorSegment("C", 8192)];
  return { type: "CACHE_READY", detail: singleSegment ? "一个 4 GiB 的空闲 Segment。" : "三个已保留的空闲 Segment。",
    ref: "allocator-policy", selected: [], state: { segments, nextId: 1, streams: { S0: 0 }, events: [], nextEvent: 1 } };
}

export function allocatorStats({ segments }) {
  const totals = { allocated: 0, reserved: 0, free: 0, largest: 0, active: 0, inactive: 0, split: 0, awaiting: 0 };
  for (const { blocks, size } of segments) {
    totals.reserved += size;
    for (const block of blocks) {
      if (block.allocated) {
        totals.active++;
        totals.allocated += block.size;
      } else if (block.eventCount) {
        totals.active++;
        totals.awaiting += block.size;
      } else {
        totals.inactive++;
        totals.free += block.size;
        totals.largest = Math.max(totals.largest, block.size);
        if (blocks.length > 1) totals.split += block.size;
      }
    }
  }
  return totals;
}

export function allocatorFrames(original, action) {
  const frames = [];
  let state = original;
  const record = (type, detail, ref, selected = []) => frames.push({ type, detail, ref, selected, state });
  function updateSegment(id, blocks) {
    state = { ...state, segments: state.segments.map((segment) =>
      segment.id === id ? { ...segment, blocks } : segment) };
  }
  function updateBlock(segment, block, replacement) {
    updateSegment(segment.id, segment.blocks.map((entry) => entry === block ? replacement : entry));
  }
  function releaseBlock(segment, index, event) {
    const block = segment.blocks[index];
    const key = blockKey(segment.id, block.offset);
    const blocks = segment.blocks.map((entry) => entry === block ? freeBlock(entry.offset, entry.size, entry.stream) : entry);
    updateSegment(segment.id, blocks);
    if (event) record("EVENT_PROCESSED", "处理 " + event.id + "@" + event.stream + "，event_count = 0。", "process-events", [key]);
    record("BLOCK_FREE", "Block 回到 " + block.stream + " 的空闲池。", "block-free", [key]);
    const mergeable = (entry) => isInactiveBlock(entry) && entry.stream === block.stream;
    let start = index;
    let end = index;
    while (start > 0 && mergeable(blocks[start - 1])) start--;
    while (end + 1 < blocks.length && mergeable(blocks[end + 1])) end++;
    if (start !== end) {
      const merged = freeBlock(blocks[start].offset, blocks.slice(start, end + 1).reduce((sum, entry) => sum + entry.size, 0), block.stream);
      updateSegment(segment.id, [...blocks.slice(0, start), merged, ...blocks.slice(end + 1)]);
      record("BLOCK_MERGE", "合并同一 Segment 内的相邻块，得到 " + merged.size + " MiB。", "merge",
        [blockKey(segment.id, merged.offset)]);
    }
  }
  function poll() {
    const { completed, queried } = pollCudaEvents(state.events, state.streams);
    record("POLL_EVENTS", "查询 " + queried.length + " 个 Event，" + completed.length + " 个已完成。", "process-events");
    for (const event of completed) {
      const [id, offset] = event.block.split(":");
      const segment = state.segments.find((entry) => entry.id === id);
      const index = segment.blocks.findIndex((block) => block.offset === Number(offset));
      const block = segment.blocks[index];
      state = { ...state, events: state.events.filter((entry) => entry !== event) };
      const remaining = block.eventCount - 1;
      if (remaining) {
        updateBlock(segment, block, { ...block, eventCount: remaining });
        record("EVENT_PROCESSED", "处理 " + event.id + "@" + event.stream + "，event_count = " + remaining + "。", "process-events", [event.block]);
      } else {
        releaseBlock(segment, index, event);
      }
    }
  }

  if (action.type === "allocate") {
    const { size, stream = "S0" } = action;
    if (!Number.isSafeInteger(size) || size <= 0 || !Object.hasOwn(state.streams, stream)) return frames;
    record("ALLOC_REQUEST", stream + " 申请 " + size + " MiB", "allocator-policy");
    if (state.events.length) poll();
    let choice;
    for (const segment of state.segments) {
      for (const block of segment.blocks) {
        if (isInactiveBlock(block) && block.stream === stream && block.size >= size && (!choice || block.size < choice.block.size)) {
          choice = { segment, block };
        }
      }
    }
    if (!choice) {
      record("CACHE_MISS", stream + " 没有足够大的可复用空闲块。", "best-fit");
      if (allocatorStats(state).reserved + size > allocatorBudgetMiB) {
        record("BUDGET_LIMIT", "超出 24 GiB 模拟预算。可先清理整段空闲缓存。", "allocator-policy");
        return frames;
      }
      const segment = allocatorSegment("N" + state.nextId, size, stream);
      state = { segments: [...state.segments, segment], nextId: state.nextId + 1 };
      choice = { segment, block: segment.blocks[0] };
      record("SEGMENT_RESERVE", "为请求新增 Segment " + segment.id, "allocator-policy", [blockKey(segment.id, 0)]);
    } else {
      record("CACHE_HIT", "命中 " + choice.block.size + " MiB 的最小可用块。", "best-fit",
        [blockKey(choice.segment.id, choice.block.offset)]);
    }
    const { segment, block } = choice;
    const allocated = { ...block, size, allocated: true };
    const rest = block.size - size;
    const blocks = rest ? [allocated, freeBlock(block.offset + size, rest, stream)] : [allocated];
    updateSegment(segment.id, segment.blocks.flatMap((entry) => entry === block ? blocks : [entry]));
    const key = blockKey(segment.id, block.offset);
    if (rest) record("BLOCK_SPLIT", size + " MiB 已分配，剩余 " + rest + " MiB。", "split",
      [key, blockKey(segment.id, block.offset + size)]);
    record("ALLOCATION_DONE", "分配 " + size + " MiB 完成。", "block", [key]);
  } else if (action.type === "record" || action.type === "free") {
    const segment = state.segments.find(({ id }) => id === action.segmentId);
    const index = segment?.blocks.findIndex((block) => block.offset === action.offset && block.allocated);
    if (index === undefined || index < 0) return frames;
    const block = segment.blocks[index];
    const key = blockKey(segment.id, block.offset);
    if (action.type === "record") {
      const { stream } = action;
      if (!Object.hasOwn(state.streams, stream)) return frames;
      if (stream === block.stream || block.recorded.includes(stream)) {
        record("ALREADY_TRACKED", stream + " 已由分配流或现有记录覆盖。", "record-stream", [key]);
      } else {
        updateBlock(segment, block, { ...block, recorded: [...block.recorded, stream] });
        record("RECORD_STREAM", "登记 " + stream + " 为额外使用者。", "record-stream", [key]);
      }
    } else {
      record("FREE_REQUEST", "释放 " + block.size + " MiB", "free-locked", [key]);
      if (!block.recorded.length) releaseBlock(segment, index);
      else {
        let nextEvent = state.nextEvent;
        const events = [...state.events];
        for (const stream of block.recorded) {
          events.push(queueCudaEvent(events, state.streams, "E" + nextEvent++, stream, key));
        }
        state = { ...state, events, nextEvent };
        updateBlock(segment, block, { ...block, allocated: false, eventCount: block.recorded.length, recorded: [] });
        record("AWAITING_FREE", "allocated = false · 等待 " + block.recorded.length + " 个 Event 被处理。", "insert-events", [key]);
      }
    }
  } else if (action.type === "add-stream") {
    const stream = "S" + Object.keys(state.streams).length;
    state = { ...state, streams: { ...state.streams, [stream]: 0 } };
    record("STREAM_CREATE", "创建 " + stream + "。", "stream-pool");
  } else if (action.type === "advance") {
    const { stream } = action;
    if (!Object.hasOwn(state.streams, stream)) return frames;
    state = { ...state, streams: { ...state.streams, [stream]: state.streams[stream] + 1 } };
    record("STREAM_ADVANCE", stream + " 推进一个标记。已完成的 Event 仍需 Poll。", "insert-events");
  } else if (action.type === "poll") {
    poll();
  } else if (action.type === "clear") {
    const releasable = state.segments.filter(({ blocks }) => blocks.length === 1 && isInactiveBlock(blocks[0]));
    for (const segment of releasable) {
      record("CACHE_RELEASE", "选择可归还的 Segment " + segment.id, "cache-return", [blockKey(segment.id, 0)]);
      state = { ...state, segments: state.segments.filter((entry) => entry !== segment) };
      record("CACHE_RETURN", "已归还 Segment " + segment.id + " 的 " + segment.size + " MiB。", "cache-return");
    }
    if (!releasable.length) record("NO_CACHE_RETURN", "没有完整空闲的 Segment。", "cache-return");
  }
  return frames;
}

export function appendAllocatorAction(history, cursor, action) {
  const frames = allocatorFrames(history[cursor].state, action);
  return frames.length ? [...history.slice(0, cursor + 1), ...frames] : history;
}
