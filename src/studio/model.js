export const TRACKS = [
  { id: "video-1", type: "visual", label: "فيديو 1" },
  { id: "video-2", type: "visual", label: "فيديو 2" },
  { id: "audio-1", type: "audio", label: "صوت 1" },
  { id: "audio-2", type: "audio", label: "صوت 2" },
  { id: "text-1", type: "text", label: "نص" }
];
export const ASPECTS = ["16:9", "9:16", "1:1"];
export const MIN_CLIP = 0.1;
export function createProject() {
  return { version: 1, title: "مشروع جديد", aspect: "16:9", assets: [], clips: [] };
}
export function trackTypeFor(type) {
  return type === "audio" ? "audio" : type === "text" ? "text" : ["image", "video"].includes(type) ? "visual" : null;
}
export function projectDuration(project) {
  return Math.max(0, ...project.clips.map((clip) => clip.start + clip.duration));
}
export function canPlace(project, trackId, start, duration, exceptId) {
  return Number.isFinite(start) && start >= 0 && Number.isFinite(duration) && duration >= MIN_CLIP &&
    TRACKS.some((track) => track.id === trackId) &&
    !project.clips.some((clip) => clip.id !== exceptId && clip.trackId === trackId &&
      start < clip.start + clip.duration - 0.0001 && start + duration > clip.start + 0.0001);
}
export function nextStart(project, trackId) {
  return Math.max(0, ...project.clips.filter((clip) => clip.trackId === trackId).map((clip) => clip.start + clip.duration));
}
export function reduceProject(project, action) {
  const clip = project.clips.find((item) => item.id === action.id);
  switch (action.type) {
    case "insert": {
      const asset = action.asset;
      const kind = action.text != null ? "text" : asset?.type;
      const track = TRACKS.find((item) => item.id === action.trackId);
      if (!action.id || project.clips.some((item) => item.id === action.id) || !track ||
          track.type !== trackTypeFor(kind) || !canPlace(project, track.id, action.start, action.duration) ||
          (kind !== "text" && !asset?.id)) return project;
      const assets = asset && !project.assets.some((item) => item.id === asset.id) ? [...project.assets, asset] : project.assets;
      const added = { id: action.id, trackId: track.id, start: action.start, duration: action.duration, offset: 0,
        ...(kind === "text" ? { text: String(action.text) } : { assetId: asset.id }) };
      return { ...project, assets, clips: [...project.clips, added] };
    }
    case "remove":
      return clip ? { ...project, clips: project.clips.filter((item) => item.id !== clip.id) } : project;
    case "move": {
      if (!clip) return project;
      const oldTrack = TRACKS.find((track) => track.id === clip.trackId);
      const newTrack = TRACKS.find((track) => track.id === action.trackId);
      if (oldTrack?.type !== newTrack?.type || !canPlace(project, action.trackId, action.start, clip.duration, clip.id)) return project;
      return { ...project, clips: project.clips.map((item) => item.id === clip.id ? { ...item, trackId: action.trackId, start: action.start } : item) };
    }
    case "trim": {
      if (!clip || !Number.isFinite(action.offset) || action.offset < 0 ||
          !canPlace(project, clip.trackId, clip.start, action.duration, clip.id)) return project;
      const asset = project.assets.find((item) => item.id === clip.assetId);
      if (asset?.duration && ["video", "audio"].includes(asset.type) && action.offset + action.duration > asset.duration + 0.001) return project;
      return { ...project, clips: project.clips.map((item) => item.id === clip.id ? { ...item, duration: action.duration, offset: action.offset } : item) };
    }
    case "split": {
      if (!clip || !Number.isFinite(action.time) || !action.newId || project.clips.some((item) => item.id === action.newId)) return project;
      const left = action.time - clip.start;
      const right = clip.duration - left;
      if (left < MIN_CLIP || right < MIN_CLIP) return project;
      return { ...project, clips: project.clips.flatMap((item) => item.id === clip.id ? [
        { ...clip, duration: left }, { ...clip, id: action.newId, start: action.time, duration: right, offset: clip.offset + left }
      ] : [item]) };
    }
    case "update": {
      if (!clip || !canPlace(project, clip.trackId, action.start, action.duration, clip.id) ||
          !Number.isFinite(action.offset) || action.offset < 0) return project;
      const asset = project.assets.find((item) => item.id === clip.assetId);
      if (asset?.duration && ["video", "audio"].includes(asset.type) && action.offset + action.duration > asset.duration + 0.001) return project;
      if (clip.text != null && !String(action.text ?? "").trim()) return project;
      const updated = { ...clip, start: action.start, duration: action.duration, offset: action.offset,
        ...(clip.text != null ? { text: String(action.text).trim() } : {}) };
      if (Object.keys(updated).every((key) => updated[key] === clip[key])) return project;
      return { ...project, clips: project.clips.map((item) => item.id === clip.id ? updated : item) };
    }
    case "duplicate":
      if (!clip || !action.newId || project.clips.some((item) => item.id === action.newId)) return project;
      if (!canPlace(project, clip.trackId, clip.start + clip.duration, clip.duration)) return project;
      return { ...project, clips: [...project.clips, { ...clip, id: action.newId, start: clip.start + clip.duration }] };
    case "rippleDelete":
      if (!clip) return project;
      return { ...project, clips: project.clips
        .filter((item) => item.id !== clip.id)
        .map((item) => item.trackId === clip.trackId && item.start >= clip.start + clip.duration
          ? { ...item, start: item.start - clip.duration } : item) };
    case "aspect":
      return ASPECTS.includes(action.value) && action.value !== project.aspect ? { ...project, aspect: action.value } : project;
    case "title":
      return typeof action.value === "string" && action.value.trim() && action.value.trim() !== project.title
        ? { ...project, title: action.value.trim() } : project;
    default: return project;
  }
}
export function createEditorState(project = createProject()) {
  return { project, past: [], future: [], selectedId: null };
}
export function editorReducer(state, action) {
  if (action.type === "select") return { ...state, selectedId: action.id };
  if (action.type === "load") return createEditorState(action.project);
  if (action.type === "undo" && state.past.length) {
    return { ...state, project: state.past.at(-1), past: state.past.slice(0, -1), future: [state.project, ...state.future], selectedId: null };
  }
  if (action.type === "redo" && state.future.length) {
    return { ...state, project: state.future[0], past: [...state.past, state.project], future: state.future.slice(1), selectedId: null };
  }
  const project = reduceProject(state.project, action);
  if (project === state.project) return state;
  const selectedId = action.type === "insert" ? action.id : action.type === "remove" ? null : state.selectedId;
  return { project, past: [...state.past.slice(-49), state.project], future: [], selectedId };
}
