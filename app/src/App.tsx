import { useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";

interface StageEvent {
  step: number;
  total: number;
  id: string;
  label: string;
}

const STAGES = [
  { step: 1, id: "m1", name: "Transcribe" },
  { step: 2, id: "m2", name: "Translate" },
  { step: 3, id: "m3", name: "Khmer TTS" },
  { step: 4, id: "m4", name: "Merge" },
];

export default function App() {
  const [videoPath, setVideoPath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [asrModel, setAsrModel] = useState("base");
  const [sourceLang, setSourceLang] = useState("auto");
  const [translateBackend, setTranslateBackend] = useState("mymemory");
  const [ttsBackend, setTtsBackend] = useState("edge");
  const [ttsVoice, setTtsVoice] = useState("km-KH-SreymomNeural");
  const [bgVolume, setBgVolume] = useState(0);
  const [duck, setDuck] = useState(false);

  const [running, setRunning] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [statusLabel, setStatusLabel] = useState("Ready");
  const [logs, setLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [finishedVideo, setFinishedVideo] = useState("");

  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  useEffect(() => {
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

  async function handleRun() {
    if (!videoPath.trim()) {
      setErrorMsg("Please choose an input video first.");
      return;
    }

    setRunning(true);
    setErrorMsg("");
    setFinishedVideo("");
    setCurrentStep(0);
    setStatusLabel("Starting Python pipeline...");
    setLogs([]);

    try {
      const resultPath = await invoke<string>("run_dubbing_pipeline", {
        options: {
          videoPath,
          outputPath: outputPath.trim() || null,
          asrModel,
          sourceLang: sourceLang === "auto" ? null : sourceLang,
          translateBackend,
          ttsBackend,
          voice: ttsVoice,
          bgVolume,
          duck: bgVolume > 0 && duck,
        },
      });
      setCurrentStep(4);
      setStatusLabel("Dubbing complete");
      setFinishedVideo(resultPath);
    } catch (err) {
      setErrorMsg(String(err));
      setStatusLabel("Failed");
    } finally {
      setRunning(false);
    }
  }

  async function handleRevealOutput() {
    if (!finishedVideo) return;
    await invoke("reveal_in_explorer", { path: finishedVideo });
  }

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1>Khmer Video Dubbing</h1>
          <p className="subtitle">Local Tauri + Python pipeline (M1–M4)</p>
        </div>
        <span className={`badge ${running ? "badge-running" : "badge-idle"}`}>
          {statusLabel}
        </span>
      </header>

      <section className="card">
        <h2>1. Files</h2>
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
            <label>Edge Voice</label>
            <select
              value={ttsVoice}
              onChange={(e) => setTtsVoice(e.target.value)}
              disabled={running}
            >
              <option value="km-KH-SreymomNeural">Sreymom (Female)</option>
              <option value="km-KH-PisethNeural">Piseth (Male)</option>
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
      </section>

      <section className="actions">
        <button
          type="button"
          className="primary"
          onClick={handleRun}
          disabled={running || !videoPath.trim()}
        >
          {running ? "Dubbing in Progress..." : "Start Khmer Dubbing"}
        </button>
      </section>

      <section className="card">
        <div className="stages">
          {STAGES.map((s) => {
            const state =
              finishedVideo || currentStep > s.step
                ? "done"
                : currentStep === s.step && running
                  ? "active"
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
          <video
            className="video-player"
            src={convertFileSrc(finishedVideo)}
            controls
          />
        </section>
      )}
    </main>
  );
}
