export interface StageEvent {
  step: number;
  total: number;
  id: string;
  label: string;
}

export interface Segment {
  start: number;
  end: number;
  speaker: string;
  source_text: string;
  km_text: string;
  rate?: number;
  pitch?: number;
}

export interface PipelineResult {
  outputVideo: string | null;
  translatedJson: string | null;
  subtitlesPath: string | null;
  segments: Segment[] | null;
  speakerGenders?: Record<string, string> | null;
}

export interface EnvStatus {
  pythonOk: boolean;
  pythonFound: boolean;
  pythonPath: string;
  runtimeMode: "bundled" | "venv" | "appdata" | "system";
  ffmpegOk: boolean;
  ffprobeOk: boolean;
  pipelineOk: boolean;
  projectRoot: string;
  missingPackages: string[];
  setupHint: string;
  gpuName: string;
  cudaOk: boolean;
}

export interface SetupEvent {
  step: string;
  message: string;
  done?: boolean;
  ok?: boolean;
}

export interface PreviewResult {
  wavPath: string;
  duration: number;
  tempo: number;
}

export interface RetranslateResult {
  translatedJson: string;
  backend: string;
  sourceLanguage: string;
  targetLanguage: string;
  segments: Segment[];
}

export interface EmbeddedSubtitleStream {
  streamIndex: number;
  codecName: string;
  language: string;
  title: string;
  isText: boolean;
}

export interface SubtitleImportResult {
  translatedJson: string;
  mode: string;
  backend: string;
  sourceLanguage: string;
  targetLanguage: string;
  segments: Segment[];
}

export interface WaveformResult {
  media: string;
  duration: number;
  bins: number;
  peaks: number[];
}

export interface LlmConfig {
  provider: "gemini" | "openai" | "ollama";
  baseUrl: string;
  model: string;
  apiKey: string;
  tone: "conversational" | "casual" | "formal" | "concise";
}

export const LLM_PROVIDER_DEFAULTS: Record<
  LlmConfig["provider"],
  { label: string; baseUrl: string; model: string; needsKey: boolean }
> = {
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.5-flash",
    needsKey: true,
  },
  openai: {
    label: "OpenAI / Compatible API",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    needsKey: true,
  },
  ollama: {
    label: "Ollama (Local)",
    baseUrl: "http://localhost:11434/v1",
    model: "gemma3:4b",
    needsKey: false,
  },
};

export interface MixPreviewResult {
  outputWav: string;
  duration: number;
  segmentCount: number;
  cacheHits?: number;
  maxDriftSec?: number;
  ttsBackend: string;
}

export interface UpdateInfo {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseUrl: string;
  downloadUrl: string;
  assetName: string;
  assetSize: number;
  notes: string;
}

export interface StudioSession {
  id: string;
  name: string;
  updatedAt: number;
  videoPath: string;
  outputPath: string;
  translatedJsonPath: string;
  finishedVideo: string;
  asrModel: string;
  sourceLang: string;
  diarize: boolean;
  numSpeakers: string;
  translateBackend: string;
  ttsBackend: string;
  ttsVoice: string;
  speakerVoices: Record<string, string>;
  bgVolume: number;
  duck: boolean;
  removeVocals: boolean;
  dubVolume: number;
  normalizeDub: boolean;
  fitGaps: boolean;
  subtitleFormat: string;
  dualSubtitles: boolean;
  burnSubtitles: boolean;
  subtitleFontSize: number;
  subtitleMarginV: number;
  subtitleBox?: boolean;
  subtitlePosition?: "bottom" | "top";
}

export const LLM_TONE_OPTIONS = [
  { value: "conversational", label: "Conversational (Natural Khmer)" },
  { value: "casual", label: "Casual / Vlog" },
  { value: "formal", label: "Formal / Documentary" },
  { value: "concise", label: "Concise (Tight Dub Timing)" },
] as const;

export interface PreviewMeta {
  duration: number;
  tempo: number;
}

export const STAGES = [
  { step: 1, id: "m1", name: "Transcribe" },
  { step: 2, id: "m2", name: "Translate" },
  { step: 3, id: "m3", name: "Khmer TTS" },
  { step: 4, id: "m4", name: "Merge" },
] as const;

export const EDGE_VOICES = [
  { id: "km-KH-SreymomNeural", label: "Sreymom (Female)" },
  { id: "km-KH-PisethNeural", label: "Piseth (Male)" },
] as const;

export const EDGE_VOICE_BY_GENDER: Record<string, string> = {
  male: "km-KH-PisethNeural",
  female: "km-KH-SreymomNeural",
};

export const SOURCE_LANGUAGES = [
  { id: "auto", label: "Auto-detect" },
  { id: "en", label: "English (en)" },
  { id: "zh", label: "Chinese (zh)" },
  { id: "ja", label: "Japanese (ja)" },
  { id: "ko", label: "Korean (ko)" },
  { id: "th", label: "Thai (th)" },
  { id: "vi", label: "Vietnamese (vi)" },
  { id: "fr", label: "French (fr)" },
] as const;

export const SPEAKER_PALETTE = [
  {
    bg: "rgba(16, 185, 129, 0.22)",
    lightBg: "rgba(16, 185, 129, 0.16)",
    border: "#10b981",
    dot: "#10b981",
    text: "#a7f3d0",
    lightText: "#065f46",
  },
  {
    bg: "rgba(56, 189, 248, 0.22)",
    lightBg: "rgba(14, 165, 233, 0.15)",
    border: "#0ea5e9",
    dot: "#38bdf8",
    text: "#bae6fd",
    lightText: "#075985",
  },
  {
    bg: "rgba(168, 85, 247, 0.22)",
    lightBg: "rgba(168, 85, 247, 0.14)",
    border: "#a855f7",
    dot: "#a855f7",
    text: "#e9d5ff",
    lightText: "#6b21a8",
  },
  {
    bg: "rgba(245, 158, 11, 0.22)",
    lightBg: "rgba(245, 158, 11, 0.18)",
    border: "#f59e0b",
    dot: "#f59e0b",
    text: "#fde68a",
    lightText: "#92400e",
  },
] as const;

export function getSpeakerPalette(speaker: string, allSpeakers: string[]) {
  const idx = Math.max(0, allSpeakers.indexOf(speaker || "SPEAKER_00"));
  return SPEAKER_PALETTE[idx % SPEAKER_PALETTE.length];
}

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${mins}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatRulerTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function getBaseName(filePath: string): string {
  if (!filePath) return "";
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function getSegmentWarning(
  seg: Segment,
  preview?: PreviewMeta,
  nextSeg?: Segment,
): string | null {
  const slot = seg.end - seg.start;
  if (slot <= 0.15) return "Slot too short";
  if (nextSeg && seg.end > nextSeg.start + 0.05) {
    return "Overlaps next line";
  }
  if (!seg.km_text.trim()) return "Missing Khmer text";
  if (preview && preview.tempo > 1.25) {
    return `Fast TTS (${preview.tempo.toFixed(2)}x)`;
  }
  const charsPerSec = seg.km_text.trim().length / Math.max(slot, 0.5);
  if (charsPerSec > 26) {
    return "Text may run fast";
  }
  return null;
}

export interface FolderVideoItem {
  path: string;
  name: string;
  sizeBytes: number;
}

export type BatchItemStatus = "pending" | "running" | "done" | "error";

export interface BatchQueueItem {
  id: string;
  videoPath: string;
  outputPath: string;
  name: string;
  sizeBytes?: number;
  status: BatchItemStatus;
  error?: string;
  translatedJson?: string;
  subtitlesPath?: string;
}

export function compareEpisodeNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function buildDubOutputPath(videoPath: string, outputDir?: string): string {
  const stem = getBaseName(videoPath).replace(/\.[^/.]+$/, "");
  if (outputDir && outputDir.trim()) {
    const sep = outputDir.includes("\\") ? "\\" : "/";
    const cleanDir = outputDir.replace(/[\\/]+$/, "");
    return `${cleanDir}${sep}${stem}_dubbed_km.mp4`;
  }
  return videoPath.replace(/\.[^/.]+$/, "") + "_dubbed_km.mp4";
}

export function splitTextNearRatio(text: string, ratio = 0.5): [string, string] {
  const trimmed = text.trim();
  if (!trimmed) return ["", ""];
  if (trimmed.length < 4) return [trimmed, ""];

  const target = Math.max(1, Math.min(trimmed.length - 1, Math.round(trimmed.length * ratio)));
  let bestSpace = -1;
  let bestDist = Infinity;

  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === " ") {
      const dist = Math.abs(i - target);
      if (dist < bestDist) {
        bestDist = dist;
        bestSpace = i;
      }
    }
  }

  if (bestSpace > 0 && bestSpace < trimmed.length - 1) {
    return [
      trimmed.slice(0, bestSpace).trim(),
      trimmed.slice(bestSpace + 1).trim(),
    ];
  }

  return [trimmed.slice(0, target).trim(), trimmed.slice(target).trim()];
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
}

export interface StudioToolDefaults {
  asrModel: string;
  sourceLang: string;
  diarize: boolean;
  numSpeakers: string;
  translateBackend: string;
  ttsBackend: string;
  ttsVoice: string;
  bgVolume: number;
  duck: boolean;
  removeVocals: boolean;
  dubVolume: number;
  normalizeDub: boolean;
  fitGaps: boolean;
  subtitleFormat: string;
  dualSubtitles: boolean;
  burnSubtitles: boolean;
  subtitleFontSize: number;
  subtitleMarginV: number;
  subtitleBox: boolean;
  subtitlePosition: "bottom" | "top";
  showSubtitleOverlay: boolean;
  dockCollapsed: boolean;
}

export const STUDIO_DEFAULTS_STORAGE_KEY = "khmer-dub-studio-defaults";

export const DEFAULT_STUDIO_TOOL_SETTINGS: StudioToolDefaults = {
  asrModel: "base",
  sourceLang: "auto",
  diarize: false,
  numSpeakers: "",
  translateBackend: "mymemory",
  ttsBackend: "edge",
  ttsVoice: EDGE_VOICES[0].id,
  bgVolume: 0,
  duck: false,
  removeVocals: false,
  dubVolume: 1.0,
  normalizeDub: false,
  fitGaps: true,
  subtitleFormat: "none",
  dualSubtitles: false,
  burnSubtitles: false,
  subtitleFontSize: 20,
  subtitleMarginV: 28,
  subtitleBox: false,
  subtitlePosition: "bottom",
  showSubtitleOverlay: true,
  dockCollapsed: false,
};

export function loadStudioToolDefaults(): StudioToolDefaults {
  try {
    const raw = localStorage.getItem(STUDIO_DEFAULTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_TOOL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<StudioToolDefaults>;
    return {
      asrModel:
        typeof parsed.asrModel === "string" && parsed.asrModel
          ? parsed.asrModel
          : DEFAULT_STUDIO_TOOL_SETTINGS.asrModel,
      sourceLang:
        typeof parsed.sourceLang === "string" && parsed.sourceLang
          ? parsed.sourceLang
          : DEFAULT_STUDIO_TOOL_SETTINGS.sourceLang,
      diarize:
        typeof parsed.diarize === "boolean"
          ? parsed.diarize
          : DEFAULT_STUDIO_TOOL_SETTINGS.diarize,
      numSpeakers:
        typeof parsed.numSpeakers === "string"
          ? parsed.numSpeakers
          : DEFAULT_STUDIO_TOOL_SETTINGS.numSpeakers,
      translateBackend:
        typeof parsed.translateBackend === "string" && parsed.translateBackend
          ? parsed.translateBackend
          : DEFAULT_STUDIO_TOOL_SETTINGS.translateBackend,
      ttsBackend:
        typeof parsed.ttsBackend === "string" && parsed.ttsBackend
          ? parsed.ttsBackend
          : DEFAULT_STUDIO_TOOL_SETTINGS.ttsBackend,
      ttsVoice:
        typeof parsed.ttsVoice === "string" && parsed.ttsVoice
          ? parsed.ttsVoice
          : DEFAULT_STUDIO_TOOL_SETTINGS.ttsVoice,
      bgVolume:
        typeof parsed.bgVolume === "number" && Number.isFinite(parsed.bgVolume)
          ? Math.max(0, Math.min(2, parsed.bgVolume))
          : DEFAULT_STUDIO_TOOL_SETTINGS.bgVolume,
      duck:
        typeof parsed.duck === "boolean"
          ? parsed.duck
          : DEFAULT_STUDIO_TOOL_SETTINGS.duck,
      removeVocals:
        typeof parsed.removeVocals === "boolean"
          ? parsed.removeVocals
          : DEFAULT_STUDIO_TOOL_SETTINGS.removeVocals,
      dubVolume:
        typeof parsed.dubVolume === "number" && Number.isFinite(parsed.dubVolume)
          ? Math.max(0.1, Math.min(3, parsed.dubVolume))
          : DEFAULT_STUDIO_TOOL_SETTINGS.dubVolume,
      normalizeDub:
        typeof parsed.normalizeDub === "boolean"
          ? parsed.normalizeDub
          : DEFAULT_STUDIO_TOOL_SETTINGS.normalizeDub,
      fitGaps:
        typeof parsed.fitGaps === "boolean"
          ? parsed.fitGaps
          : DEFAULT_STUDIO_TOOL_SETTINGS.fitGaps,
      subtitleFormat:
        typeof parsed.subtitleFormat === "string" && parsed.subtitleFormat
          ? parsed.subtitleFormat
          : DEFAULT_STUDIO_TOOL_SETTINGS.subtitleFormat,
      dualSubtitles:
        typeof parsed.dualSubtitles === "boolean"
          ? parsed.dualSubtitles
          : DEFAULT_STUDIO_TOOL_SETTINGS.dualSubtitles,
      burnSubtitles:
        typeof parsed.burnSubtitles === "boolean"
          ? parsed.burnSubtitles
          : DEFAULT_STUDIO_TOOL_SETTINGS.burnSubtitles,
      subtitleFontSize:
        typeof parsed.subtitleFontSize === "number" &&
        Number.isFinite(parsed.subtitleFontSize)
          ? Math.max(10, Math.min(48, parsed.subtitleFontSize))
          : DEFAULT_STUDIO_TOOL_SETTINGS.subtitleFontSize,
      subtitleMarginV:
        typeof parsed.subtitleMarginV === "number" &&
        Number.isFinite(parsed.subtitleMarginV)
          ? Math.max(0, Math.min(160, parsed.subtitleMarginV))
          : DEFAULT_STUDIO_TOOL_SETTINGS.subtitleMarginV,
      subtitleBox:
        typeof parsed.subtitleBox === "boolean"
          ? parsed.subtitleBox
          : DEFAULT_STUDIO_TOOL_SETTINGS.subtitleBox,
      subtitlePosition:
        parsed.subtitlePosition === "top" ? "top" : "bottom",
      showSubtitleOverlay:
        typeof parsed.showSubtitleOverlay === "boolean"
          ? parsed.showSubtitleOverlay
          : DEFAULT_STUDIO_TOOL_SETTINGS.showSubtitleOverlay,
      dockCollapsed:
        typeof parsed.dockCollapsed === "boolean"
          ? parsed.dockCollapsed
          : DEFAULT_STUDIO_TOOL_SETTINGS.dockCollapsed,
    };
  } catch {
    return { ...DEFAULT_STUDIO_TOOL_SETTINGS };
  }
}

export function saveStudioToolDefaults(defaults: StudioToolDefaults): void {
  try {
    localStorage.setItem(STUDIO_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // ignore storage errors
  }
}
