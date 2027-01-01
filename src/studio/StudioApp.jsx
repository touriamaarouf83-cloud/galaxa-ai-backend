import React, { useEffect, useMemo, useRef, useState } from "react";
import StockMediaBrowser from "../services/components/stock/StockMediaBrowser.jsx";
import { buildYouTubeCredits } from "../services/stock/credits.js";
import { createEditorState, editorReducer, projectDuration, nextStart, trackTypeFor, ASPECTS } from "./model.js";
import { studioServices } from "./services.js";
import { mediaType, readDuration } from "./media.js";
import Preview from "./Preview.jsx";
import Timeline from "./Timeline.jsx";
import ClipInspector from "./ClipInspector.jsx";
import NovaPanel from "./NovaPanel.jsx";
import ProjectMedia from "./ProjectMedia.jsx";
import { generatePollinations } from "../services/pollinations.js";
import "./studio.css";

const makeId = () => globalThis.crypto.randomUUID();
const defaultTrack = { visual: "video-1", audio: "audio-1", text: "text-1" };

export default function StudioApp({ services: overrides }) {
  const services = useMemo(() => studioServices(overrides), [overrides]);
  const [editor, setEditor] = useState(createEditorState);
  const editorRef = useRef(editor);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [urls, setUrls] = useState({});
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [library, setLibrary] = useState(false);
  const [credits, setCredits] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [studioTab, setStudioTab] = useState("Video");
  const [photoPrompt, setPhotoPrompt] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const saveQueue = useRef(Promise.resolve());
  const { project, selectedId } = editor;
  const selected = project.clips.find((clip) => clip.id === selectedId);
  const duration = projectDuration(project);

  function dispatch(action, report = false) {
    const previous = editorRef.current;
    const next = editorReducer(previous, action);
    if (next === previous) {
      if (report) setNotice("تعذر تطبيق الإجراء. تحقق من المدة أو موضع المقطع وتداخل المسارات.");
      return false;
    }
    editorRef.current = next;
    setEditor(next);
    if (report) setNotice("");
    return true;
  }
  function seek(time) {
    const value = Math.max(0, time);
    playheadRef.current = value;
    setPlayhead(value);
  }
  useEffect(() => {
    let live = true;
    setLoaded(false);
    services.loadProject().then((saved) => {
      if (!live) return;
      if (saved?.version === 1 && Array.isArray(saved.clips) && Array.isArray(saved.assets)) {
        dispatch({ type: "load", project: saved });
      }
      setLoaded(true);
    }).catch(() => {
      if (live) setLoadError(true);
    });
    return () => { live = false; };
  }, [services]);
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current.catch(() => {}).then(() => services.saveProject(project))
        .catch(() => setNotice("تعذر حفظ المشروع محلياً."));
    }, 350);
    return () => clearTimeout(timer);
  }, [project, loaded, services]);
  useEffect(() => {
    let live = true;
    const created = [];
    Promise.all(project.assets.filter((asset) => asset.storage === "local").map(async (asset) => {
      const file = await services.getMedia(asset.id);
      if (!file || !live) return null;
      const url = URL.createObjectURL(file);
      created.push(url);
      return [asset.id, url];
    })).then((entries) => {
      if (live) setUrls(Object.fromEntries(entries.filter(Boolean)));
    }).catch(() => { if (live) setNotice("تعذر تحميل بعض ملفات المشروع."); });
    return () => { live = false; created.forEach((url) => URL.revokeObjectURL(url)); };
  }, [project.assets, services]);
  useEffect(() => {
    if (!playing) return;
    let frame;
    let last = performance.now();
    function tick(now) {
      const time = playheadRef.current + (now - last) / 1000;
      last = now;
      if (time >= duration) {
        seek(duration);
        setPlaying(false);
        return;
      }
      seek(time);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  async function generatePhoto() {
    if (!photoPrompt.trim() || photoBusy) return;
    setPhotoBusy(true);
    setNotice("");
    try {
      const result = await generatePollinations(photoPrompt, {
        width: project.aspect === "9:16" ? 720 : 1280,
        height: project.aspect === "9:16" ? 1280 : project.aspect === "1:1" ? 1024 : 720
      });
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(result.blob));
    } catch (error) {
      setNotice(error?.message === "pollinations_rate_limit"
        ? "تم تجاوز حد Pollinations مؤقتاً. انتظر لحظة ثم أعد المحاولة."
        : "تعذر إنشاء الصورة مباشرة. يمكن معاودة المحاولة لاحقاً.");
    } finally { setPhotoBusy(false); }
  }

  function insertAsset(asset, trackId, start) {
    const type = trackTypeFor(asset.type);
    if (!type) return;
    const target = trackId || defaultTrack[type];
    const current = editorRef.current.project;
    const length = Number.isFinite(asset.duration) && asset.duration >= 0.1 ? asset.duration : 5;
    dispatch({ type: "insert", id: makeId(), asset, trackId: target,
      start: start ?? nextStart(current, target), duration: length }, true);
  }
  function selectStock(media, trackId, start) {
    if (media.assetFamily === "3d") return;
    insertAsset({ id: media.id, type: media.type, title: media.title, duration: media.duration,
      url: media.downloadUrl || media.previewUrl, storage: "remote", attributionText: media.attributionText,
      creator: media.creator, source: media.source, license: media.license }, trackId, start);
  }
  async function importFiles(event) {
    const files = [...event.target.files];
    event.target.value = "";
    if (!loaded || importing) return;
    setImporting(true);
    try {
      for (const file of files) {
        const type = mediaType(file);
        if (!type) { setNotice("نوع الملف غير مدعوم."); continue; }
        const id = makeId();
        const duration = await readDuration(file, type);
        await services.putMedia(id, file);
        insertAsset({ id, type, title: file.name, duration, storage: "local" });
      }
    } catch { setNotice("تعذر استيراد الملف أو حفظه."); }
    finally { setImporting(false); }
  }
  function addText(event) {
    event.preventDefault();
    if (!textInput.trim()) return;
    const current = editorRef.current.project;
    if (dispatch({ type: "insert", id: makeId(), text: textInput.trim(), trackId: "text-1",
      start: nextStart(current, "text-1"), duration: 5 }, true)) setTextInput("");
  }
  function togglePlay() {
    if (!duration) return;
    if (!playing && playheadRef.current >= duration) seek(0);
    setPlaying(!playing);
  }
  function split() {
    dispatch({ type: "split", id: selectedId, time: playheadRef.current, newId: makeId() }, true);
  }
  if (!loaded) return <main className="studio-app" dir="rtl" lang="ar" role="status">
    {loadError ? "تعذر تحميل المشروع المحفوظ. أعد تحميل الصفحة قبل تعديل المشروع." : "جارٍ تحميل المشروع…"}
  </main>;
  return <main className="studio-app" dir="rtl" lang="ar">
    <header className="studio-header">
      <div><span className="studio-eyebrow">GALAXA STUDIO</span>
        <input className="studio-title" aria-label="اسم المشروع" defaultValue={project.title} key={project.title}
          onBlur={(e) => dispatch({ type: "title", value: e.target.value })} />
      </div>
      <nav className="studio-tabs" aria-label="Studio workspaces">
        {["Video", "Photo", "Audio", "3D"].map((tab) => <button key={tab} type="button"
          className={studioTab === tab ? "active" : ""} aria-pressed={studioTab === tab}
          onClick={() => setStudioTab(tab)}>{tab}</button>)}
      </nav>
      <div className="studio-actions">
        <button onClick={() => setLibrary(!library)} aria-expanded={library}>{library ? "إغلاق المكتبة" : "مكتبة الوسائط"}</button>
        <label className="studio-file">استيراد ملفات
          <input type="file" accept="image/*,video/*,audio/*" multiple disabled={!loaded || importing} onChange={importFiles} />
        </label>
      </div>
    </header>
    {notice && <div className="studio-notice" role="status">{notice} <button onClick={() => setNotice("")}>إغلاق</button></div>}
    {!loaded && <p role="status">جارٍ تحميل المشروع…</p>}
    {studioTab === "Photo" && <section className="studio-panel photo-studio" dir="rtl">
      <div className="studio-panel-heading"><h2>إنشاء وتحرير الصورة</h2></div>
      <form className="studio-text-form" onSubmit={(event) => { event.preventDefault(); generatePhoto(); }}>
        <input value={photoPrompt} onChange={(event) => setPhotoPrompt(event.target.value)} placeholder="اكتب وصف الصورة" aria-label="وصف الصورة" />
        <button disabled={photoBusy || !photoPrompt.trim()}>{photoBusy ? "جارٍ الإنشاء…" : "إنشاء مجانية"}</button>
      </form>
      {photoUrl && <img className="photo-preview" src={photoUrl} alt="معاينة الصورة المنشأة" />}
    </section>}
    {studioTab === "Audio" && <section className="studio-panel" dir="rtl">
      <h2>استوديو الصوت</h2><p>استيراد الصوت، تحويل النص إلى كلام، والتفريغ المحلي متاحان من مكتبة الأدوات.</p>
    </section>}
    {studioTab === "3D" && <section className="studio-panel" dir="rtl">
      <h2>استوديو 3D</h2><p>ابحث في مكتبة Poly Haven وambientCG وSketchfab وSmithsonian وNASA. التفصيل والترخيص محفوظان قبل الاستيراد.</p>
    </section>}
    <div className="studio-workspace">
      <section className="studio-panel studio-canvas">
        <div className="studio-panel-heading"><h2>المعاينة</h2>
          <label>نسبة العرض <select value={project.aspect} onChange={(e) => dispatch({ type: "aspect", value: e.target.value })}>
            {ASPECTS.map((aspect) => <option key={aspect}>{aspect}</option>)}
          </select></label>
        </div>
        <Preview project={project} urls={urls} playhead={playhead} playing={playing} />
        <div className="studio-transport" dir="ltr">
          <button onClick={() => { setPlaying(false); seek(0); }}>↤</button>
          <button onClick={togglePlay} disabled={!duration}>{playing ? "إيقاف" : "تشغيل"}</button>
          <input type="range" aria-label="موضع التشغيل" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(playhead, Math.max(1, duration))}
            onChange={(e) => seek(Number(e.target.value))} />
          <output>{playhead.toFixed(1)} / {duration.toFixed(1)}s</output>
        </div>
      </section>
      <NovaPanel project={project} selectedId={selectedId} playhead={playhead} askNova={services.askNova}
        makeId={makeId} onAction={(action) => dispatch(action, true)} />
    </div>
    {library && <section className="studio-library"><StockMediaBrowser onSelectMedia={(media) => selectStock(media)} /></section>}
    <ProjectMedia assets={project.assets} onAdd={(asset) => insertAsset(asset)} />
    <section className="studio-panel">
      <div className="studio-panel-heading"><h2>الخط الزمني</h2>
        <div className="studio-actions">
          <button disabled={!editor.past.length} onClick={() => dispatch({ type: "undo" })}>تراجع</button>
          <button disabled={!editor.future.length} onClick={() => dispatch({ type: "redo" })}>إعادة</button>
          <button disabled={!selected} onClick={split}>تقسيم عند المؤشر</button>
          <button disabled={!selected} onClick={() => dispatch({ type: "remove", id: selectedId }, true)}>حذف</button>
        </div>
      </div>
      <Timeline project={project} selectedId={selectedId} playhead={playhead} onSeek={seek}
        onSelect={(id) => dispatch({ type: "select", id })}
        onMove={(id, trackId, start) => dispatch({ type: "move", id, trackId, start }, true)}
        onDropAsset={selectStock}
        onProjectAsset={(id, trackId, start) => {
          const asset = editorRef.current.project.assets.find((item) => item.id === id);
          if (asset) insertAsset(asset, trackId, start);
        }} />
      {selected && <ClipInspector key={[selected.id, selected.start, selected.duration, selected.offset, selected.text].join(":")}
        clip={selected} onUpdate={(action) => dispatch(action, true)} />}
      <form className="studio-text-form" onSubmit={addText}>
        <input value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="نص جديد" aria-label="نص جديد" />
        <button disabled={!textInput.trim()}>إضافة نص</button>
      </form>
      <button onClick={() => setCredits(!credits)}>{credits ? "إخفاء نسب المصادر" : "عرض نسب المصادر"}</button>
      {credits && <pre className="studio-credits" dir="auto">{buildYouTubeCredits(project.clips.map((clip) => project.assets.find((asset) => asset.id === clip.assetId)).filter((asset) => asset?.storage === "remote")) || "لا توجد مصادر خارجية مستخدمة."}</pre>}
    </section>
  </main>;
}
