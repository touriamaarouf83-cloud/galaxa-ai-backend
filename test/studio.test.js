import test from "node:test";
import assert from "node:assert/strict";
import { createEditorState, editorReducer, createProject, projectDuration, reduceProject } from "../src/studio/model.js";
import { createToolAction, interpretNovaCommand } from "../src/studio/tools.js";
import { createHttpStudioServices } from "../src/studio/services.js";

const video = { id: "media-1", type: "video", title: "Clip", duration: 12 };
const insert = { type: "insert", id: "clip-1", asset: video, trackId: "video-1", start: 2, duration: 8 };

test("timeline split preserves source offsets and supports undo and redo", () => {
  let state = editorReducer(createEditorState(), insert);
  state = editorReducer(state, { type: "split", id: "clip-1", time: 5, newId: "clip-2" });
  assert.equal(projectDuration(state.project), 10);
  assert.deepEqual(state.project.clips.map(({ start, duration, offset }) => [start, duration, offset]), [[2, 3, 0], [5, 5, 3]]);
  state = editorReducer(state, { type: "undo" });
  assert.equal(state.project.clips.length, 1);
  state = editorReducer(state, { type: "redo" });
  assert.equal(state.project.clips.length, 2);
});

test("timeline rejects incompatible tracks, overlaps and source overrun", () => {
  const project = reduceProject(createProject(), insert);
  assert.equal(reduceProject(project, { ...insert, id: "other", start: 3 }), project);
  assert.equal(reduceProject(project, { ...insert, id: "other", trackId: "audio-1", start: 0 }), project);
  assert.equal(reduceProject(project, { type: "move", id: "clip-1", trackId: "audio-1", start: 0 }), project);
  assert.equal(reduceProject(project, { type: "update", id: "clip-1", start: 2, duration: 10, offset: 4 }), project);
  assert.equal(reduceProject(project, { type: "split", id: "clip-1", time: NaN, newId: "x" }), project);
});

test("NOVA maps local commands to explicit timeline actions", () => {
  const context = { project: reduceProject(createProject(), insert), selectedId: "clip-1", playhead: 5 };
  assert.deepEqual(interpretNovaCommand("تقسيم"), { name: "split" });
  assert.deepEqual(interpretNovaCommand("نص مرحبا"), { name: "addText", value: "مرحبا" });
  assert.deepEqual(createToolAction({ name: "split" }, context, () => "clip-2"),
    { type: "split", id: "clip-1", time: 5, newId: "clip-2" });
  assert.equal(createToolAction({ name: "unknown" }, context, () => "x"), null);
});

test("HTTP services use the host endpoints and handle an absent project", async () => {
  const calls = [];
  const service = createHttpStudioServices({ baseUrl: "/studio/", request: async (url, options) => {
    calls.push([url, options]);
    if (url.endsWith("/project") && !options) return new Response(null, { status: 404 });
    if (url.endsWith("/nova")) return Response.json({ call: { name: "aspect", value: "9:16" } });
    return new Response(null, { status: 204 });
  } });
  assert.equal(await service.loadProject(), null);
  await service.saveProject(createProject());
  assert.equal(calls[1][0], "/studio/project");
  assert.equal(calls[1][1].method, "PUT");
  assert.equal((await service.askNova({ message: "9:16" })).call.value, "9:16");
});
