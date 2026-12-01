import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";

interface StageEvent {
  step: number;
  total: number;
  id: string;
  label: string;
}

interface Segment {
  start: number;
  end: number;
  speaker: string;
  source_text: string;
  km_text: string;
}

interface PipelineResult {
  outputVideo: string | null;
  translatedJson: string | null;
  subtitlesPath: string | null;
  segments: Segment[] | null;
}

interface EnvStatus {
  pythonOk: boolean;
  pythonPath: string;
  ffmpegOk: boolean;
  pipelineOk: boolean;
  projectRoot: string;
}

interface PreviewResult {
  wavPath: string;
  duration: number;
  tempo: number;
}

const STAGES = [
  { step: 1, id: "m1", name: "Transcribe" },
  { step: 2, id: "m2", name: "Translate" },
  { step: 3, id: "m3", name: "Khmer TTS" },
  { step: 4, id: "m4", name: "Merge" },
];

const EDGE_VOICES = [
  { id: "km-KH-SreymomNeural", label: "Sreymom (Female)" },
  { id: "km-KH-PisethNeural", label: "Piseth (Male)" },
];

export default function App() {
  const [videoPath, setVideoPath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [asrModel, setAsrModel] = useState("base");
  const [sourceLang, setSourceLang] = useState("auto");
  const [diarize, setDiarize] = useState(false);
  const [numSpeakers, setNumSpeakers] = useState("");
  const [translateBackend, setTranslateBackend] = useState("mymemory");
  const [ttsBackend, setTtsBackend] = useState("edge");
  const [ttsVoice, setTtsVoice] = useState("km-KH-SreymomNeural");
  const [bgVolume, setBgVolume] = useState(0);
  const [duck, setDuck] = useState(false);
  const [subtitleFormat, setSubtitleFormat] = useState("none");
  const [dualSubtitles, setDualSubtitles] = useState(false);
  const [burnSubtitles, setBurnSubtitles] = useState(false);

  const [translatedJsonPath, setTranslatedJsonPath] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [customSpeakers, setCustomSpeakers] = useState<string[]>([]);
  const [speakerVoices, setSpeakerVoices] = useState<Record<string, string>>({
    SPEAKER_00: "km-KH-SreymomNeural",
  });

  const [running, setRunning] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [statusLabel, setStatusLabel] = useState("Ready");
  const [logs, setLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [finishedVideo, setFinishedVideo] = useState("");
  const [finishedSubtitles, setFinishedSubtitles] = useState("");
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [previewingIdx, setPreviewingIdx] = useState<number | null>(null);
  const [previewMeta, setPreviewMeta] = useState<
    Record<number, { duration: number; tempo: number }>
  >({});

  const logEndRef = useRef<HTMLDivElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const speakers = useMemo(() => {
    const set = new Set<string>(["SPEAKER_00", ...customSpeakers]);
    for (const seg of segments) {
      if (seg.speaker) set.add(seg.speaker);
    }
    return Array.from(set).sort();
  }, [segments, customSpeakers]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  useEffect(() => {
    void invoke<EnvStatus>("check_environment")
      .then((status) => setEnvStatus(status))
      .catch(() => {});

    const unlistenStage = listen<StageEvent>("pipeline-stage", (event) => {
      setCurrentStep(event.payload.step);
      setStatusLabel(event.payload.label);
      setLogs((prev) => [
        ...prev,
        `[${event.payload.step}/${event.payload.total}] ${event.payload.label}`,
      ]);
    });

    const unlistenLog = listen<string>("pipeline-log", (event) => {
      setLogs((prev) => [...prev, event.payload]);
    });

    return () => {
      void unlistenStage.then((fn) => fn());
      void unlistenLog.then((fn) => fn());
    };
  }, []);

  function syncSpeakerDefaults(loadedSegments: Segment[]) {
    setSpeakerVoices((prev) => {
      const next = { ...prev };
      for (const seg of loadedSegments) {
        const spk = seg.speaker || "SPEAKER_00";
        if (!next[spk]) {
          next[spk] = spk === "SPEAKER_01" ? "km-KH-PisethNeural" : ttsVoice;
        }
      }
      return next;
    });
  }

  async function handlePickVideo() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Video", extensions: ["mp4", "mov", "mkv", "avi", "webm"] }],
    });
    if (typeof selected === "string") {
      setVideoPath(selected);
      if (!outputPath) {
        setOutputPath(selected.replace(/\.[^/.]+$/, "") + "_dubbed_km.mp4");
      }
      setErrorMsg("");
    }
  }

  async function handlePickOutput() {
    const selected = await save({
      defaultPath: outputPath || "dubbed_km.mp4",
      filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
    });
    if (typeof selected === "string") {
      setOutputPath(selected);
    }
  }

  async function handleLoadTranslatedJson() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (typeof selected !== "string") return;

    try {
      const data = await invoke<{ source_video?: string; segments?: Segment[] }>(
        "load_translated_json",
        { path: selected },
      );
      const loaded = Array.isArray(data.segments) ? data.segments : [];
      setTranslatedJsonPath(selected);
      setSegments(loaded);
      syncSpeakerDefaults(loaded);
      if (data.source_video && !videoPath) {
        setVideoPath(data.source_video);
        setOutputPath(data.source_video.replace(/\.[^/.]+$/, "") + "_dubbed_km.mp4");
      }
      setCurrentStep(2);
      setStatusLabel(`Loaded ${loaded.length} segment(s)`);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }

  async function runPipeline(mode: "full" | "prepare" | "render") {
    if (!videoPath.trim()) {
      setErrorMsg("Please choose an input video first.");
      return;
    }

    setRunning(true);
    setErrorMsg("");
    if (mode !== "render") {
      setFinishedVideo("");
    }
    setFinishedSubtitles("");
    setCurrentStep(mode === "render" ? 2 : 0);
    setStatusLabel(
      mode === "prepare"
        ? "Transcribing & translating..."
        : mode === "render"
          ? "Saving edits & rendering Khmer dub..."
          : "Starting Python pipeline...",
    );
    setLogs([]);

    try {
      let jsonPath = translatedJsonPath.trim() || null;
      if (mode === "render") {
        if (!jsonPath) {
          throw new Error("Prepare or load translated_km.json before rendering.");
        }
        await invoke("save_translated_segments", {
          path: jsonPath,
          segments,
        });
      }

      const result = await invoke<PipelineResult>("run_dubbing_pipeline", {
        options: {
          videoPath,
          outputPath: outputPath.trim() || null,
          mode,
          translatedJsonPath: jsonPath,
          asrModel,
          sourceLang: sourceLang === "auto" ? null : sourceLang,
          diarize,
          numSpeakers:
            diarize && numSpeakers ? Number.parseInt(numSpeakers, 10) : null,
          translateBackend,
          ttsBackend,
          voice: ttsVoice,
          speakerVoices: ttsBackend === "edge" ? speakerVoices : null,
          bgVolume,
          duck: bgVolume > 0 && duck,
          subtitleFormat: subtitleFormat === "none" ? null : subtitleFormat,
          dualSubtitles,
          burnSubtitles,
        },
      });

      if (mode === "prepare") {
        const loaded = result.segments ?? [];
        setTranslatedJsonPath(result.translatedJson ?? "");
        setSegments(loaded);
        syncSpeakerDefaults(loaded);
        setCurrentStep(2);
        setStatusLabel(`Ready to edit (${loaded.length} segment(s))`);
      } else {
        setCurrentStep(4);
        setStatusLabel("Dubbing complete");
        setFinishedVideo(result.outputVideo ?? "");
        setFinishedSubtitles(result.subtitlesPath ?? "");
      }
    } catch (err) {
      setErrorMsg(String(err));
      setStatusLabel("Failed");
    } finally {
      setRunning(false);
    }
  }

  function updateSegment(index: number, patch: Partial<Segment>) {
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, ...patch } : seg)),
    );
  }

  function addSegmentAfter(index: number) {
    setSegments((prev) => {
      const current = prev[index];
      const nextSeg: Segment = current
        ? {
            start: Number(current.end.toFixed(2)),
            end: Number((current.end + 2.0).toFixed(2)),
            speaker: current.speaker || "SPEAKER_00",
            source_text: "",
            km_text: "",
          }
        : {
            start: 0,
            end: 2,
            speaker: "SPEAKER_00",
            source_text: "",
            km_text: "",
          };
      const copy = [...prev];
      copy.splice(index + 1, 0, nextSeg);
      return copy;
    });
  }

  function removeSegment(index: number) {
    setSegments((prev) => prev.filter((_, i) => i !== index));
  }

  function handleAddSpeaker() {
    const nextIdx = speakers.length;
    const newId = `SPEAKER_${String(nextIdx).padStart(2, "0")}`;
    setCustomSpeakers((prev) => [...prev, newId]);
    setSpeakerVoices((prev) => ({
      ...prev,
      [newId]: nextIdx % 2 === 1 ? "km-KH-PisethNeural" : "km-KH-SreymomNeural",
    }));
  }

  async function handlePreviewSegment(index: number) {
    const seg = segments[index];
    if (!seg || !seg.km_text.trim()) {
      setErrorMsg("Enter Khmer text in this row before previewing.");
      return;
    }
    const segVoice = speakerVoices[seg.speaker] || ttsVoice;
    const slotDuration = Math.max(0, Number(seg.end) - Number(seg.start));
    setPreviewingIdx(index);
    setErrorMsg("");

    try {
      const res = await invoke<PreviewResult>("preview_segment_tts", {
        text: seg.km_text,
        slotDuration,
        backend: ttsBackend,
        voice: segVoice,
      });
      setPreviewMeta((prev) => ({
        ...prev,
        [index]: { duration: res.duration, tempo: res.tempo },
      }));
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(convertFileSrc(res.wavPath));
      previewAudioRef.current = audio;
      await audio.play();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setPreviewingIdx(null);
    }
  }

  async function handleRevealOutput() {
    if (!finishedVideo) return;
    await invoke("reveal_in_explorer", { path: finishedVideo });
  }

  async function handleExportSubtitlesNow(fmt: "srt" | "vtt") {
    if (!translatedJsonPath) {
      setErrorMsg("Prepare or load translated_km.json first.");
      return;
    }
    const baseName = (outputPath || videoPath || "subtitles").replace(/\.[^/.]+$/, "");
    const chosen = await save({
      defaultPath: `${baseName}.${fmt}`,
      filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }],
    });
    if (typeof chosen !== "string") return;

    try {
      await invoke("save_translated_segments", {
        path: translatedJsonPath,
        segments,
      });
      const out = await invoke<string>("export_subtitles_file", {
        translatedJsonPath,
        outputPath: chosen,
        format: fmt,
        dual: dualSubtitles,
      });
      setFinishedSubtitles(out);
      setStatusLabel(`Exported ${fmt.toUpperCase()} subtitles`);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1>Khmer Video Dubbing</h1>
          <p className="subtitle">Local Tauri + Python pipeline (M1–M6)</p>
        </div>
        <span className={`badge ${running ? "badge-running" : "badge-idle"}`}>
          {statusLabel}
        </span>
      </header>

      {envStatus &&
        (!envStatus.pythonOk || !envStatus.ffmpegOk || !envStatus.pipelineOk) && (
          <div className="error-box">
            <strong>Missing runtime dependencies:</strong>{" "}
            {!envStatus.pipelineOk && "pipeline/run_all.py not found. "}
            {!envStatus.pythonOk &&
              `Python packages missing for '${envStatus.pythonPath}' (install requirements.txt or set KHMER_DUBBING_PYTHON). `}
            {!envStatus.ffmpegOk && "FFmpeg not found on PATH."}
          </div>
        )}

      <section className="card">
        <div className="section-head">
          <h2>1. Files</h2>
          <button type="button" onClick={handleLoadTranslatedJson} disabled={running}>
            Load Edited JSON
          </button>
        </div>
        <div className="field-row">
          <label>Input Video</label>
          <div className="input-group">
            <input
              type="text"
              value={videoPath}
              onChange={(e) => setVideoPath(e.target.value)}
              placeholder="Select a video file (.mp4, .mov, .mkv)..."
              disabled={running}
            />
            <button type="button" onClick={handlePickVideo} disabled={running}>
              Browse
            </button>
          </div>
        </div>

        <div className="field-row">
          <label>Output MP4</label>
          <div className="input-group">
            <input
              type="text"
              value={outputPath}
              onChange={(e) => setOutputPath(e.target.value)}
              placeholder="Default: <video>_dubbed_km.mp4"
              disabled={running}
            />
            <button type="button" onClick={handlePickOutput} disabled={running}>
              Save As
            </button>
          </div>
        </div>
      </section>

      <section className="card grid">
        <div>
          <label>Whisper Model (M1)</label>
          <select
            value={asrModel}
            onChange={(e) => setAsrModel(e.target.value)}
            disabled={running}
          >
            <option value="tiny">tiny (fastest)</option>
            <option value="base">base (balanced)</option>
            <option value="small">small (more accurate)</option>
          </select>
        </div>

        <div>
          <label>Source Language</label>
          <select
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            disabled={running}
          >
            <option value="auto">Auto-detect</option>
            <option value="en">English (en)</option>
            <option value="zh">Chinese (zh)</option>
            <option value="ja">Japanese (ja)</option>
            <option value="ko">Korean (ko)</option>
            <option value="th">Thai (th)</option>
            <option value="vi">Vietnamese (vi)</option>
            <option value="fr">French (fr)</option>
          </select>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={diarize}
              onChange={(e) => setDiarize(e.target.checked)}
              disabled={running}
            />
            Auto-detect speakers (diarize)
          </label>
          {diarize && (
            <select
              value={numSpeakers}
              onChange={(e) => setNumSpeakers(e.target.value)}
              disabled={running}
              style={{ marginTop: 6 }}
            >
              <option value="">Speakers: Auto</option>
              <option value="2">2 speakers</option>
              <option value="3">3 speakers</option>
              <option value="4">4 speakers</option>
            </select>
          )}
        </div>

        <div>
          <label>Translator (M2)</label>
          <select
            value={translateBackend}
            onChange={(e) => setTranslateBackend(e.target.value)}
            disabled={running}
          >
            <option value="mymemory">MyMemory (online)</option>
            <option value="nllb">NLLB-200 int8 (offline)</option>
          </select>
        </div>

        <div>
          <label>Khmer TTS (M3)</label>
          <select
            value={ttsBackend}
            onChange={(e) => setTtsBackend(e.target.value)}
            disabled={running}
          >
            <option value="edge">Edge TTS (neural)</option>
            <option value="gtts">gTTS (online)</option>
            <option value="mms">MMS-TTS Khmer (offline)</option>
          </select>
        </div>

        {ttsBackend === "edge" && (
          <div>
            <label>Default Edge Voice</label>
            <select
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value)}
              disabled={running}
            >
              {EDGE_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label>Original Audio Volume: {Math.round(bgVolume * 100)}%</label>
          <input
            type="range"
            min={0}
            max={0.5}
            step={0.05}
            value={bgVolume}
            onChange={(e) => setBgVolume(Number(e.target.value))}
            disabled={running}
          />
          {bgVolume > 0 && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={duck}
                onChange={(e) => setDuck(e.target.checked)}
                disabled={running}
              />
              Duck original audio while speaking
            </label>
          )}
        </div>

        <div>
          <label>Subtitles (M4)</label>
          <select
            value={subtitleFormat}
            onChange={(e) => setSubtitleFormat(e.target.value)}
            disabled={running}
          >
            <option value="none">No subtitle file</option>
            <option value="srt">Export .srt</option>
            <option value="vtt">Export .vtt</option>
          </select>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={dualSubtitles}
              onChange={(e) => setDualSubtitles(e.target.checked)}
              disabled={running}
            />
            Dual subtitles (Khmer + source)
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={burnSubtitles}
              onChange={(e) => setBurnSubtitles(e.target.checked)}
              disabled={running}
            />
            Burn subtitles into video
          </label>
        </div>
      </section>

      <section className="action-bar">
        <button
          type="button"
          className="primary"
          onClick={() => void runPipeline("prepare")}
          disabled={running || !videoPath.trim()}
        >
          {running ? "Working..." : "Prepare & Edit Transcript (M1–M2)"}
        </button>
        <button
          type="button"
          onClick={() => void runPipeline("full")}
          disabled={running || !videoPath.trim()}
        >
          1-Click Full Dub (M1–M4)
        </button>
      </section>

      {segments.length > 0 && (
        <section className="card">
          <div className="section-head">
            <div>
              <h2>2. Transcript, Timing & Speaker Editor</h2>
              <p className="muted path-text">{translatedJsonPath}</p>
            </div>
            <div className="row-actions">
              <button
                type="button"
                onClick={() => void handleExportSubtitlesNow("srt")}
                disabled={running}
              >
                Export .srt
              </button>
              <button
                type="button"
                onClick={() => void handleExportSubtitlesNow("vtt")}
                disabled={running}
              >
                Export .vtt
              </button>
              <button
                type="button"
                className="primary-inline"
                onClick={() => void runPipeline("render")}
                disabled={running || !videoPath.trim()}
              >
                Render Khmer Dub (M3–M4)
              </button>
            </div>
          </div>

          {ttsBackend === "edge" && (
            <div className="speaker-bar">
              <div className="speaker-list">
                {speakers.map((spk) => (
                  <div key={spk} className="speaker-chip">
                    <span className="speaker-tag">{spk}</span>
                    <select
                      value={speakerVoices[spk] || ttsVoice}
                      onChange={(e) =>
                        setSpeakerVoices((prev) => ({
                          ...prev,
                          [spk]: e.target.value,
                        }))
                      }
                      disabled={running}
                    >
                      {EDGE_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <button type="button" onClick={handleAddSpeaker} disabled={running}>
                + Speaker
              </button>
            </div>
          )}

          <div className="editor-table">
            {segments.map((seg, idx) => (
              <div key={idx} className="segment-row">
                <div className="segment-meta">
                  <div className="time-pair">
                    <label>
                      Start (s)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={seg.start}
                        onChange={(e) =>
                          updateSegment(idx, { start: Number(e.target.value) || 0 })
                        }
                        disabled={running}
                      />
                    </label>
                    <label>
                      End (s)
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={seg.end}
                        onChange={(e) =>
                          updateSegment(idx, { end: Number(e.target.value) || 0 })
                        }
                        disabled={running}
                      />
                    </label>
                  </div>
                  <label>
                    Speaker
                    <select
                      value={seg.speaker || "SPEAKER_00"}
                      onChange={(e) =>
                        updateSegment(idx, { speaker: e.target.value })
                      }
                      disabled={running}
                    >
                      {speakers.map((spk) => (
                        <option key={spk} value={spk}>
                          {spk}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="row-actions">
                    <button
                      type="button"
                      onClick={() => void handlePreviewSegment(idx)}
                      disabled={running || previewingIdx !== null || !seg.km_text.trim()}
                      title="Preview Khmer TTS for this segment"
                    >
                      {previewingIdx === idx ? "..." : "▶"}
                    </button>
                    <button
                      type="button"
                      onClick={() => addSegmentAfter(idx)}
                      disabled={running}
                      title="Insert segment below"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSegment(idx)}
                      disabled={running || segments.length <= 1}
                      title="Delete segment"
                    >
                      ×
                    </button>
                  </div>
                </div>

                {previewMeta[idx] && (
                  <div className="preview-meta">
                    TTS duration: {previewMeta[idx].duration.toFixed(2)}s
                    {previewMeta[idx].tempo > 1
                      ? ` (fitted at ${previewMeta[idx].tempo.toFixed(2)}x)`
                      : ""}
                  </div>
                )}

                <div className="segment-texts">
                  {seg.source_text && (
                    <div className="source-text">{seg.source_text}</div>
                  )}
                  <textarea
                    rows={2}
                    value={seg.km_text}
                    onChange={(e) =>
                      updateSegment(idx, { km_text: e.target.value })
                    }
                    placeholder="Khmer dubbed text..."
                    disabled={running}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="stages">
          {STAGES.map((s) => {
            const state =
              finishedVideo || currentStep > s.step
                ? "done"
                : currentStep === s.step && running
                  ? "active"
                  : currentStep === s.step && !running && s.step === 2 && segments.length > 0
                    ? "done"
                    : "pending";
            return (
              <div key={s.id} className={`stage stage-${state}`}>
                <span className="stage-num">{s.step}</span>
                <span>{s.name}</span>
              </div>
            );
          })}
        </div>

        {errorMsg && <div className="error-box">{errorMsg}</div>}

        <div className="logs">
          {logs.length === 0 ? (
            <span className="muted">Pipeline logs will appear here...</span>
          ) : (
            logs.map((line, i) => <div key={i}>{line}</div>)
          )}
          <div ref={logEndRef} />
        </div>
      </section>

      {finishedVideo && (
        <section className="card">
          <div className="preview-header">
            <h2>Output Preview</h2>
            <button type="button" onClick={handleRevealOutput}>
              Show in Explorer
            </button>
          </div>
          <p className="muted path-text">{finishedVideo}</p>
          {finishedSubtitles && (
            <p className="muted path-text">Subtitles: {finishedSubtitles}</p>
          )}
          <video
            className="video-player"
            src={convertFileSrc(finishedVideo)}
            controls
          />
        </section>
      )}
      {!finishedVideo && finishedSubtitles && (
        <section className="card">
          <h2>Exported Subtitles</h2>
          <p className="muted path-text">{finishedSubtitles}</p>
        </section>
      )}
    </main>
  );
}
