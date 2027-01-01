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
import { exportCroppedImage } from "./imageEditor.js";
import { decodeAudioFile, segmentsToSrt, segmentsToVtt } from "./stt.js";
import { exportCanvasWebm } from "./exportWebm.js";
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
  const [photoRatio, setPhotoRatio] = useState("16:9");
  const [photoBlob, setPhotoBlob] = useState(null);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionResult, setVisionResult] = useState(null);
  const [ttsText, setTtsText] = useState("");
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsUrl, setTtsUrl] = useState("");
  const [sttBusy, setSttBusy] = useState(false);
  const [sttProgress, setSttProgress] = useState("");
  const [segments, setSegments] = useState([]);
  const [exportBusy, setExportBusy] = useState(false);
  const [videoPrompt, setVideoPrompt] = useState("");
  const [videoJob, setVideoJob] = useState(null);
  const [videoBusy, setVideoBusy] = useState(false);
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
      const dimensions = photoRatio === "9:16" ? [720, 1280] :
        photoRatio === "1:1" ? [1024, 1024] : [1280, 720];
      const result = await generatePollinations(photoPrompt, { width: dimensions[0], height: dimensions[1] });
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoBlob(result.blob);
      setPhotoUrl(URL.createObjectURL(result.blob));
    } catch (error) {
      setNotice(error?.message === "pollinations_rate_limit"
        ? "تم تجاوز حد Pollinations مؤقتاً. انتظر لحظة ثم أعد المحاولة."
        : "تعذر إنشاء الصورة مباشرة. يمكن معاودة المحاولة لاحقاً.");
    } finally { setPhotoBusy(false); }
  }

  async function addGeneratedPhoto() {
    if (!photoBlob) return;
    const id = makeId();
    await services.putMedia(id, photoBlob);
    const ratio = photoRatio === "9:16" ? "9:16" : photoRatio === "1:1" ? "1:1" : "16:9";
    insertAsset({ id, type: "image", title: `Pollinations - ${photoPrompt.trim()}`, duration: 5,
      storage: "local", width: ratio === "9:16" ? 720 : ratio === "1:1" ? 1024 : 1280,
      height: ratio === "9:16" ? 1280 : ratio === "1:1" ? 1024 : 720,
      metadata: { provider: "Pollinations", prompt: photoPrompt.trim(), license: "User-generated" } });
  }

  function downloadPhoto() {
    if (!photoUrl || !photoBlob) return;
    const dimensions = photoRatio === "9:16" ? [720, 1280] :
      photoRatio === "1:1" ? [1024, 1024] : [1280, 720];
    exportCroppedImage(photoBlob, { ratio: dimensions[0] / dimensions[1], width: dimensions[0], height: dimensions[1] })
      .then((blob) => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `galaxa-${Date.now()}.${blob.type === "image/jpeg" ? "jpg" : "png"}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }).catch(() => setNotice("تعذر تصدير الصورة."));
  }

  async function analyzeImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setNotice("صيغة الصورة غير مدعومة للتحليل.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setNotice("الصورة أكبر من الحد المسموح 20 ميجابايت.");
      return;
    }
    setVisionBusy(true);
    setVisionResult(null);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(new Error("image_read_failed"));
        reader.readAsDataURL(file);
      });
      const response = await fetch("/api/vision/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ image: { mimeType: file.type, data }, prompt: "Describe this image and extract any visible text." })
      });
      if (!response.ok) throw new Error(`vision_${response.status}`);
      setVisionResult((await response.json()).data);
    } catch (error) {
      setNotice(error?.message === "vision_401" ? "التحليل يتطلب إعداد مصادقة Base44 والخادم." : "تعذر تحليل الصورة.");
    } finally { setVisionBusy(false); }
  }

  async function synthesizeSpeech() {
    if (!ttsText.trim() || ttsBusy) return;
    setTtsBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/tts/synthesize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: ttsText, voice: "ar-SA-ZariyahNeural", rate: 0, pitch: 0, volume: 100 })
      });
      if (!response.ok) throw new Error("tts_failed");
      const blob = await response.blob();
      if (!blob.size) throw new Error("tts_empty");
      if (ttsUrl) URL.revokeObjectURL(ttsUrl);
      setTtsUrl(URL.createObjectURL(blob));
    } catch (error) {
      setNotice(error?.message === "tts_failed" ? "مزود تحويل النص إلى كلام غير متاح حالياً." : "تعذر إنشاء الصوت.");
    } finally { setTtsBusy(false); }
  }

  async function transcribeFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || sttBusy) return;
    if (file.size > 500 * 1024 * 1024) {
      setNotice("الملف أكبر من الحد الآمن للتفريغ المحلي 500 ميجابايت.");
      return;
    }
    setSttBusy(true);
    setSegments([]);
    setSttProgress("قراءة ومعالجة الصوت…");
    let worker;
    try {
      const audio = await decodeAudioFile(file);
      worker = new Worker(new URL("./whisper.worker.js", import.meta.url), { type: "module" });
      await new Promise((resolve, reject) => {
        const id = makeId();
        worker.onmessage = (message) => {
          if (message.data.id !== id) return;
          if (message.data.type === "loaded") resolve();
          if (message.data.type === "progress") setSttProgress(`تحميل النموذج ${Math.round(message.data.progress || 0)}%`);
          if (message.data.type === "error") reject(new Error(message.data.error));
        };
        worker.postMessage({ id, type: "load", data: { model: "auto" } });
      });
      const transcribed = await new Promise((resolve, reject) => {
        const id = makeId();
        worker.onmessage = (message) => {
          if (message.data.id !== id) return;
          if (message.data.type === "result") resolve(message.data.segments);
          if (message.data.type === "progress") setSttProgress(`تفريغ الصوت ${Math.round(message.data.progress || 0)}%`);
          if (message.data.type === "error") reject(new Error(message.data.error));
        };
        worker.postMessage({ id, type: "transcribe", data: { audio, language: null } }, [audio.buffer]);
      });
      setSegments(transcribed);
      setSttProgress(transcribed.length ? `اكتمل التفريغ — ${transcribed.length} مقاطع` : "لم تُكتشف مقاطع نصية.");
    } catch (error) {
      setNotice(error?.message?.includes("decode")
        ? "تعذر استخراج الصوت. جرّب ملفاً بدعم متصفح أو صيغة MP3/WAV/M4A."
        : "تعذر تشغيل التفريغ المحلي.");
      setSttProgress("");
    } finally {
      worker?.terminate();
      setSttBusy(false);
    }
  }

  function insertSubtitleSegments() {
    if (!segments.length) return;
    for (const segment of segments) {
      dispatch({ type: "insert", id: makeId(), text: segment.text, trackId: "text-1",
        start: segment.start, duration: Math.max(0.1, segment.end - segment.start) }, true);
    }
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
  async function submitVideoJob() {
    if (!videoPrompt.trim() || videoBusy) return;
    setVideoBusy(true);
    setNotice("");
    try {
      const requestId = makeId();
      const response = await fetch("/api/video/jobs", {
        method: "POST",
        headers: { "content-type": "application/json", "x-request-id": requestId },
        body: JSON.stringify({ prompt: videoPrompt.trim(), requestId })
      });
      if (!response.ok) throw new Error(`video_${response.status}`);
      setVideoJob((await response.json()).data);
    } catch (error) {
      setNotice(error?.message === "video_503"
        ? "خدمة Kaggle غير مهيأة: يلزم KAGGLE_USERNAME وKAGGLE_KEY وKAGGLE_KERNEL_SLUG."
        : "تعذر إرسال مهمة إنشاء الفيديو.");
    } finally { setVideoBusy(false); }
  }
  async function exportProject() {
    if (!duration || exportBusy) return;
    setExportBusy(true);
    setNotice("");
    try {
      const [width, height] = project.aspect === "9:16" ? [720, 1280] :
        project.aspect === "1:1" ? [1024, 1024] : [1280, 720];
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas_unavailable");
      const imageCache = new Map();
      await Promise.all(project.assets.filter((asset) => asset.type === "image").map(async (asset) => {
        const url = asset.storage === "local" ? urls[asset.id] : asset.url;
        if (!url) return;
        const image = new Image();
        await new Promise((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("export_image_failed"));
          image.src = url;
        });
        imageCache.set(asset.id, image);
      }));
      let frameTime = 0;
      const frame = () => {
        context.fillStyle = "#09090e";
        context.fillRect(0, 0, width, height);
        for (const clip of project.clips) {
          if (frameTime < clip.start || frameTime >= clip.start + clip.duration) continue;
          const asset = project.assets.find((item) => item.id === clip.assetId);
          if (clip.text != null) {
            context.fillStyle = "#ffffff";
            context.font = "bold 48px system-ui";
            context.textAlign = "center";
            context.fillText(clip.text, width / 2, height / 2);
            continue;
          }
          if (!asset || asset.type !== "image") continue;
          const image = imageCache.get(asset.id);
          if (image) context.drawImage(image, 0, 0, width, height);
        }
      };
      const interval = setInterval(() => { frameTime += 1 / 30; frame(); }, 1000 / 30);
      let blob;
      try {
        blob = await exportCanvasWebm(canvas, { durationMs: Math.ceil(duration * 1000), frameRate: 30 });
      } finally {
        clearInterval(interval);
      }
      if (!blob.size) throw new Error("empty_export");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${project.title || "galaxa"}.webm`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setNotice("تم إنشاء ملف WebM من الخط الزمني.");
    } catch (error) {
      setNotice(error?.message === "WebM capture is not supported"
        ? "متصفحك لا يدعم تصدير WebM."
        : "تعذر تصدير الخط الزمني.");
    } finally { setExportBusy(false); }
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
        <select value={photoRatio} onChange={(event) => setPhotoRatio(event.target.value)} aria-label="نسبة الصورة">
          <option value="16:9">16:9 — أفقي</option>
          <option value="9:16">9:16 — عمودي</option>
          <option value="1:1">1:1 — مربع</option>
        </select>
        <button disabled={photoBusy || !photoPrompt.trim()}>{photoBusy ? "جارٍ الإنشاء…" : "إنشاء مجانية"}</button>
      </form>
      {photoUrl && <div className="photo-result">
        <img className="photo-preview" src={photoUrl} alt="معاينة الصورة المنشأة" />
        <div className="studio-actions">
          <button type="button" onClick={downloadPhoto}>تنزيل الصورة</button>
          <button type="button" onClick={addGeneratedPhoto}>إضافة إلى أصول المشروع</button>
        </div>
      </div>}
      <div className="studio-text-form">
        <label className="studio-file">تحليل صورة بالذكاء الاصطناعي
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={visionBusy} onChange={analyzeImage} />
        </label>
      </div>
      {visionBusy && <p role="status">جارٍ تحليل الصورة…</p>}
      {visionResult && <div className="vision-result">
        <p><strong>الوصف:</strong> {visionResult.description}</p>
        {visionResult.visibleText && <p><strong>النص الظاهر:</strong> {visionResult.visibleText}</p>}
        {visionResult.suggestedPrompt && <p><strong>Prompt مقترح:</strong> {visionResult.suggestedPrompt}</p>}
        {!!visionResult.tags?.length && <p><strong>الوسوم:</strong> {visionResult.tags.join("، ")}</p>}
        {visionResult.suggestedPrompt && <button type="button" onClick={() => setPhotoPrompt(visionResult.suggestedPrompt)}>إعادة الاستخدام كـ Prompt</button>}
      </div>}
    </section>}
    {studioTab === "Audio" && <section className="studio-panel" dir="rtl">
      <div className="studio-panel-heading"><h2>استوديو الصوت</h2></div>
      <div className="studio-text-form">
        <textarea value={ttsText} onChange={(event) => setTtsText(event.target.value)} placeholder="اكتب النص لتحويله إلى كلام" aria-label="نص التحويل إلى كلام" />
        <button type="button" disabled={ttsBusy || !ttsText.trim()} onClick={synthesizeSpeech}>{ttsBusy ? "جارٍ الإنشاء…" : "إنشاء صوت"}</button>
      </div>
      {ttsUrl && <audio controls src={ttsUrl} preload="metadata" />}
      <div className="studio-text-form">
        <label className="studio-file">تفريغ صوت أو فيديو محلياً
          <input type="file" accept="audio/*,video/mp4,video/webm,video/quicktime" disabled={sttBusy} onChange={transcribeFile} />
        </label>
      </div>
      {sttBusy && <p role="status">{sttProgress}</p>}
      {!!segments.length && <div className="subtitle-result">
        <button type="button" onClick={() => navigator.clipboard?.writeText(segments.map((segment) => segment.text).join("\n"))}>نسخ النص</button>
        <button type="button" onClick={() => {
          const blob = new Blob([segmentsToSrt(segments)], { type: "application/x-subrip" });
          const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "captions.srt"; link.click();
        }}>تنزيل SRT</button>
        <button type="button" onClick={() => {
          const blob = new Blob([segmentsToVtt(segments)], { type: "text/vtt" });
          const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "captions.vtt"; link.click();
        }}>تنزيل VTT</button>
        <button type="button" onClick={insertSubtitleSegments}>إضافة إلى الخط الزمني</button>
        <ol>{segments.map((segment, index) => <li key={index}>{segment.start.toFixed(2)}–{segment.end.toFixed(2)}: {segment.text}</li>)}</ol>
      </div>}
    </section>}
    {studioTab === "3D" && <section className="studio-panel" dir="rtl">
      <h2>استوديو 3D</h2><p>ابحث في مكتبة Poly Haven وambientCG وSketchfab وSmithsonian وNASA. التفصيل والترخيص محفوظان قبل الاستيراد.</p>
    </section>}
    {studioTab === "Video" && <section className="studio-panel" dir="rtl">
      <div className="studio-panel-heading"><h2>إنشاء الفيديو عبر Kaggle</h2></div>
      <form className="studio-text-form" onSubmit={(event) => { event.preventDefault(); submitVideoJob(); }}>
        <input value={videoPrompt} onChange={(event) => setVideoPrompt(event.target.value)} placeholder="اكتب وصف الفيديو" aria-label="وصف الفيديو" />
        <button disabled={videoBusy || !videoPrompt.trim()}>{videoBusy ? "جارٍ الإرسال…" : "إرسال مهمة"}</button>
      </form>
      {videoJob && <p role="status">المهمة {videoJob.id}: {videoJob.state}</p>}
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
      <button type="button" disabled={!duration || exportBusy} onClick={exportProject}>
        {exportBusy ? "جارٍ تصدير WebM…" : "تصدير الخط الزمني كـ WebM"}
      </button>
    </section>
  </main>;
}
