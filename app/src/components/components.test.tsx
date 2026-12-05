import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EnvStatus, LlmConfig, Segment } from "../types";
import {
  ASR_CLOUD_STORAGE_KEY,
  ASR_LOCAL_MODELS,
  DEFAULT_KHMER_VOICE_PREVIEW_TEXT,
  DEFAULT_STUDIO_TOOL_SETTINGS,
  EDGE_VOICES,
  SOURCE_LANGUAGES,
  STUDIO_DEFAULTS_STORAGE_KEY,
  autoFixTimingOverlaps,
  buildProjectFilePayload,
  computePipelineProgressPct,
  countKhmerMatches,
  countTimingIssues,
  createDefaultAsrCloudConfigs,
  findAndReplaceKhmerText,
  formatElapsedSec,
  formatUpdateBytes,
  getFastLineIndices,
  getSpeakerPreviewSampleText,
  loadAsrCloudConfigs,
  loadStudioToolDefaults,
  matchesSpeakerFilter,
  mergeCutRanges,
  mergeSpeakerInSegments,
  parseProjectFilePayload,
  parseRealtimePipelineLog,
  renameSpeakerInSegments,
  saveStudioToolDefaults,
  shouldPromptUpdateModal,
} from "../types";
import { StudioLogo } from "./Icons";
import { SettingsModal } from "./SettingsModal";
import { SetupWizardModal } from "./SetupWizardModal";
import { TimelineDock } from "./TimelineDock";
import { VirtualizedScriptList } from "./VirtualizedScriptList";

function makeSegments(count: number): Segment[] {
  return Array.from({ length: count }, (_, i) => ({
    start: Number((i * 2).toFixed(1)),
    end: Number((i * 2 + 1.5).toFixed(1)),
    speaker: i % 2 === 0 ? "SPEAKER_00" : "SPEAKER_01",
    source_text: `Source line ${i + 1}`,
    km_text: `បន្ទាត់ខ្មែរ ${i + 1}`,
  }));
}

describe("SetupWizardModal", () => {
  it("shows missing dependency diagnostics and wires install handlers", () => {
    const onInstallPython = vi.fn();
    const onInstallFfmpeg = vi.fn();
    const onInstallCuda = vi.fn();
    const onRecheck = vi.fn();

    const envStatus: EnvStatus = {
      pythonOk: false,
      pythonFound: true,
      pythonPath: "D:\\project\\.venv\\Scripts\\python.exe",
      runtimeMode: "venv",
      ffmpegOk: false,
      ffprobeOk: false,
      pipelineOk: true,
      projectRoot: "D:\\project",
      missingPackages: ["faster_whisper", "edge_tts"],
      setupHint: "Missing required Python packages: faster_whisper, edge_tts.",
      gpuName: "NVIDIA GeForce RTX 4060",
      cudaOk: false,
    };

    render(
      <SetupWizardModal
        open={true}
        envStatus={envStatus}
        checking={false}
        installing={null}
        setupLogs={[]}
        setupError=""
        onClose={vi.fn()}
        onRecheck={onRecheck}
        onInstallPython={onInstallPython}
        onInstallFfmpeg={onInstallFfmpeg}
        onInstallCuda={onInstallCuda}
      />,
    );

    expect(screen.getByText("Missing Core Packages")).toBeInTheDocument();
    expect(screen.getByText("ffmpeg: Missing")).toBeInTheDocument();
    expect(screen.getByText("faster_whisper")).toBeInTheDocument();
    expect(screen.getByText(/RTX 4060/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Install \/ Repair Python Packages/i }));
    fireEvent.click(screen.getByRole("button", { name: /Install FFmpeg/i }));
    fireEvent.click(screen.getByRole("button", { name: /Re-check/i }));

    expect(onInstallPython).toHaveBeenCalledTimes(1);
    expect(onInstallFfmpeg).toHaveBeenCalledTimes(1);
    expect(onRecheck).toHaveBeenCalledTimes(1);
  });

  it("shows Enable CUDA Acceleration when core python is ready on NVIDIA GPU", () => {
    const onInstallCuda = vi.fn();
    const envStatus: EnvStatus = {
      pythonOk: true,
      pythonFound: true,
      pythonPath: "D:\\project\\.venv\\Scripts\\python.exe",
      runtimeMode: "venv",
      ffmpegOk: true,
      ffprobeOk: true,
      pipelineOk: true,
      projectRoot: "D:\\project",
      missingPackages: [],
      setupHint: "Runtime ready on CPU.",
      gpuName: "NVIDIA GeForce RTX 4060",
      cudaOk: false,
    };

    render(
      <SetupWizardModal
        open={true}
        envStatus={envStatus}
        checking={false}
        installing={null}
        setupLogs={[]}
        setupError=""
        onClose={vi.fn()}
        onRecheck={vi.fn()}
        onInstallPython={vi.fn()}
        onInstallFfmpeg={vi.fn()}
        onInstallCuda={onInstallCuda}
      />,
    );

    const cudaBtn = screen.getByRole("button", { name: /Enable CUDA Acceleration/i });
    fireEvent.click(cudaBtn);
    expect(onInstallCuda).toHaveBeenCalledTimes(1);
  });
});

describe("VirtualizedScriptList", () => {
  it("windows long segment lists instead of mounting every row into the DOM", () => {
    const segments = makeSegments(120);
    const filteredRows = segments.map((seg, idx) => ({ seg, idx }));

    const { container } = render(
      <VirtualizedScriptList
        segments={segments}
        filteredRows={filteredRows}
        speakers={["SPEAKER_00", "SPEAKER_01"]}
        speakerVoices={{ SPEAKER_00: "km-KH-SreymomNeural" }}
        ttsVoice="km-KH-SreymomNeural"
        previewMeta={{}}
        activeIndex={0}
        currentTime={0}
        running={false}
        retranslating={false}
        previewingIdx={null}
        retranslatingIdx={null}
        ttsBackend="edge"
        translateBackend="mymemory"
        translatedJsonPath="D:\\out\\translated_km.json"
        videoPath="D:\\clip.mp4"
        currentStep={2}
        statusLabel="Ready"
        latestLog=""
        onPickVideo={vi.fn()}
        onTranscribe={vi.fn()}
        onLoadJson={vi.fn()}
        onOpenLogs={vi.fn()}
        onResetFilters={vi.fn()}
        onSelect={vi.fn()}
        onUpdateSegment={vi.fn()}
        onSeek={vi.fn()}
        onSpeakerVoiceChange={vi.fn()}
        onPreviewSegment={vi.fn()}
        onRetranslateSegment={vi.fn()}
        onAddAfter={vi.fn()}
        onRemoveSegment={vi.fn()}
      />,
    );

    const mountedRows = container.querySelectorAll(".table-row").length;
    expect(mountedRows).toBeGreaterThan(0);
    expect(mountedRows).toBeLessThan(35);
    expect(screen.getByText("Source line 1")).toBeInTheDocument();
    expect(screen.queryByText("Source line 120")).not.toBeInTheDocument();
  });
});

describe("TimelineDock", () => {
  it("renders waveform using HTML canvas instead of SVG rects", () => {
    const segments = makeSegments(3);
    const peaks = Array.from({ length: 120 }, (_, i) => ((i % 10) + 1) / 10);

    const { container } = render(
      <TimelineDock
        segments={segments}
        speakers={["SPEAKER_00", "SPEAKER_01"]}
        activeIndex={0}
        currentTime={1.0}
        videoDuration={12}
        waveformPeaks={peaks}
        waveformDuration={12}
        running={false}
        hasVideo={true}
        ttsBackend="edge"
        previewMeta={{}}
        bgVolume={0.25}
        onBgVolumeChange={vi.fn()}
        duck={true}
        onDuckChange={vi.fn()}
        removeVocals={false}
        onRemoveVocalsChange={vi.fn()}
        dubVolume={1}
        onDubVolumeChange={vi.fn()}
        normalizeDub={false}
        onNormalizeDubChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        diarize={false}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        subtitleFormat="none"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={false}
        onBurnSubtitlesChange={vi.fn()}
        subtitleFontSize={20}
        onSubtitleFontSizeChange={vi.fn()}
        subtitleMarginV={28}
        onSubtitleMarginVChange={vi.fn()}
        subtitleBox={false}
        onSubtitleBoxChange={vi.fn()}
        subtitlePosition="bottom"
        onSubtitlePositionChange={vi.fn()}
        onSeek={vi.fn()}
        onSelectSegment={vi.fn()}
        onUpdateSegmentTiming={vi.fn()}
        onSplitActive={vi.fn()}
        onRenderDub={vi.fn()}
        onJumpNextWarning={vi.fn()}
        warningCount={0}
        previewAllRunning={false}
        onPreviewAll={vi.fn()}
        onStopPreviewAll={vi.fn()}
        onPreviewMix={vi.fn()}
        collapsed={false}
        onToggleCollapse={vi.fn()}
        theme="dark"
      />,
    );

    const canvas = container.querySelector("canvas.video-waveform");
    expect(canvas).not.toBeNull();
    expect(container.querySelector("svg.video-waveform")).toBeNull();
  });
});

describe("SettingsModal & StudioLogo", () => {
  it("renders branded StudioLogo SVG", () => {
    const { container } = render(<StudioLogo size={32} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("width", "32");
    expect(svg).toHaveAttribute("height", "32");
  });

  it("renders tabbed settings and switches sections cleanly", () => {
    const onTabChange = vi.fn();
    const onResetStudioDefaults = vi.fn();
    const onTranslateBackendChange = vi.fn();

    const llmConfig: LlmConfig = {
      provider: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.5-flash",
      apiKey: "",
      tone: "conversational",
    };

    render(
      <SettingsModal
        open={true}
        activeTab="general"
        onTabChange={onTabChange}
        onClose={vi.fn()}
        running={false}
        theme="light"
        onThemeChange={vi.fn()}
        showSubtitleOverlay={true}
        onShowSubtitleOverlayChange={vi.fn()}
        dockCollapsed={false}
        onDockCollapsedChange={vi.fn()}
        asrModel="base"
        onAsrModelChange={vi.fn()}
        sourceLang="auto"
        onSourceLangChange={vi.fn()}
        diarize={false}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        translateBackend="mymemory"
        onTranslateBackendChange={onTranslateBackendChange}
        ttsBackend="edge"
        onTtsBackendChange={vi.fn()}
        ttsVoice="km-KH-SreymomNeural"
        onTtsVoiceChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        normalizeDub={false}
        onNormalizeDubChange={vi.fn()}
        duck={false}
        onDuckChange={vi.fn()}
        removeVocals={false}
        onRemoveVocalsChange={vi.fn()}
        subtitleFormat="none"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={false}
        onBurnSubtitlesChange={vi.fn()}
        subtitleBox={false}
        onSubtitleBoxChange={vi.fn()}
        subtitlePosition="bottom"
        onSubtitlePositionChange={vi.fn()}
        onResetStudioDefaults={onResetStudioDefaults}
        videoPath="D:\\samples\\clip.mp4"
        onVideoPathChange={vi.fn()}
        outputPath=""
        onOutputPathChange={vi.fn()}
        translatedJsonPath=""
        finishedVideo=""
        onPickVideo={vi.fn()}
        onPickOutput={vi.fn()}
        onLoadJson={vi.fn()}
        onRevealPath={vi.fn()}
        recentCount={2}
        glossaryCount={4}
        onClearRecentSessions={vi.fn()}
        onClearSession={vi.fn()}
        llmConfig={llmConfig}
        onLlmConfigChange={vi.fn()}
        envStatus={null}
        setupChecking={false}
        onRecheckEnv={vi.fn()}
        onOpenSetupWizard={vi.fn()}
        updateInfo={null}
        checkingUpdate={false}
        installingUpdate={false}
        onCheckForUpdates={vi.fn()}
        onInstallUpdate={vi.fn()}
      />,
    );

    expect(screen.getByText("Studio Settings")).toBeInTheDocument();
    expect(screen.getByText("Appearance & Workspace")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reset Defaults/i }));
    expect(onResetStudioDefaults).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("AI Translation"));
    expect(onTabChange).toHaveBeenCalledWith("llm");
  }, 15000);

  it("renders Runtime & Updates tab with brand card and diagnostics", () => {
    const onRecheckEnv = vi.fn();
    const envStatus: EnvStatus = {
      pythonOk: true,
      pythonFound: true,
      pythonPath: "D:\\project\\.venv\\Scripts\\python.exe",
      runtimeMode: "venv",
      ffmpegOk: true,
      ffprobeOk: true,
      pipelineOk: true,
      projectRoot: "D:\\project",
      missingPackages: [],
      setupHint: "Ready",
      gpuName: "NVIDIA GeForce RTX 4060",
      cudaOk: true,
    };

    render(
      <SettingsModal
        open={true}
        activeTab="runtime"
        onTabChange={vi.fn()}
        onClose={vi.fn()}
        running={false}
        theme="dark"
        onThemeChange={vi.fn()}
        showSubtitleOverlay={true}
        onShowSubtitleOverlayChange={vi.fn()}
        dockCollapsed={false}
        onDockCollapsedChange={vi.fn()}
        asrModel="base"
        onAsrModelChange={vi.fn()}
        sourceLang="auto"
        onSourceLangChange={vi.fn()}
        diarize={false}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        translateBackend="mymemory"
        onTranslateBackendChange={vi.fn()}
        ttsBackend="edge"
        onTtsBackendChange={vi.fn()}
        ttsVoice="km-KH-SreymomNeural"
        onTtsVoiceChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        normalizeDub={false}
        onNormalizeDubChange={vi.fn()}
        duck={false}
        onDuckChange={vi.fn()}
        removeVocals={false}
        onRemoveVocalsChange={vi.fn()}
        subtitleFormat="none"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={false}
        onBurnSubtitlesChange={vi.fn()}
        subtitleBox={false}
        onSubtitleBoxChange={vi.fn()}
        subtitlePosition="bottom"
        onSubtitlePositionChange={vi.fn()}
        onResetStudioDefaults={vi.fn()}
        videoPath=""
        onVideoPathChange={vi.fn()}
        outputPath=""
        onOutputPathChange={vi.fn()}
        translatedJsonPath=""
        finishedVideo=""
        onPickVideo={vi.fn()}
        onPickOutput={vi.fn()}
        onLoadJson={vi.fn()}
        onRevealPath={vi.fn()}
        recentCount={0}
        glossaryCount={0}
        onClearRecentSessions={vi.fn()}
        onClearSession={vi.fn()}
        llmConfig={{
          provider: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta",
          model: "gemini-2.5-flash",
          apiKey: "",
          tone: "conversational",
        }}
        onLlmConfigChange={vi.fn()}
        envStatus={envStatus}
        setupChecking={false}
        onRecheckEnv={onRecheckEnv}
        onOpenSetupWizard={vi.fn()}
        updateInfo={null}
        checkingUpdate={false}
        installingUpdate={false}
        onCheckForUpdates={vi.fn()}
        onInstallUpdate={vi.fn()}
      />,
    );

    expect(screen.getByText("Khmer Dub Studio")).toBeInTheDocument();
    expect(screen.getByText(/CUDA Active/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Re-check/i }));
    expect(onRecheckEnv).toHaveBeenCalledTimes(1);
  }, 15000);

  it("persists video/tool defaults and wires Save as Default", () => {
    localStorage.removeItem(STUDIO_DEFAULTS_STORAGE_KEY);
    expect(loadStudioToolDefaults()).toEqual(DEFAULT_STUDIO_TOOL_SETTINGS);

    saveStudioToolDefaults({
      ...DEFAULT_STUDIO_TOOL_SETTINGS,
      asrModel: "small",
      translateBackend: "llm",
      bgVolume: 0.25,
      duck: true,
      removeVocals: true,
      dubVolume: 1.2,
      burnSubtitles: true,
      subtitleFontSize: 28,
      subtitleMarginV: 52,
    });
    const restored = loadStudioToolDefaults();
    expect(restored.asrModel).toBe("small");
    expect(restored.translateBackend).toBe("llm");
    expect(restored.bgVolume).toBe(0.25);
    expect(restored.duck).toBe(true);
    expect(restored.burnSubtitles).toBe(true);
    expect(restored.subtitleFontSize).toBe(28);
    expect(restored.subtitleMarginV).toBe(52);

    const onSaveStudioDefaults = vi.fn();
    render(
      <SettingsModal
        open={true}
        activeTab="general"
        onTabChange={vi.fn()}
        onClose={vi.fn()}
        running={false}
        theme="light"
        onThemeChange={vi.fn()}
        showSubtitleOverlay={true}
        onShowSubtitleOverlayChange={vi.fn()}
        dockCollapsed={false}
        onDockCollapsedChange={vi.fn()}
        asrModel="small"
        onAsrModelChange={vi.fn()}
        sourceLang="auto"
        onSourceLangChange={vi.fn()}
        diarize={true}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        translateBackend="llm"
        onTranslateBackendChange={vi.fn()}
        ttsBackend="edge"
        onTtsBackendChange={vi.fn()}
        ttsVoice="km-KH-PisethNeural"
        onTtsVoiceChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        normalizeDub={true}
        onNormalizeDubChange={vi.fn()}
        duck={true}
        onDuckChange={vi.fn()}
        removeVocals={true}
        onRemoveVocalsChange={vi.fn()}
        subtitleFormat="srt"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={true}
        onBurnSubtitlesChange={vi.fn()}
        subtitleBox={false}
        onSubtitleBoxChange={vi.fn()}
        subtitlePosition="bottom"
        onSubtitlePositionChange={vi.fn()}
        bgVolume={0.25}
        onBgVolumeChange={vi.fn()}
        dubVolume={1.2}
        onDubVolumeChange={vi.fn()}
        subtitleFontSize={28}
        onSubtitleFontSizeChange={vi.fn()}
        subtitleMarginV={52}
        onSubtitleMarginVChange={vi.fn()}
        onSaveStudioDefaults={onSaveStudioDefaults}
        onResetStudioDefaults={vi.fn()}
        videoPath=""
        onVideoPathChange={vi.fn()}
        outputPath=""
        onOutputPathChange={vi.fn()}
        translatedJsonPath=""
        finishedVideo=""
        onPickVideo={vi.fn()}
        onPickOutput={vi.fn()}
        onLoadJson={vi.fn()}
        onRevealPath={vi.fn()}
        recentCount={0}
        glossaryCount={0}
        onClearRecentSessions={vi.fn()}
        onClearSession={vi.fn()}
        llmConfig={{
          provider: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta",
          model: "gemini-2.5-flash",
          apiKey: "",
          tone: "conversational",
        }}
        onLlmConfigChange={vi.fn()}
        envStatus={null}
        setupChecking={false}
        onRecheckEnv={vi.fn()}
        onOpenSetupWizard={vi.fn()}
        updateInfo={null}
        checkingUpdate={false}
        installingUpdate={false}
        onCheckForUpdates={vi.fn()}
        onInstallUpdate={vi.fn()}
      />,
    );

    expect(screen.getByText("Original Audio Mix")).toBeInTheDocument();
    expect(screen.getByText("Dub Voice Gain")).toBeInTheDocument();
    expect(screen.getByText("Burn Subtitle Font Size")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Save as Default/i }));
    expect(onSaveStudioDefaults).toHaveBeenCalledTimes(1);
    localStorage.removeItem(STUDIO_DEFAULTS_STORAGE_KEY);
  }, 15000);

  it("renders Cloud ASR settings tab and persists cloud ASR configs", () => {
    localStorage.removeItem(ASR_CLOUD_STORAGE_KEY);
    const defaults = createDefaultAsrCloudConfigs();
    expect(loadAsrCloudConfigs()).toEqual(defaults);

    const onAsrBackendChange = vi.fn();
    const onAsrCloudConfigsChange = vi.fn();

    render(
      <SettingsModal
        open={true}
        activeTab="asr"
        onTabChange={vi.fn()}
        onClose={vi.fn()}
        running={false}
        theme="dark"
        onThemeChange={vi.fn()}
        showSubtitleOverlay={true}
        onShowSubtitleOverlayChange={vi.fn()}
        dockCollapsed={false}
        onDockCollapsedChange={vi.fn()}
        asrBackend="gemini"
        onAsrBackendChange={onAsrBackendChange}
        asrModel="base"
        onAsrModelChange={vi.fn()}
        asrCloudConfigs={defaults}
        onAsrCloudConfigsChange={onAsrCloudConfigsChange}
        sourceLang="auto"
        onSourceLangChange={vi.fn()}
        diarize={false}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        translateBackend="mymemory"
        onTranslateBackendChange={vi.fn()}
        ttsBackend="edge"
        onTtsBackendChange={vi.fn()}
        ttsVoice="km-KH-SreymomNeural"
        onTtsVoiceChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        normalizeDub={false}
        onNormalizeDubChange={vi.fn()}
        duck={false}
        onDuckChange={vi.fn()}
        removeVocals={false}
        onRemoveVocalsChange={vi.fn()}
        subtitleFormat="none"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={false}
        onBurnSubtitlesChange={vi.fn()}
        subtitleBox={false}
        onSubtitleBoxChange={vi.fn()}
        subtitlePosition="bottom"
        onSubtitlePositionChange={vi.fn()}
        onResetStudioDefaults={vi.fn()}
        videoPath=""
        onVideoPathChange={vi.fn()}
        outputPath=""
        onOutputPathChange={vi.fn()}
        translatedJsonPath=""
        finishedVideo=""
        onPickVideo={vi.fn()}
        onPickOutput={vi.fn()}
        onLoadJson={vi.fn()}
        onRevealPath={vi.fn()}
        recentCount={0}
        glossaryCount={0}
        onClearRecentSessions={vi.fn()}
        onClearSession={vi.fn()}
        llmConfig={{
          provider: "gemini",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta",
          model: "gemini-2.5-flash",
          apiKey: "gem-key-from-llm",
          tone: "conversational",
        }}
        onLlmConfigChange={vi.fn()}
        envStatus={null}
        setupChecking={false}
        onRecheckEnv={vi.fn()}
        onOpenSetupWizard={vi.fn()}
        updateInfo={null}
        checkingUpdate={false}
        installingUpdate={false}
        onCheckForUpdates={vi.fn()}
        onInstallUpdate={vi.fn()}
      />,
    );

    expect(screen.getByText("Cloud Speech-to-Text Provider")).toBeInTheDocument();
    expect(screen.getByText("Using Gemini Key")).toBeInTheDocument();
    expect(
      screen.getByText(/passed via environment variable, never CLI args/i),
    ).toBeInTheDocument();
  }, 15000);

  it("defaults source language to zh and includes curated Edge Neural voice presets", () => {
    expect(DEFAULT_STUDIO_TOOL_SETTINGS.sourceLang).toBe("zh");
    expect(EDGE_VOICES).toHaveLength(6);
    expect(new Set(EDGE_VOICES.map((v) => v.id)).size).toBe(EDGE_VOICES.length);
    expect(EDGE_VOICES.some((v) => v.id === "km-KH-PisethNeural:narrator")).toBe(
      true,
    );
    expect(EDGE_VOICES.some((v) => v.id === "km-KH-SreymomNeural:bright")).toBe(
      true,
    );
    expect(EDGE_VOICES.some((v) => v.id === "km-KH-SreymomNeural:soft")).toBe(
      true,
    );
    expect(EDGE_VOICES.some((v) => v.id === "km-KH-PisethNeural:energetic")).toBe(
      true,
    );
  });

  it("merges duplicate speakers across all matching segments cleanly", () => {
    const segs: Segment[] = [
      { start: 0, end: 2, speaker: "SPEAKER_00", source_text: "A", km_text: "ក" },
      { start: 2, end: 4, speaker: "SPEAKER_02", source_text: "B", km_text: "ខ" },
      { start: 4, end: 6, speaker: "SPEAKER_01", source_text: "C", km_text: "គ" },
      { start: 6, end: 8, speaker: "SPEAKER_02", source_text: "D", km_text: "ឃ" },
    ];
    const merged = mergeSpeakerInSegments(segs, "SPEAKER_02", "SPEAKER_00");
    expect(merged.movedCount).toBe(2);
    expect(merged.segments.map((s) => s.speaker)).toEqual([
      "SPEAKER_00",
      "SPEAKER_00",
      "SPEAKER_01",
      "SPEAKER_00",
    ]);
    // Original array is not mutated.
    expect(segs[1].speaker).toBe("SPEAKER_02");

    // Merging a speaker into itself is a no-op.
    const noop = mergeSpeakerInSegments(segs, "SPEAKER_00", "SPEAKER_00");
    expect(noop.movedCount).toBe(0);
    expect(noop.segments).toBe(segs);
  });

  it("renames speakers safely and picks Khmer preview sample text", () => {
    const segs: Segment[] = [
      { start: 0, end: 2, speaker: "SPEAKER_00", source_text: "Hi", km_text: "សួស្តីបង" },
      { start: 2, end: 4, speaker: "SPEAKER_01", source_text: "Hey", km_text: "" },
    ];
    const renamed = renameSpeakerInSegments(segs, "SPEAKER_00", "  Hero  ", [
      "SPEAKER_00",
      "SPEAKER_01",
    ]);
    expect(renamed.ok).toBe(true);
    expect(renamed.newName).toBe("Hero");
    expect(renamed.renamedCount).toBe(1);
    expect(renamed.segments[0].speaker).toBe("Hero");
    expect(segs[0].speaker).toBe("SPEAKER_00");

    // Rejects collision with an existing speaker.
    const dup = renameSpeakerInSegments(segs, "SPEAKER_00", "SPEAKER_01", [
      "SPEAKER_00",
      "SPEAKER_01",
    ]);
    expect(dup.ok).toBe(false);
    expect(dup.reason).toMatch(/already exists/i);

    // Picks speaker's first Khmer line, or falls back to default Khmer greeting.
    expect(getSpeakerPreviewSampleText(segs, "SPEAKER_00")).toBe("សួស្តីបង");
    expect(getSpeakerPreviewSampleText(segs, "SPEAKER_01")).toBe(
      DEFAULT_KHMER_VOICE_PREVIEW_TEXT,
    );

    // Speaker filter matches exact speaker or allows all when null.
    expect(segs.filter((s) => matchesSpeakerFilter(s, null))).toHaveLength(2);
    expect(segs.filter((s) => matchesSpeakerFilter(s, "SPEAKER_01"))).toEqual([
      segs[1],
    ]);
  });

  it("auto-fixes overlapping segment boundaries and tiny slots cleanly", () => {
    const messy: Segment[] = [
      { start: 0.0, end: 2.5, speaker: "SPEAKER_00", source_text: "A", km_text: "ក" },
      { start: 2.0, end: 2.1, speaker: "SPEAKER_01", source_text: "B", km_text: "ខ" },
      { start: 3.0, end: 4.0, speaker: "SPEAKER_00", source_text: "C", km_text: "គ" },
    ];
    expect(countTimingIssues(messy)).toBe(2);
    const { segments: fixed, fixedCount } = autoFixTimingOverlaps(messy);
    expect(fixedCount).toBeGreaterThanOrEqual(2);
    expect(countTimingIssues(fixed)).toBe(0);
    expect(fixed[0].end).toBeLessThan(fixed[1].start);
    expect(fixed[1].end - fixed[1].start).toBeGreaterThan(0.15);
    expect(fixed[1].end).toBeLessThan(fixed[2].start);
    // Input array is not mutated.
    expect(messy[0].end).toBe(2.5);
  });

  it("finds and replaces Khmer text across all lines or a single speaker", () => {
    const segs: Segment[] = [
      { start: 0, end: 2, speaker: "Hero", source_text: "You", km_text: "អ្នកទៅណា? អ្នក!" },
      { start: 2, end: 4, speaker: "Mom", source_text: "You", km_text: "អ្នកញ៉ាំបាយនៅ?" },
    ];
    expect(countKhmerMatches(segs, "អ្នក")).toEqual({ lines: 2, occurrences: 3 });
    expect(countKhmerMatches(segs, "អ្នក", "Hero")).toEqual({ lines: 1, occurrences: 2 });

    const scoped = findAndReplaceKhmerText(segs, "អ្នក", "បង", "Hero");
    expect(scoped.replacedLines).toBe(1);
    expect(scoped.replacedCount).toBe(2);
    expect(scoped.segments[0].km_text).toBe("បងទៅណា? បង!");
    expect(scoped.segments[1].km_text).toBe("អ្នកញ៉ាំបាយនៅ?");
    // Original array is not mutated.
    expect(segs[0].km_text).toBe("អ្នកទៅណា? អ្នក!");
  });

  it("serializes and parses portable .kdub.json project files cleanly", () => {
    const payload = buildProjectFilePayload({
      videoName: "EP04.mp4",
      segments: [
        { start: 0, end: 2.5, speaker: "Hero", source_text: "Hello", km_text: "សួស្តី" },
      ],
      speakerVoices: { Hero: "km-KH-PisethNeural:narrator" },
      ttsBackend: "edge",
      ttsVoice: "km-KH-SreymomNeural",
      burnSubtitles: true,
      subtitleBox: true,
      subtitlePosition: "top",
    });
    const parsed = parseProjectFilePayload(JSON.parse(JSON.stringify(payload)));
    expect(parsed.format).toBe("khmer-dubbing-project");
    expect(parsed.videoName).toBe("EP04.mp4");
    expect(parsed.segments[0].speaker).toBe("Hero");
    expect(parsed.speakerVoices.Hero).toBe("km-KH-PisethNeural:narrator");
    expect(parsed.subtitlePosition).toBe("top");

    expect(() => parseProjectFilePayload({ notSegments: true })).toThrow(
      /segments/i,
    );
  });

  it("identifies fast / overlong Khmer lines for concise shortening", () => {
    const segs: Segment[] = [
      { start: 0, end: 3.0, speaker: "SPEAKER_00", source_text: "Hi", km_text: "សួស្តី" },
      {
        start: 3.0,
        end: 4.0,
        speaker: "SPEAKER_00",
        source_text: "Very long line",
        km_text: "នេះជាប្រយោគខ្មែរវែងខ្លាំងណាស់ដែលត្រូវអានលឿនពេក",
      },
      { start: 4.0, end: 6.0, speaker: "SPEAKER_01", source_text: "Fast tempo", km_text: "បាទ" },
    ];
    expect(getFastLineIndices(segs, { 2: { duration: 3.0, tempo: 1.4 } })).toEqual([
      1,
      2,
    ]);
    expect(formatElapsedSec(0)).toBe("0:00");
    expect(formatElapsedSec(65)).toBe("1:05");
    expect(formatElapsedSec(-3)).toBe("0:00");

    expect(parseRealtimePipelineLog("[m3] Synthesizing 14/39 segments")).toEqual({
      detail: "Voicing 14/39…",
      subFraction: 14 / 39,
    });
    expect(parseRealtimePipelineLog("[m1] Running speaker diarization")).toEqual({
      detail: "Detecting speakers & gender…",
      subFraction: 0.8,
    });
    expect(computePipelineProgressPct(3, 4, 0.5)).toBe(63);
  });

  it("offers Khmer as a source language and a speed/size guide for local Whisper", () => {
    expect(SOURCE_LANGUAGES.some((lang) => lang.id === "km")).toBe(true);
    expect(SOURCE_LANGUAGES[0].id).toBe("auto");

    const values = ASR_LOCAL_MODELS.map((model) => model.value);
    expect(values).toEqual(["tiny", "base", "small", "medium"]);
    for (const model of ASR_LOCAL_MODELS) {
      expect(model.label).toMatch(/\((?:[^)]*\d[^)]*)\)$/);
      expect(model.hint.length).toBeGreaterThan(10);
    }
  });

  it("formats updater download sizes and respects skipped update versions", () => {
    expect(formatUpdateBytes(0)).toBe("0 B");
    expect(formatUpdateBytes(512 * 1024)).toBe("512 KB");
    expect(formatUpdateBytes(24.5 * 1024 * 1024)).toBe("24.5 MB");

    const info = {
      updateAvailable: true,
      currentVersion: "0.1.9",
      latestVersion: "0.1.10",
      tagName: "v0.1.10",
      releaseUrl: "https://example.com",
      downloadUrl: "native-updater",
      assetName: "Signed Tauri Update",
      assetSize: 0,
      notes: "Bug fixes",
    };
    expect(shouldPromptUpdateModal(info, "")).toBe(true);
    expect(shouldPromptUpdateModal(info, "0.1.10")).toBe(false);
    expect(shouldPromptUpdateModal(info, "v0.1.10")).toBe(false);
    expect(shouldPromptUpdateModal(info, "0.1.9")).toBe(true);
    expect(shouldPromptUpdateModal({ ...info, updateAvailable: false }, "")).toBe(false);

    expect(
      mergeCutRanges(
        [
          { start: 6, end: 8 },
          { start: 1, end: 3 },
          { start: 2.9, end: 4 },
        ],
        10,
      ),
    ).toEqual([
      { start: 1, end: 4 },
      { start: 6, end: 8 },
    ]);
  });
});

describe("Studio Context Menus", () => {
  it("opens ScriptRow actions and context menu for line editing", async () => {
    const onSplitSegment = vi.fn();
    const onSelect = vi.fn();

    const { container } = render(
      <VirtualizedScriptList
        segments={makeSegments(3)}
        filteredRows={makeSegments(3).map((seg, idx) => ({ seg, idx }))}
        speakers={["SPEAKER_00", "SPEAKER_01"]}
        speakerVoices={{}}
        ttsVoice="km-KH-SreymomNeural"
        previewMeta={{}}
        activeIndex={0}
        currentTime={0}
        running={false}
        retranslating={false}
        previewingIdx={null}
        retranslatingIdx={null}
        ttsBackend="edge"
        translateBackend="mymemory"
        translatedJsonPath="/tmp/translated_km.json"
        videoPath="/tmp/video.mp4"
        currentStep={2}
        statusLabel="Ready"
        latestLog=""
        onPickVideo={vi.fn()}
        onTranscribe={vi.fn()}
        onLoadJson={vi.fn()}
        onOpenLogs={vi.fn()}
        onResetFilters={vi.fn()}
        onSelect={onSelect}
        onUpdateSegment={vi.fn()}
        onSeek={vi.fn()}
        onSpeakerVoiceChange={vi.fn()}
        onPreviewSegment={vi.fn()}
        onRetranslateSegment={vi.fn()}
        onSplitSegment={onSplitSegment}
        onMergeWithNext={vi.fn()}
        onAddAfter={vi.fn()}
        onRemoveSegment={vi.fn()}
      />,
    );

    const firstRow = container.querySelector(".table-row") as HTMLElement;
    expect(firstRow).not.toBeNull();
    fireEvent.contextMenu(firstRow);
    expect(onSelect).toHaveBeenCalledWith(0);

    const splitItem = await screen.findByText("Split Line");
    expect(splitItem).toBeInTheDocument();
    fireEvent.click(splitItem);
    expect(onSplitSegment).toHaveBeenCalledWith(0);
  });

  it("opens TimelineDock clip context menu and mix presets menu", async () => {
    const onSplitSegment = vi.fn();
    const onBgVolumeChange = vi.fn();
    const onRemoveVocalsChange = vi.fn();
    const onDuckChange = vi.fn();

    const { container } = render(
      <TimelineDock
        segments={makeSegments(2)}
        speakers={["SPEAKER_00", "SPEAKER_01"]}
        activeIndex={0}
        currentTime={0}
        videoDuration={10}
        waveformPeaks={[0.2, 0.5, 0.3]}
        waveformDuration={10}
        running={false}
        hasVideo={true}
        ttsBackend="edge"
        previewMeta={{}}
        bgVolume={0}
        onBgVolumeChange={onBgVolumeChange}
        duck={false}
        onDuckChange={onDuckChange}
        removeVocals={false}
        onRemoveVocalsChange={onRemoveVocalsChange}
        dubVolume={1}
        onDubVolumeChange={vi.fn()}
        normalizeDub={false}
        onNormalizeDubChange={vi.fn()}
        fitGaps={true}
        onFitGapsChange={vi.fn()}
        diarize={false}
        onDiarizeChange={vi.fn()}
        numSpeakers=""
        onNumSpeakersChange={vi.fn()}
        subtitleFormat="none"
        onSubtitleFormatChange={vi.fn()}
        dualSubtitles={false}
        onDualSubtitlesChange={vi.fn()}
        burnSubtitles={false}
        onBurnSubtitlesChange={vi.fn()}
        subtitleFontSize={20}
        onSubtitleFontSizeChange={vi.fn()}
        subtitleMarginV={28}
        onSubtitleMarginVChange={vi.fn()}
        onSeek={vi.fn()}
        onSelectSegment={vi.fn()}
        onUpdateSegmentTiming={vi.fn()}
        onSplitSegment={onSplitSegment}
        onMergeWithNext={vi.fn()}
        onAddAfter={vi.fn()}
        onRemoveSegment={vi.fn()}
        onRenderDub={vi.fn()}
        onJumpNextWarning={vi.fn()}
        warningCount={0}
        previewAllRunning={false}
        onPreviewAll={vi.fn()}
        onStopPreviewAll={vi.fn()}
        onPreviewMix={vi.fn()}
        collapsed={false}
        onToggleCollapse={vi.fn()}
        theme="dark"
      />,
    );

    const firstClip = container.querySelector(".tl-clip") as HTMLElement;
    expect(firstClip).not.toBeNull();
    fireEvent.contextMenu(firstClip);
    const splitClip = await screen.findByText("Split Clip");
    fireEvent.click(splitClip);
    expect(onSplitSegment).toHaveBeenCalledWith(0);

    fireEvent.click(
      screen.getByRole("button", { name: /Mix presets and tools menu/i }),
    );
    const musicPreset = await screen.findByText(
      /Music Bed \(25% · Remove Vocals · Duck\)/i,
    );
    fireEvent.click(musicPreset);
    expect(onBgVolumeChange).toHaveBeenCalledWith(0.25);
    expect(onRemoveVocalsChange).toHaveBeenCalledWith(true);
    expect(onDuckChange).toHaveBeenCalledWith(true);
  });
});
