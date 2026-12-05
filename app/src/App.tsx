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
  DownOutlined,
  ExpandAltOutlined,
  ExportOutlined,
  FileTextOutlined,
  FilterOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  HistoryOutlined,
  MergeCellsOutlined,
  MoonOutlined,
  MoreOutlined,
  PauseOutlined,
  PlusOutlined,
  RedoOutlined,
  SaveOutlined,
  ScissorOutlined,
  SearchOutlined,
  SettingOutlined,
  SlidersOutlined,
  SoundOutlined,
  SunOutlined,
  SwapOutlined,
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
  Dropdown,
  Input,
  type MenuProps,
  Modal,
  Progress,
  Segmented,
  Select,
  Slider,
  Space,
  Splitter,
  Tag,
  Tooltip,
  Typography,
  theme as antdTheme,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { check as checkNativeUpdate, type Update as NativeUpdate } from "@tauri-apps/plugin-updater";
import appPackageJson from "../package.json";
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
  AsrBackend,
  AsrCloudConfigs,
  BatchQueueItem,
  BlurRegion,
  CutRange,
  CutVideoResult,
  EmbeddedSubtitleStream,
  EnvStatus,
  FolderVideoItem,
  GlossaryEntry,
  LlmConfig,
  MixPreviewResult,
  PipelineResult,
  PreviewMeta,
  PreviewResult,
  RenderQc,
  RetranslateResult,
  Segment,
  SetupEvent,
  StageEvent,
  StudioSession,
  SubtitleImportResult,
  UpdateInfo,
  VoiceCastProfile,
  WaveformResult,
} from "./types";
import {
  ASR_BACKEND_OPTIONS,
  ASR_CLOUD_DEFAULTS,
  ASR_CLOUD_STORAGE_KEY,
  ASR_LOCAL_MODEL_OPTIONS,
  BUILTIN_VOICE_CASTS,
  DEFAULT_BLUR_REGION,
  DEFAULT_STUDIO_TOOL_SETTINGS,
  EDGE_VOICES,
  LLM_PROVIDER_DEFAULTS,
  SKIPPED_UPDATE_STORAGE_KEY,
  SOURCE_LANGUAGES,
  STAGES,
  autoFixTimingOverlaps,
  buildDubOutputPath,
  buildProjectFilePayload,
  compareEpisodeNames,
  computePipelineProgressPct,
  countKhmerMatches,
  countTimingIssues,
  findAndReplaceKhmerText,
  formatElapsedSec,
  formatTimecode,
  formatUpdateBytes,
  getBaseName,
  getFastLineIndices,
  getSegmentWarning,
  getSpeakerPalette,
  getSpeakerPreviewSampleText,
  loadAsrCloudConfigs,
  loadStudioToolDefaults,
  loadVoiceProfiles,
  matchesSpeakerFilter,
  mergeCutRanges,
  mergeSpeakerInSegments,
  parseProjectFilePayload,
  parseRealtimePipelineLog,
  renameSpeakerInSegments,
  resolveSpeakerVoicesFromGenders,
  saveVoiceProfiles,
  saveStudioToolDefaults,
  shouldPromptUpdateModal,
  splitTextNearRatio,
} from "./types";

export default function App() {
  const initialToolDefaults = useMemo(() => loadStudioToolDefaults(), []);
  const [videoPath, setVideoPath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [asrBackend, setAsrBackend] = useState<AsrBackend>(
    initialToolDefaults.asrBackend,
  );
  const [asrModel, setAsrModel] = useState(initialToolDefaults.asrModel);
  const [asrCloudConfigs, setAsrCloudConfigs] = useState<AsrCloudConfigs>(() =>
    loadAsrCloudConfigs(),
  );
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
  const [subtitleStyle, setSubtitleStyle] = useState<"classic" | "capcut" | "karaoke">(
    initialToolDefaults.subtitleStyle || "classic",
  );
  const [blurRegion, setBlurRegion] = useState<BlurRegion>(DEFAULT_BLUR_REGION);

  const [translatedJsonPath, setTranslatedJsonPath] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [embeddedSubs, setEmbeddedSubs] = useState<EmbeddedSubtitleStream[]>([]);
  const [selectedSubStream, setSelectedSubStream] = useState<number>(0);
  const [importingSubs, setImportingSubs] = useState(false);
  const [undoStack, setUndoStack] = useState<Segment[][]>([]);
  const [redoStack, setRedoStack] = useState<Segment[][]>([]);
  const [customSpeakers, setCustomSpeakers] = useState<string[]>([]);
  const [renamingSpeaker, setRenamingSpeaker] = useState<string | null>(null);
  const [renameSpeakerDraft, setRenameSpeakerDraft] = useState("");
  const [previewingSpeaker, setPreviewingSpeaker] = useState<string | null>(null);
  const [speakerVoices, setSpeakerVoices] = useState<Record<string, string>>({
    SPEAKER_00: EDGE_VOICES[0].id,
  });
  const speakerVoicesEditedRef = useRef(false);
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceCastProfile[]>(() =>
    loadVoiceProfiles(),
  );
  const [showSaveProfileModal, setShowSaveProfileModal] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");

  const [running, setRunning] = useState(false);
  const [runningMode, setRunningMode] = useState<
    "full" | "prepare" | "render" | null
  >(null);
  const [canRetryTranslate, setCanRetryTranslate] = useState(false);
  const latestStepRef = useRef(0);
  const pendingLogsRef = useRef<string[]>([]);
  const logFlushTimerRef = useRef<number | null>(null);
  const lastTimeUpdateRef = useRef(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [statusLabel, setStatusLabel] = useState("Ready");
  const [runElapsedSec, setRunElapsedSec] = useState(0);
  const [liveStageDetail, setLiveStageDetail] = useState<string | null>(null);
  const [liveSubFraction, setLiveSubFraction] = useState<number | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [finishedVideo, setFinishedVideo] = useState("");
  const [finishedSubtitles, setFinishedSubtitles] = useState("");
  const [renderQc, setRenderQc] = useState<RenderQc | null>(null);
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
  const [speakerFilter, setSpeakerFilter] = useState<string | null>(null);
  const [showReplaceBar, setShowReplaceBar] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [showBatchDrawer, setShowBatchDrawer] = useState(false);
  const [showGlossaryModal, setShowGlossaryModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>("general");
  const [appVersion, setAppVersion] = useState<string>(appPackageJson.version || "0.1.12");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateProgressPct, setUpdateProgressPct] = useState<number | null>(null);
  const [updateDownloadedBytes, setUpdateDownloadedBytes] = useState(0);
  const [updateTotalBytes, setUpdateTotalBytes] = useState(0);
  const [skippedUpdateVersion, setSkippedUpdateVersion] = useState<string>(() => {
    try {
      return localStorage.getItem(SKIPPED_UPDATE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const nativeUpdateRef = useRef<NativeUpdate | null>(null);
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
    Math.min(300, Math.max(240, Math.round(window.innerHeight * 0.34))),
  );
  const [dockCollapsed, setDockCollapsed] = useState(
    initialToolDefaults.dockCollapsed,
  );
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("khmer-dub-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  // Video transport states
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [cutRanges, setCutRanges] = useState<CutRange[]>([]);
  const [pendingCutStart, setPendingCutStart] = useState<number | null>(null);
  const [cuttingVideo, setCuttingVideo] = useState(false);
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
    const set = new Set<string>(customSpeakers);
    for (const seg of segments) {
      if (seg.speaker) set.add(seg.speaker);
    }
    if (set.size === 0) set.add("SPEAKER_00");
    return Array.from(set).sort();
  }, [segments, customSpeakers]);

  const speakerLineCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const seg of segments) {
      if (seg.speaker) {
        counts[seg.speaker] = (counts[seg.speaker] ?? 0) + 1;
      }
    }
    return counts;
  }, [segments]);

  const warningIndices = useMemo(() => {
    const indices: number[] = [];
    segments.forEach((seg, idx) => {
      if (getSegmentWarning(seg, previewMeta[idx], segments[idx + 1])) {
        indices.push(idx);
      }
    });
    return indices;
  }, [segments, previewMeta]);

  const timingIssueCount = useMemo(
    () => countTimingIssues(segments),
    [segments],
  );

  const fastLineIndices = useMemo(
    () => getFastLineIndices(segments, previewMeta),
    [segments, previewMeta],
  );

  function handleAutoFixTiming() {
    const { segments: fixed, fixedCount } = autoFixTimingOverlaps(segments);
    if (fixedCount === 0) return;
    pushUndoSnapshot(segments);
    setSegments(fixed);
    setStatusLabel(
      `Fixed timing on ${fixedCount} line${fixedCount === 1 ? "" : "s"}`,
    );
  }

  const replaceMatchStats = useMemo(
    () => countKhmerMatches(segments, findText, speakerFilter),
    [segments, findText, speakerFilter],
  );

  function handleReplaceAllKhmer() {
    const { segments: nextSegments, replacedLines, replacedCount } =
      findAndReplaceKhmerText(segments, findText, replaceText, speakerFilter);
    if (replacedCount === 0) return;
    pushUndoSnapshot(segments);
    setSegments(nextSegments);
    setStatusLabel(
      `Replaced ${replacedCount} match${replacedCount === 1 ? "" : "es"} in ${replacedLines} line${replacedLines === 1 ? "" : "s"}${speakerFilter ? ` (${speakerFilter})` : ""}`,
    );
  }

  async function handleExportProjectFile() {
    if (segments.length === 0) return;
    const base = videoPath ? getBaseName(videoPath).replace(/\.[^/.]+$/, "") : "khmer_project";
    const targetPath = await save({
      title: "Export Khmer Dubbing Project",
      defaultPath: `${base}.kdub.json`,
      filters: [{ name: "Khmer Dubbing Project", extensions: ["kdub.json", "json"] }],
    });
    if (!targetPath) return;
    try {
      const payload = buildProjectFilePayload({
        videoName: videoPath ? getBaseName(videoPath) : "",
        videoPath: videoPath || undefined,
        segments,
        speakerVoices,
        ttsBackend,
        ttsVoice,
        bgVolume,
        dubVolume,
        duck,
        removeVocals,
        normalizeDub,
        burnSubtitles,
        dualSubtitles,
        subtitleFontSize,
        subtitleMarginV,
        subtitleBox,
        subtitlePosition,
        diarize,
        numSpeakers,
      });
      await invoke("save_project_json", { path: targetPath, payload });
      setStatusLabel(`Exported project to ${getBaseName(targetPath)}`);
    } catch (err) {
      setErrorMsg(`Failed to export project: ${String(err)}`);
    }
  }

  async function handleImportProjectFile() {
    const picked = await open({
      title: "Import Khmer Dubbing Project",
      multiple: false,
      filters: [{ name: "Khmer Dubbing Project", extensions: ["json"] }],
    });
    if (typeof picked !== "string") return;
    try {
      const raw = await invoke<unknown>("load_translated_json", { path: picked });
      const project = parseProjectFilePayload(raw);
      if (segments.length > 0) {
        pushUndoSnapshot(segments);
      }
      setSegments(project.segments);
      if (Object.keys(project.speakerVoices).length > 0) {
        speakerVoicesEditedRef.current = true;
        setSpeakerVoices(project.speakerVoices);
      }
      if (project.ttsBackend) setTtsBackend(project.ttsBackend);
      if (project.ttsVoice) setTtsVoice(project.ttsVoice);
      if (typeof project.bgVolume === "number") setBgVolume(project.bgVolume);
      if (typeof project.dubVolume === "number") setDubVolume(project.dubVolume);
      if (typeof project.duck === "boolean") setDuck(project.duck);
      if (typeof project.removeVocals === "boolean") setRemoveVocals(project.removeVocals);
      if (typeof project.normalizeDub === "boolean") setNormalizeDub(project.normalizeDub);
      if (typeof project.burnSubtitles === "boolean") setBurnSubtitles(project.burnSubtitles);
      if (typeof project.dualSubtitles === "boolean") setDualSubtitles(project.dualSubtitles);
      if (typeof project.subtitleFontSize === "number") setSubtitleFontSize(project.subtitleFontSize);
      if (typeof project.subtitleMarginV === "number") setSubtitleMarginV(project.subtitleMarginV);
      if (typeof project.subtitleBox === "boolean") setSubtitleBox(project.subtitleBox);
      if (project.subtitlePosition) setSubtitlePosition(project.subtitlePosition);
      if (typeof project.diarize === "boolean") setDiarize(project.diarize);
      if (project.numSpeakers !== undefined) setNumSpeakers(project.numSpeakers);
      setSpeakerFilter(null);
      setErrorMsg("");
      setStatusLabel(
        `Imported ${project.segments.length} lines from ${getBaseName(picked)}`,
      );
    } catch (err) {
      setErrorMsg(`Failed to import project: ${String(err)}`);
    }
  }

  async function handleExportAudioTrack(format: "mp3" | "wav") {
    const sourceMedia = finishedVideo || videoPath;
    if (!sourceMedia) return;
    const base = getBaseName(sourceMedia).replace(/\.[^/.]+$/, "");
    const targetPath = await save({
      title: `Export Dubbed Audio (.${format.toUpperCase()})`,
      defaultPath: `${base}.${format}`,
      filters: [{ name: `${format.toUpperCase()} Audio`, extensions: [format] }],
    });
    if (!targetPath) return;
    setErrorMsg("");
    setStatusLabel(`Exporting ${format.toUpperCase()} audio…`);
    try {
      const out = await invoke<string>("export_audio_track", {
        sourceMediaPath: sourceMedia,
        outputPath: targetPath,
        format,
      });
      setStatusLabel(`Exported audio to ${getBaseName(out)}`);
    } catch (err) {
      setErrorMsg(`Audio export failed: ${String(err)}`);
    }
  }

  async function handleExportVerticalShort() {
    const sourceMedia = finishedVideo || videoPath;
    if (!sourceMedia) return;
    const base = getBaseName(sourceMedia).replace(/\.[^/.]+$/, "");
    const targetPath = await save({
      title: "Export 9:16 Vertical Short (TikTok / Reels)",
      defaultPath: `${base}_9x16_short.mp4`,
      filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
    });
    if (!targetPath) return;
    setErrorMsg("");
    setStatusLabel("Exporting 9:16 vertical short…");
    try {
      // Avoid double-burning subtitles if finishedVideo already has burned subs.
      const attachSubs =
        !(finishedVideo && burnSubtitles) &&
        segments.length > 0 &&
        Boolean(translatedJsonPath.trim());
      if (attachSubs) {
        await invoke("save_translated_segments", {
          path: translatedJsonPath.trim(),
          segments,
        });
      }
      const out = await invoke<string>("export_vertical_short", {
        videoPath: sourceMedia,
        outputPath: targetPath,
        translatedJson: attachSubs ? translatedJsonPath.trim() : null,
        dualSubtitles,
        subtitleFontSize: Math.max(22, subtitleFontSize),
        subtitleBox: subtitleStyle === "karaoke" || subtitleBox,
        subtitleStyle: subtitleStyle === "classic" ? "capcut" : subtitleStyle,
        blurRegion: blurRegion.enabled ? blurRegion : null,
      });
      setStatusLabel(`Exported 9:16 short: ${getBaseName(out)}`);
    } catch (err) {
      setErrorMsg(`9:16 export failed: ${String(err)}`);
    }
  }

  function handleMarkCutStart() {
    if (!videoPath.trim() || running || cuttingVideo) return;
    setPendingCutStart(Number(currentTime.toFixed(2)));
    setStatusLabel(`Cut start marked at ${formatTimecode(currentTime)}`);
  }

  function handleMarkCutEnd() {
    if (pendingCutStart === null || !videoPath.trim() || running || cuttingVideo) return;
    const start = Math.min(pendingCutStart, currentTime);
    const end = Math.max(pendingCutStart, currentTime);
    if (end - start < 0.1) return;
    const totalDur = videoDuration || waveformDuration || end;
    setCutRanges((prev) => mergeCutRanges([...prev, { start, end }], totalDur));
    setPendingCutStart(null);
    setStatusLabel(`Marked cut ${formatTimecode(start)} – ${formatTimecode(end)}`);
  }

  function handleCutIntro() {
    if (!videoPath.trim() || running || cuttingVideo || currentTime < 0.2) return;
    const totalDur = videoDuration || waveformDuration || currentTime;
    setCutRanges((prev) => mergeCutRanges([...prev, { start: 0, end: currentTime }], totalDur));
    setPendingCutStart(null);
    setStatusLabel(`Marked intro cut 0:00.0 – ${formatTimecode(currentTime)}`);
  }

  function handleCutOutro() {
    const totalDur = videoDuration || waveformDuration;
    if (!videoPath.trim() || running || cuttingVideo || totalDur - currentTime < 0.2) return;
    setCutRanges((prev) => mergeCutRanges([...prev, { start: currentTime, end: totalDur }], totalDur));
    setPendingCutStart(null);
    setStatusLabel(`Marked outro cut ${formatTimecode(currentTime)} – ${formatTimecode(totalDur)}`);
  }

  function handleRemoveCutRange(idx: number) {
    setCutRanges((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleClearCutRanges() {
    setCutRanges([]);
    setPendingCutStart(null);
  }

  async function handleApplyCuts() {
    const srcVideo = videoPath.trim();
    if (!srcVideo || cutRanges.length === 0 || running || cuttingVideo) return;
    const defaultPath = srcVideo.replace(/\.[^.\\/]+$/, "_trimmed.mp4");
    const targetPath = await save({
      title: "Save Trimmed Video",
      defaultPath,
      filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
    });
    if (!targetPath) return;

    setCuttingVideo(true);
    setErrorMsg("");
    setStatusLabel(`Cutting ${cutRanges.length} part(s) from video...`);
    try {
      const hasSubs = segments.length > 0 && Boolean(translatedJsonPath.trim());
      if (hasSubs) {
        await invoke("save_translated_segments", {
          path: translatedJsonPath.trim(),
          segments,
        });
      }
      const res = await invoke<CutVideoResult>("cut_video_parts", {
        videoPath: srcVideo,
        outputPath: targetPath,
        cutRanges: cutRanges.map((r) => [r.start, r.end]),
        translatedJson: hasSubs ? translatedJsonPath.trim() : null,
      });

      setVideoPath(res.outputVideo);
      setOutputPath(buildDubOutputPath(res.outputVideo));
      setFinishedVideo("");
      setMonitorMode("original");
      setCutRanges([]);
      setPendingCutStart(null);
      setCurrentTime(0);
      if (res.outputJson) {
        setTranslatedJsonPath(res.outputJson);
      }
      if (Array.isArray(res.segments)) {
        pushUndoSnapshot(segments);
        setSegments(res.segments);
      }
      setStatusLabel(
        `Trimmed video saved (-${res.removedDuration.toFixed(1)}s, kept ${res.keptDuration.toFixed(1)}s)`,
      );
    } catch (err) {
      setErrorMsg(`Cut video parts failed: ${String(err)}`);
    } finally {
      setCuttingVideo(false);
    }
  }

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return segments
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ seg, idx }) => {
        if (!matchesSpeakerFilter(seg, speakerFilter)) {
          return false;
        }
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
  }, [segments, searchQuery, warningsOnly, speakerFilter, previewMeta]);

  const activePlaybackSegment = useMemo(() => {
    return (
      segments.find(
        (seg) => currentTime >= seg.start && currentTime <= seg.end,
      ) ?? null
    );
  }, [segments, currentTime]);

  const previewOverlaySegment = useMemo(() => {
    if (activePlaybackSegment) return activePlaybackSegment;
    // When paused between lines with Burn Subs enabled, preview the first
    // visible line so subtitle font/position/box tweaks are immediately visible.
    if (!isPlaying && burnSubtitles) {
      const visible = filteredRows.find(
        ({ seg }) => seg.km_text.trim() || seg.source_text.trim(),
      )?.seg;
      if (visible) return visible;
      return (
        segments.find((s) => s.km_text.trim() || s.source_text.trim()) ?? null
      );
    }
    return null;
  }, [activePlaybackSegment, isPlaying, burnSubtitles, filteredRows, segments]);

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
    try {
      localStorage.setItem(ASR_CLOUD_STORAGE_KEY, JSON.stringify(asrCloudConfigs));
    } catch {
      // ignore storage errors
    }
  }, [asrCloudConfigs]);

  useEffect(() => {
    saveStudioToolDefaults({
      asrBackend,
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
    asrBackend,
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

  const effectiveAsrModel = useMemo(
    () =>
      asrBackend === "local"
        ? asrModel
        : asrCloudConfigs[asrBackend].model.trim() ||
          ASR_CLOUD_DEFAULTS[asrBackend].model,
    [asrBackend, asrModel, asrCloudConfigs],
  );

  const effectiveAsrBaseUrl = useMemo(
    () =>
      asrBackend === "local"
        ? null
        : asrCloudConfigs[asrBackend].baseUrl.trim() || null,
    [asrBackend, asrCloudConfigs],
  );

  const resolvedAsrPayload = useMemo(() => {
    if (asrBackend === "local") return null;
    const cfg = asrCloudConfigs[asrBackend];
    const fallbackGeminiKey =
      asrBackend === "gemini" && llmConfig.provider === "gemini"
        ? llmConfig.apiKey.trim()
        : "";
    return {
      backend: asrBackend,
      base_url:
        cfg.baseUrl.trim() || ASR_CLOUD_DEFAULTS[asrBackend].baseUrl,
      model: cfg.model.trim() || ASR_CLOUD_DEFAULTS[asrBackend].model,
      api_key: cfg.apiKey.trim() || fallbackGeminiKey,
    };
  }, [asrBackend, asrCloudConfigs, llmConfig]);

  const asrNeedsKeyWarning = useMemo(() => {
    if (asrBackend === "local") return false;
    const cfg = asrCloudConfigs[asrBackend];
    if (cfg.apiKey.trim()) return false;
    if (
      asrBackend === "gemini" &&
      llmConfig.provider === "gemini" &&
      llmConfig.apiKey.trim()
    ) {
      return false;
    }
    if (
      asrBackend === "openai" &&
      cfg.baseUrl.trim() &&
      !cfg.baseUrl.trim().startsWith("https://api.openai.com")
    ) {
      return false;
    }
    return true;
  }, [asrBackend, asrCloudConfigs, llmConfig]);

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

    void getVersion()
      .then((ver) => {
        if (ver) setAppVersion(ver);
      })
      .catch(() => {});

    void performUpdateCheck(true);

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

    const MAX_LOG_LINES = 500;
    const enqueueLog = (line: string) => {
      pendingLogsRef.current.push(line);
      if (logFlushTimerRef.current === null) {
        logFlushTimerRef.current = window.setTimeout(() => {
          logFlushTimerRef.current = null;
          const batch = pendingLogsRef.current;
          if (batch.length === 0) return;
          pendingLogsRef.current = [];
          setLogs((prev) => {
            const combined = prev.length + batch.length;
            if (combined <= MAX_LOG_LINES) return [...prev, ...batch];
            const keepFromPrev = Math.max(0, MAX_LOG_LINES - batch.length);
            return [...prev.slice(prev.length - keepFromPrev), ...batch.slice(-MAX_LOG_LINES)];
          });
        }, 120);
      }
    };

    const unlistenStage = listen<StageEvent>("pipeline-stage", (event) => {
      latestStepRef.current = event.payload.step;
      setCurrentStep(event.payload.step);
      setStatusLabel(event.payload.label);
      setLiveStageDetail(null);
      setLiveSubFraction(null);
      enqueueLog(`[${event.payload.step}/${event.payload.total}] ${event.payload.label}`);
    });

    const unlistenLog = listen<string>("pipeline-log", (event) => {
      const parsed = parseRealtimePipelineLog(event.payload);
      if (parsed.detail) setLiveStageDetail(parsed.detail);
      if (parsed.subFraction !== null) setLiveSubFraction(parsed.subFraction);
      enqueueLog(event.payload);
    });

    return () => {
      if (logFlushTimerRef.current !== null) {
        window.clearTimeout(logFlushTimerRef.current);
        logFlushTimerRef.current = null;
      }
      pendingLogsRef.current = [];
      void unlistenStage.then((fn) => fn());
      void unlistenLog.then((fn) => fn());
      void unlistenSetup.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    setCanRetryTranslate(false);
  }, [videoPath, asrBackend, effectiveAsrModel, effectiveAsrBaseUrl, sourceLang, diarize, numSpeakers]);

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
      asrBackend,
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

    const timer = window.setTimeout(() => {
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
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    videoPath,
    outputPath,
    translatedJsonPath,
    finishedVideo,
    asrBackend,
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
    if (!running && !retranslating) {
      setRunElapsedSec(0);
      setLiveStageDetail(null);
      setLiveSubFraction(null);
      return;
    }
    const startedAt = Date.now();
    setRunElapsedSec(0);
    const id = window.setInterval(() => {
      setRunElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, retranslating]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const keyLower = e.key.toLowerCase();
      // Power-user shortcuts that work even while editing a line:
      if ((e.ctrlKey || e.metaKey) && keyLower === "h" && segments.length > 0) {
        e.preventDefault();
        setShowReplaceBar((open) => {
          const next = !open;
          if (next && !findText && searchQuery.trim()) {
            setFindText(searchQuery.trim());
          }
          return next;
        });
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        activeIndex !== null &&
        !running
      ) {
        e.preventDefault();
        void handlePreviewSegment(activeIndex);
        return;
      }
      if (e.altKey && keyLower === "w" && warningIndices.length > 0) {
        e.preventDefault();
        handleJumpNextWarning();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.closest(".ant-select"));
      if (isEditing) return;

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
    speakerPitches?: Record<string, number> | null,
  ) {
    const resolvedGenderVoices = resolveSpeakerVoicesFromGenders(
      speakerGenders,
      speakerPitches,
    );
    setSpeakerVoices((prev) => {
      const next = { ...prev };
      for (const seg of loadedSegments) {
        const spk = seg.speaker || "SPEAKER_00";
        const genderVoice = resolvedGenderVoices[spk];
        if (applyGenderDefaults && !speakerVoicesEditedRef.current && genderVoice) {
          next[spk] = genderVoice;
        } else if (!next[spk]) {
          next[spk] =
            genderVoice || (spk === "SPEAKER_01" ? EDGE_VOICES[1].id : ttsVoice);
        }
      }
      return next;
    });
    const spk0Voice = resolvedGenderVoices.SPEAKER_00;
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
    setRenderQc(null);
    setMonitorMode("original");
    if (saved.asrBackend) setAsrBackend(saved.asrBackend);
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
          speaker_pitches?: Record<string, number>;
        }>("load_translated_json", {
          path: saved.translatedJsonPath,
        });
        const loaded = Array.isArray(data.segments) ? data.segments : [];
        skipNextAutoSaveRef.current = true;
        clearUndoHistory();
        setPreviewMeta({});
        setSegments(loaded);
        syncSpeakerDefaults(
          loaded,
          data.speaker_genders,
          false,
          data.speaker_pitches,
        );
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
        speaker_pitches?: Record<string, number>;
      }>("load_translated_json", { path: selected });
      const loaded = Array.isArray(data.segments) ? data.segments : [];
      clearUndoHistory();
      setPreviewMeta({});
      setTranslatedJsonPath(selected);
      setSegments(loaded);
      speakerVoicesEditedRef.current = false;
      syncSpeakerDefaults(
        loaded,
        data.speaker_genders,
        true,
        data.speaker_pitches,
      );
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
    setRenderQc(null);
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
          asrBackend,
          asrModel: effectiveAsrModel,
          asrBaseUrl: effectiveAsrBaseUrl,
          asrConfig: resolvedAsrPayload,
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
          subtitleStyle,
          blurRegion: blurRegion.enabled ? blurRegion : null,
        },
      });

      if (mode === "prepare") {
        const loaded = result.segments ?? [];
        clearUndoHistory();
  setRedoStack([]);
        setPreviewMeta({});
        setTranslatedJsonPath(result.translatedJson ?? "");
        setSegments(loaded);
        syncSpeakerDefaults(
          loaded,
          result.speakerGenders,
          true,
          result.speakerPitches,
        );
        setCurrentStep(2);
        setStatusLabel(`Ready to edit (${loaded.length} lines)`);
      } else {
        setCurrentStep(4);
        setStatusLabel("Dubbing complete");
        const outVid = result.outputVideo ?? "";
        setFinishedVideo(outVid);
        setFinishedSubtitles(result.subtitlesPath ?? "");
        setRenderQc(result.qc ?? null);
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
    let nextIdx = speakers.length;
    let newId = `SPEAKER_${String(nextIdx).padStart(2, "0")}`;
    while (speakers.includes(newId)) {
      nextIdx += 1;
      newId = `SPEAKER_${String(nextIdx).padStart(2, "0")}`;
    }
    setCustomSpeakers((prev) => [...prev, newId]);
    setSpeakerVoices((prev) => ({
      ...prev,
      [newId]: nextIdx % 2 === 1 ? EDGE_VOICES[1].id : EDGE_VOICES[0].id,
    }));
  }

  function handleRenameSpeaker(oldName: string, rawNewName: string) {
    setRenamingSpeaker(null);
    const trimmed = rawNewName.trim();
    if (!trimmed || trimmed === oldName) {
      return;
    }
    const result = renameSpeakerInSegments(segments, oldName, trimmed, speakers);
    if (!result.ok) {
      setErrorMsg(result.reason || "Could not rename speaker.");
      return;
    }
    setErrorMsg("");
    if (result.renamedCount > 0) {
      pushUndoSnapshot(segments);
      setSegments(result.segments);
    }
    speakerVoicesEditedRef.current = true;
    setCustomSpeakers((prev) =>
      prev.map((spk) => (spk === oldName ? result.newName : spk)),
    );
    setSpeakerVoices((prev) => {
      const voice = prev[oldName] || ttsVoice;
      const next = { ...prev, [result.newName]: voice };
      delete next[oldName];
      return next;
    });
    setSpeakerFilter((prev) => (prev === oldName ? result.newName : prev));
    setStatusLabel(`Renamed ${oldName} → ${result.newName}`);
  }

  async function handlePreviewSpeakerVoice(spk: string) {
    const voice = speakerVoices[spk] || ttsVoice;
    const sampleText = getSpeakerPreviewSampleText(segments, spk);
    setPreviewingSpeaker(spk);
    setErrorMsg("");
    try {
      const res = await invoke<PreviewResult>("preview_segment_tts", {
        text: sampleText,
        slotDuration: 0,
        backend: ttsBackend,
        voice,
        rate: 0,
        pitch: 0,
      });
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(convertFileSrc(res.wavPath));
      previewAudioRef.current = audio;
      await audio.play();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setPreviewingSpeaker(null);
    }
  }

  function handleMergeSpeaker(sourceSpeaker: string, targetSpeaker: string) {
    if (!sourceSpeaker || !targetSpeaker || sourceSpeaker === targetSpeaker) {
      return;
    }
    const { segments: nextSegments, movedCount } = mergeSpeakerInSegments(
      segments,
      sourceSpeaker,
      targetSpeaker,
    );
    if (movedCount > 0) {
      pushUndoSnapshot(segments);
      setSegments(nextSegments);
    }
    speakerVoicesEditedRef.current = true;
    setCustomSpeakers((prev) => prev.filter((spk) => spk !== sourceSpeaker));
    setSpeakerVoices((prev) => {
      if (!(sourceSpeaker in prev)) return prev;
      const next = { ...prev };
      delete next[sourceSpeaker];
      return next;
    });
    setSpeakerFilter((prev) => (prev === sourceSpeaker ? targetSpeaker : prev));
    setStatusLabel(
      movedCount > 0
        ? `Merged ${sourceSpeaker} → ${targetSpeaker} (${movedCount} line${movedCount === 1 ? "" : "s"})`
        : `Removed unused ${sourceSpeaker}`,
    );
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
      asrBackend,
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
    setAsrBackend(d.asrBackend);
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

  async function performUpdateCheck(silent: boolean) {
    if (!silent) {
      setCheckingUpdate(true);
      setErrorMsg("");
    }
    try {
      let currentVer = appVersion;
      try {
        const v = await getVersion();
        if (v) {
          currentVer = v;
          setAppVersion(v);
        }
      } catch {
        // Fallback to package.json version when running in browser dev/test
      }

      // 1. Prefer official signed Tauri v2 updater (latest.json)
      try {
        const nativeUpdate = await checkNativeUpdate();
        if (nativeUpdate) {
          nativeUpdateRef.current = nativeUpdate;
          const info: UpdateInfo = {
            updateAvailable: true,
            currentVersion: nativeUpdate.currentVersion || currentVer,
            latestVersion: nativeUpdate.version,
            tagName: `v${nativeUpdate.version}`,
            releaseUrl: "https://github.com/horrorbringer/khmer-dubbing/releases/latest",
            downloadUrl: "native-updater",
            assetName: "Signed Tauri Update",
            assetSize: 0,
            notes: nativeUpdate.body || "",
          };
          setUpdateInfo(info);
          if (!silent || shouldPromptUpdateModal(info, skippedUpdateVersion)) {
            setShowUpdateModal(true);
          }
          if (!silent) {
            setStatusLabel(`Update available: v${info.latestVersion}`);
          }
          return;
        }
        nativeUpdateRef.current = null;
        const upToDate: UpdateInfo = {
          updateAvailable: false,
          currentVersion: currentVer,
          latestVersion: currentVer,
          tagName: `v${currentVer}`,
          releaseUrl: "https://github.com/horrorbringer/khmer-dubbing/releases/latest",
          downloadUrl: "",
          assetName: "",
          assetSize: 0,
          notes: "",
        };
        setUpdateInfo(upToDate);
        if (!silent) {
          setStatusLabel(`Up to date (v${currentVer})`);
        }
        return;
      } catch {
        // Native updater manifest (latest.json) not published yet or unavailable;
        // gracefully fall back to GitHub Releases API check.
        nativeUpdateRef.current = null;
      }

      // 2. Fallback: legacy GitHub Releases check
      const info = await invoke<UpdateInfo>("check_for_updates");
      setUpdateInfo(info);
      if (info.updateAvailable && (!silent || shouldPromptUpdateModal(info, skippedUpdateVersion))) {
        setShowUpdateModal(true);
      }
      if (!silent) {
        setStatusLabel(
          info.updateAvailable
            ? `Update available: v${info.latestVersion}`
            : `Up to date (v${info.currentVersion})`,
        );
      }
    } catch (err) {
      if (!silent) {
        setErrorMsg(`Update check failed: ${String(err)}`);
      }
    } finally {
      if (!silent) {
        setCheckingUpdate(false);
      }
    }
  }

  async function handleCheckForUpdates() {
    await performUpdateCheck(false);
  }

  function handleSkipUpdateVersion(version: string) {
    const cleaned = version.trim().replace(/^v/i, "");
    setSkippedUpdateVersion(cleaned);
    try {
      localStorage.setItem(SKIPPED_UPDATE_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    setShowUpdateModal(false);
  }

  async function handleInstallUpdate() {
    if (!updateInfo?.downloadUrl || installingUpdate) return;
    setInstallingUpdate(true);
    setErrorMsg("");
    setUpdateProgressPct(0);
    setUpdateDownloadedBytes(0);
    setUpdateTotalBytes(0);
    setStatusLabel(`Downloading v${updateInfo.latestVersion} update...`);
    try {
      const nativeUpdate = nativeUpdateRef.current;
      if (nativeUpdate) {
        let downloaded = 0;
        let total = 0;
        await nativeUpdate.downloadAndInstall((event) => {
          if (event.event === "Started") {
            total = event.data.contentLength ?? 0;
            setUpdateTotalBytes(total);
            setUpdateProgressPct(0);
          } else if (event.event === "Progress") {
            downloaded += event.data.chunkLength;
            setUpdateDownloadedBytes(downloaded);
            if (total > 0) {
              const pct = Math.min(99, Math.round((downloaded / total) * 100));
              setUpdateProgressPct(pct);
              setStatusLabel(`Downloading v${updateInfo.latestVersion}... ${pct}%`);
            }
          } else if (event.event === "Finished") {
            setUpdateProgressPct(100);
            setStatusLabel(`Installing v${updateInfo.latestVersion} & restarting...`);
          }
        });
        await relaunch();
        return;
      }

      // Fallback: download installer binary & launch it (app exits cleanly after 400ms)
      setUpdateProgressPct(null);
      await invoke<string>("download_and_launch_update", {
        url: updateInfo.downloadUrl,
        filename: updateInfo.assetName || null,
      });
      setStatusLabel(`Launched installer v${updateInfo.latestVersion}`);
    } catch (err) {
      setErrorMsg(`Update install failed: ${String(err)}`);
      setUpdateProgressPct(null);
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

  async function handleRetranslate(
    indices?: number[],
    styleOverride?: "concise",
  ) {
    if (
      running ||
      retranslating ||
      !translatedJsonPath.trim() ||
      segments.length === 0
    ) {
      return;
    }

    const jsonPath = translatedJsonPath.trim();
    const singleIdx = indices && indices.length === 1 ? indices[0] : null;
    const scopeLabel =
      indices && indices.length > 0
        ? `${indices.length} line(s)`
        : `all ${segments.length} line(s)`;
    const actionVerb = styleOverride === "concise" ? "Shortening" : "Re-translating";
    setRetranslating(true);
    setRetranslatingIdx(singleIdx);
    setErrorMsg("");
    setStatusLabel(`${actionVerb} ${scopeLabel} via ${translateBackend}...`);
    setLogs((prev) => [
      ...prev,
      `[re-translate] ${actionVerb} ${scopeLabel} via ${translateBackend}...`,
    ]);

    try {
      await invoke("save_translated_segments", {
        path: jsonPath,
        segments,
      });

      const effectiveLlmPayload =
        styleOverride && resolvedLlmPayload
          ? { ...resolvedLlmPayload, style: styleOverride }
          : resolvedLlmPayload;

      const res = await invoke<RetranslateResult>("retranslate_segments", {
        translatedJson: jsonPath,
        backend: translateBackend,
        sourceLang: sourceLang === "auto" ? null : sourceLang,
        glossary: Object.keys(glossaryMap).length > 0 ? glossaryMap : null,
        llmConfig: effectiveLlmPayload,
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
      setStatusLabel("Re-translate failed");
      setLogs((prev) => [...prev, `[re-translate] Failed: ${String(err)}`]);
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
    splitSegment,
    mergeSegmentWithNext,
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
    splitSegment,
    mergeSegmentWithNext,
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
  const handleRowSplitSegment = useCallback((idx: number) => {
    rowActionsRef.current.splitSegment(idx);
  }, []);
  const handleRowMergeWithNext = useCallback((idx: number) => {
    rowActionsRef.current.mergeSegmentWithNext(idx);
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
    setRenderQc(null);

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
            asrBackend,
            asrModel: effectiveAsrModel,
            asrBaseUrl: effectiveAsrBaseUrl,
            asrConfig: resolvedAsrPayload,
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
          syncSpeakerDefaults(
            result.segments,
            result.speakerGenders,
            true,
            result.speakerPitches,
          );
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

  const missingDeps =
    envStatus &&
    (!envStatus.pythonOk || !envStatus.ffmpegOk || !envStatus.pipelineOk);

  const translatedLineCount = useMemo(
    () => segments.filter((s) => s.km_text.trim().length > 0).length,
    [segments],
  );

  const liveProgressPct = useMemo(() => {
    const total = runningMode === "prepare" ? 2 : STAGES.length;
    return computePipelineProgressPct(currentStep, total, liveSubFraction);
  }, [currentStep, runningMode, liveSubFraction]);

  function handleStagePillClick(step: number) {
    if (running || retranslating) return;
    if (step === 1) {
      if (!videoPath.trim()) {
        void handlePickVideo();
      } else {
        void runPipeline("prepare");
      }
      return;
    }
    if (step === 2) {
      if (canRetryTranslate) {
        void runPipeline("prepare");
      } else if (segments.length > 0 && translatedJsonPath) {
        void handleRetranslate();
      }
      return;
    }
    if (step === 3) {
      if (segments.length > 0) {
        setShowSpeakerBar(true);
      }
      return;
    }
    if (step === 4) {
      if (finishedVideo) {
        setMonitorMode("dubbed");
      } else if (segments.length > 0 && videoPath.trim()) {
        void runPipeline("render");
      }
    }
  }

  const stageStepItems = STAGES.map((s) => {
    const isError =
      Boolean(errorMsg) &&
      !running &&
      ((s.step === 2 && canRetryTranslate) || currentStep === s.step);
    const isDone =
      !isError &&
      (Boolean(finishedVideo) ||
        currentStep > s.step ||
        (currentStep === s.step && !running && s.step === 2 && segments.length > 0));
    const isActive =
      (currentStep === s.step && running) ||
      (s.step === 2 && retranslating);

    let meta = "";
    if (isActive) {
      meta = liveStageDetail || `${formatElapsedSec(runElapsedSec)}…`;
    } else if (isError) {
      meta = s.step === 2 && canRetryTranslate ? "Click to retry" : "Failed";
    } else if (s.step === 1) {
      meta =
        segments.length > 0
          ? `${segments.length} lines · ${speakers.length} spk`
          : videoPath
            ? "Click to transcribe"
            : "Open a video";
    } else if (s.step === 2) {
      meta =
        segments.length > 0
          ? `${translatedLineCount}/${segments.length} Khmer`
          : "After transcript";
    } else if (s.step === 3) {
      meta = finishedVideo
        ? `${speakers.length} voice${speakers.length === 1 ? "" : "s"} ✓`
        : segments.length > 0
          ? `${speakers.length} voice${speakers.length === 1 ? "" : "s"}`
          : "After translate";
    } else {
      meta = finishedVideo
        ? "Dubbed MP4 ✓"
        : segments.length > 0
          ? "Click to export"
          : "Final render";
    }

    const canClick =
      !running &&
      !retranslating &&
      (s.step === 1 ||
        (s.step === 2 && (canRetryTranslate || (segments.length > 0 && Boolean(translatedJsonPath)))) ||
        (s.step === 3 && segments.length > 0) ||
        (s.step === 4 && (Boolean(finishedVideo) || (segments.length > 0 && Boolean(videoPath.trim())))));

    return {
      step: s.step,
      title:
        s.step === 1
          ? "Transcribe"
          : s.step === 3
            ? "Khmer Voice"
            : s.name,
      fullTitle: s.name,
      meta,
      canClick,
      status: (isError
        ? "error"
        : isActive
          ? "process"
          : isDone
            ? "finish"
            : "wait") as "finish" | "process" | "error" | "wait",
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
          colorPrimary: theme === "dark" ? "#fab283" : "#d97706",
          colorBgContainer: theme === "dark" ? "#111112" : "#ffffff",
          colorBgElevated: theme === "dark" ? "#18181b" : "#ffffff",
          colorBorder: theme === "dark" ? "#26262a" : "#e4e4e7",
          borderRadius: 5,
          fontSize: 13,
          fontFamily:
            '"Kantumruy Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Khmer", "Khmer OS Battambang", sans-serif',
        },
        components: {
          Button: {
            primaryColor: theme === "dark" ? "#0a0a0a" : "#ffffff",
          },
        },
      }}
    >
      <div className="studio-shell">
        {/* TOP HEADER BAR */}
        <header className="studio-header">
          <div className="brand-group">
            <StudioLogo />
            <div className="brand-copy">
              <Typography.Text strong className="brand-name">
                Khmer Dub Studio
              </Typography.Text>
              <span
                className="brand-file"
                title={videoPath || translatedJsonPath || undefined}
              >
                {videoPath
                  ? getBaseName(videoPath)
                  : translatedJsonPath
                    ? getBaseName(translatedJsonPath)
                    : "No video loaded"}
              </span>
            </div>
            <Tooltip
              title={
                errorMsg && !running
                  ? `${errorMsg} — Click to open logs`
                  : `${statusLabel} — Click to open logs`
              }
            >
              <span
                role="button"
                tabIndex={0}
                onClick={() => setShowLogsDrawer((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setShowLogsDrawer((v) => !v);
                  }
                }}
                className={`status-pill ${
                  running || retranslating
                    ? "status-pill-busy"
                    : errorMsg
                      ? "status-pill-error"
                      : "status-pill-ready"
                }`}
              >
                {running || retranslating ? (
                  <SyncOutlined spin />
                ) : errorMsg ? (
                  <WarningOutlined />
                ) : (
                  <CheckCircleOutlined />
                )}
                <span className="status-pill-text">
                  {running && currentStep > 0
                    ? `M${currentStep} · ${statusLabel}`
                    : errorMsg && !running
                      ? "Error — view logs"
                      : statusLabel}
                </span>
                {(running || retranslating) && (
                  <span className="status-pill-timer">
                    · {formatElapsedSec(runElapsedSec)}
                  </span>
                )}
              </span>
            </Tooltip>
            {activeEpisodeIndex >= 0 && (
              <Tag
                color="cyan"
                style={{ marginInlineEnd: 0, cursor: "pointer" }}
                onClick={() => setShowBatchDrawer(true)}
              >
                Ep {activeEpisodeIndex + 1}/{batchQueue.length}
              </Tag>
            )}
          </div>

          <Space size={6} className="header-actions">
            <Tooltip title={videoPath || "Choose an input video"}>
              <Button
                icon={<FolderOpenOutlined />}
                type={videoPath ? "default" : "primary"}
                onClick={handlePickVideo}
                disabled={running}
                style={{ maxWidth: 185 }}
              >
                <span className="btn-ellipsis">
                  {videoPath ? "Change Video" : "Open Video"}
                </span>
              </Button>
            </Tooltip>

            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              menu={{
                items: [
                  {
                    key: "recent",
                    icon: <HistoryOutlined />,
                    label: "Recent projects",
                    children: recentSessions.length
                      ? recentSessions.map((item) => ({
                          key: item.id,
                          disabled: running,
                          label: (
                            <div className="recent-project-item">
                              <span className="recent-project-name">
                                {item.name}
                              </span>
                              <span className="recent-project-meta">
                                {item.translateBackend} · {item.ttsBackend}
                                {item.finishedVideo ? " · Dubbed" : ""}
                              </span>
                            </div>
                          ),
                          onClick: () => void applySession(item),
                        }))
                      : [
                          {
                            key: "no-recent",
                            label: "No recent projects yet",
                            disabled: true,
                          },
                        ],
                  },
                  { type: "divider" },
                  {
                    key: "load-json",
                    icon: <FileTextOutlined />,
                    label: "Load translated JSON…",
                    disabled: running,
                    onClick: () => void handleLoadTranslatedJson(),
                  },
                  {
                    key: "import-sub",
                    icon: <FileTextOutlined />,
                    label: "Import subtitle file…",
                    disabled: running || importingSubs,
                    onClick: () => void handleImportSubtitleFile(),
                  },
                  {
                    key: "batch",
                    icon: <FolderAddOutlined />,
                    label: "Batch / folder import…",
                    onClick: () => setShowBatchDrawer(true),
                  },
                  { type: "divider" },
                  {
                    key: "new",
                    icon: <ClearOutlined />,
                    label: "New workspace",
                    disabled: running || (!videoPath && !translatedJsonPath),
                    onClick: handleClearSession,
                  },
                ] satisfies MenuProps["items"],
              }}
            >
              <Button icon={<FolderOpenOutlined />} disabled={running}>
                Project <DownOutlined style={{ fontSize: 10 }} />
              </Button>
            </Dropdown>

            <Tooltip title="Pipeline logs & output">
              <Badge dot={running && !showLogsDrawer} offset={[-2, 2]}>
                <Button
                  icon={<CodeOutlined />}
                  type={showLogsDrawer ? "primary" : "default"}
                  ghost={showLogsDrawer}
                  onClick={() => setShowLogsDrawer((v) => !v)}
                  aria-label="Pipeline logs"
                />
              </Badge>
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

            <Tooltip title="Settings & environment">
              <Button
                icon={<SettingOutlined />}
                danger={Boolean(missingDeps)}
                onClick={() => openSettings("general")}
                aria-label="Settings"
              />
            </Tooltip>

            {updateInfo?.updateAvailable && (
              <Tooltip title={`Update available: v${updateInfo.latestVersion}`}>
                <Button
                  icon={<CloudDownloadOutlined />}
                  type="primary"
                  ghost
                  onClick={() => setShowUpdateModal(true)}
                  aria-label={`Update to v${updateInfo.latestVersion}`}
                />
              </Tooltip>
            )}

            {videoPath.trim() && (
              <Tooltip
                title={
                  segments.length > 0
                    ? "Render the dubbed MP4 using the current Khmer lines"
                    : "Transcribe the video and translate it into Khmer lines"
                }
              >
                <Button
                  type="primary"
                  icon={
                    segments.length > 0 ? (
                      <CloudUploadOutlined />
                    ) : (
                      <ThunderboltOutlined />
                    )
                  }
                  loading={
                    running &&
                    (segments.length > 0
                      ? runningMode === "render"
                      : runningMode !== "render")
                  }
                  disabled={running}
                  onClick={() =>
                    void runPipeline(segments.length > 0 ? "render" : "prepare")
                  }
                >
                  {segments.length > 0 ? "Export Dub" : "Create Transcript"}
                </Button>
              </Tooltip>
            )}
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
                    onTimeUpdate={(e) => {
                      const now = performance.now();
                      if (now - lastTimeUpdateRef.current < 80) return;
                      lastTimeUpdateRef.current = now;
                      setCurrentTime(e.currentTarget.currentTime);
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    onClick={togglePlayPause}
                  />
                  {blurRegion.enabled &&
                    !(monitorMode === "dubbed" && finishedVideo) && (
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
                          className={`stage-blur-mask-overlay stage-blur-mask-overlay--${blurRegion.mode}`}
                          style={{
                            left: `${blurRegion.x * 100}%`,
                            top: `${blurRegion.y * 100}%`,
                            width: `${blurRegion.w * 100}%`,
                            height: `${blurRegion.h * 100}%`,
                          }}
                        >
                          <span className="stage-blur-mask-badge">
                            {blurRegion.mode === "blur" ? "Blur" : "Cover"}
                          </span>
                        </div>
                      </div>
                    )}
                  {showSubtitleOverlay &&
                    !(monitorMode === "dubbed" && burnSubtitles && finishedVideo) &&
                    previewOverlaySegment &&
                    (previewOverlaySegment.km_text.trim() ||
                      previewOverlaySegment.source_text.trim()) && (() => {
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
                            {previewOverlaySegment.km_text.trim() && (
                              <div
                                key={`${previewOverlaySegment.start}-${subtitleStyle}`}
                                className={`sub-km ${
                                  subtitleStyle === "capcut"
                                    ? "sub-km-capcut"
                                    : subtitleStyle === "karaoke"
                                      ? "sub-km-karaoke"
                                      : burnSubtitles && !subtitleBox
                                        ? "sub-km-burn"
                                        : ""
                                }`}
                                style={{ fontSize: `${scaledFont}px` }}
                              >
                                {previewOverlaySegment.km_text}
                              </div>
                            )}
                            {dualSubtitles &&
                              previewOverlaySegment.source_text.trim() && (
                                <div
                                  className={`sub-src ${burnSubtitles && !subtitleBox ? "sub-src-burn" : ""}`}
                                  style={{
                                    fontSize: `${Math.max(10, Math.round(scaledFont * 0.78))}px`,
                                  }}
                                >
                                  {previewOverlaySegment.source_text}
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
                  <span>Select a video to preview it here</span>
                  <small>MP4 · MOV · MKV · AVI · WebM</small>
                </button>
              )}
            </div>

            <div className="transport-bar">
              <div className="transport-scrubber">
                <Slider
                  min={0}
                  max={Math.max(videoDuration, 0.1)}
                  step={0.05}
                  value={Math.min(currentTime, Math.max(videoDuration, 0.1))}
                  onChange={seekVideo}
                  disabled={!activeVideoPath}
                  style={{ margin: 0 }}
                  tooltip={{ formatter: (v) => formatTimecode(v ?? 0) }}
                />
              </div>

              <div className="transport-controls">
                <div className="transport-left">
                  <Button
                    size="small"
                    type="text"
                    icon={isPlaying ? <PauseOutlined /> : <CaretRightOutlined />}
                    onClick={togglePlayPause}
                    disabled={!activeVideoPath}
                    title="Play / Pause (Space)"
                  />
                  <Typography.Text type="secondary" className="timecode">
                    {formatTimecode(currentTime)} / {formatTimecode(videoDuration)}
                  </Typography.Text>
                </div>

                <div className="transport-right">
                  <Select
                    size="small"
                    value={playbackRate}
                    onChange={(nextRate) => {
                      setPlaybackRate(nextRate);
                      if (videoRef.current) videoRef.current.playbackRate = nextRate;
                    }}
                    style={{ width: 66 }}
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
              </div>
            </div>

            {renderQc && finishedVideo && (
              <div className={`render-qc-card render-qc-${renderQc.status}`}>
                <div className="render-qc-head">
                  <span className="render-qc-dot" />
                  <Typography.Text strong className="render-qc-title">
                    {renderQc.status === "pass"
                      ? "Render check passed"
                      : renderQc.status === "warn"
                        ? "Render check: review"
                        : "Render check failed"}
                  </Typography.Text>
                  <Typography.Text type="secondary" className="render-qc-summary">
                    {renderQc.summary}
                  </Typography.Text>
                </div>
                {renderQc.checks.some((c) => c.status !== "pass") && (
                  <Space size={[4, 4]} wrap>
                    {renderQc.checks
                      .filter((check) => check.status !== "pass")
                      .map((check) => (
                        <Tooltip key={check.id} title={check.detail}>
                          <Tag
                            className="render-qc-tag"
                            color={check.status === "warn" ? "gold" : "red"}
                          >
                            {check.label}
                          </Tag>
                        </Tooltip>
                      ))}
                  </Space>
                )}
              </div>
            )}

            <div className="stage-stepper">
              <div className="stage-stepper-grid" role="list" aria-label="Pipeline stages">
                {stageStepItems.map((item, idx) => {
                  const isCurrent = idx === activeStageIndex && item.status === "wait";
                  return (
                    <button
                      type="button"
                      key={item.step}
                      role="listitem"
                      disabled={!item.canClick}
                      onClick={() => handleStagePillClick(item.step)}
                      title={`Stage ${item.step} of 4: ${item.fullTitle} — ${item.meta}`}
                      className={`stage-pill stage-pill-${item.status} ${isCurrent ? "stage-pill-current" : ""}`}
                    >
                      <span className="stage-pill-top">
                        <span className="stage-pill-badge">
                          {item.status === "process" ? (
                            <SyncOutlined spin />
                          ) : item.status === "error" ? (
                            <WarningOutlined />
                          ) : item.status === "finish" ? (
                            <CheckCircleOutlined />
                          ) : (
                            item.step
                          )}
                        </span>
                        <span className="stage-pill-label">{item.title}</span>
                      </span>
                      <span className="stage-pill-meta">{item.meta}</span>
                    </button>
                  );
                })}
              </div>
            </div>
                  </aside>
                </Splitter.Panel>

                <Splitter.Panel min={420}>
                  {/* RIGHT SCRIPT & ENGINE WORKSPACE */}
                  <main className="script-pane">
            {/* ENGINE BAR */}
            <div className="engine-bar">
              <Space wrap size={6}>
                <Select
                  size="small"
                  value={sourceLang}
                  onChange={setSourceLang}
                  disabled={running}
                  style={{ width: 118 }}
                  popupMatchSelectWidth={false}
                  options={SOURCE_LANGUAGES.map((l) => ({
                    value: l.id,
                    label: l.label,
                  }))}
                />
                <Tag color="green" style={{ marginInlineEnd: 0 }}>
                  → Khmer
                </Tag>

                <Select
                  size="small"
                  value={asrBackend}
                  onChange={(val) => setAsrBackend(val as AsrBackend)}
                  disabled={running}
                  style={{ width: 132 }}
                  popupMatchSelectWidth={false}
                  options={ASR_BACKEND_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
                {asrBackend === "local" ? (
                  <Select
                    size="small"
                    value={asrModel}
                    onChange={setAsrModel}
                    disabled={running}
                    style={{ width: 122 }}
                    popupMatchSelectWidth={false}
                    options={ASR_LOCAL_MODEL_OPTIONS}
                  />
                ) : (
                  <Tooltip
                    title={`Configure ${ASR_CLOUD_DEFAULTS[asrBackend].label} (${effectiveAsrModel})`}
                  >
                    <Button
                      size="small"
                      icon={<SettingOutlined />}
                      type={asrNeedsKeyWarning ? "primary" : "default"}
                      ghost={asrNeedsKeyWarning}
                      onClick={() => openSettings("asr")}
                    >
                      ASR
                    </Button>
                  </Tooltip>
                )}

                <Select
                  size="small"
                  value={translateBackend}
                  onChange={setTranslateBackend}
                  disabled={running}
                  style={{ width: 136 }}
                  popupMatchSelectWidth={false}
                  options={[
                    { value: "nllb", label: "NLLB-200 (Offline)" },
                    { value: "google", label: "Google Translate (Online)" },
                    { value: "llm", label: "LLM Context (AI)" },
                    { value: "mymemory", label: "MyMemory (Online)" },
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

              <Space size={6}>
                <Tooltip title="Run all four stages (transcribe → translate → voice → merge) without stopping to review the script">
                  <Button
                    size="small"
                    icon={<ThunderboltOutlined />}
                    loading={running && runningMode === "full"}
                    disabled={running || !videoPath.trim()}
                    onClick={() => void runPipeline("full")}
                  >
                    Auto-Dub
                  </Button>
                </Tooltip>
                {segments.length > 0 ? (
                  <Tooltip title="Re-run speech transcription and Khmer translation from the video, overwriting the current lines">
                    <Button
                      size="small"
                      icon={<SyncOutlined />}
                      loading={running && runningMode === "prepare"}
                      disabled={running || !videoPath.trim()}
                      onClick={() => void runPipeline("prepare")}
                    >
                      Re-transcribe
                    </Button>
                  </Tooltip>
                ) : canRetryTranslate ? (
                  <Tooltip title="Retry Khmer translation using the cached transcript (skips Whisper speech recognition)">
                    <Button
                      size="small"
                      type="primary"
                      icon={<TranslationOutlined />}
                      loading={running && runningMode === "prepare"}
                      disabled={running || !videoPath.trim()}
                      onClick={() => void runPipeline("prepare")}
                    >
                      Retry Translate
                    </Button>
                  </Tooltip>
                ) : null}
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

                <Tooltip title="Find & Replace in Khmer script">
                  <Button
                    size="small"
                    icon={<SwapOutlined />}
                    type={showReplaceBar ? "primary" : "default"}
                    ghost={showReplaceBar}
                    disabled={segments.length === 0}
                    onClick={() => {
                      setShowReplaceBar((open) => {
                        const next = !open;
                        if (next && !findText && searchQuery.trim()) {
                          setFindText(searchQuery.trim());
                        }
                        return next;
                      });
                    }}
                  >
                    Replace
                  </Button>
                </Tooltip>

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
                  <Tooltip title="Jump to next warning line (Alt+W)">
                    <Button
                      size="small"
                      icon={<AimOutlined />}
                      onClick={handleJumpNextWarning}
                      aria-label="Jump to next warning"
                    />
                  </Tooltip>
                )}

                {timingIssueCount > 0 && (
                  <Tooltip title="Automatically trim overlapping line boundaries and expand tiny slots (Ctrl+Z to undo)">
                    <Button
                      size="small"
                      icon={<ThunderboltOutlined />}
                      onClick={handleAutoFixTiming}
                      disabled={running}
                    >
                      Fix Timing ({timingIssueCount})
                    </Button>
                  </Tooltip>
                )}

                {speakerFilter && (
                  <Tag
                    color="blue"
                    closable
                    onClose={() => setSpeakerFilter(null)}
                    style={{ marginInlineEnd: 0, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <FilterOutlined />
                    {speakerFilter} ({speakerLineCounts[speakerFilter] ?? 0})
                  </Tag>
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
                  <Tooltip
                    title={`${speakers.length} speaker${
                      speakers.length === 1 ? "" : "s"
                    } · ${EDGE_VOICES.length} voices available`}
                  >
                    <Button
                      size="small"
                      icon={<TeamOutlined />}
                      type={showSpeakerBar ? "primary" : "default"}
                      ghost={showSpeakerBar}
                      onClick={() => setShowSpeakerBar((v) => !v)}
                    >
                      Voices ({speakers.length})
                    </Button>
                  </Tooltip>
                )}
              </Space>

              <Space wrap size={6}>
                <Tooltip title="Undo last segment edit (Ctrl+Z)">
                  <Button
                    size="small"
                    icon={<UndoOutlined />}
                    onClick={handleUndo}
                    disabled={running || retranslating || undoStack.length === 0}
                    aria-label="Undo"
                  />
                </Tooltip>
                <Tooltip title="Redo segment edit (Ctrl+Y / Ctrl+Shift+Z)">
                  <Button
                    size="small"
                    icon={<RedoOutlined />}
                    onClick={handleRedo}
                    disabled={running || retranslating || redoStack.length === 0}
                    aria-label="Redo"
                  />
                </Tooltip>
                <Dropdown
                  trigger={["click"]}
                  placement="bottomRight"
                  menu={{
                    items: [
                      {
                        key: "glossary",
                        icon: <BookOutlined />,
                        label: `Glossary (${Object.keys(glossaryMap).length})`,
                        disabled: running || retranslating,
                        onClick: () => setShowGlossaryModal(true),
                      },
                      {
                        key: "autofit",
                        icon: <ExpandAltOutlined />,
                        label: `Auto-Fit Tight Gaps (${warningIndices.length})`,
                        disabled:
                          running ||
                          retranslating ||
                          warningIndices.length === 0,
                        onClick: handleAutoFitWarnings,
                      },
                      {
                        key: "shorten-fast",
                        icon: <ScissorOutlined />,
                        label: `Shorten Fast Lines (${fastLineIndices.length})`,
                        disabled:
                          running ||
                          retranslating ||
                          fastLineIndices.length === 0 ||
                          !translatedJsonPath,
                        onClick: () =>
                          void handleRetranslate(fastLineIndices, "concise"),
                      },
                      {
                        key: "retranslate-all",
                        icon: <TranslationOutlined />,
                        label: `Re-translate All (${translateBackend})`,
                        disabled:
                          running ||
                          retranslating ||
                          segments.length === 0 ||
                          !translatedJsonPath,
                        onClick: () => void handleRetranslate(),
                      },
                      { type: "divider" },
                      {
                        key: "add-line",
                        icon: <PlusOutlined />,
                        label: "Add Line Below",
                        disabled: running || retranslating,
                        onClick: () =>
                          addSegmentAfter(
                            activeIndex !== null
                              ? activeIndex
                              : segments.length - 1,
                          ),
                      },
                      {
                        key: "split-line",
                        icon: <ScissorOutlined />,
                        label: "Split Selected Line",
                        disabled:
                          running ||
                          retranslating ||
                          activeIndex === null ||
                          !segments[activeIndex] ||
                          segments[activeIndex].end -
                            segments[activeIndex].start <
                            0.4,
                        onClick: () => {
                          if (activeIndex !== null) splitSegment(activeIndex);
                        },
                      },
                      {
                        key: "merge-next",
                        icon: <MergeCellsOutlined />,
                        label: "Merge with Next Line",
                        disabled:
                          running ||
                          retranslating ||
                          activeIndex === null ||
                          activeIndex >= segments.length - 1,
                        onClick: () => {
                          if (activeIndex !== null)
                            mergeSegmentWithNext(activeIndex);
                        },
                      },
                      { type: "divider" },
                      {
                        key: "export-subs",
                        icon: <ExportOutlined />,
                        label: "Export Subtitles",
                        disabled:
                          running || segments.length === 0 || !translatedJsonPath,
                        children: [
                          {
                            key: "srt",
                            icon: <FileTextOutlined />,
                            label: "Export .SRT Subtitles",
                            onClick: () => void handleExportSubtitlesNow("srt"),
                          },
                          {
                            key: "vtt",
                            icon: <FileTextOutlined />,
                            label: "Export .VTT Subtitles",
                            onClick: () => void handleExportSubtitlesNow("vtt"),
                          },
                        ],
                      },
                      {
                        key: "export-audio",
                        icon: <SoundOutlined />,
                        label: finishedVideo
                          ? "Export Dubbed Audio"
                          : "Export Source Audio",
                        disabled: running || (!finishedVideo && !videoPath),
                        children: [
                          {
                            key: "audio-mp3",
                            icon: <SoundOutlined />,
                            label: "Export .MP3 (CapCut / Share)",
                            onClick: () => void handleExportAudioTrack("mp3"),
                          },
                          {
                            key: "audio-wav",
                            icon: <SoundOutlined />,
                            label: "Export .WAV (48 kHz Studio)",
                            onClick: () => void handleExportAudioTrack("wav"),
                          },
                        ],
                      },
                      {
                        key: "export-short-9x16",
                        icon: <VideoCameraAddOutlined />,
                        label: "Export 9:16 Short (TikTok / Reels)",
                        disabled: running || (!finishedVideo && !videoPath),
                        onClick: () => void handleExportVerticalShort(),
                      },
                      { type: "divider" },
                      {
                        key: "export-project",
                        icon: <SaveOutlined />,
                        label: "Export Project (.kdub.json)",
                        disabled: running || segments.length === 0,
                        onClick: () => void handleExportProjectFile(),
                      },
                      {
                        key: "import-project",
                        icon: <FolderOpenOutlined />,
                        label: "Import Project (.kdub.json)",
                        disabled: running,
                        onClick: () => void handleImportProjectFile(),
                      },
                    ] satisfies MenuProps["items"],
                  }}
                >
                  <Button
                    size="small"
                    icon={<MoreOutlined />}
                    loading={retranslating && retranslatingIdx === null}
                    disabled={running}
                  >
                    Tools <DownOutlined style={{ fontSize: 10 }} />
                  </Button>
                </Dropdown>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {filteredRows.length}/{segments.length} lines
                </Typography.Text>
              </Space>
            </div>

            {/* COLLAPSIBLE FIND & REPLACE BAR */}
            {showReplaceBar && segments.length > 0 && (
              <div className="speaker-drawer">
                <Space wrap size={8}>
                  <Input
                    size="small"
                    allowClear
                    value={findText}
                    onChange={(e) => setFindText(e.target.value)}
                    placeholder="Find Khmer text…"
                    style={{ width: 190 }}
                    aria-label="Find Khmer text"
                  />
                  <Input
                    size="small"
                    allowClear
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    onPressEnter={handleReplaceAllKhmer}
                    placeholder="Replace with…"
                    style={{ width: 190 }}
                    aria-label="Replace with Khmer text"
                  />
                  <Button
                    size="small"
                    type="primary"
                    disabled={
                      running ||
                      !findText ||
                      findText === replaceText ||
                      replaceMatchStats.occurrences === 0
                    }
                    onClick={handleReplaceAllKhmer}
                  >
                    Replace All
                    {replaceMatchStats.occurrences > 0
                      ? ` (${replaceMatchStats.occurrences})`
                      : ""}
                  </Button>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {findText
                      ? `${replaceMatchStats.occurrences} match${replaceMatchStats.occurrences === 1 ? "" : "es"} in ${replaceMatchStats.lines} line${replaceMatchStats.lines === 1 ? "" : "s"}${speakerFilter ? ` · ${speakerFilter}` : ""}`
                      : speakerFilter
                        ? `Scoped to ${speakerFilter}`
                        : "Ctrl+Z to undo"}
                  </Typography.Text>
                </Space>
                <Button
                  size="small"
                  type="text"
                  onClick={() => setShowReplaceBar(false)}
                >
                  Close
                </Button>
              </div>
            )}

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
                      style={{ width: 165 }}
                      popupMatchSelectWidth={false}
                      options={EDGE_VOICES.map((v) => ({
                        value: v.id,
                        label: v.label,
                      }))}
                    />
                  </Space>

                  {speakers.map((spk) => {
                    const palette = getSpeakerPalette(spk, speakers);
                    const lineCount = speakerLineCounts[spk] ?? 0;
                    const mergeTargets = speakers.filter((other) => other !== spk);
                    const isRenaming = renamingSpeaker === spk;
                    return (
                      <Space key={spk} size={4}>
                        {isRenaming ? (
                          <Input
                            size="small"
                            autoFocus
                            value={renameSpeakerDraft}
                            onChange={(e) => setRenameSpeakerDraft(e.target.value)}
                            onPressEnter={() =>
                              handleRenameSpeaker(spk, renameSpeakerDraft)
                            }
                            onBlur={() =>
                              handleRenameSpeaker(spk, renameSpeakerDraft)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setRenamingSpeaker(null);
                              }
                            }}
                            style={{ width: 112 }}
                            maxLength={32}
                            aria-label={`Rename ${spk}`}
                          />
                        ) : (
                          <Tooltip title="Click to rename speaker">
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                if (running) return;
                                setRenamingSpeaker(spk);
                                setRenameSpeakerDraft(spk);
                              }}
                              onKeyDown={(e) => {
                                if (
                                  !running &&
                                  (e.key === "Enter" || e.key === " ")
                                ) {
                                  e.preventDefault();
                                  setRenamingSpeaker(spk);
                                  setRenameSpeakerDraft(spk);
                                }
                              }}
                              style={{
                                cursor: running ? "default" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                              }}
                            >
                              <Badge
                                color={palette.dot}
                                text={
                                  <span>
                                    {spk}
                                    {segments.length > 0 && (
                                      <Typography.Text
                                        type="secondary"
                                        style={{ fontSize: 11, marginLeft: 3 }}
                                      >
                                        ({lineCount})
                                      </Typography.Text>
                                    )}
                                  </span>
                                }
                              />
                            </span>
                          </Tooltip>
                        )}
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
                          style={{ width: 160 }}
                          popupMatchSelectWidth={false}
                          options={EDGE_VOICES.map((v) => ({
                            value: v.id,
                            label: v.label,
                          }))}
                        />
                        <Tooltip title={`Preview ${spk}'s Khmer voice`}>
                          <Button
                            size="small"
                            type="text"
                            icon={<SoundOutlined />}
                            loading={previewingSpeaker === spk}
                            disabled={running || (previewingSpeaker !== null && previewingSpeaker !== spk)}
                            onClick={() => handlePreviewSpeakerVoice(spk)}
                            aria-label={`Preview ${spk} voice`}
                            style={{ paddingInline: 4 }}
                          />
                        </Tooltip>
                        {segments.length > 0 && (
                          <Tooltip
                            title={
                              speakerFilter === spk
                                ? `Showing only ${spk} — click to show all`
                                : `Filter script to ${spk}'s lines`
                            }
                          >
                            <Button
                              size="small"
                              type={speakerFilter === spk ? "primary" : "text"}
                              ghost={speakerFilter === spk}
                              icon={<FilterOutlined />}
                              onClick={() =>
                                setSpeakerFilter((prev) => (prev === spk ? null : spk))
                              }
                              aria-label={`Filter by ${spk}`}
                              style={{ paddingInline: 4 }}
                            />
                          </Tooltip>
                        )}
                        {mergeTargets.length > 0 && (
                          <Dropdown
                            trigger={["click"]}
                            placement="bottomRight"
                            disabled={running}
                            menu={{
                              items: [
                                {
                                  type: "group" as const,
                                  key: `merge-header-${spk}`,
                                  label: `Merge ${spk} into…`,
                                  children: mergeTargets.map((target) => {
                                    const targetPalette = getSpeakerPalette(
                                      target,
                                      speakers,
                                    );
                                    const targetCount = speakerLineCounts[target] ?? 0;
                                    return {
                                      key: target,
                                      label: (
                                        <Space size={6}>
                                          <Badge color={targetPalette.dot} />
                                          <span>{target}</span>
                                          {segments.length > 0 && (
                                            <Typography.Text
                                              type="secondary"
                                              style={{ fontSize: 11 }}
                                            >
                                              ({targetCount} line
                                              {targetCount === 1 ? "" : "s"})
                                            </Typography.Text>
                                          )}
                                        </Space>
                                      ),
                                      onClick: () => handleMergeSpeaker(spk, target),
                                    };
                                  }),
                                },
                              ],
                            }}
                          >
                            <Tooltip title={`Merge ${spk} into another speaker`}>
                              <Button
                                size="small"
                                type="text"
                                icon={<MergeCellsOutlined />}
                                disabled={running}
                                aria-label={`Merge ${spk}`}
                                style={{ paddingInline: 4 }}
                              />
                            </Tooltip>
                          </Dropdown>
                        )}
                      </Space>
                    );
                  })}
                </Space>

                <Space size={6}>
                  <Dropdown
                    trigger={["click"]}
                    placement="bottomRight"
                    disabled={running}
                    menu={{
                      items: [
                        {
                          key: "save-profile",
                          icon: <SaveOutlined />,
                          label: "Save Current Cast…",
                          onClick: () => {
                            setNewProfileName("");
                            setShowSaveProfileModal(true);
                          },
                        },
                        { type: "divider" as const },
                        {
                          type: "group" as const,
                          key: "builtin-group",
                          label: "Built-in Khmer Casts",
                          children: BUILTIN_VOICE_CASTS.map((profile) => ({
                            key: profile.id,
                            label: profile.name,
                            onClick: () => {
                              speakerVoicesEditedRef.current = true;
                              setTtsVoice(profile.defaultVoice);
                              setSpeakerVoices({ ...profile.speakerVoices });
                              setCustomSpeakers((prev) =>
                                Array.from(
                                  new Set([...prev, ...Object.keys(profile.speakerVoices)]),
                                ).sort(),
                              );
                              setStatusLabel(`Applied cast "${profile.name}"`);
                            },
                          })),
                        },
                        ...(voiceProfiles.length > 0
                          ? [
                              { type: "divider" as const },
                              {
                                type: "group" as const,
                                key: "saved-group",
                                label: "Saved Casts",
                                children: voiceProfiles.map((profile) => ({
                                  key: profile.id,
                                  label: (
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 12,
                                        minWidth: 180,
                                      }}
                                    >
                                      <span>
                                        {profile.name}{" "}
                                        <Typography.Text
                                          type="secondary"
                                          style={{ fontSize: 11 }}
                                        >
                                          ({Object.keys(profile.speakerVoices).length} spk)
                                        </Typography.Text>
                                      </span>
                                      <DeleteOutlined
                                        style={{ color: "var(--text-dim)", fontSize: 12 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const next = voiceProfiles.filter(
                                            (p) => p.id !== profile.id,
                                          );
                                          setVoiceProfiles(next);
                                          saveVoiceProfiles(next);
                                        }}
                                      />
                                    </div>
                                  ),
                                  onClick: () => {
                                    speakerVoicesEditedRef.current = true;
                                    setTtsVoice(profile.defaultVoice);
                                    setSpeakerVoices({ ...profile.speakerVoices });
                                    setCustomSpeakers((prev) =>
                                      Array.from(
                                        new Set([...prev, ...Object.keys(profile.speakerVoices)]),
                                      ).sort(),
                                    );
                                    setStatusLabel(`Applied voice cast "${profile.name}"`);
                                  },
                                })),
                              },
                            ]
                          : []),
                      ],
                    }}
                  >
                    <Button size="small" icon={<TeamOutlined />} disabled={running}>
                      Cast{voiceProfiles.length > 0 ? ` (${voiceProfiles.length})` : ""}
                    </Button>
                  </Dropdown>

                  <Button
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={handleAddSpeaker}
                    disabled={running}
                  >
                    Speaker
                  </Button>
                </Space>
              </div>
            )}

            <Modal
              open={showSaveProfileModal}
              title="Save Voice Cast Profile"
              okText="Save Cast"
              onCancel={() => setShowSaveProfileModal(false)}
              onOk={() => {
                const trimmed = newProfileName.trim();
                if (!trimmed) return;
                const entry: VoiceCastProfile = {
                  id: `cast-${Date.now()}`,
                  name: trimmed,
                  defaultVoice: ttsVoice,
                  speakerVoices: { ...speakerVoices },
                  updatedAt: Date.now(),
                };
                const next = [
                  entry,
                  ...voiceProfiles.filter(
                    (p) => p.name.toLowerCase() !== trimmed.toLowerCase(),
                  ),
                ];
                setVoiceProfiles(next);
                saveVoiceProfiles(next);
                setShowSaveProfileModal(false);
                setStatusLabel(`Saved voice cast "${trimmed}"`);
              }}
              okButtonProps={{ disabled: !newProfileName.trim() }}
              width={400}
            >
              <Space orientation="vertical" size={8} style={{ width: "100%" }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Save the current default voice and {Object.keys(speakerVoices).length}{" "}
                  speaker assignment(s) to reuse across episodes.
                </Typography.Text>
                <Input
                  autoFocus
                  placeholder="e.g. Drama Cast A, Podcast 2-Host"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  onPressEnter={() => {
                    const trimmed = newProfileName.trim();
                    if (!trimmed) return;
                    const entry: VoiceCastProfile = {
                      id: `cast-${Date.now()}`,
                      name: trimmed,
                      defaultVoice: ttsVoice,
                      speakerVoices: { ...speakerVoices },
                      updatedAt: Date.now(),
                    };
                    const next = [
                      entry,
                      ...voiceProfiles.filter(
                        (p) => p.name.toLowerCase() !== trimmed.toLowerCase(),
                      ),
                    ];
                    setVoiceProfiles(next);
                    saveVoiceProfiles(next);
                    setShowSaveProfileModal(false);
                    setStatusLabel(`Saved voice cast "${trimmed}"`);
                  }}
                />
              </Space>
            </Modal>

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
                  <span>
                    {currentStep > 0
                      ? `Stage ${currentStep}/${STAGES.length} · ${liveStageDetail || statusLabel}`
                      : liveStageDetail || statusLabel}
                  </span>
                  <span className="status-pill-timer">
                    {formatElapsedSec(runElapsedSec)}
                  </span>
                  <div style={{ flex: 1, maxWidth: 240, marginLeft: "auto" }}>
                    <Progress
                      size="small"
                      status="active"
                      percent={liveProgressPct}
                    />
                  </div>
                </div>
              )}

              <div className="table-head">
                <div>#</div>
                <div>START / END</div>
                <div>SPEAKER</div>
                <div>DUB TEXT</div>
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
                runningMode={runningMode}
                liveProgressPct={liveProgressPct}
                liveStageDetail={liveStageDetail}
                elapsedSec={runElapsedSec}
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
                onSplitSegment={handleRowSplitSegment}
                onMergeWithNext={handleRowMergeWithNext}
                onAddAfter={handleRowAddAfter}
                onRemoveSegment={handleRowRemoveSegment}
              />

              {segments.length > 0 && (
                <div className="table-footer-bar">
                  <div className="table-footer-legend">
                    <span className="table-footer-item">
                      <span
                        className="table-footer-dot"
                        style={{ background: "var(--success)" }}
                      />
                      Ready ({Math.max(0, translatedLineCount - warningIndices.length)})
                    </span>
                    <span
                      className="table-footer-item"
                      role={warningIndices.length > 0 ? "button" : undefined}
                      tabIndex={warningIndices.length > 0 ? 0 : undefined}
                      onClick={
                        warningIndices.length > 0
                          ? handleJumpNextWarning
                          : undefined
                      }
                      style={{
                        cursor: warningIndices.length > 0 ? "pointer" : "default",
                        color:
                          warningIndices.length > 0
                            ? "var(--error)"
                            : "var(--text-dim)",
                      }}
                    >
                      <span
                        className="table-footer-dot"
                        style={{
                          background:
                            warningIndices.length > 0
                              ? "var(--error)"
                              : "var(--border-bright)",
                        }}
                      />
                      Needs attention ({warningIndices.length})
                    </span>
                  </div>
                  <span>
                    Showing {filteredRows.length}/{segments.length} lines ·{" "}
                    {speakers.length} speaker{speakers.length === 1 ? "" : "s"}
                  </span>
                </div>
              )}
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
                subtitleStyle={subtitleStyle}
                onSubtitleStyleChange={setSubtitleStyle}
                blurRegion={blurRegion}
                onBlurRegionChange={setBlurRegion}
                cutRanges={cutRanges}
                pendingCutStart={pendingCutStart}
                cuttingVideo={cuttingVideo}
                onMarkCutStart={handleMarkCutStart}
                onMarkCutEnd={handleMarkCutEnd}
                onCutIntro={handleCutIntro}
                onCutOutro={handleCutOutro}
                onRemoveCutRange={handleRemoveCutRange}
                onClearCutRanges={handleClearCutRanges}
                onApplyCuts={() => void handleApplyCuts()}
                onSeek={seekVideo}
                onSelectSegment={(idx) => selectAndScrollRow(idx)}
                onUpdateSegmentTiming={updateSegmentTiming}
                onSplitActive={() => {
                  if (activeIndex !== null) splitSegment(activeIndex);
                }}
                onPreviewSegment={handleRowPreviewSegment}
                onSplitSegment={handleRowSplitSegment}
                onMergeWithNext={handleRowMergeWithNext}
                onAddAfter={handleRowAddAfter}
                onRemoveSegment={handleRowRemoveSegment}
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
          asrBackend={asrBackend}
          onAsrBackendChange={setAsrBackend}
          asrModel={asrModel}
          onAsrModelChange={setAsrModel}
          asrCloudConfigs={asrCloudConfigs}
          onAsrCloudConfigsChange={setAsrCloudConfigs}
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
          appVersion={appVersion}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          installingUpdate={installingUpdate}
          updateProgressPct={updateProgressPct}
          updateDownloadedBytes={updateDownloadedBytes}
          updateTotalBytes={updateTotalBytes}
          onCheckForUpdates={() => void handleCheckForUpdates()}
          onInstallUpdate={() => void handleInstallUpdate()}
        />

        {/* NATIVE UPDATE AVAILABLE MODAL */}
        <Modal
          open={showUpdateModal && Boolean(updateInfo?.updateAvailable)}
          onCancel={() => {
            if (!installingUpdate) setShowUpdateModal(false);
          }}
          closable={!installingUpdate}
          maskClosable={!installingUpdate}
          width={480}
          title={
            <Space size={10} align="center">
              <StudioLogo size={24} />
              <span>Update Available</span>
              {updateInfo && (
                <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                  v{updateInfo.currentVersion || appVersion} → v{updateInfo.latestVersion}
                </Tag>
              )}
            </Space>
          }
          footer={
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Button
                type="text"
                size="small"
                disabled={installingUpdate}
                onClick={() =>
                  updateInfo?.latestVersion &&
                  handleSkipUpdateVersion(updateInfo.latestVersion)
                }
              >
                Skip v{updateInfo?.latestVersion}
              </Button>
              <Space size={8}>
                <Button
                  disabled={installingUpdate}
                  onClick={() => setShowUpdateModal(false)}
                >
                  Later
                </Button>
                <Button
                  type="primary"
                  icon={<CloudDownloadOutlined />}
                  loading={installingUpdate}
                  disabled={!updateInfo?.downloadUrl}
                  onClick={() => void handleInstallUpdate()}
                >
                  {installingUpdate ? "Updating..." : "Update & Restart"}
                </Button>
              </Space>
            </div>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
              A newer version of <strong>Khmer Dub Studio</strong> is ready to install.
              {nativeUpdateRef.current
                ? " The signed update will download in the background and restart automatically."
                : " The installer will download and launch automatically."}
            </Typography.Text>

            {installingUpdate && (
              <div>
                <Progress
                  percent={
                    updateProgressPct !== null
                      ? Math.min(100, Math.max(0, Math.round(updateProgressPct)))
                      : 100
                  }
                  status="active"
                  size="small"
                />
                <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                  {updateTotalBytes > 0
                    ? `${formatUpdateBytes(updateDownloadedBytes)} / ${formatUpdateBytes(updateTotalBytes)}`
                    : statusLabel}
                </Typography.Text>
              </div>
            )}

            {updateInfo?.notes && (
              <div
                className="settings-release-notes"
                style={{ maxHeight: 200, overflowY: "auto" }}
              >
                {updateInfo.notes}
              </div>
            )}
          </div>
        </Modal>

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
