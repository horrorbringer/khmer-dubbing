import {
  ApiOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  CloudDownloadOutlined,
  FolderOpenOutlined,
  MoonOutlined,
  ReloadOutlined,
  SaveOutlined,
  SettingOutlined,
  SlidersOutlined,
  SunOutlined,
  SyncOutlined,
  ToolOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Descriptions,
  Input,
  InputNumber,
  Modal,
  Progress,
  Segmented,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type {
  AsrBackend,
  AsrCloudConfigs,
  CloudAsrBackend,
  EnvStatus,
  LlmConfig,
  UpdateInfo,
} from "../types";
import {
  ASR_BACKEND_OPTIONS,
  ASR_CLOUD_DEFAULTS,
  ASR_LOCAL_MODELS,
  EDGE_VOICES,
  LLM_PROVIDER_DEFAULTS,
  LLM_TONE_OPTIONS,
  SOURCE_LANGUAGES,
  createDefaultAsrCloudConfigs,
  formatUpdateBytes,
} from "../types";
import { StudioLogo } from "./Icons";

export type SettingsTabKey = "general" | "paths" | "asr" | "llm" | "runtime";

interface SettingsModalProps {
  open: boolean;
  activeTab: SettingsTabKey;
  onTabChange: (tab: SettingsTabKey) => void;
  onClose: () => void;
  running: boolean;

  // Appearance & Workspace
  theme: "dark" | "light";
  onThemeChange: (theme: "dark" | "light") => void;
  showSubtitleOverlay: boolean;
  onShowSubtitleOverlayChange: (val: boolean) => void;
  dockCollapsed: boolean;
  onDockCollapsedChange: (val: boolean) => void;

  // Pipeline & Export Defaults
  asrBackend?: AsrBackend;
  onAsrBackendChange?: (val: AsrBackend) => void;
  asrModel: string;
  onAsrModelChange: (val: string) => void;
  asrCloudConfigs?: AsrCloudConfigs;
  onAsrCloudConfigsChange?: (updater: (prev: AsrCloudConfigs) => AsrCloudConfigs) => void;
  sourceLang: string;
  onSourceLangChange: (val: string) => void;
  diarize: boolean;
  onDiarizeChange: (val: boolean) => void;
  numSpeakers: string;
  onNumSpeakersChange: (val: string) => void;
  translateBackend: string;
  onTranslateBackendChange: (val: string) => void;
  ttsBackend: string;
  onTtsBackendChange: (val: string) => void;
  ttsVoice: string;
  onTtsVoiceChange: (val: string) => void;
  fitGaps: boolean;
  onFitGapsChange: (val: boolean) => void;
  normalizeDub: boolean;
  onNormalizeDubChange: (val: boolean) => void;
  duck: boolean;
  onDuckChange: (val: boolean) => void;
  removeVocals: boolean;
  onRemoveVocalsChange: (val: boolean) => void;
  subtitleFormat: string;
  onSubtitleFormatChange: (val: string) => void;
  dualSubtitles: boolean;
  onDualSubtitlesChange: (val: boolean) => void;
  burnSubtitles: boolean;
  onBurnSubtitlesChange: (val: boolean) => void;
  subtitleBox: boolean;
  onSubtitleBoxChange: (val: boolean) => void;
  subtitlePosition: "bottom" | "top";
  onSubtitlePositionChange: (val: "bottom" | "top") => void;
  bgVolume?: number;
  onBgVolumeChange?: (val: number) => void;
  dubVolume?: number;
  onDubVolumeChange?: (val: number) => void;
  subtitleFontSize?: number;
  onSubtitleFontSizeChange?: (val: number) => void;
  subtitleMarginV?: number;
  onSubtitleMarginVChange?: (val: number) => void;
  onSaveStudioDefaults?: () => void;
  onResetStudioDefaults: () => void;

  // Project & Paths
  videoPath: string;
  onVideoPathChange: (val: string) => void;
  outputPath: string;
  onOutputPathChange: (val: string) => void;
  translatedJsonPath: string;
  finishedVideo: string;
  onPickVideo: () => void;
  onPickOutput: () => void;
  onLoadJson: () => void;
  onRevealPath: (path: string) => void;
  recentCount: number;
  glossaryCount: number;
  onClearRecentSessions: () => void;
  onClearSession: () => void;

  // AI LLM
  llmConfig: LlmConfig;
  onLlmConfigChange: (updater: (prev: LlmConfig) => LlmConfig) => void;

  // Runtime & Updates
  appVersion?: string;
  envStatus: EnvStatus | null;
  setupChecking: boolean;
  onRecheckEnv: () => void;
  onOpenSetupWizard: () => void;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateProgressPct?: number | null;
  updateDownloadedBytes?: number;
  updateTotalBytes?: number;
  onCheckForUpdates: () => void;
  onInstallUpdate: () => void;
}

const RUNTIME_MODE_LABELS: Record<EnvStatus["runtimeMode"], string> = {
  bundled: "Bundled Standalone",
  venv: "Local .venv",
  appdata: "AppData Managed",
  system: "System Python",
};

export function SettingsModal({
  open,
  activeTab,
  onTabChange,
  onClose,
  running,
  theme,
  onThemeChange,
  showSubtitleOverlay,
  onShowSubtitleOverlayChange,
  dockCollapsed,
  onDockCollapsedChange,
  asrBackend = "local",
  onAsrBackendChange,
  asrModel,
  onAsrModelChange,
  asrCloudConfigs,
  onAsrCloudConfigsChange,
  sourceLang,
  onSourceLangChange,
  diarize,
  onDiarizeChange,
  numSpeakers,
  onNumSpeakersChange,
  translateBackend,
  onTranslateBackendChange,
  ttsBackend,
  onTtsBackendChange,
  ttsVoice,
  onTtsVoiceChange,
  fitGaps,
  onFitGapsChange,
  normalizeDub,
  onNormalizeDubChange,
  duck,
  onDuckChange,
  removeVocals,
  onRemoveVocalsChange,
  subtitleFormat,
  onSubtitleFormatChange,
  dualSubtitles,
  onDualSubtitlesChange,
  burnSubtitles,
  onBurnSubtitlesChange,
  subtitleBox,
  onSubtitleBoxChange,
  subtitlePosition,
  onSubtitlePositionChange,
  bgVolume = 0,
  onBgVolumeChange,
  dubVolume = 1.0,
  onDubVolumeChange,
  subtitleFontSize = 20,
  onSubtitleFontSizeChange,
  subtitleMarginV = 28,
  onSubtitleMarginVChange,
  onSaveStudioDefaults,
  onResetStudioDefaults,
  videoPath,
  onVideoPathChange,
  outputPath,
  onOutputPathChange,
  translatedJsonPath,
  finishedVideo,
  onPickVideo,
  onPickOutput,
  onLoadJson,
  onRevealPath,
  recentCount,
  glossaryCount,
  onClearRecentSessions,
  onClearSession,
  llmConfig,
  onLlmConfigChange,
  envStatus,
  appVersion = "0.1.10",
  setupChecking,
  onRecheckEnv,
  onOpenSetupWizard,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  updateProgressPct = null,
  updateDownloadedBytes = 0,
  updateTotalBytes = 0,
  onCheckForUpdates,
  onInstallUpdate,
}: SettingsModalProps) {
  const resolvedAsrConfigs = asrCloudConfigs ?? createDefaultAsrCloudConfigs();
  const activeCloudAsr: CloudAsrBackend =
    asrBackend === "local" ? "groq" : asrBackend;
  const activeCloudAsrInfo = ASR_CLOUD_DEFAULTS[activeCloudAsr];
  const activeCloudAsrCfg = resolvedAsrConfigs[activeCloudAsr];
  const geminiLlmReuseKey =
    activeCloudAsr === "gemini" &&
    llmConfig.provider === "gemini" &&
    Boolean(llmConfig.apiKey.trim()) &&
    !activeCloudAsrCfg.apiKey.trim();
  const asrKeyConfigured =
    Boolean(activeCloudAsrCfg.apiKey.trim()) || geminiLlmReuseKey;

  const providerInfo = LLM_PROVIDER_DEFAULTS[llmConfig.provider];
  const llmKeyConfigured = Boolean(llmConfig.apiKey.trim());
  const missingDeps =
    envStatus &&
    (!envStatus.pythonOk || !envStatus.ffmpegOk || !envStatus.pipelineOk);

  const tabItems = [
    {
      key: "general",
      label: (
        <Space size={6}>
          <SlidersOutlined />
          <span>Studio &amp; Defaults</span>
        </Space>
      ),
      children: (
        <div className="settings-tab-body">
          <div className="settings-section-card">
            <div className="settings-section-header">
              <Typography.Text strong style={{ fontSize: 13 }}>
                Appearance &amp; Workspace
              </Typography.Text>
              <Segmented
                size="small"
                value={theme}
                onChange={(val) => onThemeChange(val as "dark" | "light")}
                options={[
                  { value: "light", label: "Light", icon: <SunOutlined /> },
                  { value: "dark", label: "Dark", icon: <MoonOutlined /> },
                ]}
              />
            </div>

            <div className="settings-toggle-list">
              <div className="settings-toggle-row">
                <div>
                  <Typography.Text style={{ fontSize: 12.5, display: "block" }}>
                    Live Subtitle Overlay
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    Preview Khmer &amp; dual subtitles directly over the video monitor
                  </Typography.Text>
                </div>
                <Switch
                  size="small"
                  checked={showSubtitleOverlay}
                  onChange={onShowSubtitleOverlayChange}
                />
              </div>

              <div className="settings-toggle-row">
                <div>
                  <Typography.Text style={{ fontSize: 12.5, display: "block" }}>
                    Compact Script Mode (Collapse Timeline)
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    Hide the bottom waveform &amp; mix dock for more script editing rows
                  </Typography.Text>
                </div>
                <Switch
                  size="small"
                  checked={dockCollapsed}
                  onChange={onDockCollapsedChange}
                />
              </div>
            </div>
          </div>

          <div className="settings-section-card">
            <div className="settings-section-header">
              <Typography.Text strong style={{ fontSize: 13 }}>
                Pipeline Engines
              </Typography.Text>
              <Space size={4}>
                {onSaveStudioDefaults && (
                  <Button
                    size="small"
                    type="text"
                    icon={<SaveOutlined />}
                    disabled={running}
                    onClick={onSaveStudioDefaults}
                  >
                    Save as Default
                  </Button>
                )}
                <Button
                  size="small"
                  type="text"
                  icon={<ReloadOutlined />}
                  disabled={running}
                  onClick={onResetStudioDefaults}
                >
                  Reset Defaults
                </Button>
              </Space>
            </div>

            <div className="settings-grid-2">
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  STT Backend
                </Typography.Text>
                <Select
                  size="small"
                  value={asrBackend}
                  onChange={(val) => onAsrBackendChange?.(val as AsrBackend)}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={ASR_BACKEND_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>

              {asrBackend === "local" ? (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Whisper STT Model
                  </Typography.Text>
                  <Select
                    size="small"
                    value={asrModel}
                    onChange={onAsrModelChange}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={ASR_LOCAL_MODELS.map((model) => ({
                      value: model.value,
                      label: model.label,
                      title: model.hint,
                    }))}
                  />
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 11 }}
                  >
                    {ASR_LOCAL_MODELS.find((model) => model.value === asrModel)
                      ?.hint ??
                      "The model downloads once on first run, then runs offline."}
                  </Typography.Text>
                </div>
              ) : (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Cloud ASR Model
                  </Typography.Text>
                  <Space.Compact style={{ width: "100%" }}>
                    <Input
                      size="small"
                      value={activeCloudAsrCfg.model}
                      disabled={running}
                      onChange={(e) =>
                        onAsrCloudConfigsChange?.((prev) => ({
                          ...prev,
                          [activeCloudAsr]: {
                            ...prev[activeCloudAsr],
                            model: e.target.value,
                          },
                        }))
                      }
                      placeholder={activeCloudAsrInfo.model}
                    />
                    <Button
                      size="small"
                      onClick={() => onTabChange("asr")}
                      disabled={running}
                    >
                      API Key
                    </Button>
                  </Space.Compact>
                </div>
              )}

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Source Language
                </Typography.Text>
                <Select
                  size="small"
                  value={sourceLang}
                  onChange={onSourceLangChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={SOURCE_LANGUAGES.map((l) => ({
                    value: l.id,
                    label: l.label,
                  }))}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Translation Engine
                </Typography.Text>
                <Select
                  size="small"
                  value={translateBackend}
                  onChange={onTranslateBackendChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={[
                    { value: "google", label: "Google Translate (Online)" },
                    { value: "llm", label: "LLM Context (AI)" },
                    { value: "mymemory", label: "MyMemory (Online)" },
                    { value: "nllb", label: "NLLB-200 (Offline)" },
                  ]}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Khmer TTS Engine
                </Typography.Text>
                <Select
                  size="small"
                  value={ttsBackend}
                  onChange={onTtsBackendChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={[
                    { value: "edge", label: "Edge Neural TTS" },
                    { value: "gtts", label: "gTTS (Online)" },
                    { value: "mms", label: "MMS-TTS (Offline)" },
                  ]}
                />
              </div>

              {ttsBackend === "edge" && (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Default Khmer Voice
                  </Typography.Text>
                  <Select
                    size="small"
                    value={ttsVoice}
                    onChange={onTtsVoiceChange}
                    disabled={running}
                    style={{ width: "100%" }}
                    popupMatchSelectWidth={false}
                    options={EDGE_VOICES.map((v) => ({
                      value: v.id,
                      label: v.label,
                    }))}
                  />
                </div>
              )}

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Speaker Detection (Diarize)
                </Typography.Text>
                <Space size={8} style={{ width: "100%" }}>
                  <Switch
                    size="small"
                    checked={diarize}
                    disabled={running}
                    onChange={onDiarizeChange}
                  />
                  <InputNumber
                    size="small"
                    min={1}
                    max={10}
                    placeholder="Auto"
                    disabled={running || !diarize}
                    value={numSpeakers ? Number(numSpeakers) : null}
                    onChange={(val) =>
                      onNumSpeakersChange(val === null ? "" : String(val))
                    }
                    style={{ width: 92 }}
                  />
                </Space>
              </div>
            </div>
          </div>

          <div className="settings-section-card">
            <Typography.Text
              strong
              style={{ fontSize: 13, display: "block", marginBottom: 8 }}
            >
              Audio Mix &amp; Subtitle Defaults
            </Typography.Text>

            <div className="settings-grid-2">
              <div className="settings-toggle-chip">
                <Typography.Text style={{ fontSize: 12 }}>
                  Time-Fit Fast Lines
                </Typography.Text>
                <Switch
                  size="small"
                  checked={fitGaps}
                  disabled={running}
                  onChange={onFitGapsChange}
                />
              </div>
              <div className="settings-toggle-chip">
                <Typography.Text style={{ fontSize: 12 }}>
                  Normalize Dub Loudness
                </Typography.Text>
                <Switch
                  size="small"
                  checked={normalizeDub}
                  disabled={running}
                  onChange={onNormalizeDubChange}
                />
              </div>
              <div className="settings-toggle-chip">
                <Typography.Text style={{ fontSize: 12 }}>
                  Duck Background Audio
                </Typography.Text>
                <Switch
                  size="small"
                  checked={duck}
                  disabled={running}
                  onChange={onDuckChange}
                />
              </div>
              <div className="settings-toggle-chip">
                <Typography.Text style={{ fontSize: 12 }}>
                  Remove Original Vocals
                </Typography.Text>
                <Switch
                  size="small"
                  checked={removeVocals}
                  disabled={running}
                  onChange={onRemoveVocalsChange}
                />
              </div>
            </div>

            <div className="settings-grid-2" style={{ marginTop: 10 }}>
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Subtitle Output
                </Typography.Text>
                <Select
                  size="small"
                  value={subtitleFormat}
                  onChange={onSubtitleFormatChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={[
                    { value: "none", label: "Off (No Subtitle File)" },
                    { value: "srt", label: "Export .SRT" },
                    { value: "vtt", label: "Export .VTT" },
                    { value: "ass", label: "Export .ASS" },
                  ]}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Subtitle Placement
                </Typography.Text>
                <Segmented
                  size="small"
                  block
                  value={subtitlePosition}
                  disabled={running}
                  onChange={(val) =>
                    onSubtitlePositionChange(val as "bottom" | "top")
                  }
                  options={[
                    { value: "bottom", label: "Bottom" },
                    { value: "top", label: "Top" },
                  ]}
                />
              </div>

              {onBgVolumeChange && (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Original Audio Mix
                  </Typography.Text>
                  <Select
                    size="small"
                    value={Math.round(bgVolume * 100)}
                    onChange={(val) => onBgVolumeChange(Number(val) / 100)}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={[
                      { value: 0, label: "0% (Mute Original)" },
                      { value: 10, label: "10% (Subtle)" },
                      { value: 15, label: "15% (Balanced)" },
                      { value: 25, label: "25% (Music Bed)" },
                      { value: 35, label: "35% (Loud BG)" },
                      { value: 50, label: "50% (Half Volume)" },
                    ]}
                  />
                </div>
              )}

              {onDubVolumeChange && (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Dub Voice Gain
                  </Typography.Text>
                  <Select
                    size="small"
                    value={Number(dubVolume.toFixed(1))}
                    onChange={(val) => onDubVolumeChange(Number(val))}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={[
                      { value: 0.8, label: "0.8x (Softer)" },
                      { value: 1.0, label: "1.0x (Standard)" },
                      { value: 1.2, label: "1.2x (Clear)" },
                      { value: 1.4, label: "1.4x (Boosted)" },
                      { value: 1.6, label: "1.6x (Strong)" },
                    ]}
                  />
                </div>
              )}

              {onSubtitleFontSizeChange && (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Burn Subtitle Font Size
                  </Typography.Text>
                  <Select
                    size="small"
                    value={subtitleFontSize}
                    onChange={onSubtitleFontSizeChange}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={[
                      { value: 16, label: "16 px (Compact)" },
                      { value: 20, label: "20 px (Default)" },
                      { value: 24, label: "24 px (Medium)" },
                      { value: 28, label: "28 px (Large)" },
                      { value: 34, label: "34 px (Extra Large)" },
                    ]}
                  />
                </div>
              )}

              {onSubtitleMarginVChange && (
                <div className="settings-field">
                  <Typography.Text className="settings-field-label">
                    Burn Subtitle Margin
                  </Typography.Text>
                  <Select
                    size="small"
                    value={subtitleMarginV}
                    onChange={onSubtitleMarginVChange}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={[
                      { value: 16, label: "Low (16 px)" },
                      { value: 28, label: "Standard (28 px)" },
                      { value: 52, label: "Mid (52 px)" },
                      { value: 84, label: "High (84 px)" },
                    ]}
                  />
                </div>
              )}
            </div>

            <Space wrap size={14} style={{ marginTop: 10 }}>
              <Space size={6}>
                <Switch
                  size="small"
                  checked={dualSubtitles}
                  disabled={running}
                  onChange={onDualSubtitlesChange}
                />
                <Typography.Text style={{ fontSize: 12 }}>
                  Dual Subtitles
                </Typography.Text>
              </Space>
              <Space size={6}>
                <Switch
                  size="small"
                  checked={burnSubtitles}
                  disabled={running}
                  onChange={onBurnSubtitlesChange}
                />
                <Typography.Text style={{ fontSize: 12 }}>
                  Burn-in Subtitles
                </Typography.Text>
              </Space>
              <Space size={6}>
                <Switch
                  size="small"
                  checked={subtitleBox}
                  disabled={running}
                  onChange={onSubtitleBoxChange}
                />
                <Typography.Text style={{ fontSize: 12 }}>
                  Subtitle Box Backdrop
                </Typography.Text>
              </Space>
            </Space>
          </div>
        </div>
      ),
    },
    {
      key: "paths",
      label: (
        <Space size={6}>
          <FolderOpenOutlined />
          <span>Project &amp; Paths</span>
        </Space>
      ),
      children: (
        <div className="settings-tab-body">
          <div className="settings-section-card">
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Input Video
                </Typography.Text>
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    value={videoPath}
                    onChange={(e) => onVideoPathChange(e.target.value)}
                    placeholder="Select source video (.mp4, .mov, .mkv)..."
                    disabled={running}
                  />
                  <Button onClick={onPickVideo} disabled={running}>
                    Browse
                  </Button>
                  <Button
                    disabled={!videoPath.trim()}
                    onClick={() => onRevealPath(videoPath)}
                  >
                    Reveal
                  </Button>
                </Space.Compact>
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Output MP4 Path
                </Typography.Text>
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    value={outputPath}
                    onChange={(e) => onOutputPathChange(e.target.value)}
                    placeholder="Default: <video>_dubbed_km.mp4"
                    disabled={running}
                  />
                  <Button onClick={onPickOutput} disabled={running}>
                    Save As
                  </Button>
                  <Button
                    disabled={running || !outputPath.trim()}
                    onClick={() => onOutputPathChange("")}
                    title="Reset to automatic output filename"
                  >
                    Auto
                  </Button>
                  {(finishedVideo || outputPath.trim()) && (
                    <Button
                      onClick={() =>
                        onRevealPath(finishedVideo || outputPath.trim())
                      }
                    >
                      Reveal
                    </Button>
                  )}
                </Space.Compact>
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Active Translated JSON
                </Typography.Text>
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    readOnly
                    value={translatedJsonPath}
                    placeholder="Generated after M1–M2 or loaded via Load JSON"
                  />
                  <Button onClick={onLoadJson} disabled={running}>
                    Load JSON
                  </Button>
                  <Button
                    disabled={!translatedJsonPath.trim()}
                    onClick={() => onRevealPath(translatedJsonPath)}
                  >
                    Reveal
                  </Button>
                </Space.Compact>
              </div>
            </Space>
          </div>

          <div className="settings-section-card">
            <div className="settings-section-header">
              <div>
                <Typography.Text strong style={{ fontSize: 13, display: "block" }}>
                  Local Workspace Storage
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                  Recent projects: {recentCount} · Glossary terms: {glossaryCount}
                </Typography.Text>
              </div>
              <Space size={8}>
                <Button
                  size="small"
                  icon={<ClearOutlined />}
                  disabled={running || recentCount === 0}
                  onClick={onClearRecentSessions}
                >
                  Clear Recent
                </Button>
                <Button
                  size="small"
                  danger
                  disabled={running || (!videoPath && !translatedJsonPath)}
                  onClick={onClearSession}
                >
                  New Workspace
                </Button>
              </Space>
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "asr",
      label: (
        <Space size={6}>
          <ApiOutlined />
          <span>Cloud ASR</span>
        </Space>
      ),
      children: (
        <div className="settings-tab-body">
          {asrBackend === "local" && (
            <Alert
              type="info"
              showIcon
              title="Active STT engine is currently Local Whisper (Offline)."
              description="Configure Groq, OpenAI, or Gemini Speech-to-Text below, or switch the active STT backend now."
              action={
                <Button
                  size="small"
                  type="primary"
                  disabled={running}
                  onClick={() => onAsrBackendChange?.("groq")}
                >
                  Use Groq ASR
                </Button>
              }
            />
          )}

          <div className="settings-section-card">
            <div className="settings-section-header">
              <Space size={8}>
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Cloud Speech-to-Text Provider
                </Typography.Text>
                <Tag
                  color={
                    asrKeyConfigured
                      ? "success"
                      : activeCloudAsr === "openai" &&
                          !activeCloudAsrCfg.baseUrl.trim().startsWith("https://api.openai.com")
                        ? "cyan"
                        : "warning"
                  }
                  style={{ marginInlineEnd: 0 }}
                >
                  {geminiLlmReuseKey
                    ? "Using Gemini Key"
                    : asrKeyConfigured
                      ? "Key Configured"
                      : activeCloudAsr === "openai" &&
                          !activeCloudAsrCfg.baseUrl.trim().startsWith("https://api.openai.com")
                        ? "Custom Endpoint"
                        : "Key Required"}
                </Tag>
              </Space>
              <Button
                size="small"
                type="text"
                icon={<ReloadOutlined />}
                disabled={running}
                onClick={() =>
                  onAsrCloudConfigsChange?.((prev) => ({
                    ...prev,
                    [activeCloudAsr]: {
                      ...prev[activeCloudAsr],
                      baseUrl: activeCloudAsrInfo.baseUrl,
                      model: activeCloudAsrInfo.model,
                    },
                  }))
                }
              >
                Reset Provider Defaults
              </Button>
            </div>

            <Space orientation="vertical" size={10} style={{ width: "100%" }}>
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Cloud ASR Provider
                </Typography.Text>
                <Select
                  value={activeCloudAsr}
                  disabled={running}
                  style={{ width: "100%" }}
                  onChange={(nextBackend) =>
                    onAsrBackendChange?.(nextBackend as CloudAsrBackend)
                  }
                  options={(["groq", "openai", "gemini"] as const).map((key) => ({
                    value: key,
                    label: ASR_CLOUD_DEFAULTS[key].label,
                  }))}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Model Name
                </Typography.Text>
                <Input
                  value={activeCloudAsrCfg.model}
                  disabled={running}
                  onChange={(e) =>
                    onAsrCloudConfigsChange?.((prev) => ({
                      ...prev,
                      [activeCloudAsr]: {
                        ...prev[activeCloudAsr],
                        model: e.target.value,
                      },
                    }))
                  }
                  placeholder={activeCloudAsrInfo.model}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  API Endpoint URL
                </Typography.Text>
                <Input
                  value={activeCloudAsrCfg.baseUrl}
                  disabled={running}
                  onChange={(e) =>
                    onAsrCloudConfigsChange?.((prev) => ({
                      ...prev,
                      [activeCloudAsr]: {
                        ...prev[activeCloudAsr],
                        baseUrl: e.target.value,
                      },
                    }))
                  }
                  placeholder={activeCloudAsrInfo.baseUrl}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  API Key (passed via environment variable, never CLI args)
                </Typography.Text>
                <Input.Password
                  value={activeCloudAsrCfg.apiKey}
                  disabled={running}
                  onChange={(e) =>
                    onAsrCloudConfigsChange?.((prev) => ({
                      ...prev,
                      [activeCloudAsr]: {
                        ...prev[activeCloudAsr],
                        apiKey: e.target.value,
                      },
                    }))
                  }
                  placeholder={
                    activeCloudAsr === "gemini"
                      ? "Optional if Gemini key is set in AI Translation (or GEMINI_API_KEY)"
                      : `Stored locally or uses ${activeCloudAsrInfo.envVar}`
                  }
                />
              </div>
            </Space>
          </div>
        </div>
      ),
    },
    {
      key: "llm",
      label: (
        <Space size={6}>
          <ApiOutlined />
          <span>AI Translation</span>
        </Space>
      ),
      children: (
        <div className="settings-tab-body">
          {translateBackend !== "llm" && (
            <Alert
              type="info"
              showIcon
              title={`Active translator is currently "${translateBackend}".`}
              description="Configure your AI provider below, or switch the active translator to AI LLM now."
              action={
                <Button
                  size="small"
                  type="primary"
                  disabled={running}
                  onClick={() => onTranslateBackendChange("llm")}
                >
                  Use AI LLM
                </Button>
              }
            />
          )}

          <div className="settings-section-card">
            <div className="settings-section-header">
              <Space size={8}>
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Context-Aware Khmer LLM Provider
                </Typography.Text>
                <Tag
                  color={
                    !providerInfo.needsKey
                      ? "cyan"
                      : llmKeyConfigured
                        ? "success"
                        : "warning"
                  }
                  style={{ marginInlineEnd: 0 }}
                >
                  {!providerInfo.needsKey
                    ? "Local Endpoint"
                    : llmKeyConfigured
                      ? "Key Configured"
                      : "Key Required"}
                </Tag>
              </Space>
              <Button
                size="small"
                type="text"
                icon={<ReloadOutlined />}
                disabled={running}
                onClick={() =>
                  onLlmConfigChange((prev) => ({
                    ...prev,
                    baseUrl: providerInfo.baseUrl,
                    model: providerInfo.model,
                    tone: "conversational",
                  }))
                }
              >
                Reset Provider Defaults
              </Button>
            </div>

            <div className="settings-grid-2">
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Provider
                </Typography.Text>
                <Select
                  value={llmConfig.provider}
                  disabled={running}
                  style={{ width: "100%" }}
                  onChange={(nextProvider) => {
                    const defaults = LLM_PROVIDER_DEFAULTS[nextProvider];
                    onLlmConfigChange((prev) => ({
                      ...prev,
                      provider: nextProvider,
                      baseUrl: defaults.baseUrl,
                      model: defaults.model,
                    }));
                  }}
                  options={Object.entries(LLM_PROVIDER_DEFAULTS).map(
                    ([value, info]) => ({
                      value,
                      label: info.label,
                    }),
                  )}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Khmer Dubbing Tone
                </Typography.Text>
                <Select
                  value={llmConfig.tone}
                  disabled={running}
                  style={{ width: "100%" }}
                  onChange={(tone) =>
                    onLlmConfigChange((prev) => ({ ...prev, tone }))
                  }
                  options={[...LLM_TONE_OPTIONS]}
                />
              </div>
            </div>

            <Space
              orientation="vertical"
              size={10}
              style={{ width: "100%", marginTop: 10 }}
            >
              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  Model Name
                </Typography.Text>
                <Input
                  value={llmConfig.model}
                  disabled={running}
                  onChange={(e) =>
                    onLlmConfigChange((prev) => ({
                      ...prev,
                      model: e.target.value,
                    }))
                  }
                  placeholder={providerInfo.model}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  API Endpoint URL
                </Typography.Text>
                <Input
                  value={llmConfig.baseUrl}
                  disabled={running}
                  onChange={(e) =>
                    onLlmConfigChange((prev) => ({
                      ...prev,
                      baseUrl: e.target.value,
                    }))
                  }
                  placeholder={providerInfo.baseUrl}
                />
              </div>

              <div className="settings-field">
                <Typography.Text className="settings-field-label">
                  API Key
                </Typography.Text>
                <Input.Password
                  value={llmConfig.apiKey}
                  disabled={running}
                  onChange={(e) =>
                    onLlmConfigChange((prev) => ({
                      ...prev,
                      apiKey: e.target.value,
                    }))
                  }
                  placeholder={
                    llmConfig.provider === "ollama"
                      ? "Optional for local Ollama"
                      : "Stored locally in browser storage on this machine"
                  }
                />
              </div>
            </Space>
          </div>
        </div>
      ),
    },
    {
      key: "runtime",
      label: (
        <Space size={6}>
          <ToolOutlined />
          <span>Runtime &amp; Updates</span>
          {missingDeps && <Tag color="error" style={{ marginInlineEnd: 0 }}>!</Tag>}
          {!missingDeps && updateInfo?.updateAvailable && (
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              New
            </Tag>
          )}
        </Space>
      ),
      children: (
        <div className="settings-tab-body">
          <div className="settings-brand-card">
            <Space size={12}>
              <StudioLogo size={40} />
              <div>
                <Space size={6} align="center">
                  <Typography.Text strong style={{ fontSize: 14 }}>
                    Khmer Dub Studio
                  </Typography.Text>
                  <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                    v{updateInfo?.currentVersion || appVersion}
                  </Tag>
                  <Tag style={{ marginInlineEnd: 0 }}>LOCAL</Tag>
                </Space>
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 11.5, display: "block" }}
                >
                  Local-first AI video transcription, Khmer translation &amp; dubbing
                </Typography.Text>
              </div>
            </Space>
            {envStatus && (
              <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>
                {RUNTIME_MODE_LABELS[envStatus.runtimeMode]}
              </Tag>
            )}
          </div>

          <div className="settings-section-card">
            <div className="settings-section-header">
              <Typography.Text strong style={{ fontSize: 13 }}>
                Runtime Environment
              </Typography.Text>
              <Space size={6}>
                <Button
                  size="small"
                  icon={<SyncOutlined spin={setupChecking} />}
                  disabled={setupChecking}
                  onClick={onRecheckEnv}
                >
                  Re-check
                </Button>
                <Button
                  size="small"
                  type={missingDeps ? "primary" : "default"}
                  icon={<ToolOutlined />}
                  onClick={onOpenSetupWizard}
                >
                  Setup Wizard
                </Button>
              </Space>
            </div>

            {envStatus ? (
              <Descriptions size="small" bordered column={1}>
                <Descriptions.Item label="Pipeline Scripts">
                  <Tag
                    color={envStatus.pipelineOk ? "success" : "error"}
                    icon={
                      envStatus.pipelineOk ? (
                        <CheckCircleOutlined />
                      ) : (
                        <WarningOutlined />
                      )
                    }
                  >
                    {envStatus.pipelineOk ? "OK" : "Missing"}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Python ML Runtime">
                  <Tag
                    color={envStatus.pythonOk ? "success" : "error"}
                    icon={
                      envStatus.pythonOk ? (
                        <CheckCircleOutlined />
                      ) : (
                        <WarningOutlined />
                      )
                    }
                  >
                    {envStatus.pythonOk ? "OK" : "Missing"}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="FFmpeg Binary">
                  <Tag
                    color={envStatus.ffmpegOk ? "success" : "error"}
                    icon={
                      envStatus.ffmpegOk ? (
                        <CheckCircleOutlined />
                      ) : (
                        <WarningOutlined />
                      )
                    }
                  >
                    {envStatus.ffmpegOk ? "OK" : "Missing"}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="GPU / CUDA">
                  {envStatus.cudaOk ? (
                    <Tag color="success">
                      CUDA Active ({envStatus.gpuName || "GPU"})
                    </Tag>
                  ) : envStatus.gpuName ? (
                    <Tag color="warning">{envStatus.gpuName} (CPU mode)</Tag>
                  ) : (
                    <Tag color="default">CPU Mode</Tag>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Python Path">
                  <Typography.Text
                    code
                    copyable
                    style={{ fontSize: 11, wordBreak: "break-all" }}
                  >
                    {envStatus.pythonPath}
                  </Typography.Text>
                </Descriptions.Item>
              </Descriptions>
            ) : (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Environment diagnostics not loaded yet. Click Re-check.
              </Typography.Text>
            )}
          </div>

          <div className="settings-section-card">
            <div className="settings-section-header">
              <Typography.Text strong style={{ fontSize: 13 }}>
                App Updates (GitHub Releases)
              </Typography.Text>
              <Button
                size="small"
                icon={<SyncOutlined spin={checkingUpdate} />}
                loading={checkingUpdate}
                onClick={onCheckForUpdates}
              >
                Check for Updates
              </Button>
            </div>

            <Space
              wrap
              size={8}
              style={{ justifyContent: "space-between", width: "100%" }}
            >
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Current: v{updateInfo?.currentVersion || appVersion}
                {updateInfo
                  ? updateInfo.updateAvailable
                    ? ` · New: v${updateInfo.latestVersion}`
                    : " (Latest)"
                  : ""}
              </Typography.Text>
              {updateInfo?.updateAvailable && updateInfo.downloadUrl && (
                <Button
                  size="small"
                  type="primary"
                  icon={<CloudDownloadOutlined />}
                  loading={installingUpdate}
                  onClick={onInstallUpdate}
                >
                  {installingUpdate
                    ? "Downloading..."
                    : `Update & Restart (v${updateInfo.latestVersion})`}
                </Button>
              )}
            </Space>

            {installingUpdate && updateProgressPct !== null && (
              <div style={{ marginTop: 8 }}>
                <Progress
                  percent={Math.min(100, Math.max(0, Math.round(updateProgressPct)))}
                  size="small"
                  status="active"
                />
                {updateTotalBytes > 0 && (
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {formatUpdateBytes(updateDownloadedBytes)} /{" "}
                    {formatUpdateBytes(updateTotalBytes)}
                  </Typography.Text>
                )}
              </div>
            )}

            {updateInfo?.updateAvailable && updateInfo.notes && (
              <div className="settings-release-notes">{updateInfo.notes}</div>
            )}
          </div>
        </div>
      ),
    },
  ];

  return (
    <Modal
      title={
        <Space size={8}>
          <SettingOutlined />
          <span>Studio Settings</span>
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={680}
      styles={{ body: { paddingTop: 6 } }}
      footer={[
        <Button key="close" type="primary" onClick={onClose}>
          Done
        </Button>,
      ]}
    >
      <Tabs
        activeKey={activeTab}
        onChange={(key) => onTabChange(key as SettingsTabKey)}
        size="small"
        items={tabItems}
      />
    </Modal>
  );
}
