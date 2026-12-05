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

export interface RenderQcCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface RenderQcMetrics {
  outputExists?: boolean;
  fileSizeMb?: number;
  sourceDuration?: number | null;
  outputDuration?: number | null;
  durationDelta?: number | null;
  videoStreams?: number | null;
  audioStreams?: number | null;
  integratedLufs?: number | null;
  peakDb?: number | null;
  maxDriftSec?: number | null;
}

export interface RenderQc {
  status: "pass" | "warn" | "fail";
  summary: string;
  checks: RenderQcCheck[];
  metrics?: RenderQcMetrics;
}

export interface PipelineResult {
  outputVideo: string | null;
  translatedJson: string | null;
  subtitlesPath: string | null;
  segments: Segment[] | null;
  speakerGenders?: Record<string, string> | null;
  speakerPitches?: Record<string, number> | null;
  qc?: RenderQc | null;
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

export type AsrBackend = "local" | "groq" | "openai" | "gemini";

export type CloudAsrBackend = Exclude<AsrBackend, "local">;

export interface AsrProviderConfig {
  model: string;
  baseUrl: string;
  apiKey: string;
}

export type AsrCloudConfigs = Record<CloudAsrBackend, AsrProviderConfig>;

export const ASR_BACKEND_OPTIONS = [
  { value: "local", label: "Local Whisper (Offline)" },
  { value: "groq", label: "Groq Whisper (Cloud)" },
  { value: "openai", label: "OpenAI Whisper (Cloud)" },
  { value: "gemini", label: "Google Gemini (Cloud)" },
] as const;

/** Local faster-whisper sizes offered in the UI, with download size and speed guide. */
export const ASR_LOCAL_MODELS = [
  {
    value: "tiny",
    label: "Tiny · fastest (75 MB)",
    hint: "≈8× realtime on 4 CPU threads. Rough accuracy — quick drafts only.",
  },
  {
    value: "base",
    label: "Base · balanced (145 MB)",
    hint: "≈4× realtime. Fast, but weak on Khmer speech.",
  },
  {
    value: "small",
    label: "Small · accurate (480 MB)",
    hint: "≈2× realtime. Best local accuracy that comfortably fits this laptop.",
  },
  {
    value: "medium",
    label: "Medium · slow (1.5 GB)",
    hint: "≈4× slower than Small. Better Khmer accuracy, but long waits on CPU.",
  },
] as const;

export const ASR_LOCAL_MODEL_OPTIONS = ASR_LOCAL_MODELS.map((model) => ({
  value: model.value,
  label: model.label,
  title: model.hint,
}));

export const ASR_CLOUD_DEFAULTS: Record<
  CloudAsrBackend,
  { label: string; baseUrl: string; model: string; needsKey: boolean; envVar: string }
> = {
  groq: {
    label: "Groq Whisper",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "whisper-large-v3-turbo",
    needsKey: true,
    envVar: "GROQ_API_KEY",
  },
  openai: {
    label: "OpenAI / Compatible ASR",
    baseUrl: "https://api.openai.com/v1",
    model: "whisper-1",
    needsKey: true,
    envVar: "OPENAI_API_KEY",
  },
  gemini: {
    label: "Google Gemini ASR",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.5-flash",
    needsKey: true,
    envVar: "GEMINI_API_KEY",
  },
};

export const ASR_CLOUD_STORAGE_KEY = "khmer-dub-asr-config";

export function createDefaultAsrCloudConfigs(): AsrCloudConfigs {
  return {
    groq: {
      model: ASR_CLOUD_DEFAULTS.groq.model,
      baseUrl: ASR_CLOUD_DEFAULTS.groq.baseUrl,
      apiKey: "",
    },
    openai: {
      model: ASR_CLOUD_DEFAULTS.openai.model,
      baseUrl: ASR_CLOUD_DEFAULTS.openai.baseUrl,
      apiKey: "",
    },
    gemini: {
      model: ASR_CLOUD_DEFAULTS.gemini.model,
      baseUrl: ASR_CLOUD_DEFAULTS.gemini.baseUrl,
      apiKey: "",
    },
  };
}

export function loadAsrCloudConfigs(): AsrCloudConfigs {
  const defaults = createDefaultAsrCloudConfigs();
  try {
    const raw = localStorage.getItem(ASR_CLOUD_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<
      Record<CloudAsrBackend, Partial<AsrProviderConfig>>
    >;
    (["groq", "openai", "gemini"] as const).forEach((backend) => {
      const item = parsed?.[backend];
      if (!item || typeof item !== "object") return;
      defaults[backend] = {
        model:
          typeof item.model === "string" && item.model.trim()
            ? item.model
            : ASR_CLOUD_DEFAULTS[backend].model,
        baseUrl:
          typeof item.baseUrl === "string" && item.baseUrl.trim()
            ? item.baseUrl
            : ASR_CLOUD_DEFAULTS[backend].baseUrl,
        apiKey: typeof item.apiKey === "string" ? item.apiKey : "",
      };
    });
    return defaults;
  } catch {
    return defaults;
  }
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

export type SubtitleStyle = "classic" | "capcut" | "karaoke";

export interface StudioSession {
  id: string;
  name: string;
  updatedAt: number;
  videoPath: string;
  outputPath: string;
  translatedJsonPath: string;
  finishedVideo: string;
  asrBackend?: AsrBackend;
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
  subtitleStyle?: SubtitleStyle;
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
  { id: "km-KH-SreymomNeural:soft", label: "Sreymom Soft (Warm Female)" },
  { id: "km-KH-SreymomNeural:bright", label: "Sreymom Bright (Young Female)" },
  { id: "km-KH-PisethNeural:narrator", label: "Piseth Narrator (Deep Male)" },
  { id: "km-KH-PisethNeural:energetic", label: "Piseth Energetic (Young Male)" },
] as const;

export const EDGE_VOICE_BY_GENDER: Record<string, string> = {
  male: "km-KH-PisethNeural",
  female: "km-KH-SreymomNeural",
};

interface GenderRoutingProfile {
  base: string;
  centerHz: number;
  deepHz: number;
  highHz: number;
  deepPreset: string;
  highPreset: string;
  extremeHighPreset?: string;
  palette: readonly string[];
  ranks: Record<number, readonly number[]>;
}

const GENDER_ROUTING_PROFILES: Record<"male" | "female", GenderRoutingProfile> = {
  male: {
    base: "km-KH-PisethNeural",
    centerHz: 120,
    deepHz: 112,
    highHz: 135,
    deepPreset: "km-KH-PisethNeural:narrator",
    highPreset: "km-KH-PisethNeural:energetic",
    palette: [
      "km-KH-PisethNeural:narrator",
      "km-KH-PisethNeural",
      "km-KH-PisethNeural:energetic",
    ],
    ranks: {
      3: [0, 1, 2],
    },
  },
  female: {
    base: "km-KH-SreymomNeural",
    centerHz: 210,
    deepHz: 198,
    highHz: 225,
    deepPreset: "km-KH-SreymomNeural:soft",
    highPreset: "km-KH-SreymomNeural:bright",
    palette: [
      "km-KH-SreymomNeural:soft",
      "km-KH-SreymomNeural",
      "km-KH-SreymomNeural:bright",
    ],
    ranks: {
      3: [0, 1, 2],
    },
  },
};

function selectPitchRankedPresets(
  gender: "male" | "female",
  rankedSpeakers: Array<[string, number | null]>,
): string[] {
  const profile = GENDER_ROUTING_PROFILES[gender];
  const count = rankedSpeakers.length;
  if (count <= 0) return [];
  if (count === 1) return [profile.base];
  if (count === 2) {
    const p0 = rankedSpeakers[0][1];
    const p1 = rankedSpeakers[1][1];
    if (p0 !== null && p1 !== null) {
      const isDeep = p0 < profile.deepHz;
      const isHigh = p1 >= profile.highHz;
      if (isDeep && isHigh) {
        return [
          profile.deepPreset,
          profile.extremeHighPreset ?? profile.highPreset,
        ];
      }
      if (isDeep) {
        return [profile.deepPreset, profile.base];
      }
    }
    return [profile.base, profile.highPreset];
  }
  const indices = profile.ranks[count];
  if (indices) {
    return indices.map((idx) => profile.palette[idx]);
  }
  return Array.from(
    { length: count },
    (_, idx) => profile.palette[idx % profile.palette.length],
  );
}

/**
 * Resolve default Edge voices per speaker using detected gender and pitch-ranked
 * presets so multi-speaker same-gender voices sound distinct out of the box.
 */
export function resolveSpeakerVoicesFromGenders(
  speakerGenders?: Record<string, string> | null,
  speakerPitches?: Record<string, number> | null,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  if (!speakerGenders) return resolved;

  const grouped: Record<"male" | "female", Array<[string, number | null]>> = {
    male: [],
    female: [],
  };

  for (const [speaker, rawGender] of Object.entries(speakerGenders)) {
    const gender = String(rawGender || "").trim().toLowerCase();
    if (gender !== "male" && gender !== "female") continue;
    const rawPitch = speakerPitches?.[speaker];
    const pitch =
      typeof rawPitch === "number" && Number.isFinite(rawPitch)
        ? rawPitch
        : null;
    grouped[gender].push([speaker, pitch]);
  }

  for (const gender of ["male", "female"] as const) {
    const entries = grouped[gender];
    if (entries.length === 0) continue;
    const centerHz = GENDER_ROUTING_PROFILES[gender].centerHz;
    const ranked = [...entries].sort((a, b) => {
      const pa = a[1] ?? centerHz;
      const pb = b[1] ?? centerHz;
      if (pa !== pb) return pa - pb;
      return a[0].localeCompare(b[0]);
    });
    const presets = selectPitchRankedPresets(gender, ranked);
    ranked.forEach(([spk], idx) => {
      resolved[spk] = presets[idx];
    });
  }

  return resolved;
}

/**
 * Reassign all transcript segments belonging to `sourceSpeaker` to `targetSpeaker`.
 * Returns a new segment array (or the original if no change) and the count of moved lines.
 */
export function mergeSpeakerInSegments(
  segments: Segment[],
  sourceSpeaker: string,
  targetSpeaker: string,
): { segments: Segment[]; movedCount: number } {
  const src = String(sourceSpeaker || "").trim();
  const dst = String(targetSpeaker || "").trim();
  if (!src || !dst || src === dst) {
    return { segments, movedCount: 0 };
  }
  let movedCount = 0;
  const next = segments.map((seg) => {
    if (seg.speaker === src) {
      movedCount += 1;
      return { ...seg, speaker: dst };
    }
    return seg;
  });
  return { segments: movedCount > 0 ? next : segments, movedCount };
}

export const DEFAULT_KHMER_VOICE_PREVIEW_TEXT =
  "សួស្តី! នេះជាសំឡេងខ្មែរសម្រាប់ការបញ្ចូលសំឡេង។";

/**
 * Rename a speaker across all segments while guarding against empty names or
 * collisions with another existing speaker.
 */
export function renameSpeakerInSegments(
  segments: Segment[],
  oldName: string,
  newName: string,
  existingSpeakers: readonly string[],
): {
  ok: boolean;
  reason?: string;
  newName: string;
  segments: Segment[];
  renamedCount: number;
} {
  const src = String(oldName || "").trim();
  const dst = String(newName || "").trim();
  if (!src || !dst) {
    return { ok: false, reason: "Speaker name cannot be empty.", newName: dst, segments, renamedCount: 0 };
  }
  if (src === dst) {
    return { ok: true, newName: dst, segments, renamedCount: 0 };
  }
  if (existingSpeakers.includes(dst)) {
    return {
      ok: false,
      reason: `"${dst}" already exists — use Merge to combine speakers.`,
      newName: dst,
      segments,
      renamedCount: 0,
    };
  }
  let renamedCount = 0;
  const next = segments.map((seg) => {
    if (seg.speaker === src) {
      renamedCount += 1;
      return { ...seg, speaker: dst };
    }
    return seg;
  });
  return {
    ok: true,
    newName: dst,
    segments: renamedCount > 0 ? next : segments,
    renamedCount,
  };
}

/**
 * Pick a short Khmer sample line for previewing a speaker's assigned voice.
 */
export function getSpeakerPreviewSampleText(
  segments: readonly Segment[],
  speaker: string,
): string {
  for (const seg of segments) {
    if (seg.speaker === speaker && seg.km_text && seg.km_text.trim()) {
      const cleaned = seg.km_text.trim();
      return cleaned.length > 120 ? cleaned.slice(0, 120) : cleaned;
    }
  }
  return DEFAULT_KHMER_VOICE_PREVIEW_TEXT;
}

/**
 * Filter segments to a specific speaker (or return all if speakerFilter is null/empty).
 */
export function matchesSpeakerFilter(
  seg: Pick<Segment, "speaker">,
  speakerFilter: string | null | undefined,
): boolean {
  if (!speakerFilter) return true;
  return (seg.speaker || "SPEAKER_00") === speakerFilter;
}

/**
 * Count segments that overlap the next segment or have a tiny/inverted slot.
 */
export function countTimingIssues(segments: readonly Segment[]): number {
  let count = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const next = segments[i + 1];
    if (seg.end - seg.start <= 0.15) {
      count += 1;
    } else if (next && seg.end > next.start + 0.05) {
      count += 1;
    }
  }
  return count;
}

/**
 * Cleanly resolve overlapping segment end/start boundaries and expand tiny
 * (< 0.15s) slots without mutating the input array.
 */
export function autoFixTimingOverlaps(
  segments: readonly Segment[],
  gapSec = 0.02,
  minSlotSec = 0.25,
): { segments: Segment[]; fixedCount: number } {
  if (segments.length === 0) {
    return { segments: [], fixedCount: 0 };
  }
  const round3 = (v: number) => Math.round(Math.max(0, v) * 1000) / 1000;
  const next = segments.map((s) => ({ ...s }));
  let fixedCount = 0;

  for (let i = 0; i < next.length; i += 1) {
    const seg = next[i];
    const origStart = seg.start;
    const origEnd = seg.end;

    if (seg.start < 0) seg.start = 0;
    if (i > 0 && seg.start < next[i - 1].end + gapSec) {
      seg.start = round3(next[i - 1].end + gapSec);
    }

    const upcoming = next[i + 1];
    if (seg.end - seg.start <= 0.15) {
      const targetEnd = seg.start + minSlotSec;
      seg.end = upcoming
        ? round3(Math.max(seg.start + 0.16, Math.min(targetEnd, upcoming.start - gapSec)))
        : round3(targetEnd);
    }

    if (upcoming && seg.end > upcoming.start + 0.05) {
      const clampedEnd = round3(upcoming.start - gapSec);
      if (clampedEnd - seg.start >= 0.2) {
        seg.end = clampedEnd;
      } else {
        seg.end = round3(seg.start + minSlotSec);
      }
    }

    if (seg.start !== origStart || seg.end !== origEnd) {
      fixedCount += 1;
    }
  }

  return { segments: fixedCount > 0 ? next : [...segments], fixedCount };
}

/**
 * Count occurrences of `findText` across Khmer segment text (optionally scoped
 * to a single speaker).
 */
export function countKhmerMatches(
  segments: readonly Segment[],
  findText: string,
  speakerFilter?: string | null,
): { lines: number; occurrences: number } {
  if (!findText) return { lines: 0, occurrences: 0 };
  let lines = 0;
  let occurrences = 0;
  for (const seg of segments) {
    if (!matchesSpeakerFilter(seg, speakerFilter)) continue;
    const text = seg.km_text || "";
    if (!text.includes(findText)) continue;
    lines += 1;
    let pos = 0;
    while (true) {
      const idx = text.indexOf(findText, pos);
      if (idx === -1) break;
      occurrences += 1;
      pos = idx + findText.length;
    }
  }
  return { lines, occurrences };
}

/**
 * Replace all occurrences of `findText` with `replaceText` in `km_text` across
 * matching segments without mutating the input array.
 */
export function findAndReplaceKhmerText(
  segments: readonly Segment[],
  findText: string,
  replaceText: string,
  speakerFilter?: string | null,
): { segments: Segment[]; replacedLines: number; replacedCount: number } {
  if (!findText || findText === replaceText) {
    return { segments: [...segments], replacedLines: 0, replacedCount: 0 };
  }
  let replacedLines = 0;
  let replacedCount = 0;
  const next = segments.map((seg) => {
    if (!matchesSpeakerFilter(seg, speakerFilter)) return seg;
    const text = seg.km_text || "";
    if (!text.includes(findText)) return seg;
    const parts = text.split(findText);
    const hits = parts.length - 1;
    replacedLines += 1;
    replacedCount += hits;
    return { ...seg, km_text: parts.join(replaceText) };
  });
  return {
    segments: replacedCount > 0 ? next : [...segments],
    replacedLines,
    replacedCount,
  };
}

export interface KhmerDubProjectFile {
  format: "khmer-dubbing-project";
  version: 1;
  exportedAt: string;
  videoName: string;
  videoPath?: string;
  segments: Segment[];
  speakerVoices: Record<string, string>;
  ttsBackend?: string;
  ttsVoice?: string;
  bgVolume?: number;
  dubVolume?: number;
  duck?: boolean;
  removeVocals?: boolean;
  normalizeDub?: boolean;
  burnSubtitles?: boolean;
  dualSubtitles?: boolean;
  subtitleFontSize?: number;
  subtitleMarginV?: number;
  subtitleBox?: boolean;
  subtitlePosition?: "bottom" | "top";
  diarize?: boolean;
  numSpeakers?: string;
}

export function buildProjectFilePayload(
  data: Omit<KhmerDubProjectFile, "format" | "version" | "exportedAt">,
): KhmerDubProjectFile {
  return {
    format: "khmer-dubbing-project",
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

export function parseProjectFilePayload(raw: unknown): KhmerDubProjectFile {
  if (!raw || typeof raw !== "object") {
    throw new Error("Project file must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.segments)) {
    throw new Error("Project file is missing a valid segments array.");
  }
  const segments: Segment[] = obj.segments.map((item, idx) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const start = Number(row.start);
    const end = Number(row.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      throw new Error(`Segment #${idx + 1} has invalid start/end timestamps.`);
    }
    return {
      start,
      end,
      speaker: String(row.speaker || "SPEAKER_00"),
      source_text: String(row.source_text ?? row.text ?? ""),
      km_text: String(row.km_text ?? ""),
      ...(typeof row.rate === "number" ? { rate: row.rate } : {}),
      ...(typeof row.pitch === "number" ? { pitch: row.pitch } : {}),
    };
  });
  const speakerVoices: Record<string, string> = {};
  if (obj.speakerVoices && typeof obj.speakerVoices === "object") {
    for (const [k, v] of Object.entries(obj.speakerVoices as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) {
        speakerVoices[k] = v.trim();
      }
    }
  }
  return {
    format: "khmer-dubbing-project",
    version: 1,
    exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
    videoName: typeof obj.videoName === "string" ? obj.videoName : "",
    ...(typeof obj.videoPath === "string" ? { videoPath: obj.videoPath } : {}),
    segments,
    speakerVoices,
    ...(obj.ttsBackend === "edge" || obj.ttsBackend === "gtts" || obj.ttsBackend === "mms"
      ? { ttsBackend: obj.ttsBackend }
      : {}),
    ...(typeof obj.ttsVoice === "string" ? { ttsVoice: obj.ttsVoice } : {}),
    ...(typeof obj.bgVolume === "number" ? { bgVolume: obj.bgVolume } : {}),
    ...(typeof obj.dubVolume === "number" ? { dubVolume: obj.dubVolume } : {}),
    ...(typeof obj.duck === "boolean" ? { duck: obj.duck } : {}),
    ...(typeof obj.removeVocals === "boolean" ? { removeVocals: obj.removeVocals } : {}),
    ...(typeof obj.normalizeDub === "boolean" ? { normalizeDub: obj.normalizeDub } : {}),
    ...(typeof obj.burnSubtitles === "boolean" ? { burnSubtitles: obj.burnSubtitles } : {}),
    ...(typeof obj.dualSubtitles === "boolean" ? { dualSubtitles: obj.dualSubtitles } : {}),
    ...(typeof obj.subtitleFontSize === "number" ? { subtitleFontSize: obj.subtitleFontSize } : {}),
    ...(typeof obj.subtitleMarginV === "number" ? { subtitleMarginV: obj.subtitleMarginV } : {}),
    ...(typeof obj.subtitleBox === "boolean" ? { subtitleBox: obj.subtitleBox } : {}),
    ...(obj.subtitlePosition === "top" || obj.subtitlePosition === "bottom"
      ? { subtitlePosition: obj.subtitlePosition }
      : {}),
    ...(typeof obj.diarize === "boolean" ? { diarize: obj.diarize } : {}),
    ...(typeof obj.numSpeakers === "string"
      ? { numSpeakers: obj.numSpeakers }
      : typeof obj.numSpeakers === "number"
        ? { numSpeakers: String(obj.numSpeakers) }
        : {}),
  };
}

export const SOURCE_LANGUAGES = [
  { id: "auto", label: "Auto-detect" },
  { id: "en", label: "English (en)" },
  { id: "zh", label: "Chinese (zh)" },
  { id: "km", label: "Khmer (km)" },
  { id: "th", label: "Thai (th)" },
  { id: "ja", label: "Japanese (ja)" },
  { id: "ko", label: "Korean (ko)" },
  { id: "vi", label: "Vietnamese (vi)" },
  { id: "id", label: "Indonesian (id)" },
  { id: "ms", label: "Malay (ms)" },
  { id: "hi", label: "Hindi (hi)" },
  { id: "fr", label: "French (fr)" },
  { id: "de", label: "German (de)" },
  { id: "es", label: "Spanish (es)" },
  { id: "ru", label: "Russian (ru)" },
  { id: "ar", label: "Arabic (ar)" },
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

/**
 * Return 0-based indices of lines whose Khmer text is too long / fast for its
 * time slot (flagged "Fast TTS" or "Text may run fast").
 */
export function getFastLineIndices(
  segments: readonly Segment[],
  previewMeta: Record<number, PreviewMeta> = {},
): number[] {
  const indices: number[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg.km_text.trim()) continue;
    const preview = previewMeta[i];
    const slot = Math.max(seg.end - seg.start, 0.5);
    const charsPerSec = seg.km_text.trim().length / slot;
    if ((preview && preview.tempo > 1.25) || charsPerSec > 26) {
      indices.push(i);
    }
  }
  return indices;
}

/**
 * Format an elapsed duration in seconds as `M:SS` (e.g. `0:07`, `2:15`).
 */
export function formatElapsedSec(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Parse a raw Python pipeline log line into a friendly real-time sub-status
 * label and optional within-stage completion fraction (0..1).
 */
export function parseRealtimePipelineLog(logLine: string): {
  detail: string | null;
  subFraction: number | null;
} {
  const line = String(logLine || "").trim();
  if (!line) return { detail: null, subFraction: null };

  // Ignore top-level stage banners like "[1/4] ..." when extracting counters.
  const withoutStageTag = line.replace(/^\[[1-4]\/[1-4]\]\s*/, "");
  let subFraction: number | null = null;
  let counterText = "";
  const ratioMatch = withoutStageTag.match(/\b(\d+)\s*\/\s*(\d+)\b/);
  if (ratioMatch) {
    const done = Number(ratioMatch[1]);
    const total = Number(ratioMatch[2]);
    if (total > 0 && done >= 0 && done <= total) {
      subFraction = done / total;
      counterText = `${done}/${total}`;
    }
  }

  const low = withoutStageTag.toLowerCase();
  if (low.includes("isolating clean vocals") || low.includes("audio_separator")) {
    return { detail: "Isolating vocals…", subFraction: subFraction ?? 0.25 };
  }
  if (low.includes("speaker diarization") || low.includes("gender-aware refinement")) {
    return { detail: "Detecting speakers & gender…", subFraction: subFraction ?? 0.8 };
  }
  if (low.includes("loading whisper") || low.includes("starting") && low.includes("transcription")) {
    return { detail: "Transcribing speech…", subFraction: subFraction ?? 0.45 };
  }
  if (low.includes("translat") || low.includes("re-translat") || low.includes("batch")) {
    return {
      detail: counterText ? `Translating ${counterText}…` : "Translating to Khmer…",
      subFraction,
    };
  }
  if (low.includes("synthesiz") || low.includes("edge") || low.includes("tts")) {
    return {
      detail: counterText ? `Voicing ${counterText}…` : "Generating Khmer voice…",
      subFraction,
    };
  }
  if (low.includes("merg") || low.includes("mux") || low.includes("burning")) {
    return { detail: "Muxing video & audio…", subFraction: subFraction ?? 0.65 };
  }
  if (counterText) {
    return { detail: `Progress ${counterText}`, subFraction };
  }
  return { detail: null, subFraction: null };
}

/**
 * Compute a smooth overall progress percentage (5..98) from the active stage
 * and optional within-stage fraction.
 */
export function computePipelineProgressPct(
  currentStep: number,
  totalSteps: number,
  subFraction: number | null = null,
): number {
  const safeTotal = Math.max(1, totalSteps);
  if (currentStep <= 0) return 10;
  const completedSteps = Math.max(0, Math.min(safeTotal - 1, currentStep - 1));
  const within =
    subFraction !== null && Number.isFinite(subFraction)
      ? Math.max(0.08, Math.min(0.95, subFraction))
      : 0.35;
  const pct = Math.round(((completedSteps + within) / safeTotal) * 100);
  return Math.max(8, Math.min(97, pct));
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
  asrBackend: AsrBackend;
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
  subtitleStyle?: SubtitleStyle;
  showSubtitleOverlay: boolean;
  dockCollapsed: boolean;
}

export const STUDIO_DEFAULTS_STORAGE_KEY = "khmer-dub-studio-defaults";

export const DEFAULT_STUDIO_TOOL_SETTINGS: StudioToolDefaults = {
  asrBackend: "local",
  asrModel: "base",
  sourceLang: "zh",
  diarize: false,
  numSpeakers: "",
  translateBackend: "nllb",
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
  subtitleStyle: "classic",
  showSubtitleOverlay: true,
  dockCollapsed: false,
};

export function loadStudioToolDefaults(): StudioToolDefaults {
  try {
    const raw = localStorage.getItem(STUDIO_DEFAULTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_TOOL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<StudioToolDefaults>;
    const asrBackend: AsrBackend =
      parsed.asrBackend === "groq" ||
      parsed.asrBackend === "openai" ||
      parsed.asrBackend === "gemini" ||
      parsed.asrBackend === "local"
        ? parsed.asrBackend
        : DEFAULT_STUDIO_TOOL_SETTINGS.asrBackend;
    return {
      asrBackend,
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
      subtitleStyle:
        parsed.subtitleStyle === "capcut" || parsed.subtitleStyle === "karaoke"
          ? parsed.subtitleStyle
          : "classic",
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

export interface VoiceCastProfile {
  id: string;
  name: string;
  defaultVoice: string;
  speakerVoices: Record<string, string>;
  updatedAt: number;
}

export const VOICE_PROFILES_STORAGE_KEY = "khmer-dub-voice-profiles";

export const BUILTIN_VOICE_CASTS: VoiceCastProfile[] = [
  {
    id: "builtin-cdrama",
    name: "C-Drama / Movie (4 Speakers)",
    defaultVoice: "km-KH-PisethNeural",
    speakerVoices: {
      SPEAKER_00: "km-KH-PisethNeural",
      SPEAKER_01: "km-KH-SreymomNeural:soft",
      SPEAKER_02: "km-KH-PisethNeural:narrator",
      SPEAKER_03: "km-KH-SreymomNeural:bright",
    },
    updatedAt: 0,
  },
  {
    id: "builtin-anime",
    name: "Anime / Action (4 Speakers)",
    defaultVoice: "km-KH-PisethNeural:energetic",
    speakerVoices: {
      SPEAKER_00: "km-KH-PisethNeural:energetic",
      SPEAKER_01: "km-KH-SreymomNeural:bright",
      SPEAKER_02: "km-KH-PisethNeural",
      SPEAKER_03: "km-KH-SreymomNeural",
    },
    updatedAt: 0,
  },
  {
    id: "builtin-documentary",
    name: "Documentary / Narrator",
    defaultVoice: "km-KH-PisethNeural:narrator",
    speakerVoices: {
      SPEAKER_00: "km-KH-PisethNeural:narrator",
      SPEAKER_01: "km-KH-SreymomNeural:soft",
    },
    updatedAt: 0,
  },
  {
    id: "builtin-podcast",
    name: "News / Podcast (2 Hosts)",
    defaultVoice: "km-KH-SreymomNeural",
    speakerVoices: {
      SPEAKER_00: "km-KH-SreymomNeural",
      SPEAKER_01: "km-KH-PisethNeural",
    },
    updatedAt: 0,
  },
];

export function loadVoiceProfiles(): VoiceCastProfile[] {
  try {
    const raw = localStorage.getItem(VOICE_PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is VoiceCastProfile =>
          Boolean(item) &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.defaultVoice === "string" &&
          typeof item.speakerVoices === "object" &&
          item.speakerVoices !== null,
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveVoiceProfiles(profiles: VoiceCastProfile[]): void {
  try {
    localStorage.setItem(VOICE_PROFILES_STORAGE_KEY, JSON.stringify(profiles.slice(0, 30)));
  } catch {
    // ignore storage errors
  }
}

export const SKIPPED_UPDATE_STORAGE_KEY = "khmer-dub-skipped-update";

export function formatUpdateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export interface CutRange {
  start: number;
  end: number;
}

export interface BlurRegion {
  enabled: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  mode: "blur" | "solid";
  strength: number;
}

export const DEFAULT_BLUR_REGION: BlurRegion = {
  enabled: false,
  x: 0.0,
  y: 0.8,
  w: 1.0,
  h: 0.16,
  mode: "blur",
  strength: 16,
};

export const BLUR_REGION_PRESETS = [
  { key: "bottom-sub", label: "Bottom Sub", x: 0.0, y: 0.8, w: 1.0, h: 0.16 },
  { key: "top-left", label: "Top Logo", x: 0.02, y: 0.02, w: 0.24, h: 0.1 },
  { key: "top-right", label: "Top Right", x: 0.74, y: 0.02, w: 0.24, h: 0.1 },
] as const;

export interface CutVideoResult {
  outputVideo: string;
  outputJson?: string | null;
  segments?: Segment[] | null;
  keptDuration: number;
  removedDuration: number;
}

export function mergeCutRanges(ranges: CutRange[], duration: number): CutRange[] {
  const maxDur = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const cleaned = ranges
    .map((r) => ({
      start: Math.max(0, Math.min(maxDur, Number(r.start) || 0)),
      end: Math.max(0, Math.min(maxDur, Number(r.end) || 0)),
    }))
    .filter((r) => r.end - r.start >= 0.05)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (cleaned.length === 0) return [];
  const merged: CutRange[] = [{ ...cleaned[0] }];
  for (let i = 1; i < cleaned.length; i += 1) {
    const cur = cleaned[i];
    const prev = merged[merged.length - 1];
    if (cur.start <= prev.end + 0.02) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged.map((r) => ({
    start: Number(r.start.toFixed(2)),
    end: Number(r.end.toFixed(2)),
  }));
}

export function shouldPromptUpdateModal(
  info: UpdateInfo | null,
  skippedVersion: string,
): boolean {
  if (!info || !info.updateAvailable) return false;
  const latest = (info.latestVersion || "").trim().replace(/^v/i, "");
  const skipped = (skippedVersion || "").trim().replace(/^v/i, "");
  if (!latest) return false;
  return latest !== skipped;
}
