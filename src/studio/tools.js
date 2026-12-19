import { ASPECTS, nextStart } from "./model.js";

export const NOVA_TOOLS = [
  { name: "split", description: "Split the selected clip at the playhead" },
  { name: "remove", description: "Remove the selected clip" },
  { name: "aspect", description: "Set the canvas aspect ratio", values: ASPECTS },
  { name: "addText", description: "Add a text clip", values: null }
];
export function createToolAction(call, context, makeId) {
  if (!call || !NOVA_TOOLS.some((tool) => tool.name === call.name)) return null;
  const { project, selectedId, playhead } = context;
  if (call.name === "split" && selectedId) return { type: "split", id: selectedId, time: playhead, newId: makeId() };
  if (call.name === "remove" && selectedId) return { type: "remove", id: selectedId };
  if (call.name === "aspect" && ASPECTS.includes(call.value)) return { type: "aspect", value: call.value };
  if (call.name === "addText" && typeof call.value === "string" && call.value.trim()) {
    return { type: "insert", id: makeId(), text: call.value.trim(), trackId: "text-1",
      start: nextStart(project, "text-1"), duration: 5 };
  }
  return null;
}
export function interpretNovaCommand(input) {
  const text = String(input).trim();
  const lower = text.toLowerCase();
  if (/^(split|قسّم|قسم|تقسيم)(\s|$)/i.test(lower)) return { name: "split" };
  if (/^(remove|delete|احذف|حذف)(\s|$)/i.test(lower)) return { name: "remove" };
  const ratio = text.match(/(?:16:9|9:16|1:1)/)?.[0];
  if (ratio) return { name: "aspect", value: ratio };
  const match = text.match(/^(?:text|نص)\s+(.+)$/i);
  return match ? { name: "addText", value: match[1] } : null;
}
