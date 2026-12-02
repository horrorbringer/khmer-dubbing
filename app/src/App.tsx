import {
  AimOutlined,
  AudioMutedOutlined,
  BookOutlined,
  CaretRightOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  CloudDownloadOutlined,
  CloudUploadOutlined,
  CodeOutlined,
  CopyOutlined,
  DeleteOutlined,
  ExpandAltOutlined,
  FileTextOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  HistoryOutlined,
  MergeCellsOutlined,
  MoonOutlined,
  PauseOutlined,
  PlusOutlined,
  RedoOutlined,
  ScissorOutlined,
  SearchOutlined,
  SettingOutlined,
  SlidersOutlined,
  SoundOutlined,
  SunOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  TranslationOutlined,
  UndoOutlined,
  VideoCameraAddOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Badge,
  Button,
  ConfigProvider,
  Drawer,
  Input,
  Popover,
  Progress,
  Segmented,
  Select,
  Slider,
  Space,
  Splitter,
  Steps,
  Tag,
  Tooltip,
  Typography,
  theme as antdTheme,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { BatchQueueDrawer } from "./components/BatchQueueDrawer";
import { GlossaryModal } from "./components/GlossaryModal";
import { StudioLogo } from "./components/Icons";
import {
  SettingsModal,
  type SettingsTabKey,
} from "./components/SettingsModal";
import { SetupWizardModal } from "./components/SetupWizardModal";
import { TimelineDock } from "./components/TimelineDock";
import {
  VirtualizedScriptList,
  type VirtualizedScriptListHandle,
} from "./components/VirtualizedScriptList";
import type {
  BatchQueueItem,
  EmbeddedSubtitleStream,
  EnvStatus,
  FolderVideoItem,
  GlossaryEntry,
  LlmConfig,
  MixPreviewResult,
  PipelineResult,
  PreviewMeta,
  PreviewResult,
  RetranslateResult,
  Segment,
  SetupEvent,
  StageEvent,
  StudioSession,
  SubtitleImportResult,
  UpdateInfo,
  WaveformResult,
} from "./types";
import {
  DEFAULT_STUDIO_TOOL_SETTINGS,
  EDGE_VOICES,
  EDGE_VOICE_BY_GENDER,
  LLM_PROVIDER_DEFAULTS,
  SOURCE_LANGUAGES,
  STAGES,
  buildDubOutputPath,
  compareEpisodeNames,
  formatTimecode,
  getBaseName,
  getSegmentWarning,
  getSpeakerPalette,
  loadStudioToolDefaults,
  saveStudioToolDefaults,
  splitTextNearRatio,
} from "./types";

export default function App() {
  const initialToolDefaults = useMemo(() => loadStudioToolDefaults(), []);
  const [videoPath, setVideoPath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [asrModel, setAsrModel] = useState(initialToolDefaults.asrModel);
  const [sourceLang, setSourceLang] = useState(initialToolDefaults.sourceLang);
  const [diarize, setDiarize] = useState(initialToolDefaults.diarize);
  const [numSpeakers, setNumSpeakers] = useState(initialToolDefaults.numSpeakers);
  const [translateBackend, setTranslateBackend] = useState(
    initialToolDefaults.translateBackend,
  );
  const [ttsBackend, setTtsBackend] = useState(initialToolDefaults.ttsBackend);
  const [ttsVoice, setTtsVoice] = useState<string>(initialToolDefaults.ttsVoice);
  const [bgVolume, setBgVolume] = useState(initialToolDefaults.bgVolume);
  const [duck, setDuck] = useState(initialToolDefaults.duck);
  const [removeVocals, setRemoveVocals] = useState(initialToolDefaults.removeVocals);
  const [dubVolume, setDubVolume] = useState(initialToolDefaults.dubVolume);
  const [normalizeDub, setNormalizeDub] = useState(initialToolDefaults.normalizeDub);
  const [fitGaps, setFitGaps] = useState(initialToolDefaults.fitGaps);
  const [subtitleFormat, setSubtitleFormat] = useState(
    initialToolDefaults.subtitleFormat,
  );
  const [dualSubtitles, setDualSubtitles] = useState(initialToolDefaults.dualSubtitles);
  const [burnSubtitles, setBurnSubtitles] = useState(initialToolDefaults.burnSubtitles);
  const [subtitleFontSize, setSubtitleFontSize] = useState(
    initialToolDefaults.subtitleFontSize,
  );
  const [subtitleMarginV, setSubtitleMarginV] = useState(
    initialToolDefaults.subtitleMarginV,
  );
  const [subtitleBox, setSubtitleBox] = useState(initialToolDefaults.subtitleBox);
  const [subtitlePosition, setSubtitlePosition] = useState<"bottom" | "top">(
    initialToolDefaults.subtitlePosition,
  );

  const [translatedJsonPath, setTranslatedJsonPath] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [embeddedSubs, setEmbeddedSubs] = useState<EmbeddedSubtitleStream[]>([]);
  const [selectedSubStream, setSelectedSubStream] = useState<number>(0);
  const [importingSubs, setImportingSubs] = useState(false);
  const [undoStack, setUndoStack] = useState<Segment[][]>([]);
  const [redoStack, setRedoStack] = useState<Segment[][]>([]);
  const [customSpeakers, setCustomSpeakers] = useState<string[]>([]);
  const [speakerVoices, setSpeakerVoices] = useState<Record<string, string>>({
    SPEAKER_00: EDGE_VOICES[0].id,
  });
  const speakerVoicesEditedRef = useRef(false);

  const [running, setRunning] = useState(false);
  const [runningMode, setRunningMode] = useState<
    "full" | "prepare" | "render" | null
  >(null);
  const [canRetryTranslate, setCanRetryTranslate] = useState(false);
  const latestStepRef = useRef(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [statusLabel, setStatusLabel] = useState("Ready");
  const [logs, setLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [finishedVideo, setFinishedVideo] = useState("");
  const [finishedSubtitles, setFinishedSubtitles] = useState("");
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const [setupChecking, setSetupChecking] = useState(false);
  const [setupInstalling, setSetupInstalling] = useState<
    "python" | "ffmpeg" | "cuda" | null
  >(null);
  const [setupLogs, setSetupLogs] = useState<string[]>([]);
  const [setupError, setSetupError] = useState("");
  const setupAutoPromptedRef = useRef(false);
  const [previewingIdx, setPreviewingIdx] = useState<number | null>(null);
  const [previewAllRunning, setPreviewAllRunning] = useState(false);
  const [previewMeta, setPreviewMeta] = useState<Record<number, PreviewMeta>>({});
  const [retranslating, setRetranslating] = useState(false);
  const [retranslatingIdx, setRetranslatingIdx] = useState<number | null>(null);
  const [mixPreviewLoading, setMixPreviewLoading] = useState(false);
  const [mixPreviewPlaying, setMixPreviewPlaying] = useState(false);
  const [recentSessions, setRecentSessions] = useState<StudioSession[]>(() => {
    try {
      const raw = localStorage.getItem("khmer-dub-recent-projects");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Studio UI states
  const [monitorMode, setMonitorMode] = useState<"original" | "dubbed">("original");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [showBatchDrawer, setShowBatchDrawer] = useState(false);
  const [showGlossaryModal, setShowGlossaryModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>("general");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [showSpeakerBar, setShowSpeakerBar] = useState(false);
  const [glossaryEntries, setGlossaryEntries] = useState<GlossaryEntry[]>(() => {
    try {
      const raw = localStorage.getItem("khmer-dub-glossary");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => {
    const fallback: LlmConfig = {
      provider: "gemini",
      baseUrl: LLM_PROVIDER_DEFAULTS.gemini.baseUrl,
      model: LLM_PROVIDER_DEFAULTS.gemini.model,
      apiKey: "",
      tone: "conversational",
    };
    try {
      const raw = localStorage.getItem("khmer-dub-llm-config");
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<LlmConfig>;
      const provider =
        parsed.provider && parsed.provider in LLM_PROVIDER_DEFAULTS
          ? parsed.provider
          : "gemini";
      return {
        provider,
        baseUrl: parsed.baseUrl || LLM_PROVIDER_DEFAULTS[provider].baseUrl,
        model: parsed.model || LLM_PROVIDER_DEFAULTS[provider].model,
        apiKey: parsed.apiKey || "",
        tone: parsed.tone || "conversational",
      };
    } catch {
      return fallback;
    }
  });
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [batchMode, setBatchMode] = useState<"full" | "prepare">("full");
  const [batchOutputDir, setBatchOutputDir] = useState("");
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStopRequested, setBatchStopRequested] = useState(false);
  const [dockHeight, setDockHeight] = useState(() =>
    Math.min(228, Math.max(196, Math.round(window.innerHeight * 0.28))),
  );
  const [dockCollapsed, setDockCollapsed] = useState(
    initialToolDefaults.dockCollapsed,
  );
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("khmer-dub-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  // Video transport states
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [waveformDuration, setWaveformDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showSubtitleOverlay, setShowSubtitleOverlay] = useState(
    initialToolDefaults.showSubtitleOverlay,
  );
  const [videoNaturalSize, setVideoNaturalSize] = useState({ w: 0, h: 0 });
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoStageRef = useRef<HTMLDivElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const mixAudioRef = useRef<HTMLAudioElement | null>(null);
  const scriptListRef = useRef<VirtualizedScriptListHandle | null>(null);
  const batchStopRef = useRef(false);
  const previewAllStopRef = useRef(false);
  const sessionHydratedRef = useRef(false);
  const skipNextAutoSaveRef = useRef(false);
  const batchQueueRef = useRef<BatchQueueItem[]>([]);
  batchQueueRef.current = batchQueue;

  const speakers = useMemo(() => {
    const set = new Set<string>(["SPEAKER_00", ...customSpeakers]);
    for (const seg of segments) {
      if (seg.speaker) set.add(seg.speaker);
    }
    return Array.from(set).sort();
  }, [segments, customSpeakers]);

  const warningIndices = useMemo(() => {
    const indices: number[] = [];
    segments.forEach((seg, idx) => {
      if (getSegmentWarning(seg, previewMeta[idx], segments[idx + 1])) {
        indices.push(idx);
      }
    });
    return indices;
  }, [segments, previewMeta]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return segments
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ seg, idx }) => {
        if (warningsOnly && !getSegmentWarning(seg, previewMeta[idx], segments[idx + 1])) {
          return false;
        }
        if (!q) return true;
        return (
          seg.km_text.toLowerCase().includes(q) ||
          seg.source_text.toLowerCase().includes(q) ||
          (seg.speaker || "").toLowerCase().includes(q)
        );
      });
  }, [segments, searchQuery, warningsOnly, previewMeta]);

  const activePlaybackSegment = useMemo(() => {
    return (
      segments.find(
        (seg) => currentTime >= seg.start && currentTime <= seg.end,
      ) ?? null
    );
  }, [segments, currentTime]);

  const renderedVideoFrame = useMemo(() => {
    const sw = stageBox.w;
    const sh = stageBox.h;
    if (sw <= 0 || sh <= 0) {
      return { left: 0, top: 0, width: sw, height: sh };
    }
    const vw = videoNaturalSize.w;
    const vh = videoNaturalSize.h;
    if (vw <= 0 || vh <= 0) {
      return { left: 0, top: 0, width: sw, height: sh };
    }
    const stageAspect = sw / sh;
    const videoAspect = vw / vh;
    if (videoAspect > stageAspect) {
      const width = sw;
      const height = Math.round(sw / videoAspect);
      return { left: 0, top: Math.round((sh - height) / 2), width, height };
    }
    const height = sh;
    const width = Math.round(sh * videoAspect);
    return { left: Math.round((sw - width) / 2), top: 0, width, height };
  }, [stageBox, videoNaturalSize]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("khmer-dub-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const trimmed = videoPath.trim();
    if (!trimmed) {
      setWaveformPeaks([]);
      setWaveformDuration(0);
      return;
    }

    let cancelled = false;
    void invoke<WaveformResult>("extract_waveform", {
      mediaPath: trimmed,
      bins: 360,
    })
      .then((res) => {
        if (cancelled) return;
        setWaveformPeaks(Array.isArray(res.peaks) ? res.peaks : []);
        setWaveformDuration(Number(res.duration) || 0);
      })
      .catch(() => {
        if (cancelled) return;
        setWaveformPeaks([]);
        setWaveformDuration(0);
      });

    return () => {
      cancelled = true;
    };
  }, [videoPath]);

  useEffect(() => {
    try {
      localStorage.setItem("khmer-dub-glossary", JSON.stringify(glossaryEntries));
    } catch {
      // ignore storage errors
    }
  }, [glossaryEntries]);

  useEffect(() => {
    try {
      localStorage.setItem("khmer-dub-llm-config", JSON.stringify(llmConfig));
    } catch {
      // ignore storage errors
    }
  }, [llmConfig]);

  useEffect(() => {
    saveStudioToolDefaults({
      asrModel,
      sourceLang,
      diarize,
      numSpeakers,
      translateBackend,
      ttsBackend,
      ttsVoice,
      bgVolume,
      duck,
      removeVocals,
      dubVolume,
      normalizeDub,
      fitGaps,
      subtitleFormat,
      dualSubtitles,
      burnSubtitles,
      subtitleFontSize,
      subtitleMarginV,
      subtitleBox,
      subtitlePosition,
      showSubtitleOverlay,
      dockCollapsed,
    });
  }, [
    asrModel,
    sourceLang,
    diarize,
    numSpeakers,
    translateBackend,
    ttsBackend,
    ttsVoice,
    bgVolume,
    duck,
    removeVocals,
    dubVolume,
    normalizeDub,
    fitGaps,
    subtitleFormat,
    dualSubtitles,
    burnSubtitles,
    subtitleFontSize,
    subtitleMarginV,
    subtitleBox,
    subtitlePosition,
    showSubtitleOverlay,
    dockCollapsed,
  ]);

  const resolvedLlmPayload = useMemo(
    () =>
      translateBackend === "llm"
        ? {
            provider: llmConfig.provider,
            base_url: llmConfig.baseUrl.trim(),
            model: llmConfig.model.trim(),
            api_key: llmConfig.apiKey.trim(),
            tone: llmConfig.tone,
          }
        : null,
    [translateBackend, llmConfig],
  );

  useEffect(() => {
    if (showLogsDrawer) {
      logEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, showLogsDrawer]);

  useEffect(() => {
    void invoke<EnvStatus>("check_environment")
      .then((status) => {
        setEnvStatus(status);
        if (
          !setupAutoPromptedRef.current &&
          (!status.pipelineOk || !status.pythonOk || !status.ffmpegOk)
        ) {
          setupAutoPromptedRef.current = true;
          setShowSetupWizard(true);
        }
      })
      .catch(() => {});

    void invoke<UpdateInfo>("check_for_updates")
      .then((info) => setUpdateInfo(info))
      .catch(() => {});

    const unlistenSetup = listen<SetupEvent>("setup-progress", (event) => {
      setSetupLogs((prev) => [...prev.slice(-150), event.payload.message]);
    });

    try {
      const rawSession = localStorage.getItem("khmer-dub-active-session");
      if (rawSession) {
        const saved = JSON.parse(rawSession) as Partial<StudioSession>;
        void applySession(saved, false);
      } else {
        sessionHydratedRef.current = true;
      }
    } catch {
      sessionHydratedRef.current = true;
    }

    const unlistenStage = listen<StageEvent>("pipeline-stage", (event) => {
      latestStepRef.current = event.payload.step;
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
      void unlistenSetup.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    setCanRetryTranslate(false);
  }, [videoPath, asrModel, sourceLang, diarize, numSpeakers]);

  useEffect(() => {
    if (!sessionHydratedRef.current) return;
    if (!videoPath.trim() && !translatedJsonPath.trim()) return;

    const id = videoPath.trim() || translatedJsonPath.trim();
    const session: StudioSession = {
      id,
      name: getBaseName(videoPath.trim() || translatedJsonPath.trim()),
      updatedAt: Date.now(),
      videoPath,
      outputPath,
      translatedJsonPath,
      finishedVideo,
      asrModel,
      sourceLang,
      diarize,
      numSpeakers,
      translateBackend,
      ttsBackend,
      ttsVoice,
      speakerVoices,
      bgVolume,
      duck,
      removeVocals,
      dubVolume,
      normalizeDub,
      fitGaps,
      subtitleFormat,
      dualSubtitles,
      burnSubtitles,
      subtitleFontSize,
      subtitleMarginV,
      subtitleBox,
      subtitlePosition,
    };

    try {
      localStorage.setItem("khmer-dub-active-session", JSON.stringify(session));
      setRecentSessions((prev) => {
        const next = [session, ...prev.filter((item) => item.id !== id)].slice(0, 8);
        localStorage.setItem("khmer-dub-recent-projects", JSON.stringify(next));
        return next;
      });
    } catch {
      // ignore storage errors
    }
  }, [
    videoPath,
    outputPath,
    translatedJsonPath,
    finishedVideo,
    asrModel,
    sourceLang,
    diarize,
    numSpeakers,
    translateBackend,
    ttsBackend,
    ttsVoice,
    speakerVoices,
    bgVolume,
    duck,
    removeVocals,
    dubVolume,
    normalizeDub,
    fitGaps,
    subtitleFormat,
    dualSubtitles,
    burnSubtitles,
    subtitleFontSize,
    subtitleMarginV,
    subtitleBox,
    subtitlePosition,
  ]);

  useEffect(() => {
    const vp = videoPath.trim();
    if (!vp) {
      setEmbeddedSubs([]);
      return;
    }
    let cancelled = false;
    void invoke<EmbeddedSubtitleStream[]>("probe_video_subtitles", { videoPath: vp })
      .then((streams) => {
        if (cancelled) return;
        setEmbeddedSubs(streams);
        const firstText = streams.find((s) => s.isText);
        if (firstText) setSelectedSubStream(firstText.streamIndex);
      })
      .catch(() => {
        if (!cancelled) setEmbeddedSubs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [videoPath]);

  useEffect(() => {
    if (!sessionHydratedRef.current || running) return;
    if (!translatedJsonPath.trim() || segments.length === 0) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      void invoke("save_translated_segments", {
        path: translatedJsonPath,
        segments,
      }).catch(() => {});
    }, 800);

    return () => window.clearTimeout(timer);
  }, [segments, translatedJsonPath, running]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.closest(".ant-select"));
      if (isEditing) return;

      const keyLower = e.key.toLowerCase();
      if (e.code === "Space" || (!e.ctrlKey && !e.metaKey && !e.altKey && keyLower === "k")) {
        e.preventDefault();
        togglePlayPause();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "z") {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && keyLower === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && keyLower === "z") {
        e.preventDefault();
        handleUndo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && keyLower === "j") {
        e.preventDefault();
        seekVideo(currentTime - 2);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && keyLower === "l") {
        e.preventDefault();
        seekVideo(currentTime + 2);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        seekVideo(currentTime - (e.shiftKey ? 5 : 0.5));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        seekVideo(currentTime + (e.shiftKey ? 5 : 0.5));
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "ArrowUp" || e.key === "ArrowDown") &&
        filteredRows.length > 0
      ) {
        e.preventDefault();
        const curPos = filteredRows.findIndex((item) => item.idx === activeIndex);
        const nextPos =
          curPos < 0
            ? e.key === "ArrowDown"
              ? 0
              : filteredRows.length - 1
            : Math.max(
                0,
                Math.min(
                  filteredRows.length - 1,
                  curPos + (e.key === "ArrowDown" ? 1 : -1),
                ),
              );
        const targetItem = filteredRows[nextPos];
        if (targetItem) {
          selectAndScrollRow(targetItem.idx);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    const handleResize = () => {
      const maxAllowed = Math.max(192, Math.round(window.innerHeight * 0.42));
      setDockHeight((prev) => Math.max(192, Math.min(prev, maxAllowed)));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const stageEl = videoStageRef.current;
    if (!stageEl) return;
    const updateSize = () => {
      setStageBox({
        w: stageEl.clientWidth,
        h: stageEl.clientHeight,
      });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stageEl);
    return () => observer.disconnect();
  }, []);

  function pushUndoSnapshot(snapshot: Segment[]) {
    setUndoStack((prev) => [...prev.slice(-24), snapshot.map((s) => ({ ...s }))]);
    setRedoStack([]);
  }

  function clearUndoHistory() {
    setUndoStack([]);
    setRedoStack([]);
  }

  function handleUndo() {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), segments.map((s) => ({ ...s }))]);
      setSegments(last);
      setPreviewMeta({});
      return prev.slice(0, -1);
    });
  }

  function handleRedo() {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), segments.map((s) => ({ ...s }))]);
      setSegments(next);
      setPreviewMeta({});
      return prev.slice(0, -1);
    });
  }

  function syncSpeakerDefaults(
    loadedSegments: Segment[],
    speakerGenders?: Record<string, string> | null,
    applyGenderDefaults = false,
  ) {
    setSpeakerVoices((prev) => {
      const next = { ...prev };
      for (const seg of loadedSegments) {
        const spk = seg.speaker || "SPEAKER_00";
        const gender = speakerGenders?.[spk]?.toLowerCase();
        const genderVoice = gender ? EDGE_VOICE_BY_GENDER[gender] : undefined;
        if (applyGenderDefaults && !speakerVoicesEditedRef.current && genderVoice) {
          next[spk] = genderVoice;
        } else if (!next[spk]) {
          next[spk] =
            genderVoice || (spk === "SPEAKER_01" ? EDGE_VOICES[1].id : ttsVoice);
        }
      }
      return next;
    });
    const spk0Gender = speakerGenders?.SPEAKER_00?.toLowerCase();
    const spk0Voice = spk0Gender ? EDGE_VOICE_BY_GENDER[spk0Gender] : undefined;
    if (applyGenderDefaults && !speakerVoicesEditedRef.current && spk0Voice) {
      setTtsVoice(spk0Voice);
    }
  }

  async function applySession(saved: Partial<StudioSession>, announce = true) {
    if (mixAudioRef.current) {
      mixAudioRef.current.pause();
      setMixPreviewPlaying(false);
    }
    if (saved.videoPath !== undefined) setVideoPath(saved.videoPath);
    if (saved.outputPath !== undefined) setOutputPath(saved.outputPath);
    if (saved.translatedJsonPath !== undefined) {
      setTranslatedJsonPath(saved.translatedJsonPath);
    }
    setFinishedVideo(saved.finishedVideo || "");
    setMonitorMode("original");
    if (saved.asrModel) setAsrModel(saved.asrModel);
    if (saved.sourceLang) setSourceLang(saved.sourceLang);
    if (typeof saved.diarize === "boolean") setDiarize(saved.diarize);
    if (saved.numSpeakers !== undefined) setNumSpeakers(saved.numSpeakers);
    if (saved.translateBackend) setTranslateBackend(saved.translateBackend);
    if (saved.ttsBackend) setTtsBackend(saved.ttsBackend);
    if (saved.ttsVoice) setTtsVoice(saved.ttsVoice);
    if (saved.speakerVoices) setSpeakerVoices(saved.speakerVoices);
    if (typeof saved.bgVolume === "number") setBgVolume(saved.bgVolume);
    if (typeof saved.duck === "boolean") setDuck(saved.duck);
    if (typeof saved.removeVocals === "boolean") setRemoveVocals(saved.removeVocals);
    if (typeof saved.dubVolume === "number") setDubVolume(saved.dubVolume);
    if (typeof saved.normalizeDub === "boolean") setNormalizeDub(saved.normalizeDub);
    if (typeof saved.fitGaps === "boolean") setFitGaps(saved.fitGaps);
    if (saved.subtitleFormat) setSubtitleFormat(saved.subtitleFormat);
    if (typeof saved.dualSubtitles === "boolean") setDualSubtitles(saved.dualSubtitles);
    if (typeof saved.burnSubtitles === "boolean") setBurnSubtitles(saved.burnSubtitles);
    if (typeof saved.subtitleFontSize === "number") {
      setSubtitleFontSize(saved.subtitleFontSize);
    }
    if (typeof saved.subtitleMarginV === "number") {
      setSubtitleMarginV(saved.subtitleMarginV);
    }
    if (typeof saved.subtitleBox === "boolean") {
      setSubtitleBox(saved.subtitleBox);
    }
    if (saved.subtitlePosition === "top" || saved.subtitlePosition === "bottom") {
      setSubtitlePosition(saved.subtitlePosition);
    }

    if (saved.translatedJsonPath) {
      try {
        const data = await invoke<{
          segments?: Segment[];
          speaker_genders?: Record<string, string>;
        }>("load_translated_json", {
          path: saved.translatedJsonPath,
        });
        const loaded = Array.isArray(data.segments) ? data.segments : [];
        skipNextAutoSaveRef.current = true;
        clearUndoHistory();
        setPreviewMeta({});
        setSegments(loaded);
        syncSpeakerDefaults(loaded, data.speaker_genders, false);
        setCurrentStep(saved.finishedVideo ? 4 : 2);
        if (announce) {
          setStatusLabel(`Resumed ${saved.name || getBaseName(saved.translatedJsonPath)}`);
        }
      } catch {
        setSegments([]);
      }
    } else {
      setSegments([]);
    }
    sessionHydratedRef.current = true;
  }

  function handleClearSession() {
    if (mixAudioRef.current) {
      mixAudioRef.current.pause();
      setMixPreviewPlaying(false);
    }
    setVideoPath("");
    setOutputPath("");
    setTranslatedJsonPath("");
    setFinishedVideo("");
    setFinishedSubtitles("");
    setSegments([]);
    speakerVoicesEditedRef.current = false;
    setSpeakerVoices({ SPEAKER_00: EDGE_VOICES[0].id });
    clearUndoHistory();
  setRedoStack([]);
    setPreviewMeta({});
    setActiveIndex(null);
    setCurrentStep(0);
    setStatusLabel("Ready");
    setErrorMsg("");
    try {
      localStorage.removeItem("khmer-dub-active-session");
    } catch {
      // ignore
    }
  }

  async function handlePickVideo() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Video", extensions: ["mp4", "mov", "mkv", "avi", "webm"] }],
    });
    if (typeof selected === "string") {
      setVideoPath(selected);
      speakerVoicesEditedRef.current = false;
      if (!outputPath) {
        setOutputPath(selected.replace(/\.[^/.]+$/, "") + "_dubbed_km.mp4");
      }
      setMonitorMode("original");
      setCurrentTime(0);
      setErrorMsg("");
      setStatusLabel(`Loaded ${getBaseName(selected)}`);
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
      const data = await invoke<{
        source_video?: string;
        segments?: Segment[];
        speaker_genders?: Record<string, string>;
      }>("load_translated_json", { path: selected });
      const loaded = Array.isArray(data.segments) ? data.segments : [];
      clearUndoHistory();
      setPreviewMeta({});
      setTranslatedJsonPath(selected);
      setSegments(loaded);
      speakerVoicesEditedRef.current = false;
      syncSpeakerDefaults(loaded, data.speaker_genders, true);
      if (data.source_video && !videoPath) {
        setVideoPath(data.source_video);
        setOutputPath(data.source_video.replace(/\.[^/.]+$/, "") + "_dubbed_km.mp4");
      }
      setCurrentStep(2);
      setStatusLabel(`Loaded ${loaded.length} line(s)`);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(String(err));
    }
  }

  function applyImportedSubtitles(res: SubtitleImportResult, originLabel: string) {
    const loaded = Array.isArray(res.segments) ? res.segments : [];
    clearUndoHistory();
    setPreviewMeta({});
    setTranslatedJsonPath(res.translatedJson);
    setSegments(loaded);
    syncSpeakerDefaults(loaded);
    setCurrentStep(2);
    setStatusLabel(
      res.mode === "khmer"
        ? `Imported ${loaded.length} Khmer cue(s) from ${originLabel} (ready for TTS)`
        : `Imported & translated ${loaded.length} cue(s) from ${originLabel} (M1 ASR skipped)`,
    );
    setErrorMsg("");
  }

  async function handleImportSubtitleFile() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Subtitles", extensions: ["srt", "vtt", "ass", "ssa"] }],
    });
    if (typeof selected !== "string") return;

    setImportingSubs(true);
    setErrorMsg("");
    setStatusLabel(`Importing ${getBaseName(selected)}...`);
    try {
      const res = await invoke<SubtitleImportResult>("import_subtitle_file", {
        subtitlePath: selected,
        videoPath: videoPath.trim() || null,
        subMode: "auto",
        translateBackend,
        sourceLang: sourceLang === "auto" ? null : sourceLang,
        glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
        llmConfig: resolvedLlmPayload,
      });
      applyImportedSubtitles(res, getBaseName(selected));
    } catch (err) {
      setErrorMsg(String(err));
      setStatusLabel("Subtitle import failed");
    } finally {
      setImportingSubs(false);
    }
  }

  async function handleImportEmbeddedTrack(streamIndex: number) {
    if (!videoPath.trim()) return;
    setImportingSubs(true);
    setErrorMsg("");
    setStatusLabel(`Extracting subtitle track #${streamIndex}...`);
    try {
      const res = await invoke<SubtitleImportResult>("extract_embedded_subtitle", {
        videoPath: videoPath.trim(),
        streamIndex,
        subMode: "auto",
        translateBackend,
        sourceLang: sourceLang === "auto" ? null : sourceLang,
        glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
        llmConfig: resolvedLlmPayload,
      });
      applyImportedSubtitles(res, `embedded track #${streamIndex}`);
    } catch (err) {
      setErrorMsg(String(err));
      setStatusLabel("Embedded subtitle extract failed");
    } finally {
      setImportingSubs(false);
    }
  }

  async function runPipeline(mode: "full" | "prepare" | "render") {
    if (!videoPath.trim()) {
      setErrorMsg("Please choose an input video first.");
      return;
    }

    setRunning(true);
    setRunningMode(mode);
    setCanRetryTranslate(false);
    setErrorMsg("");
    if (mode !== "render") {
      setFinishedVideo("");
      setMonitorMode("original");
    }
    setFinishedSubtitles("");
    const initStep = mode === "render" ? 2 : 0;
    latestStepRef.current = initStep;
    setCurrentStep(initStep);
    setStatusLabel(
      mode === "prepare"
        ? "Transcribing & translating..."
        : mode === "render"
          ? "Saving edits & rendering Khmer dub..."
          : "Starting Python pipeline...",
    );
    setLogs([]);

    try {
      const jsonPath = translatedJsonPath.trim() || null;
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
          glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
          llmConfig: resolvedLlmPayload,
          ttsBackend,
          voice: ttsVoice,
          speakerVoices:
            ttsBackend === "edge" &&
            (mode !== "full" || segments.length > 0 || speakerVoicesEditedRef.current)
              ? speakerVoices
              : null,
          bgVolume,
          duck: bgVolume > 0 && duck,
          removeVocals: bgVolume > 0 && removeVocals,
          dubVolume,
          normalizeDub,
          fitGaps,
          subtitleFormat: subtitleFormat === "none" ? null : subtitleFormat,
          dualSubtitles,
          burnSubtitles,
          subtitleFontSize,
          subtitleMarginV,
          subtitleBox,
          subtitlePosition,
        },
      });

      if (mode === "prepare") {
        const loaded = result.segments ?? [];
        clearUndoHistory();
  setRedoStack([]);
        setPreviewMeta({});
        setTranslatedJsonPath(result.translatedJson ?? "");
        setSegments(loaded);
        syncSpeakerDefaults(loaded, result.speakerGenders, true);
        setCurrentStep(2);
        setStatusLabel(`Ready to edit (${loaded.length} lines)`);
      } else {
        setCurrentStep(4);
        setStatusLabel("Dubbing complete");
        const outVid = result.outputVideo ?? "";
        setFinishedVideo(outVid);
        setFinishedSubtitles(result.subtitlesPath ?? "");
        if (outVid) {
          setMonitorMode("dubbed");
        }
      }
    } catch (err) {
      setErrorMsg(String(err));
      if (mode === "prepare" && latestStepRef.current >= 2) {
        setCanRetryTranslate(true);
        setStatusLabel("Translation failed (Stage 1 cached)");
      } else {
        setStatusLabel("Failed");
      }
      setShowLogsDrawer(true);
    } finally {
      setRunning(false);
      setRunningMode(null);
    }
  }

  function updateSegment(
    index: number,
    patch: Partial<Segment>,
    recordHistory = true,
  ) {
    if (recordHistory) {
      pushUndoSnapshot(segments);
    }
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, ...patch } : seg)),
    );
    setPreviewMeta((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
  }

  function updateSegmentTiming(
    index: number,
    start: number,
    end: number,
    recordHistory = false,
  ) {
    if (recordHistory) {
      pushUndoSnapshot(segments);
    }
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, start, end } : seg)),
    );
    setPreviewMeta((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
  }

  function addSegmentAfter(index: number) {
    pushUndoSnapshot(segments);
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
    setActiveIndex(index + 1);
  }

  function removeSegment(index: number) {
    if (segments.length <= 1) return;
    pushUndoSnapshot(segments);
    setSegments((prev) => prev.filter((_, i) => i !== index));
    setPreviewMeta({});
    if (activeIndex === index) setActiveIndex(null);
  }

  function splitSegment(index: number) {
    const seg = segments[index];
    if (!seg) return;
    const dur = seg.end - seg.start;
    if (dur < 0.4) {
      setErrorMsg("Segment must be at least 0.4s long to split.");
      return;
    }

    pushUndoSnapshot(segments);
    const playheadInside =
      currentTime >= seg.start + 0.2 && currentTime <= seg.end - 0.2;
    const splitAt = Number(
      (playheadInside ? currentTime : (seg.start + seg.end) / 2).toFixed(2),
    );
    const ratio = Math.max(0.15, Math.min(0.85, (splitAt - seg.start) / dur));

    const [srcA, srcB] = splitTextNearRatio(seg.source_text, ratio);
    const [kmA, kmB] = splitTextNearRatio(seg.km_text, ratio);

    const first: Segment = {
      ...seg,
      end: splitAt,
      source_text: srcA,
      km_text: kmA,
    };
    const second: Segment = {
      ...seg,
      start: splitAt,
      source_text: srcB,
      km_text: kmB,
    };

    setSegments((prev) => {
      const copy = [...prev];
      copy.splice(index, 1, first, second);
      return copy;
    });
    setPreviewMeta({});
    setActiveIndex(index);
  }

  function mergeSegmentWithNext(index: number) {
    const cur = segments[index];
    const nxt = segments[index + 1];
    if (!cur || !nxt) return;

    pushUndoSnapshot(segments);
    const merged: Segment = {
      start: cur.start,
      end: Math.max(cur.end, nxt.end),
      speaker: cur.speaker || nxt.speaker || "SPEAKER_00",
      source_text: [cur.source_text.trim(), nxt.source_text.trim()]
        .filter(Boolean)
        .join(" "),
      km_text: [cur.km_text.trim(), nxt.km_text.trim()]
        .filter(Boolean)
        .join(" "),
    };

    setSegments((prev) => {
      const copy = [...prev];
      copy.splice(index, 2, merged);
      return copy;
    });
    setPreviewMeta({});
    setActiveIndex(index);
  }

  async function handlePreviewAllSegments() {
    if (running || previewAllRunning || segments.length === 0) return;

    previewAllStopRef.current = false;
    setPreviewAllRunning(true);
    setErrorMsg("");

    const pending = segments
      .map((seg, i) => ({ seg, i }))
      .filter(({ seg, i }) => seg && seg.km_text.trim() && !previewMeta[i]);

    const chunkSize = 20;
    for (let offset = 0; offset < pending.length; offset += chunkSize) {
      if (previewAllStopRef.current) break;
      const chunk = pending.slice(offset, offset + chunkSize);
      setPreviewingIdx(chunk[0].i);

      try {
        const results = await invoke<
          Array<{ index: number; duration: number; tempo: number; cached: boolean }>
        >("preview_segments_batch", {
          items: chunk.map(({ seg, i }) => ({
            index: i,
            text: seg.km_text,
            slot_duration: Math.max(0, Number(seg.end) - Number(seg.start)),
            voice: speakerVoices[seg.speaker] || ttsVoice,
            rate: Math.round(seg.rate ?? 0),
            pitch: Math.round(seg.pitch ?? 0),
          })),
          backend: ttsBackend,
          voice: ttsVoice,
        });

        setPreviewMeta((prev) => {
          const next = { ...prev };
          for (const item of results) {
            next[item.index] = { duration: item.duration, tempo: item.tempo };
          }
          return next;
        });
      } catch (err) {
        setErrorMsg(`Preview failed: ${String(err)}`);
        break;
      }
    }

    setPreviewingIdx(null);
    setPreviewAllRunning(false);
  }

  function handleStopPreviewAll() {
    previewAllStopRef.current = true;
  }

  function handleAddSpeaker() {
    const nextIdx = speakers.length;
    const newId = `SPEAKER_${String(nextIdx).padStart(2, "0")}`;
    setCustomSpeakers((prev) => [...prev, newId]);
    setSpeakerVoices((prev) => ({
      ...prev,
      [newId]: nextIdx % 2 === 1 ? EDGE_VOICES[1].id : EDGE_VOICES[0].id,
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
        rate: Math.round(seg.rate ?? 0),
        pitch: Math.round(seg.pitch ?? 0),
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

  function openSettings(tab: SettingsTabKey = "general") {
    setSettingsTab(tab);
    setShowSettingsModal(true);
  }

  function handleClearRecentSessions() {
    setRecentSessions([]);
    try {
      localStorage.removeItem("khmer-dub-recent-projects");
    } catch {
      // ignore storage errors
    }
    setStatusLabel("Cleared recent projects");
  }

  function handleSaveStudioDefaults() {
    saveStudioToolDefaults({
      asrModel,
      sourceLang,
      diarize,
      numSpeakers,
      translateBackend,
      ttsBackend,
      ttsVoice,
      bgVolume,
      duck,
      removeVocals,
      dubVolume,
      normalizeDub,
      fitGaps,
      subtitleFormat,
      dualSubtitles,
      burnSubtitles,
      subtitleFontSize,
      subtitleMarginV,
      subtitleBox,
      subtitlePosition,
      showSubtitleOverlay,
      dockCollapsed,
    });
    setStatusLabel("Saved default video & tool settings");
  }

  function handleResetStudioDefaults() {
    const d = DEFAULT_STUDIO_TOOL_SETTINGS;
    setAsrModel(d.asrModel);
    setSourceLang(d.sourceLang);
    setDiarize(d.diarize);
    setNumSpeakers(d.numSpeakers);
    setTranslateBackend(d.translateBackend);
    setTtsBackend(d.ttsBackend);
    setTtsVoice(d.ttsVoice);
    setBgVolume(d.bgVolume);
    setDuck(d.duck);
    setRemoveVocals(d.removeVocals);
    setDubVolume(d.dubVolume);
    setNormalizeDub(d.normalizeDub);
    setFitGaps(d.fitGaps);
    setSubtitleFormat(d.subtitleFormat);
    setDualSubtitles(d.dualSubtitles);
    setBurnSubtitles(d.burnSubtitles);
    setSubtitleFontSize(d.subtitleFontSize);
    setSubtitleMarginV(d.subtitleMarginV);
    setSubtitleBox(d.subtitleBox);
    setSubtitlePosition(d.subtitlePosition);
    setShowSubtitleOverlay(d.showSubtitleOverlay);
    setDockCollapsed(d.dockCollapsed);
    saveStudioToolDefaults(d);
    setStatusLabel("Reset studio defaults");
  }

  function handleRecheckEnvironment() {
    setSetupChecking(true);
    setSetupError("");
    void invoke<EnvStatus>("check_environment")
      .then((status) => setEnvStatus(status))
      .catch((err) => setSetupError(String(err)))
      .finally(() => setSetupChecking(false));
  }

  async function handleRevealPath(path: string) {
    if (!path) return;
    await invoke("reveal_in_explorer", { path });
  }

  async function handleCheckForUpdates() {
    setCheckingUpdate(true);
    setErrorMsg("");
    try {
      const info = await invoke<UpdateInfo>("check_for_updates");
      setUpdateInfo(info);
      setStatusLabel(
        info.updateAvailable
          ? `Update available: v${info.latestVersion}`
          : `Up to date (v${info.currentVersion})`,
      );
    } catch (err) {
      setErrorMsg(`Update check failed: ${String(err)}`);
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleInstallUpdate() {
    if (!updateInfo?.downloadUrl || installingUpdate) return;
    setInstallingUpdate(true);
    setErrorMsg("");
    setStatusLabel(`Downloading v${updateInfo.latestVersion} installer...`);
    try {
      await invoke<string>("download_and_launch_update", {
        url: updateInfo.downloadUrl,
        filename: updateInfo.assetName || null,
      });
      setStatusLabel(`Launched installer v${updateInfo.latestVersion}`);
    } catch (err) {
      setErrorMsg(`Update install failed: ${String(err)}`);
    } finally {
      setInstallingUpdate(false);
    }
  }

  function handleAutoFitWarnings() {
    if (running || segments.length === 0 || warningIndices.length === 0) return;

    const warningSet = new Set(warningIndices);
    let adjustedCount = 0;
    const adjustedIndices: number[] = [];

    const nextSegments = segments.map((seg, idx) => {
      if (!warningSet.has(idx) || !seg.km_text.trim()) return seg;
      const curSlot = Math.max(0.2, seg.end - seg.start);
      const preview = previewMeta[idx];
      const estimatedNeeded = preview
        ? Math.max(curSlot, preview.duration * (preview.tempo / 1.08))
        : Math.max(curSlot, seg.km_text.trim().length / 22);

      const nextSeg = segments[idx + 1];
      const safeMaxEnd = nextSeg
        ? Math.max(seg.end, Number((nextSeg.start - 0.12).toFixed(2)))
        : videoDuration > seg.end
          ? Number((videoDuration - 0.05).toFixed(2))
          : Number((seg.end + 1.5).toFixed(2));

      const targetEnd = Math.min(
        safeMaxEnd,
        Number((seg.start + estimatedNeeded).toFixed(2)),
      );
      if (targetEnd <= seg.end + 0.05) return seg;

      adjustedCount += 1;
      adjustedIndices.push(idx);
      return { ...seg, end: targetEnd };
    });

    if (adjustedCount === 0) {
      setStatusLabel("No extra gap space available before next lines");
      return;
    }

    pushUndoSnapshot(segments);
    setSegments(nextSegments);
    setPreviewMeta((prev) => {
      const copy = { ...prev };
      for (const idx of adjustedIndices) delete copy[idx];
      return copy;
    });
    setStatusLabel(`Auto-fitted ${adjustedCount} line(s) into quiet gaps`);
  }

  async function handlePreviewMix() {
    if (mixPreviewPlaying && mixAudioRef.current) {
      mixAudioRef.current.pause();
      if (videoRef.current) videoRef.current.pause();
      setMixPreviewPlaying(false);
      return;
    }

    if (running || mixPreviewLoading || !videoPath.trim() || segments.length === 0) {
      return;
    }
    if (!translatedJsonPath.trim()) {
      setErrorMsg("Prepare or load translated_km.json before previewing mix.");
      return;
    }

    setMixPreviewLoading(true);
    setErrorMsg("");

    try {
      await invoke("save_translated_segments", {
        path: translatedJsonPath,
        segments,
      });
      const res = await invoke<MixPreviewResult>("preview_dub_mix", {
        options: {
          videoPath,
          translatedJson: translatedJsonPath,
          ttsBackend,
          voice: ttsVoice,
          speakerVoices: ttsBackend === "edge" ? speakerVoices : null,
          bgVolume,
          duck: bgVolume > 0 && duck,
          removeVocals: bgVolume > 0 && removeVocals,
          dubVolume,
          normalizeDub,
          fitGaps,
        },
      });

      if (mixAudioRef.current) {
        mixAudioRef.current.pause();
      }
      const audio = new Audio(convertFileSrc(res.outputWav));
      mixAudioRef.current = audio;
      audio.onended = () => {
        setMixPreviewPlaying(false);
        if (videoRef.current) videoRef.current.pause();
      };

      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.muted = true;
        setIsMuted(true);
        void videoRef.current.play().catch(() => {});
      }
      setMixPreviewPlaying(true);
      await audio.play();
      const cacheNote =
        res.cacheHits && res.segmentCount
          ? ` · ${res.cacheHits}/${res.segmentCount} cached`
          : "";
      const driftNote =
        res.maxDriftSec && res.maxDriftSec > 0.1
          ? ` · max drift ${res.maxDriftSec.toFixed(2)}s`
          : "";
      setStatusLabel(`Mix preview (${res.duration.toFixed(1)}s${cacheNote}${driftNote})`);
    } catch (err) {
      setMixPreviewPlaying(false);
      setErrorMsg(`Mix preview failed: ${String(err)}`);
    } finally {
      setMixPreviewLoading(false);
    }
  }

  async function handleRetranslate(indices?: number[]) {
    if (running || retranslating || !translatedJsonPath || segments.length === 0) {
      return;
    }

    const singleIdx = indices && indices.length === 1 ? indices[0] : null;
    setRetranslating(true);
    setRetranslatingIdx(singleIdx);
    setErrorMsg("");

    try {
      await invoke("save_translated_segments", {
        path: translatedJsonPath,
        segments,
      });

      const res = await invoke<RetranslateResult>("retranslate_segments", {
        translatedJson: translatedJsonPath,
        backend: translateBackend,
        sourceLang: sourceLang === "auto" ? null : sourceLang,
        glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
        llmConfig: resolvedLlmPayload,
        indices: indices ?? null,
      });

      pushUndoSnapshot(segments);
      setSegments(res.segments);
      if (indices && indices.length > 0) {
        setPreviewMeta((prev) => {
          const next = { ...prev };
          for (const idx of indices) {
            delete next[idx];
          }
          return next;
        });
      } else {
        setPreviewMeta({});
      }

      const scope =
        singleIdx !== null
          ? `line #${singleIdx + 1}`
          : `all ${res.segments.length} lines`;
      setStatusLabel(`Re-translated ${scope} (${res.backend})`);
      setLogs((prev) => [
        ...prev,
        `[re-translate] Updated ${scope} via ${res.backend}`,
      ]);
    } catch (err) {
      setErrorMsg(`Re-translate failed: ${String(err)}`);
    } finally {
      setRetranslating(false);
      setRetranslatingIdx(null);
    }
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

  function seekVideo(time: number) {
    const clamped = Math.max(0, time);
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  }

  const rowActionsRef = useRef({
    updateSegment,
    seekVideo,
    handlePreviewSegment,
    handleRetranslate,
    addSegmentAfter,
    removeSegment,
    handlePickVideo,
    runPipeline,
    handleLoadTranslatedJson,
    handleImportSubtitleFile,
  });
  rowActionsRef.current = {
    updateSegment,
    seekVideo,
    handlePreviewSegment,
    handleRetranslate,
    addSegmentAfter,
    removeSegment,
    handlePickVideo,
    runPipeline,
    handleLoadTranslatedJson,
    handleImportSubtitleFile,
  };

  const handleSelectRow = useCallback((idx: number) => {
    setActiveIndex(idx);
  }, []);
  const handlePickVideoStable = useCallback(() => {
    void rowActionsRef.current.handlePickVideo();
  }, []);
  const handleTranscribeStable = useCallback(() => {
    void rowActionsRef.current.runPipeline("prepare");
  }, []);
  const handleLoadJsonStable = useCallback(() => {
    void rowActionsRef.current.handleLoadTranslatedJson();
  }, []);
  const handleImportSubtitleStable = useCallback(() => {
    void rowActionsRef.current.handleImportSubtitleFile();
  }, []);
  const handleOpenLogsStable = useCallback(() => {
    setShowLogsDrawer(true);
  }, []);
  const handleResetFiltersStable = useCallback(() => {
    setSearchQuery("");
    setWarningsOnly(false);
  }, []);
  const handleRowUpdateSegment = useCallback(
    (idx: number, patch: Partial<Segment>, recordHistory = true) => {
      rowActionsRef.current.updateSegment(idx, patch, recordHistory);
    },
    [],
  );
  const handleRowSeek = useCallback((time: number) => {
    rowActionsRef.current.seekVideo(time);
  }, []);
  const handleRowSpeakerVoiceChange = useCallback(
    (speaker: string, voice: string) => {
      speakerVoicesEditedRef.current = true;
      setSpeakerVoices((prev) => ({
        ...prev,
        [speaker]: voice,
      }));
    },
    [],
  );
  const handleRowPreviewSegment = useCallback((idx: number) => {
    void rowActionsRef.current.handlePreviewSegment(idx);
  }, []);
  const handleRowRetranslateSegment = useCallback((idx: number) => {
    void rowActionsRef.current.handleRetranslate([idx]);
  }, []);
  const handleRowAddAfter = useCallback((idx: number) => {
    rowActionsRef.current.addSegmentAfter(idx);
  }, []);
  const handleRowRemoveSegment = useCallback((idx: number) => {
    rowActionsRef.current.removeSegment(idx);
  }, []);

  function togglePlayPause() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }

  function selectAndScrollRow(idx: number) {
    setActiveIndex(idx);
    scriptListRef.current?.scrollToSegment(idx);
  }

  function handleJumpNextWarning() {
    if (warningIndices.length === 0) return;
    const next =
      warningIndices.find((idx) => activeIndex === null || idx > activeIndex) ??
      warningIndices[0];
    selectAndScrollRow(next);
    if (segments[next]) {
      seekVideo(segments[next].start);
    }
  }

  function enqueueVideoFiles(
    entries: { path: string; name: string; sizeBytes?: number }[],
    outDir = batchOutputDir,
  ) {
    if (entries.length === 0) return;
    const sorted = [...entries].sort((a, b) => compareEpisodeNames(a.name, b.name));
    setBatchQueue((prev) => {
      const existingPaths = new Set(prev.map((item) => item.videoPath));
      const added: BatchQueueItem[] = [];
      for (const entry of sorted) {
        if (existingPaths.has(entry.path)) continue;
        existingPaths.add(entry.path);
        added.push({
          id: `${entry.path}::${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          videoPath: entry.path,
          outputPath: buildDubOutputPath(entry.path, outDir),
          name: entry.name,
          sizeBytes: entry.sizeBytes,
          status: "pending",
        });
      }
      return [...prev, ...added].sort((a, b) => compareEpisodeNames(a.name, b.name));
    });
  }

  async function handleImportFolder() {
    const selected = await open({
      directory: true,
      multiple: false,
    });
    if (typeof selected !== "string") return;

    try {
      const items = await invoke<FolderVideoItem[]>("list_folder_videos", {
        folderPath: selected,
      });
      if (items.length === 0) {
        setErrorMsg(`No video files (.mp4, .mov, .mkv, .avi, .webm) found in '${selected}'.`);
        return;
      }
      enqueueVideoFiles(items);
      if (!videoPath && items[0]) {
        const sortedFirst = [...items].sort((a, b) => compareEpisodeNames(a.name, b.name))[0];
        setVideoPath(sortedFirst.path);
        setOutputPath(buildDubOutputPath(sortedFirst.path, batchOutputDir));
        setMonitorMode("original");
      }
      setShowBatchDrawer(true);
      setErrorMsg("");
      setStatusLabel(`Queued ${items.length} video(s) from folder`);
    } catch (err) {
      setErrorMsg(String(err));
    }
  }

  async function handleAddBatchVideos() {
    const selected = await open({
      multiple: true,
      filters: [{ name: "Video", extensions: ["mp4", "mov", "mkv", "avi", "webm"] }],
    });
    const list = Array.isArray(selected)
      ? selected
      : typeof selected === "string"
        ? [selected]
        : [];
    if (list.length === 0) return;

    enqueueVideoFiles(
      list.map((p) => ({
        path: p,
        name: getBaseName(p),
      })),
    );
    if (!videoPath && list[0]) {
      setVideoPath(list[0]);
      setOutputPath(buildDubOutputPath(list[0], batchOutputDir));
      setMonitorMode("original");
    }
    setShowBatchDrawer(true);
  }

  async function handlePickBatchOutputDir() {
    const selected = await open({
      directory: true,
      multiple: false,
    });
    if (typeof selected !== "string") return;
    setBatchOutputDir(selected);
    setBatchQueue((prev) =>
      prev.map((item) =>
        item.status === "pending"
          ? { ...item, outputPath: buildDubOutputPath(item.videoPath, selected) }
          : item,
      ),
    );
  }

  function handleClearBatchOutputDir() {
    setBatchOutputDir("");
    setBatchQueue((prev) =>
      prev.map((item) =>
        item.status === "pending"
          ? { ...item, outputPath: buildDubOutputPath(item.videoPath, "") }
          : item,
      ),
    );
  }

  async function handleLoadEpisode(item: BatchQueueItem) {
    setVideoPath(item.videoPath);
    setOutputPath(item.outputPath);
    setCurrentTime(0);
    setErrorMsg("");

    if (item.translatedJson) {
      try {
        const data = await invoke<{ segments?: Segment[] }>("load_translated_json", {
          path: item.translatedJson,
        });
        const loaded = Array.isArray(data.segments) ? data.segments : [];
        clearUndoHistory();
  setRedoStack([]);
        setPreviewMeta({});
        setTranslatedJsonPath(item.translatedJson);
        setSegments(loaded);
        syncSpeakerDefaults(loaded);
      } catch {
        // ignore if json file is unavailable
      }
    }

    if (item.status === "done" && batchMode === "full") {
      setFinishedVideo(item.outputPath);
      setFinishedSubtitles(item.subtitlesPath ?? "");
      setMonitorMode("dubbed");
      setCurrentStep(4);
      setStatusLabel(`Loaded dubbed ${item.name}`);
    } else {
      setFinishedVideo("");
      setMonitorMode("original");
      setStatusLabel(`Loaded ${item.name}`);
    }
  }

  async function handleStartBatch() {
    if (running || batchRunning) return;
    const pendingItems = batchQueueRef.current.filter((i) => i.status === "pending");
    if (pendingItems.length === 0) return;

    batchStopRef.current = false;
    setBatchStopRequested(false);
    setBatchRunning(true);
    setRunning(true);
    setRunningMode(batchMode);
    setErrorMsg("");

    let doneCount = 0;
    let failCount = 0;

    for (let idx = 0; idx < pendingItems.length; idx += 1) {
      if (batchStopRef.current) break;

      const item = pendingItems[idx];
      setBatchQueue((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? { ...entry, status: "running", error: undefined }
            : entry,
        ),
      );
      setVideoPath(item.videoPath);
      setOutputPath(item.outputPath);
      setFinishedVideo("");
      setFinishedSubtitles("");
      setMonitorMode("original");
      setCurrentStep(0);
      setStatusLabel(`Batch ${idx + 1}/${pendingItems.length}: ${item.name}`);
      setLogs((prev) => [
        ...prev,
        `=== Batch [${idx + 1}/${pendingItems.length}] ${item.name} ===`,
      ]);

      try {
        const result = await invoke<PipelineResult>("run_dubbing_pipeline", {
          options: {
            videoPath: item.videoPath,
            outputPath: item.outputPath,
            mode: batchMode,
            translatedJsonPath: null,
            asrModel,
            sourceLang: sourceLang === "auto" ? null : sourceLang,
            diarize,
            numSpeakers:
              diarize && numSpeakers ? Number.parseInt(numSpeakers, 10) : null,
            translateBackend,
            glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
            llmConfig: resolvedLlmPayload,
            ttsBackend,
            voice: ttsVoice,
            speakerVoices:
              ttsBackend === "edge" &&
              (batchMode !== "full" || speakerVoicesEditedRef.current)
                ? speakerVoices
                : null,
            bgVolume,
            duck: bgVolume > 0 && duck,
            removeVocals: bgVolume > 0 && removeVocals,
            dubVolume,
            normalizeDub,
            fitGaps,
            subtitleFormat: subtitleFormat === "none" ? null : subtitleFormat,
            dualSubtitles,
            burnSubtitles,
            subtitleFontSize,
            subtitleMarginV,
          },
        });

        doneCount += 1;
        const resolvedOut = result.outputVideo ?? item.outputPath;
        setBatchQueue((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  status: "done",
                  outputPath: resolvedOut,
                  translatedJson: result.translatedJson ?? entry.translatedJson,
                  subtitlesPath: result.subtitlesPath ?? entry.subtitlesPath,
                }
              : entry,
          ),
        );

        if (batchMode === "prepare" && result.segments) {
          clearUndoHistory();
  setRedoStack([]);
          setPreviewMeta({});
          setTranslatedJsonPath(result.translatedJson ?? "");
          setSegments(result.segments);
          syncSpeakerDefaults(result.segments, result.speakerGenders, true);
          setCurrentStep(2);
        } else if (result.outputVideo) {
          setFinishedVideo(result.outputVideo);
          setFinishedSubtitles(result.subtitlesPath ?? "");
          setMonitorMode("dubbed");
          setCurrentStep(4);
        }
      } catch (err) {
        failCount += 1;
        const message = String(err);
        setBatchQueue((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "error", error: message }
              : entry,
          ),
        );
        setLogs((prev) => [...prev, `[ERROR] ${item.name}: ${message}`]);
      }
    }

    setBatchRunning(false);
    setRunning(false);
    setRunningMode(null);
    setBatchStopRequested(false);
    setStatusLabel(
      batchStopRef.current
        ? `Batch stopped (${doneCount} done, ${failCount} failed)`
        : `Batch complete (${doneCount} done${failCount > 0 ? `, ${failCount} failed` : ""})`,
    );
  }

  function handleStopBatch() {
    batchStopRef.current = true;
    setBatchStopRequested(true);
  }

  const glossaryMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of glossaryEntries) {
      const src = item.source.trim();
      const dst = item.target.trim();
      if (src && dst) {
        map[src] = dst;
      }
    }
    return map;
  }, [glossaryEntries]);

  function applyGlossaryToCurrentSegments() {
    const pairs = Object.entries(glossaryMap).sort(
      (a, b) => b[0].length - a[0].length,
    );
    if (pairs.length === 0 || segments.length === 0) return;

    pushUndoSnapshot(segments);
    let updatedCount = 0;
    setSegments((prev) =>
      prev.map((seg) => {
        let nextKm = seg.km_text;
        for (const [srcTerm, dstTerm] of pairs) {
          if (/^[A-Za-z0-9_ ]+$/.test(srcTerm)) {
            const escaped = srcTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const re = new RegExp(`(?<!\\w)${escaped}(?!\\w)`, "gi");
            nextKm = nextKm.replace(re, dstTerm);
          } else {
            nextKm = nextKm.split(srcTerm).join(dstTerm);
          }
        }
        if (nextKm !== seg.km_text) {
          updatedCount += 1;
        }
        return { ...seg, km_text: nextKm };
      }),
    );
    setPreviewMeta({});
    setStatusLabel(`Applied glossary to ${updatedCount} line(s)`);
  }

  const activeVideoPath =
    monitorMode === "dubbed" && finishedVideo ? finishedVideo : videoPath;

  const activeEpisodeIndex = batchQueue.findIndex(
    (item) => item.videoPath === videoPath,
  );
  const pendingBatchCount = batchQueue.filter(
    (item) => item.status === "pending" || item.status === "running",
  ).length;

  const missingDeps =
    envStatus &&
    (!envStatus.pythonOk || !envStatus.ffmpegOk || !envStatus.pipelineOk);

  const stageStepItems = STAGES.map((s) => {
    const isDone =
      Boolean(finishedVideo) ||
      currentStep > s.step ||
      (currentStep === s.step && !running && s.step === 2 && segments.length > 0);
    const isActive = currentStep === s.step && running;
    return {
      title: s.step === 3 ? "TTS" : s.name,
      status: (isDone ? "finish" : isActive ? "process" : "wait") as
        | "finish"
        | "process"
        | "wait",
    };
  });

  const activeStageIndex = Math.max(
    0,
    Math.min(3, finishedVideo ? 3 : currentStep > 0 ? currentStep - 1 : 0),
  );

  return (
    <ConfigProvider
      theme={{
        algorithm:
          theme === "dark"
            ? antdTheme.darkAlgorithm
            : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: "#1677ff",
          borderRadius: 6,
          fontSize: 13,
          fontFamily:
            '"Kantumruy Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Khmer", "Khmer OS Battambang", sans-serif',
        },
      }}
    >
      <div className="studio-shell">
        {/* TOP HEADER BAR */}
        <header className="studio-header">
          <div className="brand-group">
            <StudioLogo />
            <Typography.Text strong className="brand-name">
              KHMER DUB STUDIO
            </Typography.Text>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              LOCAL
            </Tag>
            {activeEpisodeIndex >= 0 && (
              <Tag
                color="cyan"
                style={{ marginInlineEnd: 0, cursor: "pointer" }}
                onClick={() => setShowBatchDrawer(true)}
              >
                Ep {activeEpisodeIndex + 1}/{batchQueue.length}
              </Tag>
            )}
            <Tag
              color={running ? "processing" : "success"}
              icon={running ? <SyncOutlined spin /> : <CheckCircleOutlined />}
              style={{ marginInlineEnd: 0, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis" }}
            >
              {statusLabel}
            </Tag>
          </div>

          <Space size={6} className="header-actions">
            <Tooltip title={videoPath || "Choose an input video"}>
              <Button
                icon={<FolderOpenOutlined />}
                onClick={handlePickVideo}
                disabled={running}
                style={{ maxWidth: 185 }}
              >
                <span className="btn-ellipsis">
                  {videoPath ? getBaseName(videoPath) : "Open Video"}
                </span>
              </Button>
            </Tooltip>

            <Tooltip title="Load existing translated_km.json">
              <Button
                icon={<FileTextOutlined />}
                onClick={handleLoadTranslatedJson}
                disabled={running || importingSubs}
              >
                Load JSON
              </Button>
            </Tooltip>

            <Tooltip title="Import existing .srt, .vtt, or .ass subtitles (skips ASR)">
              <Button
                icon={<FileTextOutlined />}
                loading={importingSubs}
                onClick={handleImportSubtitleFile}
                disabled={running}
              >
                Import Sub
              </Button>
            </Tooltip>

            <Popover
              trigger="click"
              placement="bottomRight"
              title={
                <Space style={{ width: "100%", justifyContent: "space-between" }}>
                  <span>Recent Projects</span>
                  {(videoPath || translatedJsonPath) && (
                    <Button size="small" type="link" onClick={handleClearSession}>
                      New Workspace
                    </Button>
                  )}
                </Space>
              }
              content={
                <div style={{ width: 290, maxHeight: 280, overflowY: "auto" }}>
                  {recentSessions.length === 0 ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Your recent video workspaces will appear here automatically.
                    </Typography.Text>
                  ) : (
                    <Space orientation="vertical" size={6} style={{ width: "100%" }}>
                      {recentSessions.map((item) => (
                        <Button
                          key={item.id}
                          size="small"
                          block
                          style={{
                            textAlign: "left",
                            height: "auto",
                            paddingBlock: 6,
                          }}
                          type={
                            item.id === (videoPath.trim() || translatedJsonPath.trim())
                              ? "primary"
                              : "default"
                          }
                          ghost={
                            item.id === (videoPath.trim() || translatedJsonPath.trim())
                          }
                          disabled={running}
                          onClick={() => void applySession(item)}
                        >
                          <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                            {item.name}
                          </div>
                          <div style={{ fontSize: 10, opacity: 0.7 }}>
                            {item.translateBackend} · {item.ttsBackend}
                            {item.finishedVideo ? " · Dubbed" : ""}
                          </div>
                        </Button>
                      ))}
                    </Space>
                  )}
                </div>
              }
            >
              <Tooltip title="Resume a recent dubbing session">
                <Button icon={<HistoryOutlined />} disabled={running}>
                  Recent
                </Button>
              </Tooltip>
            </Popover>

            <Tooltip title="Import a folder or queue multiple episodes">
              <Badge count={pendingBatchCount} size="small" offset={[-2, 2]}>
                <Button
                  icon={<FolderAddOutlined />}
                  type={showBatchDrawer ? "primary" : "default"}
                  ghost={showBatchDrawer}
                  onClick={() => setShowBatchDrawer(true)}
                >
                  {batchQueue.length > 0
                    ? `Episodes (${batchQueue.length})`
                    : "Batch Folder"}
                </Button>
              </Badge>
            </Tooltip>

            <Tooltip title="Toggle Python & FFmpeg pipeline logs">
              <Button
                icon={<CodeOutlined />}
                type={showLogsDrawer ? "primary" : "default"}
                ghost={showLogsDrawer}
                onClick={() => setShowLogsDrawer((v) => !v)}
              >
                Logs{logs.length > 0 ? ` (${logs.length})` : ""}
              </Button>
            </Tooltip>

            <Tooltip
              title={
                theme === "dark"
                  ? "Switch to Light Mode"
                  : "Switch to Dark Mode"
              }
            >
              <Button
                icon={theme === "dark" ? <SunOutlined /> : <MoonOutlined />}
                onClick={() =>
                  setTheme((t) => (t === "dark" ? "light" : "dark"))
                }
                aria-label="Toggle theme"
              />
            </Tooltip>

            <Tooltip title="Studio Settings, Paths & Environment">
              <Button
                icon={<SettingOutlined />}
                danger={Boolean(missingDeps)}
                onClick={() => openSettings("general")}
                aria-label="Settings"
              />
            </Tooltip>

            {updateInfo?.updateAvailable && (
              <Tooltip title={`New GitHub release v${updateInfo.latestVersion} available`}>
                <Button
                  icon={<CloudDownloadOutlined />}
                  type="primary"
                  ghost
                  onClick={() => openSettings("runtime")}
                >
                  v{updateInfo.latestVersion}
                </Button>
              </Tooltip>
            )}

            <Tooltip
              title={
                segments.length > 0
                  ? "Save edits and render dubbed MP4 (M3–M4)"
                  : "Run full 1-Click Dubbing pipeline (M1–M4)"
              }
            >
              <Button
                type="primary"
                icon={<CloudUploadOutlined />}
                loading={running}
                disabled={!videoPath.trim()}
                onClick={() =>
                  void runPipeline(segments.length > 0 ? "render" : "full")
                }
              >
                {running
                  ? "Working..."
                  : segments.length > 0
                    ? "Export Dub"
                    : "1-Click Export"}
              </Button>
            </Tooltip>
          </Space>
        </header>

        {/* ALERTS */}
        {missingDeps && envStatus && (
          <Alert
            type="warning"
            banner
            showIcon
            title={
              <span>
                <strong>Runtime check:</strong>{" "}
                {!envStatus.pipelineOk && "pipeline/run_all.py missing. "}
                {!envStatus.pythonOk &&
                  `Python dependencies missing for '${envStatus.pythonPath}'. `}
                {!envStatus.ffmpegOk && "FFmpeg not found on PATH."}
              </span>
            }
            action={
              <Button size="small" onClick={() => setShowSetupWizard(true)}>
                Setup Wizard
              </Button>
            }
          />
        )}

        {errorMsg && (
          <Alert
            type="error"
            banner
            showIcon
            title={errorMsg}
            closable={{ onClose: () => setErrorMsg("") }}
          />
        )}

        {/* MAIN RESIZABLE WORKSPACE */}
        <div className="studio-workspace">
          <Splitter
            orientation="vertical"
            style={{ flex: 1, minHeight: 0 }}
            onResize={(sizes) => {
              if (!dockCollapsed && typeof sizes[1] === "number" && sizes[1] >= 192) {
                setDockHeight(Math.round(sizes[1]));
              }
            }}
          >
            <Splitter.Panel min="42%">
              <Splitter style={{ height: "100%", width: "100%" }}>
                <Splitter.Panel defaultSize={372} min={270} max="55%" collapsible>
                  {/* LEFT MONITOR PANE */}
                  <aside className="monitor-pane">
            <div className="monitor-top">
              <Segmented
                size="small"
                value={monitorMode}
                onChange={(val) =>
                  setMonitorMode(val as "original" | "dubbed")
                }
                options={[
                  { label: "Original", value: "original" },
                  {
                    label: finishedVideo ? "Dubbed ✓" : "Dubbed",
                    value: "dubbed",
                    disabled: !finishedVideo,
                  },
                ]}
              />

              <Space size={4}>
                <Tooltip
                  title={
                    showSubtitleOverlay
                      ? "Hide live WYSIWYG subtitle overlay"
                      : "Show live WYSIWYG subtitle overlay"
                  }
                >
                  <Button
                    size="small"
                    type={showSubtitleOverlay ? "primary" : "default"}
                    ghost={showSubtitleOverlay}
                    disabled={segments.length === 0}
                    onClick={() => setShowSubtitleOverlay((v) => !v)}
                  >
                    CC
                  </Button>
                </Tooltip>
                {(finishedVideo || videoPath) && (
                  <Button
                    size="small"
                    type="link"
                    onClick={() => void handleRevealPath(finishedVideo || videoPath)}
                  >
                    Show in folder
                  </Button>
                )}
              </Space>
            </div>

            <div
              ref={videoStageRef}
              className={`video-stage ${activeVideoPath ? "video-stage-playing" : "video-stage-empty"}`}
            >
              {activeVideoPath ? (
                <>
                  <video
                    ref={videoRef}
                    key={activeVideoPath}
                    className="stage-video"
                    src={convertFileSrc(activeVideoPath)}
                    muted={isMuted}
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      if (Number.isFinite(el.duration)) setVideoDuration(el.duration);
                      if (el.videoWidth > 0 && el.videoHeight > 0) {
                        setVideoNaturalSize({ w: el.videoWidth, h: el.videoHeight });
                      }
                      el.playbackRate = playbackRate;
                    }}
                    onTimeUpdate={(e) =>
                      setCurrentTime(e.currentTarget.currentTime)
                    }
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    onClick={togglePlayPause}
                  />
                  {showSubtitleOverlay &&
                    !(monitorMode === "dubbed" && burnSubtitles && finishedVideo) &&
                    activePlaybackSegment &&
                    (activePlaybackSegment.km_text.trim() ||
                      activePlaybackSegment.source_text.trim()) && (() => {
                      const frameH = Math.max(renderedVideoFrame.height || 288, 120);
                      const scaledFont = Math.max(
                        11,
                        Math.round((subtitleFontSize / 288) * frameH),
                      );
                      const scaledMargin = Math.max(
                        4,
                        Math.round((subtitleMarginV / 288) * frameH),
                      );
                      return (
                        <div
                          className="stage-video-frame-box"
                          style={{
                            left: `${renderedVideoFrame.left}px`,
                            top: `${renderedVideoFrame.top}px`,
                            width:
                              renderedVideoFrame.width > 0
                                ? `${renderedVideoFrame.width}px`
                                : "100%",
                            height:
                              renderedVideoFrame.height > 0
                                ? `${renderedVideoFrame.height}px`
                                : "100%",
                          }}
                        >
                          <div
                            className="stage-subtitle-overlay"
                            style={
                              subtitlePosition === "top"
                                ? { top: `${scaledMargin}px`, bottom: "auto" }
                                : { bottom: `${scaledMargin}px`, top: "auto" }
                            }
                          >
                            {activePlaybackSegment.km_text.trim() && (
                              <div
                                className={`sub-km ${burnSubtitles && !subtitleBox ? "sub-km-burn" : ""}`}
                                style={{ fontSize: `${scaledFont}px` }}
                              >
                                {activePlaybackSegment.km_text}
                              </div>
                            )}
                            {dualSubtitles &&
                              activePlaybackSegment.source_text.trim() && (
                                <div
                                  className={`sub-src ${burnSubtitles && !subtitleBox ? "sub-src-burn" : ""}`}
                                  style={{
                                    fontSize: `${Math.max(10, Math.round(scaledFont * 0.78))}px`,
                                  }}
                                >
                                  {activePlaybackSegment.source_text}
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    })()}
                </>
              ) : (
                <button
                  type="button"
                  className="empty-stage-btn"
                  onClick={handlePickVideo}
                  disabled={running}
                >
                  <VideoCameraAddOutlined className="empty-stage-icon" />
                  <span>Click to select a video (.mp4, .mov, .mkv)</span>
                  <small>Local-first Khmer AI dubbing studio</small>
                </button>
              )}
            </div>

            <div className="transport-bar">
              <Button
                size="small"
                type="text"
                icon={isPlaying ? <PauseOutlined /> : <CaretRightOutlined />}
                onClick={togglePlayPause}
                disabled={!activeVideoPath}
                title="Play / Pause (Space)"
              />

              <Slider
                min={0}
                max={Math.max(videoDuration, 0.1)}
                step={0.05}
                value={Math.min(currentTime, Math.max(videoDuration, 0.1))}
                onChange={seekVideo}
                disabled={!activeVideoPath}
                style={{ flex: 1, margin: "0 4px" }}
                tooltip={{ formatter: (v) => formatTimecode(v ?? 0) }}
              />

              <Typography.Text type="secondary" className="timecode">
                {formatTimecode(currentTime)} / {formatTimecode(videoDuration)}
              </Typography.Text>

              <Select
                size="small"
                value={playbackRate}
                onChange={(nextRate) => {
                  setPlaybackRate(nextRate);
                  if (videoRef.current) videoRef.current.playbackRate = nextRate;
                }}
                style={{ width: 68 }}
                options={[
                  { value: 0.75, label: "0.75x" },
                  { value: 1, label: "1x" },
                  { value: 1.25, label: "1.25x" },
                  { value: 1.5, label: "1.5x" },
                ]}
              />

              <Button
                size="small"
                type="text"
                icon={isMuted ? <AudioMutedOutlined /> : <SoundOutlined />}
                onClick={() => setIsMuted((m) => !m)}
                disabled={!activeVideoPath}
                title={isMuted ? "Unmute" : "Mute"}
              />
            </div>

            <div className="stage-stepper">
              <Steps
                size="small"
                current={activeStageIndex}
                items={stageStepItems}
              />
            </div>
                  </aside>
                </Splitter.Panel>

                <Splitter.Panel min={420}>
                  {/* RIGHT SCRIPT & ENGINE WORKSPACE */}
                  <main className="script-pane">
            {/* ENGINE BAR */}
            <div className="engine-bar">
              <Space wrap size={8}>
                <Space size={4}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    STT:
                  </Typography.Text>
                  <Select
                    size="small"
                    value={asrModel}
                    onChange={setAsrModel}
                    disabled={running}
                    style={{ width: 158 }}
                    options={[
                      { value: "tiny", label: "Whisper Tiny (Fast)" },
                      { value: "base", label: "Whisper Base (Balanced)" },
                      { value: "small", label: "Whisper Small (Accurate)" },
                    ]}
                  />
                </Space>

                <Space size={4}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    Translate:
                  </Typography.Text>
                  <Select
                    size="small"
                    value={translateBackend}
                    onChange={setTranslateBackend}
                    disabled={running}
                    style={{ width: 162 }}
                    options={[
                      { value: "google", label: "Google Translate (Online)" },
                      { value: "llm", label: "LLM Context (AI)" },
                      { value: "mymemory", label: "MyMemory (Online)" },
                      { value: "nllb", label: "NLLB-200 (Offline)" },
                    ]}
                  />
                  {translateBackend === "llm" && (
                    <Tooltip
                      title={`Configure ${LLM_PROVIDER_DEFAULTS[llmConfig.provider].label} (${llmConfig.model})`}
                    >
                      <Button
                        size="small"
                        icon={<SettingOutlined />}
                        type={
                          LLM_PROVIDER_DEFAULTS[llmConfig.provider].needsKey &&
                          !llmConfig.apiKey.trim()
                            ? "primary"
                            : "default"
                        }
                        ghost={
                          LLM_PROVIDER_DEFAULTS[llmConfig.provider].needsKey &&
                          !llmConfig.apiKey.trim()
                        }
                        onClick={() => openSettings("llm")}
                      >
                        LLM
                      </Button>
                    </Tooltip>
                  )}
                </Space>

                <Space size={4}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    Src:
                  </Typography.Text>
                  <Select
                    size="small"
                    value={sourceLang}
                    onChange={setSourceLang}
                    disabled={running}
                    style={{ width: 118 }}
                    options={SOURCE_LANGUAGES.map((l) => ({
                      value: l.id,
                      label: l.label,
                    }))}
                  />
                </Space>

                <Tag color="green" style={{ marginInlineEnd: 0 }}>
                  Dub: Khmer
                </Tag>
              </Space>

              <Space size={6}>
                {segments.length === 0 ? (
                  <>
                    <Button
                      size="small"
                      loading={running && runningMode === "full"}
                      onClick={() => void runPipeline("full")}
                      disabled={running || !videoPath.trim()}
                    >
                      1-Click Dub
                    </Button>
                    <Tooltip
                      title={
                        canRetryTranslate
                          ? "Retry Khmer translation using cached Stage 1 transcript (skips Whisper ASR)"
                          : "Extract speech (Whisper) and translate into Khmer lines (M1–M2)"
                      }
                    >
                      <Button
                        size="small"
                        type="primary"
                        icon={<ThunderboltOutlined />}
                        loading={running && runningMode === "prepare"}
                        disabled={running || !videoPath.trim()}
                        onClick={() => void runPipeline("prepare")}
                      >
                        {canRetryTranslate
                          ? "Retry Translate"
                          : "Transcribe & Translate"}
                      </Button>
                    </Tooltip>
                  </>
                ) : (
                  <>
                    <Tooltip title="Re-run speech transcription & Khmer translation from video (overwrites current lines)">
                      <Button
                        size="small"
                        icon={<ThunderboltOutlined />}
                        loading={running && runningMode === "prepare"}
                        disabled={running || !videoPath.trim()}
                        onClick={() => void runPipeline("prepare")}
                      >
                        Re-transcribe
                      </Button>
                    </Tooltip>
                    <Tooltip title="Save edits and render dubbed MP4 (M3–M4)">
                      <Button
                        size="small"
                        type="primary"
                        icon={<CloudUploadOutlined />}
                        loading={running && runningMode === "render"}
                        disabled={running || !videoPath.trim()}
                        onClick={() => void runPipeline("render")}
                      >
                        Render Dub
                      </Button>
                    </Tooltip>
                  </>
                )}
              </Space>
            </div>

            {/* SCRIPT & VOICE TOOLBAR */}
            <div className="script-toolbar">
              <Space wrap size={6}>
                <Input
                  size="small"
                  prefix={<SearchOutlined />}
                  allowClear
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search source or Khmer lines..."
                  style={{ width: 195 }}
                />

                <Button
                  size="small"
                  icon={<WarningOutlined />}
                  danger={warningsOnly}
                  type={warningsOnly ? "primary" : "default"}
                  ghost={warningsOnly}
                  onClick={() => setWarningsOnly((v) => !v)}
                  disabled={segments.length === 0}
                >
                  Warnings ({warningIndices.length})
                </Button>

                {warningIndices.length > 0 && (
                  <Tooltip title="Extend tight warning lines into available silent gaps before the next line">
                    <Button
                      size="small"
                      icon={<ExpandAltOutlined />}
                      onClick={handleAutoFitWarnings}
                      disabled={running || retranslating}
                    >
                      Auto-Fit Gaps
                    </Button>
                  </Tooltip>
                )}

                <Select
                  size="small"
                  value={ttsBackend}
                  onChange={setTtsBackend}
                  disabled={running}
                  style={{ width: 142 }}
                  options={[
                    { value: "edge", label: "Edge Neural TTS" },
                    { value: "gtts", label: "gTTS (Online)" },
                    { value: "mms", label: "MMS-TTS (Offline)" },
                  ]}
                />

                {ttsBackend === "edge" && (
                  <Button
                    size="small"
                    icon={<TeamOutlined />}
                    type={showSpeakerBar ? "primary" : "default"}
                    ghost={showSpeakerBar}
                    onClick={() => setShowSpeakerBar((v) => !v)}
                  >
                    Voices ({speakers.length})
                  </Button>
                )}

                <Button
                  size="small"
                  icon={<BookOutlined />}
                  type={Object.keys(glossaryMap).length > 0 ? "primary" : "default"}
                  ghost={Object.keys(glossaryMap).length > 0}
                  onClick={() => setShowGlossaryModal(true)}
                  disabled={running || retranslating}
                >
                  Glossary ({Object.keys(glossaryMap).length})
                </Button>

                <Tooltip
                  title={`Re-translate all lines via ${translateBackend}${Object.keys(glossaryMap).length > 0 ? ` + ${Object.keys(glossaryMap).length} glossary term(s)` : ""} without re-running Whisper ASR`}
                >
                  <Button
                    size="small"
                    icon={<TranslationOutlined />}
                    loading={retranslating && retranslatingIdx === null}
                    onClick={() => void handleRetranslate()}
                    disabled={
                      running ||
                      retranslating ||
                      segments.length === 0 ||
                      !translatedJsonPath
                    }
                  >
                    Re-translate All
                  </Button>
                </Tooltip>
              </Space>

              <Space wrap size={6}>
                <Button
                  size="small"
                  icon={<UndoOutlined />}
                  onClick={handleUndo}
                  disabled={running || retranslating || undoStack.length === 0}
                  title="Undo last segment edit (Ctrl+Z)"
                >
                  Undo
                </Button>
                <Button
                  size="small"
                  icon={<RedoOutlined />}
                  onClick={handleRedo}
                  disabled={running || retranslating || redoStack.length === 0}
                  title="Redo segment edit (Ctrl+Y / Ctrl+Shift+Z)"
                >
                  Redo
                </Button>
                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    addSegmentAfter(
                      activeIndex !== null ? activeIndex : segments.length - 1,
                    )
                  }
                  disabled={running}
                >
                  Add Line
                </Button>
                <Tooltip title="Split selected line at playhead (or midpoint)">
                  <Button
                    size="small"
                    icon={<ScissorOutlined />}
                    onClick={() => {
                      if (activeIndex !== null) splitSegment(activeIndex);
                    }}
                    disabled={
                      running ||
                      activeIndex === null ||
                      !segments[activeIndex] ||
                      segments[activeIndex].end - segments[activeIndex].start < 0.4
                    }
                  >
                    Split
                  </Button>
                </Tooltip>
                <Tooltip title="Merge selected line with the next line">
                  <Button
                    size="small"
                    icon={<MergeCellsOutlined />}
                    onClick={() => {
                      if (activeIndex !== null) mergeSegmentWithNext(activeIndex);
                    }}
                    disabled={
                      running ||
                      activeIndex === null ||
                      activeIndex >= segments.length - 1
                    }
                  >
                    Merge Next
                  </Button>
                </Tooltip>
                <Button
                  size="small"
                  onClick={() => void handleExportSubtitlesNow("srt")}
                  disabled={running || segments.length === 0 || !translatedJsonPath}
                >
                  .SRT
                </Button>
                <Button
                  size="small"
                  onClick={() => void handleExportSubtitlesNow("vtt")}
                  disabled={running || segments.length === 0 || !translatedJsonPath}
                >
                  .VTT
                </Button>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {filteredRows.length}/{segments.length} lines
                </Typography.Text>
              </Space>
            </div>

            {/* COLLAPSIBLE SPEAKER VOICE MAPPING BAR */}
            {ttsBackend === "edge" && showSpeakerBar && (
              <div className="speaker-drawer">
                <Space wrap size={8}>
                  <Space size={4}>
                    <Typography.Text strong style={{ fontSize: 12 }}>
                      Default:
                    </Typography.Text>
                    <Select
                      size="small"
                      value={ttsVoice}
                      onChange={setTtsVoice}
                      disabled={running}
                      style={{ width: 155 }}
                      options={EDGE_VOICES.map((v) => ({
                        value: v.id,
                        label: v.label,
                      }))}
                    />
                  </Space>

                  {speakers.map((spk) => {
                    const palette = getSpeakerPalette(spk, speakers);
                    return (
                      <Space key={spk} size={4}>
                        <Badge color={palette.dot} text={spk} />
                        <Select
                          size="small"
                          value={speakerVoices[spk] || ttsVoice}
                          onChange={(val) => {
                            speakerVoicesEditedRef.current = true;
                            setSpeakerVoices((prev) => ({
                              ...prev,
                              [spk]: val,
                            }));
                          }}
                          disabled={running}
                          style={{ width: 150 }}
                          options={EDGE_VOICES.map((v) => ({
                            value: v.id,
                            label: v.label,
                          }))}
                        />
                      </Space>
                    );
                  })}
                </Space>

                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  onClick={handleAddSpeaker}
                  disabled={running}
                >
                  Speaker
                </Button>
              </div>
            )}

            {/* SEGMENT TABLE */}
            <div className="table-wrap">
              {embeddedSubs.some((s) => s.isText) && segments.length === 0 && !running && (
                <div className="table-render-banner">
                  <FileTextOutlined />
                  <span>
                    Found {embeddedSubs.filter((s) => s.isText).length} embedded subtitle track(s) in video:
                  </span>
                  <Select
                    size="small"
                    value={selectedSubStream}
                    onChange={setSelectedSubStream}
                    style={{ minWidth: 165 }}
                    options={embeddedSubs
                      .filter((s) => s.isText)
                      .map((s) => ({
                        value: s.streamIndex,
                        label: `#${s.streamIndex} ${s.language || "und"} (${s.codecName})${s.title ? ` - ${s.title}` : ""}`,
                      }))}
                  />
                  <Button
                    size="small"
                    type="primary"
                    loading={importingSubs}
                    onClick={() => void handleImportEmbeddedTrack(selectedSubStream)}
                  >
                    Import Track (Skip ASR)
                  </Button>
                </div>
              )}

              {running && segments.length > 0 && (
                <div className="table-render-banner">
                  <SyncOutlined spin />
                  <span>{statusLabel}</span>
                  <div style={{ flex: 1, maxWidth: 240, marginLeft: "auto" }}>
                    <Progress
                      size="small"
                      status="active"
                      percent={Math.min(
                        96,
                        Math.max(18, Math.round((currentStep / STAGES.length) * 90)),
                      )}
                    />
                  </div>
                </div>
              )}

              <div className="table-head">
                <div>#</div>
                <div>START / END</div>
                <div>SPEAKER</div>
                <div>DUB TEXT (SOURCE + KHMER)</div>
                <div>VOICE PROFILE</div>
                <div>AUDIO</div>
              </div>

              <VirtualizedScriptList
                ref={scriptListRef}
                segments={segments}
                filteredRows={filteredRows}
                speakers={speakers}
                speakerVoices={speakerVoices}
                ttsVoice={ttsVoice}
                previewMeta={previewMeta}
                activeIndex={activeIndex}
                currentTime={currentTime}
                running={running}
                retranslating={retranslating}
                previewingIdx={previewingIdx}
                retranslatingIdx={retranslatingIdx}
                ttsBackend={ttsBackend}
                translateBackend={translateBackend}
                translatedJsonPath={translatedJsonPath}
                videoPath={videoPath}
                currentStep={currentStep}
                statusLabel={statusLabel}
                latestLog={logs[logs.length - 1] ?? ""}
                onPickVideo={handlePickVideoStable}
                onTranscribe={handleTranscribeStable}
                onLoadJson={handleLoadJsonStable}
                onImportSubtitle={handleImportSubtitleStable}
                onOpenLogs={handleOpenLogsStable}
                onResetFilters={handleResetFiltersStable}
                onSelect={handleSelectRow}
                onUpdateSegment={handleRowUpdateSegment}
                onSeek={handleRowSeek}
                onSpeakerVoiceChange={handleRowSpeakerVoiceChange}
                onPreviewSegment={handleRowPreviewSegment}
                onRetranslateSegment={handleRowRetranslateSegment}
                onAddAfter={handleRowAddAfter}
                onRemoveSegment={handleRowRemoveSegment}
              />
            </div>
                  </main>
                </Splitter.Panel>
              </Splitter>
            </Splitter.Panel>

            <Splitter.Panel
              size={dockCollapsed ? 38 : dockHeight}
              min={dockCollapsed ? 38 : 192}
              max="48%"
              resizable={!dockCollapsed}
            >
              {/* BOTTOM TIMELINE + TOOLS DOCK */}
              <TimelineDock
                segments={segments}
                speakers={speakers}
                activeIndex={activeIndex}
                currentTime={currentTime}
                videoDuration={videoDuration}
                waveformPeaks={waveformPeaks}
                waveformDuration={waveformDuration}
                running={running}
                hasVideo={Boolean(videoPath.trim())}
                ttsBackend={ttsBackend}
                previewMeta={previewMeta}
                bgVolume={bgVolume}
                onBgVolumeChange={setBgVolume}
                duck={duck}
                onDuckChange={setDuck}
                removeVocals={removeVocals}
                onRemoveVocalsChange={setRemoveVocals}
                dubVolume={dubVolume}
                onDubVolumeChange={setDubVolume}
                normalizeDub={normalizeDub}
                onNormalizeDubChange={setNormalizeDub}
                fitGaps={fitGaps}
                onFitGapsChange={setFitGaps}
                diarize={diarize}
                onDiarizeChange={setDiarize}
                numSpeakers={numSpeakers}
                onNumSpeakersChange={setNumSpeakers}
                subtitleFormat={subtitleFormat}
                onSubtitleFormatChange={setSubtitleFormat}
                dualSubtitles={dualSubtitles}
                onDualSubtitlesChange={setDualSubtitles}
                burnSubtitles={burnSubtitles}
                onBurnSubtitlesChange={setBurnSubtitles}
                subtitleFontSize={subtitleFontSize}
                onSubtitleFontSizeChange={setSubtitleFontSize}
                subtitleMarginV={subtitleMarginV}
                onSubtitleMarginVChange={setSubtitleMarginV}
                subtitleBox={subtitleBox}
                onSubtitleBoxChange={setSubtitleBox}
                subtitlePosition={subtitlePosition}
                onSubtitlePositionChange={setSubtitlePosition}
                onSeek={seekVideo}
                onSelectSegment={(idx) => selectAndScrollRow(idx)}
                onUpdateSegmentTiming={updateSegmentTiming}
                onSplitActive={() => {
                  if (activeIndex !== null) splitSegment(activeIndex);
                }}
                onRenderDub={() => void runPipeline("render")}
                onJumpNextWarning={handleJumpNextWarning}
                warningCount={warningIndices.length}
                previewAllRunning={previewAllRunning}
                onPreviewAll={() => void handlePreviewAllSegments()}
                onStopPreviewAll={handleStopPreviewAll}
                mixPreviewLoading={mixPreviewLoading}
                mixPreviewPlaying={mixPreviewPlaying}
                onPreviewMix={() => void handlePreviewMix()}
                collapsed={dockCollapsed}
                onToggleCollapse={() => setDockCollapsed((v) => !v)}
                theme={theme}
                onSaveToolDefaults={handleSaveStudioDefaults}
                onResetToolDefaults={handleResetStudioDefaults}
              />
            </Splitter.Panel>
          </Splitter>
        </div>

        {/* ANT DESIGN LOGS DRAWER */}
        <Drawer
          placement="bottom"
          size={260}
          open={showLogsDrawer}
          onClose={() => setShowLogsDrawer(false)}
          title={
            <Space size={8}>
              <CodeOutlined />
              <span>Pipeline Logs &amp; Output</span>
              {finishedSubtitles && (
                <Tag color="blue">{getBaseName(finishedSubtitles)}</Tag>
              )}
            </Space>
          }
          extra={
            <Space size={6}>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => void navigator.clipboard.writeText(logs.join("\n"))}
                disabled={logs.length === 0}
              >
                Copy
              </Button>
              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={() => setLogs([])}
                disabled={logs.length === 0}
              >
                Clear
              </Button>
            </Space>
          }
        >
          <div className="logs-content">
            {logs.length === 0 ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Python &amp; FFmpeg output will stream here when a stage runs...
              </Typography.Text>
            ) : (
              logs.map((line, i) => <div key={i}>{line}</div>)
            )}
            <div ref={logEndRef} />
          </div>
        </Drawer>

        {/* ANT DESIGN SETTINGS MODAL */}
        <SettingsModal
          open={showSettingsModal}
          activeTab={settingsTab}
          onTabChange={setSettingsTab}
          onClose={() => setShowSettingsModal(false)}
          running={running}
          theme={theme}
          onThemeChange={setTheme}
          showSubtitleOverlay={showSubtitleOverlay}
          onShowSubtitleOverlayChange={setShowSubtitleOverlay}
          dockCollapsed={dockCollapsed}
          onDockCollapsedChange={setDockCollapsed}
          asrModel={asrModel}
          onAsrModelChange={setAsrModel}
          sourceLang={sourceLang}
          onSourceLangChange={setSourceLang}
          diarize={diarize}
          onDiarizeChange={setDiarize}
          numSpeakers={numSpeakers}
          onNumSpeakersChange={setNumSpeakers}
          translateBackend={translateBackend}
          onTranslateBackendChange={setTranslateBackend}
          ttsBackend={ttsBackend}
          onTtsBackendChange={setTtsBackend}
          ttsVoice={ttsVoice}
          onTtsVoiceChange={setTtsVoice}
          fitGaps={fitGaps}
          onFitGapsChange={setFitGaps}
          normalizeDub={normalizeDub}
          onNormalizeDubChange={setNormalizeDub}
          duck={duck}
          onDuckChange={setDuck}
          removeVocals={removeVocals}
          onRemoveVocalsChange={setRemoveVocals}
          subtitleFormat={subtitleFormat}
          onSubtitleFormatChange={setSubtitleFormat}
          dualSubtitles={dualSubtitles}
          onDualSubtitlesChange={setDualSubtitles}
          burnSubtitles={burnSubtitles}
          onBurnSubtitlesChange={setBurnSubtitles}
          subtitleBox={subtitleBox}
          onSubtitleBoxChange={setSubtitleBox}
          subtitlePosition={subtitlePosition}
          onSubtitlePositionChange={setSubtitlePosition}
          bgVolume={bgVolume}
          onBgVolumeChange={setBgVolume}
          dubVolume={dubVolume}
          onDubVolumeChange={setDubVolume}
          subtitleFontSize={subtitleFontSize}
          onSubtitleFontSizeChange={setSubtitleFontSize}
          subtitleMarginV={subtitleMarginV}
          onSubtitleMarginVChange={setSubtitleMarginV}
          onSaveStudioDefaults={handleSaveStudioDefaults}
          onResetStudioDefaults={handleResetStudioDefaults}
          videoPath={videoPath}
          onVideoPathChange={setVideoPath}
          outputPath={outputPath}
          onOutputPathChange={setOutputPath}
          translatedJsonPath={translatedJsonPath}
          finishedVideo={finishedVideo}
          onPickVideo={() => void handlePickVideo()}
          onPickOutput={() => void handlePickOutput()}
          onLoadJson={() => void handleLoadTranslatedJson()}
          onRevealPath={(p) => void handleRevealPath(p)}
          recentCount={recentSessions.length}
          glossaryCount={glossaryEntries.length}
          onClearRecentSessions={handleClearRecentSessions}
          onClearSession={handleClearSession}
          llmConfig={llmConfig}
          onLlmConfigChange={setLlmConfig}
          envStatus={envStatus}
          setupChecking={setupChecking}
          onRecheckEnv={handleRecheckEnvironment}
          onOpenSetupWizard={() => {
            setShowSettingsModal(false);
            setShowSetupWizard(true);
          }}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          installingUpdate={installingUpdate}
          onCheckForUpdates={() => void handleCheckForUpdates()}
          onInstallUpdate={() => void handleInstallUpdate()}
        />

        {/* ANT DESIGN BATCH FOLDER QUEUE DRAWER */}
        <BatchQueueDrawer
          open={showBatchDrawer}
          onClose={() => setShowBatchDrawer(false)}
          items={batchQueue}
          batchMode={batchMode}
          onBatchModeChange={setBatchMode}
          batchOutputDir={batchOutputDir}
          onPickOutputDir={() => void handlePickBatchOutputDir()}
          onClearOutputDir={handleClearBatchOutputDir}
          batchRunning={batchRunning}
          stopRequested={batchStopRequested}
          pipelineRunning={running}
          activeVideoPath={videoPath}
          onImportFolder={() => void handleImportFolder()}
          onAddVideos={() => void handleAddBatchVideos()}
          onStartBatch={() => void handleStartBatch()}
          onStopBatch={handleStopBatch}
          onRetryFailed={() =>
            setBatchQueue((prev) =>
              prev.map((item) =>
                item.status === "error"
                  ? { ...item, status: "pending", error: undefined }
                  : item,
              ),
            )
          }
          onRetryItem={(id) =>
            setBatchQueue((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, status: "pending", error: undefined }
                  : item,
              ),
            )
          }
          onRemoveItem={(id) =>
            setBatchQueue((prev) => prev.filter((item) => item.id !== id))
          }
          onClearCompleted={() =>
            setBatchQueue((prev) => prev.filter((item) => item.status !== "done"))
          }
          onClearAll={() => setBatchQueue([])}
          onLoadEpisode={(item) => void handleLoadEpisode(item)}
          onRevealPath={(p) => void handleRevealPath(p)}
        />

        {/* ANT DESIGN GLOSSARY MODAL */}
        <GlossaryModal
          open={showGlossaryModal}
          onClose={() => setShowGlossaryModal(false)}
          entries={glossaryEntries}
          onChange={setGlossaryEntries}
          hasSegments={segments.length > 0}
          onApplyToCurrent={applyGlossaryToCurrentSegments}
        />

        {/* FIRST-RUN / REPAIR DEPENDENCY SETUP WIZARD */}
        <SetupWizardModal
          open={showSetupWizard}
          envStatus={envStatus}
          checking={setupChecking}
          installing={setupInstalling}
          setupLogs={setupLogs}
          setupError={setupError}
          onClose={() => setShowSetupWizard(false)}
          onRecheck={handleRecheckEnvironment}
          onInstallPython={() => {
            setSetupInstalling("python");
            setSetupError("");
            setSetupLogs((prev) => [
              ...prev,
              "Starting Python environment & package installation...",
            ]);
            void invoke<EnvStatus>("install_python_dependencies")
              .then((status) => setEnvStatus(status))
              .catch((err) => setSetupError(String(err)))
              .finally(() => setSetupInstalling(null));
          }}
          onInstallFfmpeg={() => {
            setSetupInstalling("ffmpeg");
            setSetupError("");
            setSetupLogs((prev) => [...prev, "Starting FFmpeg installation via winget..."]);
            void invoke<EnvStatus>("install_ffmpeg_winget")
              .then((status) => setEnvStatus(status))
              .catch((err) => setSetupError(String(err)))
              .finally(() => setSetupInstalling(null));
          }}
          onInstallCuda={() => {
            setSetupInstalling("cuda");
            setSetupError("");
            setSetupLogs((prev) => [
              ...prev,
              "Installing PyTorch CUDA runtime and onnxruntime-gpu...",
            ]);
            void invoke<EnvStatus>("install_cuda_runtime")
              .then((status) => setEnvStatus(status))
              .catch((err) => setSetupError(String(err)))
              .finally(() => setSetupInstalling(null));
          }}
        />
      </div>
    </ConfigProvider>
  );
}
