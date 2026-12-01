import {
  AudioOutlined,
  CaretRightOutlined,
  DownOutlined,
  FileTextOutlined,
  PauseCircleOutlined,
  PlaySquareOutlined,
  SoundOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UpOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Select,
  Slider,
  Space,
  Splitter,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { useMemo, useRef, useState } from "react";
import type { PreviewMeta, Segment } from "../types";
import {
  formatRulerTime,
  getSegmentWarning,
  getSpeakerPalette,
} from "../types";

interface TimelineDockProps {
  segments: Segment[];
  speakers: string[];
  activeIndex: number | null;
  currentTime: number;
  videoDuration: number;
  waveformPeaks?: number[];
  waveformDuration?: number;
  running: boolean;
  hasVideo: boolean;
  ttsBackend: string;
  previewMeta: Record<number, PreviewMeta>;
  bgVolume: number;
  onBgVolumeChange: (val: number) => void;
  duck: boolean;
  onDuckChange: (val: boolean) => void;
  removeVocals: boolean;
  onRemoveVocalsChange: (val: boolean) => void;
  dubVolume: number;
  onDubVolumeChange: (val: number) => void;
  normalizeDub: boolean;
  onNormalizeDubChange: (val: boolean) => void;
  diarize: boolean;
  onDiarizeChange: (val: boolean) => void;
  numSpeakers: string;
  onNumSpeakersChange: (val: string) => void;
  subtitleFormat: string;
  onSubtitleFormatChange: (val: string) => void;
  dualSubtitles: boolean;
  onDualSubtitlesChange: (val: boolean) => void;
  burnSubtitles: boolean;
  onBurnSubtitlesChange: (val: boolean) => void;
  subtitleFontSize: number;
  onSubtitleFontSizeChange: (val: number) => void;
  subtitleMarginV: number;
  onSubtitleMarginVChange: (val: number) => void;
  onSeek: (time: number) => void;
  onSelectSegment: (idx: number) => void;
  onUpdateSegmentTiming: (
    idx: number,
    start: number,
    end: number,
    recordHistory?: boolean,
  ) => void;
  onRenderDub: () => void;
  onJumpNextWarning: () => void;
  warningCount: number;
  previewAllRunning: boolean;
  onPreviewAll: () => void;
  onStopPreviewAll: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  theme: "dark" | "light";
}

export function TimelineDock({
  segments,
  speakers,
  activeIndex,
  currentTime,
  videoDuration,
  waveformPeaks = [],
  waveformDuration = 0,
  running,
  hasVideo,
  ttsBackend,
  previewMeta,
  bgVolume,
  onBgVolumeChange,
  duck,
  onDuckChange,
  removeVocals,
  onRemoveVocalsChange,
  dubVolume,
  onDubVolumeChange,
  normalizeDub,
  onNormalizeDubChange,
  diarize,
  onDiarizeChange,
  numSpeakers,
  onNumSpeakersChange,
  subtitleFormat,
  onSubtitleFormatChange,
  dualSubtitles,
  onDualSubtitlesChange,
  burnSubtitles,
  onBurnSubtitlesChange,
  subtitleFontSize,
  onSubtitleFontSizeChange,
  subtitleMarginV,
  onSubtitleMarginVChange,
  onSeek,
  onSelectSegment,
  onUpdateSegmentTiming,
  onRenderDub,
  onJumpNextWarning,
  warningCount,
  previewAllRunning,
  onPreviewAll,
  onStopPreviewAll,
  collapsed,
  onToggleCollapse,
  theme,
}: TimelineDockProps) {
  const [pxPerSec, setPxPerSec] = useState(56);
  const trackScrollRef = useRef<HTMLDivElement | null>(null);
  const suppressClipClickRef = useRef(false);

  const maxSegmentEnd = useMemo(() => {
    let maxEnd = 0;
    for (const seg of segments) {
      if (seg.end > maxEnd) maxEnd = seg.end;
    }
    return maxEnd;
  }, [segments]);

  const totalDuration = Math.max(videoDuration, maxSegmentEnd + 2, 16);
  const trackWidth = Math.max(Math.ceil(totalDuration * pxPerSec), 640);

  const tickStep = useMemo(() => {
    if (pxPerSec >= 85) return 1;
    if (pxPerSec >= 45) return 2;
    if (pxPerSec >= 24) return 5;
    return 10;
  }, [pxPerSec]);

  const ticks = useMemo(() => {
    const list: number[] = [];
    for (let t = 0; t <= totalDuration; t += tickStep) {
      list.push(t);
    }
    return list;
  }, [totalDuration, tickStep]);

  const previewedCount = Object.keys(previewMeta).length;

  function handleTimelinePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest(".tl-clip")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const time = Math.min(totalDuration, Math.max(0, x / pxPerSec));
    onSeek(Number(time.toFixed(2)));
  }

  function startTrimDrag(
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    edge: "start" | "end",
  ) {
    e.stopPropagation();
    if (running) return;
    const seg = segments[idx];
    if (!seg) return;

    const startX = e.clientX;
    const initialStart = seg.start;
    const initialEnd = seg.end;
    let firstMove = true;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dt = dx / pxPerSec;
      const snapped = (val: number) => Math.round(val * 10) / 10;

      if (edge === "start") {
        const nextStart = snapped(
          Math.max(0, Math.min(initialEnd - 0.2, initialStart + dt)),
        );
        onUpdateSegmentTiming(idx, nextStart, initialEnd, firstMove);
      } else {
        const nextEnd = snapped(
          Math.max(initialStart + 0.2, Math.min(totalDuration, initialEnd + dt)),
        );
        onUpdateSegmentTiming(idx, initialStart, nextEnd, firstMove);
      }
      firstMove = false;
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startMoveDrag(
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
  ) {
    if ((e.target as HTMLElement).closest(".tl-handle")) return;
    e.stopPropagation();
    if (running) return;
    const seg = segments[idx];
    if (!seg) return;

    const startX = e.clientX;
    const initialStart = seg.start;
    const duration = Math.max(0.2, seg.end - seg.start);
    let moved = false;
    let firstMove = true;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      if (!moved && Math.abs(dx) < 4) return;
      moved = true;
      suppressClipClickRef.current = true;
      const dt = dx / pxPerSec;
      const snapped = (val: number) => Math.round(val * 10) / 10;
      const nextStart = snapped(
        Math.max(0, Math.min(totalDuration - duration, initialStart + dt)),
      );
      const nextEnd = snapped(nextStart + duration);
      onUpdateSegmentTiming(idx, nextStart, nextEnd, firstMove);
      firstMove = false;
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) {
        setTimeout(() => {
          suppressClipClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function nudgeActive(delta: number) {
    if (activeIndex === null || running) return;
    const seg = segments[activeIndex];
    if (!seg) return;
    const nextStart = Math.max(0, Number((seg.start + delta).toFixed(2)));
    const duration = Math.max(0.2, seg.end - seg.start);
    const nextEnd = Number((nextStart + duration).toFixed(2));
    onUpdateSegmentTiming(activeIndex, nextStart, nextEnd, true);
    onSeek(nextStart);
  }

  const ttsLabel =
    ttsBackend === "edge"
      ? "Edge TTS"
      : ttsBackend === "gtts"
        ? "gTTS"
        : "MMS Offline";

  const activeToolsCount =
    (bgVolume > 0 ? 1 : 0) +
    (bgVolume > 0 && duck ? 1 : 0) +
    (bgVolume > 0 && removeVocals ? 1 : 0) +
    (Math.abs(dubVolume - 1.0) > 0.01 || normalizeDub ? 1 : 0) +
    (diarize ? 1 : 0) +
    (subtitleFormat !== "none" || dualSubtitles || burnSubtitles ? 1 : 0);

  return (
    <Splitter
      className={`bottom-dock-splitter ${collapsed ? "bottom-dock-collapsed" : ""}`}
      style={{ height: "100%", width: "100%" }}
    >
      <Splitter.Panel defaultSize={276} min={200} max={420} collapsible>
        <aside className="tools-panel">
          <div className="tools-header">
            <span className="tools-title">STUDIO MIX &amp; TOOLS</span>
            {activeToolsCount > 0 && (
              <Tag
                color="blue"
                style={{
                  marginInlineEnd: 0,
                  fontSize: 10,
                  lineHeight: "16px",
                  paddingInline: 5,
                }}
              >
                {activeToolsCount} on
              </Tag>
            )}
          </div>

          {!collapsed && (
            <div className="tools-grid">
              <div className={`tool-card ${bgVolume > 0 ? "tool-active" : ""}`}>
                <div className="tool-card-top">
                  <SoundOutlined />
                  <span>Original Audio</span>
                  <Tag
                    color={bgVolume > 0 ? "blue" : "default"}
                    style={{
                      marginLeft: "auto",
                      marginInlineEnd: 0,
                      fontSize: 10,
                      lineHeight: "16px",
                      paddingInline: 5,
                    }}
                  >
                    {Math.round(bgVolume * 100)}%
                  </Tag>
                </div>
                <Slider
                  min={0}
                  max={0.5}
                  step={0.05}
                  value={bgVolume}
                  onChange={onBgVolumeChange}
                  disabled={running}
                  tooltip={{ formatter: (v) => `${Math.round((v ?? 0) * 100)}%` }}
                  style={{ margin: "2px 4px" }}
                />
              </div>

              <div
                className={`tool-card ${Math.abs(dubVolume - 1.0) > 0.01 || normalizeDub ? "tool-active" : ""}`}
              >
                <div className="tool-card-top">
                  <SoundOutlined />
                  <span>Dub Boost</span>
                  <Tag
                    color={Math.abs(dubVolume - 1.0) > 0.01 ? "blue" : "default"}
                    style={{
                      marginLeft: "auto",
                      marginInlineEnd: 0,
                      fontSize: 10,
                      lineHeight: "16px",
                      paddingInline: 5,
                    }}
                  >
                    {dubVolume.toFixed(1)}x
                  </Tag>
                </div>
                <Slider
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={dubVolume}
                  onChange={onDubVolumeChange}
                  disabled={running}
                  tooltip={{ formatter: (v) => `${(v ?? 1).toFixed(1)}x` }}
                  style={{ margin: "2px 4px" }}
                />
                <div className="tool-card-top" style={{ justifyContent: "space-between" }}>
                  <span className="tool-sub">Normalize (-16 LUFS)</span>
                  <Switch
                    size="small"
                    checked={normalizeDub}
                    disabled={running}
                    onChange={onNormalizeDubChange}
                  />
                </div>
              </div>

              <div
                className={`tool-card ${bgVolume > 0 && duck ? "tool-active-cyan" : ""}`}
              >
                <div className="tool-card-top">
                  <ThunderboltOutlined />
                  <span>Auto-Duck</span>
                  <Switch
                    size="small"
                    checked={bgVolume > 0 && duck}
                    disabled={running}
                    style={{ marginLeft: "auto" }}
                    onChange={(checked) => {
                      if (checked && bgVolume === 0) {
                        onBgVolumeChange(0.15);
                      }
                      onDuckChange(checked);
                    }}
                  />
                </div>
                <span className="tool-sub">
                  {bgVolume === 0
                    ? "Auto-enables 15% mix"
                    : duck
                      ? "Dims background on speech"
                      : "Ducking disabled"}
                </span>
              </div>

              <div
                className={`tool-card ${bgVolume > 0 && removeVocals ? "tool-active-cyan" : ""}`}
              >
                <div className="tool-card-top">
                  <AudioOutlined />
                  <span>Remove Vocals</span>
                  <Switch
                    size="small"
                    checked={bgVolume > 0 && removeVocals}
                    disabled={running}
                    style={{ marginLeft: "auto" }}
                    onChange={(checked) => {
                      if (checked && bgVolume === 0) {
                        onBgVolumeChange(0.25);
                      }
                      onRemoveVocalsChange(checked);
                    }}
                  />
                </div>
                <span className="tool-sub">
                  {bgVolume > 0 && removeVocals
                    ? "Keeps music/SFX only"
                    : "Strips foreign speech"}
                </span>
              </div>

              <div className={`tool-card ${diarize ? "tool-active-purple" : ""}`}>
                <div className="tool-card-top">
                  <TeamOutlined />
                  <span>Diarize</span>
                  <Switch
                    size="small"
                    checked={diarize}
                    disabled={running}
                    style={{ marginLeft: "auto" }}
                    onChange={onDiarizeChange}
                  />
                </div>
                <Select
                  size="small"
                  value={numSpeakers}
                  onChange={onNumSpeakersChange}
                  disabled={running || !diarize}
                  style={{ width: "100%" }}
                  options={[
                    { value: "", label: "Auto speakers" },
                    { value: "2", label: "2 speakers" },
                    { value: "3", label: "3 speakers" },
                    { value: "4", label: "4 speakers" },
                  ]}
                />
              </div>

              <div
                className={`tool-card ${subtitleFormat !== "none" || burnSubtitles ? "tool-active" : ""}`}
              >
                <div className="tool-card-top">
                  <FileTextOutlined />
                  <span>Subtitles</span>
                </div>
                <Select
                  size="small"
                  value={subtitleFormat}
                  onChange={onSubtitleFormatChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={[
                    { value: "none", label: "No file" },
                    { value: "srt", label: "Export .SRT" },
                    { value: "vtt", label: "Export .VTT" },
                  ]}
                />
                <Space size={8}>
                  <Checkbox
                    checked={dualSubtitles}
                    onChange={(e) => onDualSubtitlesChange(e.target.checked)}
                    disabled={running}
                  >
                    <span style={{ fontSize: 11 }}>Dual</span>
                  </Checkbox>
                  <Checkbox
                    checked={burnSubtitles}
                    onChange={(e) => onBurnSubtitlesChange(e.target.checked)}
                    disabled={running}
                  >
                    <span style={{ fontSize: 11 }}>Burn</span>
                  </Checkbox>
                </Space>
                {burnSubtitles && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                    <Select
                      size="small"
                      value={subtitleFontSize}
                      onChange={onSubtitleFontSizeChange}
                      disabled={running}
                      options={[
                        { value: 16, label: "16px" },
                        { value: 20, label: "20px" },
                        { value: 24, label: "24px" },
                        { value: 28, label: "28px" },
                        { value: 34, label: "34px" },
                      ]}
                    />
                    <Select
                      size="small"
                      value={subtitleMarginV}
                      onChange={onSubtitleMarginVChange}
                      disabled={running}
                      options={[
                        { value: 16, label: "Low" },
                        { value: 28, label: "Std" },
                        { value: 52, label: "Mid" },
                        { value: 84, label: "High" },
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </Splitter.Panel>

      <Splitter.Panel min={360}>
        <div className="timeline-pane">
        <div className="timeline-toolbar">
          <Space size={6} className="tl-left-actions">
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              {ttsLabel}
            </Tag>
            <Tag style={{ marginInlineEnd: 0 }}>
              {previewedCount}/{segments.length} previewed
            </Tag>
            {previewAllRunning ? (
              <Button
                size="small"
                danger
                icon={<PauseCircleOutlined />}
                onClick={onStopPreviewAll}
              >
                Stop Preview
              </Button>
            ) : (
              <Tooltip title="Measure Khmer TTS duration and tempo for every line before rendering">
                <Button
                  size="small"
                  icon={<CaretRightOutlined />}
                  onClick={onPreviewAll}
                  disabled={running || segments.length === 0}
                >
                  Preview All
                </Button>
              </Tooltip>
            )}
            <Tooltip title="Synthesize all Khmer lines and merge dubbed audio into MP4 (M3-M4)">
              <Button
                size="small"
                type="primary"
                icon={<PlaySquareOutlined />}
                onClick={onRenderDub}
                disabled={running || !hasVideo || segments.length === 0}
                style={{ background: "var(--success)", borderColor: "var(--success)" }}
              >
                Render Dub (M3–M4)
              </Button>
            </Tooltip>
            <Tooltip title="Jump to next line with missing text or tight timing">
              <Button
                size="small"
                icon={<WarningOutlined />}
                danger={warningCount > 0}
                onClick={onJumpNextWarning}
                disabled={segments.length === 0 || warningCount === 0}
              >
                Fix Lines: {warningCount}
              </Button>
            </Tooltip>
            {activeIndex !== null && segments[activeIndex] && (
              <Space.Compact size="small">
                <Button onClick={() => nudgeActive(-0.1)} disabled={running}>
                  -0.1s
                </Button>
                <Button disabled style={{ cursor: "default" }}>
                  #{activeIndex + 1}
                </Button>
                <Button onClick={() => nudgeActive(0.1)} disabled={running}>
                  +0.1s
                </Button>
              </Space.Compact>
            )}
          </Space>

          <Space size={8} className="tl-zoom">
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              Zoom
            </Typography.Text>
            <Slider
              min={20}
              max={120}
              step={4}
              value={pxPerSec}
              onChange={setPxPerSec}
              style={{ width: 88, margin: 0 }}
              tooltip={{ formatter: (v) => `${v}px/s` }}
            />
            <Button
              size="small"
              icon={collapsed ? <UpOutlined /> : <DownOutlined />}
              onClick={onToggleCollapse}
              title={
                collapsed
                  ? "Expand timeline dock"
                  : "Collapse timeline dock for more script height"
              }
            >
              {collapsed ? "Expand" : "Hide"}
            </Button>
          </Space>
        </div>

        {!collapsed && (
          <div className="timeline-body">
            <div className="track-labels">
              <div className="ruler-corner">{formatRulerTime(currentTime)}</div>
              <div className="track-label">
                <span className="track-dot track-dot-blue" />
                <span>Video</span>
              </div>
              <div className="track-label">
                <span className="track-dot track-dot-emerald" />
                <span>T1 Khmer Dub</span>
              </div>
            </div>

            <div className="timeline-scroll" ref={trackScrollRef}>
              <div
                className="timeline-canvas"
                style={{ width: `${trackWidth}px` }}
                onPointerDown={handleTimelinePointerDown}
              >
                <div className="timeline-ruler">
                  {ticks.map((t) => (
                    <div
                      key={t}
                      className="ruler-tick"
                      style={{ left: `${t * pxPerSec}px` }}
                    >
                      <span>{formatRulerTime(t)}</span>
                    </div>
                  ))}
                </div>

                <div className="track-lane track-lane-video">
                  {(hasVideo || maxSegmentEnd > 0) && (
                    <div
                      className="video-strip"
                      style={{
                        width: `${Math.max((videoDuration || waveformDuration || maxSegmentEnd || 10) * pxPerSec, 80)}px`,
                      }}
                    >
                      {waveformPeaks.length > 0 && (
                        <svg
                          className="video-waveform"
                          viewBox={`0 0 ${waveformPeaks.length * 4} 40`}
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          {waveformPeaks.map((peak, i) => {
                            const h = Math.max(2, peak * 34);
                            const y = (40 - h) / 2;
                            return (
                              <rect
                                key={i}
                                x={i * 4 + 0.5}
                                y={y}
                                width={2.5}
                                height={h}
                                rx={1}
                                fill="currentColor"
                              />
                            );
                          })}
                        </svg>
                      )}
                      <span className="video-strip-label">
                        Source Audio{" "}
                        {videoDuration > 0
                          ? `(${formatRulerTime(videoDuration)})`
                          : waveformDuration > 0
                            ? `(${formatRulerTime(waveformDuration)})`
                            : ""}
                      </span>
                    </div>
                  )}
                </div>

                <div className="track-lane track-lane-sub">
                  {segments.length === 0 ? (
                    <div className="timeline-empty">
                      Run &ldquo;Transcribe&rdquo; or load JSON to populate timeline clips
                    </div>
                  ) : (
                    segments.map((seg, idx) => {
                      const left = Math.max(0, seg.start * pxPerSec);
                      const width = Math.max((seg.end - seg.start) * pxPerSec, 24);
                      const palette = getSpeakerPalette(seg.speaker, speakers);
                      const warn = getSegmentWarning(seg, previewMeta[idx]);
                      const isActive = activeIndex === idx;
                      return (
                        <div
                          key={idx}
                          className={`tl-clip ${isActive ? "tl-clip-active" : ""} ${warn ? "tl-clip-warn" : ""}`}
                          style={{
                            left: `${left}px`,
                            width: `${width}px`,
                            background:
                              theme === "light" ? palette.lightBg : palette.bg,
                            borderColor: isActive
                              ? theme === "light"
                                ? "#1677ff"
                                : "#f8fafc"
                              : warn
                                ? "#faad14"
                                : palette.border,
                            color:
                              theme === "light"
                                ? palette.lightText
                                : palette.text,
                          }}
                          onPointerDown={(e) => startMoveDrag(e, idx)}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressClipClickRef.current) return;
                            onSelectSegment(idx);
                            onSeek(seg.start);
                          }}
                          title={`${seg.speaker || "SPEAKER_00"} (${seg.start.toFixed(1)}s - ${seg.end.toFixed(1)}s)${warn ? ` • ${warn}` : ""}\n${seg.km_text}`}
                        >
                          <div
                            className="tl-handle tl-handle-left"
                            onPointerDown={(e) => startTrimDrag(e, idx, "start")}
                            title="Drag to adjust start time"
                          />
                          <span className="tl-clip-text">
                            {seg.km_text.trim() ||
                              seg.source_text ||
                              `Line ${idx + 1}`}
                          </span>
                          <div
                            className="tl-handle tl-handle-right"
                            onPointerDown={(e) => startTrimDrag(e, idx, "end")}
                            title="Drag to adjust end time"
                          />
                        </div>
                      );
                    })
                  )}
                </div>

                <div
                  className="playhead"
                  style={{ left: `${currentTime * pxPerSec}px` }}
                >
                  <div className="playhead-head" />
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </Splitter.Panel>
    </Splitter>
  );
}
