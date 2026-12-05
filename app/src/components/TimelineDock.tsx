import {
  AimOutlined,
  AudioOutlined,
  CaretRightOutlined,
  CheckOutlined,
  ColumnWidthOutlined,
  DeleteOutlined,
  DownOutlined,
  FileTextOutlined,
  MergeCellsOutlined,
  MoreOutlined,
  PauseCircleOutlined,
  PlaySquareOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  ScissorOutlined,
  SlidersOutlined,
  SoundOutlined,
  StepBackwardOutlined,
  StepForwardOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UpOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Button,
  Checkbox,
  Dropdown,
  type MenuProps,
  Select,
  Slider,
  Space,
  Splitter,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BlurRegion, CutRange, PreviewMeta, Segment } from "../types";
import {
  BLUR_REGION_PRESETS,
  DEFAULT_BLUR_REGION,
  formatRulerTime,
  formatTimecode,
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
  fitGaps: boolean;
  onFitGapsChange: (val: boolean) => void;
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
  subtitleBox?: boolean;
  onSubtitleBoxChange?: (val: boolean) => void;
  subtitlePosition?: "bottom" | "top";
  onSubtitlePositionChange?: (val: "bottom" | "top") => void;
  subtitleStyle?: "classic" | "capcut" | "karaoke";
  onSubtitleStyleChange?: (val: "classic" | "capcut" | "karaoke") => void;
  blurRegion?: BlurRegion;
  onBlurRegionChange?: (val: BlurRegion) => void;
  cutRanges?: CutRange[];
  pendingCutStart?: number | null;
  cuttingVideo?: boolean;
  onMarkCutStart?: () => void;
  onMarkCutEnd?: () => void;
  onCutIntro?: () => void;
  onCutOutro?: () => void;
  onRemoveCutRange?: (idx: number) => void;
  onClearCutRanges?: () => void;
  onApplyCuts?: () => void;
  onSeek: (time: number) => void;
  onSelectSegment: (idx: number) => void;
  onUpdateSegmentTiming: (
    idx: number,
    start: number,
    end: number,
    recordHistory?: boolean,
  ) => void;
  onSplitActive?: () => void;
  onPreviewSegment?: (idx: number) => void;
  onSplitSegment?: (idx: number) => void;
  onMergeWithNext?: (idx: number) => void;
  onAddAfter?: (idx: number) => void;
  onRemoveSegment?: (idx: number) => void;
  onRenderDub: () => void;
  onJumpNextWarning: () => void;
  warningCount: number;
  previewAllRunning: boolean;
  onPreviewAll: () => void;
  onStopPreviewAll: () => void;
  mixPreviewLoading?: boolean;
  mixPreviewPlaying?: boolean;
  onPreviewMix: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  theme: "dark" | "light";
  onSaveToolDefaults?: () => void;
  onResetToolDefaults?: () => void;
}

interface DraggingClipState {
  idx: number;
  start: number;
  end: number;
}

const WaveformCanvas = memo(function WaveformCanvas({
  peaks,
  theme,
}: {
  peaks: number[];
  theme: "dark" | "light";
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const cssWidth = Math.max(
        1,
        Math.round(rect.width || canvas.clientWidth || 360),
      );
      const cssHeight = Math.max(
        1,
        Math.round(rect.height || canvas.clientHeight || 40),
      );
      // Very long timelines can be hundreds of thousands of px wide. Cap the
      // backing store so we never allocate an unusable canvas; CSS still
      // stretches it across the full strip.
      const logicalWidth = Math.min(cssWidth, 8000);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const backingWidth = Math.max(1, Math.round(logicalWidth * dpr));
      const backingHeight = Math.max(1, Math.round(cssHeight * dpr));

      if (canvas.width !== backingWidth) canvas.width = backingWidth;
      if (canvas.height !== backingHeight) canvas.height = backingHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(
        backingWidth / logicalWidth,
        0,
        0,
        backingHeight / cssHeight,
        0,
        0,
      );
      ctx.clearRect(0, 0, logicalWidth, cssHeight);

      const computedColor = getComputedStyle(canvas).color;
      ctx.fillStyle =
        computedColor && computedColor !== "rgba(0, 0, 0, 0)"
          ? computedColor
          : theme === "dark"
            ? "#3b82f6"
            : "#1677ff";

      // One crisp bar every 3 CSS px, sampling the peak data so the waveform
      // stays sharp at every zoom level instead of stretching a small canvas.
      const barStep = 3;
      const barWidth = 2;
      const barCount = Math.max(1, Math.floor(logicalWidth / barStep));
      const mid = cssHeight / 2;
      const maxBarHeight = Math.max(4, cssHeight * 0.82);

      for (let i = 0; i < barCount; i += 1) {
        const from = Math.floor((i / barCount) * peaks.length);
        const to = Math.max(
          from + 1,
          Math.floor(((i + 1) / barCount) * peaks.length),
        );
        let peak = 0;
        for (let j = from; j < to; j += 1) {
          peak = Math.max(peak, Number(peaks[j]) || 0);
        }
        const h = Math.max(2, Math.min(1, peak) * maxBarHeight);
        const x = i * barStep + (barStep - barWidth) / 2;
        const y = mid - h / 2;
        if (typeof ctx.roundRect === "function") {
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, h, 1);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, barWidth, h);
        }
      }
    };

    draw();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [peaks, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="video-waveform"
      aria-hidden="true"
    />
  );
});

const TimelineGridAndRuler = memo(function TimelineGridAndRuler({
  ticks,
  pxPerSec,
}: {
  ticks: number[];
  pxPerSec: number;
}) {
  return (
    <>
      <div className="timeline-grid" aria-hidden="true">
        {ticks.map((t) => (
          <div
            key={t}
            className="grid-line"
            style={{ left: `${t * pxPerSec}px` }}
          />
        ))}
      </div>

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
    </>
  );
});

const TimelineClipsTrack = memo(function TimelineClipsTrack({
  segments,
  speakers,
  previewMeta,
  activeIndex,
  draggingState,
  pxPerSec,
  theme,
  running,
  onStartMoveDrag,
  onStartTrimDrag,
  onClipClick,
  onClipContextMenu,
  onSeek,
  onUpdateSegmentTiming,
  onPreviewSegment,
  onSplitSegment,
  onMergeWithNext,
  onAddAfter,
  onRemoveSegment,
}: {
  segments: Segment[];
  speakers: string[];
  previewMeta: Record<number, PreviewMeta>;
  activeIndex: number | null;
  draggingState: DraggingClipState | null;
  pxPerSec: number;
  theme: "dark" | "light";
  running: boolean;
  onStartMoveDrag: (e: React.PointerEvent<HTMLDivElement>, idx: number) => void;
  onStartTrimDrag: (
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    edge: "start" | "end",
  ) => void;
  onClipClick: (idx: number, start: number) => void;
  onClipContextMenu: (idx: number) => void;
  onSeek: (time: number) => void;
  onUpdateSegmentTiming: (
    idx: number,
    start: number,
    end: number,
    recordHistory?: boolean,
  ) => void;
  onPreviewSegment?: (idx: number) => void;
  onSplitSegment?: (idx: number) => void;
  onMergeWithNext?: (idx: number) => void;
  onAddAfter?: (idx: number) => void;
  onRemoveSegment?: (idx: number) => void;
}) {
  return (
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
          const preview = previewMeta[idx];
          const warn = getSegmentWarning(seg, preview, segments[idx + 1]);
          const isActive = activeIndex === idx;
          const isDraggingThis = draggingState?.idx === idx;
          const slotDur = Math.max(0, seg.end - seg.start);
          const nudgeClip = (delta: number) => {
            const nextStart = Math.max(0, Number((seg.start + delta).toFixed(2)));
            const dur = Math.max(0.2, seg.end - seg.start);
            onUpdateSegmentTiming(idx, nextStart, Number((nextStart + dur).toFixed(2)), true);
            onSeek(nextStart);
          };
          const clipMenuItems: MenuProps["items"] = [
            {
              key: "hdr",
              label: `Line #${idx + 1} · ${seg.start.toFixed(1)}s–${seg.end.toFixed(1)}s`,
              disabled: true,
            },
            { type: "divider" },
            ...(onPreviewSegment
              ? [
                  {
                    key: "preview",
                    icon: <CaretRightOutlined />,
                    label: "Preview Khmer TTS",
                    disabled: running || !seg.km_text.trim(),
                    onClick: () => onPreviewSegment(idx),
                  },
                ]
              : []),
            {
              key: "seek",
              icon: <AimOutlined />,
              label: "Seek Playhead Here",
              onClick: () => onSeek(seg.start),
            },
            {
              key: "nudge-back",
              icon: <StepBackwardOutlined />,
              label: "Shift -0.1s",
              disabled: running,
              onClick: () => nudgeClip(-0.1),
            },
            {
              key: "nudge-fwd",
              icon: <StepForwardOutlined />,
              label: "Shift +0.1s",
              disabled: running,
              onClick: () => nudgeClip(0.1),
            },
            { type: "divider" },
            ...(onSplitSegment
              ? [
                  {
                    key: "split",
                    icon: <ScissorOutlined />,
                    label: "Split Clip",
                    disabled: running || slotDur < 0.4,
                    onClick: () => onSplitSegment(idx),
                  },
                ]
              : []),
            ...(onMergeWithNext
              ? [
                  {
                    key: "merge",
                    icon: <MergeCellsOutlined />,
                    label: "Merge with Next",
                    disabled: running || idx >= segments.length - 1,
                    onClick: () => onMergeWithNext(idx),
                  },
                ]
              : []),
            ...(onAddAfter
              ? [
                  {
                    key: "add",
                    icon: <PlusOutlined />,
                    label: "Insert Line Below",
                    disabled: running,
                    onClick: () => onAddAfter(idx),
                  },
                ]
              : []),
            ...(onRemoveSegment
              ? [
                  { type: "divider" as const },
                  {
                    key: "delete",
                    icon: <DeleteOutlined />,
                    label: "Delete Line",
                    danger: true,
                    disabled: running || segments.length <= 1,
                    onClick: () => onRemoveSegment(idx),
                  },
                ]
              : []),
          ];

          return (
            <Dropdown
              key={idx}
              trigger={["contextMenu"]}
              menu={{ items: clipMenuItems }}
            >
              <div
                className={`tl-clip ${isActive ? "tl-clip-active" : ""} ${warn ? "tl-clip-warn" : ""} ${isDraggingThis ? "tl-clip-dragging" : ""}`}
                style={{
                  left: `${left}px`,
                  width: `${width}px`,
                  background: theme === "light" ? palette.lightBg : palette.bg,
                  borderColor: isActive
                    ? theme === "light"
                      ? "#1677ff"
                      : "#f8fafc"
                    : warn
                      ? "#faad14"
                      : palette.border,
                  color: theme === "light" ? palette.lightText : palette.text,
                }}
                onPointerDown={(e) => onStartMoveDrag(e, idx)}
                onClick={(e) => {
                  e.stopPropagation();
                  onClipClick(idx, seg.start);
                }}
                onContextMenu={(e) => {
                  e.stopPropagation();
                  onClipContextMenu(idx);
                }}
                title={`#${idx + 1} · ${seg.speaker || "SPEAKER_00"} (${seg.start.toFixed(1)}s - ${seg.end.toFixed(1)}s)${warn ? ` • ${warn}` : ""}\n${seg.km_text}`}
              >
                {isDraggingThis && draggingState && (
                  <div className="tl-drag-badge">
                    {draggingState.start.toFixed(1)}s → {draggingState.end.toFixed(1)}s (
                    {(draggingState.end - draggingState.start).toFixed(1)}s)
                  </div>
                )}
                <div
                  className="tl-handle tl-handle-left"
                  onPointerDown={(e) => onStartTrimDrag(e, idx, "start")}
                  title="Drag edge to adjust start (hold Alt to unsnap)"
                >
                  <span className="tl-handle-grip" />
                </div>
                {width >= 64 && (
                  <span className="tl-clip-num">#{idx + 1}</span>
                )}
                <span className="tl-clip-text">
                  {seg.km_text.trim() || seg.source_text || `Line ${idx + 1}`}
                </span>
                {width >= 88 && preview && preview.tempo > 1.05 && (
                  <span className="tl-clip-speed">{preview.tempo.toFixed(1)}x</span>
                )}
                <div
                  className="tl-handle tl-handle-right"
                  onPointerDown={(e) => onStartTrimDrag(e, idx, "end")}
                  title="Drag edge to adjust end (hold Alt to unsnap)"
                >
                  <span className="tl-handle-grip" />
                </div>
              </div>
            </Dropdown>
          );
        })
      )}
    </div>
  );
});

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
  fitGaps,
  onFitGapsChange,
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
  subtitleBox = false,
  onSubtitleBoxChange,
  subtitlePosition = "bottom",
  onSubtitlePositionChange,
  subtitleStyle = "classic",
  onSubtitleStyleChange,
  blurRegion = DEFAULT_BLUR_REGION,
  onBlurRegionChange,
  cutRanges = [],
  pendingCutStart = null,
  cuttingVideo = false,
  onMarkCutStart,
  onMarkCutEnd,
  onCutIntro,
  onCutOutro,
  onRemoveCutRange,
  onClearCutRanges,
  onApplyCuts,
  onSeek,
  onSelectSegment,
  onUpdateSegmentTiming,
  onSplitActive,
  onPreviewSegment,
  onSplitSegment,
  onMergeWithNext,
  onAddAfter,
  onRemoveSegment,
  onRenderDub,
  onJumpNextWarning,
  warningCount,
  previewAllRunning,
  onPreviewAll,
  onStopPreviewAll,
  mixPreviewLoading = false,
  mixPreviewPlaying = false,
  onPreviewMix,
  collapsed,
  onToggleCollapse,
  theme,
  onSaveToolDefaults,
  onResetToolDefaults,
}: TimelineDockProps) {
  const [pxPerSec, setPxPerSec] = useState(56);
  const [draggingState, setDraggingState] = useState<DraggingClipState | null>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const trackScrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const suppressClipClickRef = useRef(false);
  const clipCallbacksRef = useRef({
    startMoveDrag: (_e: React.PointerEvent<HTMLDivElement>, _idx: number) => {},
    startTrimDrag: (
      _e: React.PointerEvent<HTMLDivElement>,
      _idx: number,
      _edge: "start" | "end",
    ) => {},
    onClipClick: (_idx: number, _start: number) => {},
  });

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

  useEffect(() => {
    const scroller = trackScrollRef.current;
    if (!scroller || collapsed || isScrubbing || draggingState) return;
    const playheadX = currentTime * pxPerSec;
    const viewLeft = scroller.scrollLeft;
    const viewWidth = scroller.clientWidth;
    if (viewWidth <= 0) return;

    if (playheadX > viewLeft + viewWidth * 0.88) {
      scroller.scrollLeft = Math.max(0, playheadX - viewWidth * 0.25);
    } else if (playheadX < viewLeft + 16 && viewLeft > 0) {
      scroller.scrollLeft = Math.max(0, playheadX - 48);
    }
  }, [currentTime, pxPerSec, collapsed, isScrubbing, draggingState]);

  function fitTimelineToView() {
    const scroller = trackScrollRef.current;
    const viewport = scroller?.clientWidth || 700;
    const nextZoom = Math.max(
      20,
      Math.min(160, Math.round((viewport - 24) / Math.max(totalDuration, 1))),
    );
    setPxPerSec(nextZoom);
    if (scroller) scroller.scrollLeft = 0;
  }

  function handleTimelineWheel(e: React.WheelEvent<HTMLDivElement>) {
    const scroller = trackScrollRef.current;
    if (!scroller) return;

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setPxPerSec((prev) => Math.max(20, Math.min(160, Math.round(prev * factor))));
      return;
    }

    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.scrollWidth > scroller.clientWidth) {
      e.preventDefault();
      scroller.scrollLeft += e.deltaY;
    }
  }

  function snapCandidateTime(
    rawTime: number,
    idx: number,
    altBypass: boolean,
  ): { time: number; snappedTo: number | null } {
    const rounded = Math.round(rawTime * 10) / 10;
    if (altBypass) return { time: rounded, snappedTo: null };

    const thresholdSec = Math.min(0.2, 10 / Math.max(pxPerSec, 20));
    const targets: number[] = [currentTime];
    const prev = segments[idx - 1];
    const nxt = segments[idx + 1];
    if (prev) {
      targets.push(prev.end, Number((prev.end + 0.05).toFixed(2)));
    }
    if (nxt) {
      targets.push(nxt.start, Math.max(0, Number((nxt.start - 0.05).toFixed(2))));
    }

    let bestTarget: number | null = null;
    let bestDist = thresholdSec;
    for (const target of targets) {
      const dist = Math.abs(rawTime - target);
      if (dist <= bestDist) {
        bestDist = dist;
        bestTarget = target;
      }
    }

    if (bestTarget !== null) {
      return { time: Number(bestTarget.toFixed(2)), snappedTo: bestTarget };
    }
    return { time: rounded, snappedTo: null };
  }

  function handleTimelinePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".tl-clip")) return;
    const canvas = canvasRef.current || e.currentTarget;

    const updateSeekFromClientX = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      const time = Math.min(totalDuration, Math.max(0, x / pxPerSec));
      onSeek(Number(time.toFixed(2)));
    };

    setIsScrubbing(true);
    updateSeekFromClientX(e.clientX);

    const onMove = (moveEvent: PointerEvent) => {
      updateSeekFromClientX(moveEvent.clientX);
    };

    const onUp = () => {
      setIsScrubbing(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startTrimDrag(
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    edge: "start" | "end",
  ) {
    if (e.button !== 0) return;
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

      if (edge === "start") {
        const clampedRaw = Math.max(0, Math.min(initialEnd - 0.2, initialStart + dt));
        const { time: nextStart, snappedTo } = snapCandidateTime(
          clampedRaw,
          idx,
          moveEvent.altKey,
        );
        const safeStart = Math.max(0, Math.min(initialEnd - 0.2, nextStart));
        setSnapGuideTime(snappedTo);
        setDraggingState({ idx, start: safeStart, end: initialEnd });
        onUpdateSegmentTiming(idx, safeStart, initialEnd, firstMove);
      } else {
        const clampedRaw = Math.max(
          initialStart + 0.2,
          Math.min(totalDuration, initialEnd + dt),
        );
        const { time: nextEnd, snappedTo } = snapCandidateTime(
          clampedRaw,
          idx,
          moveEvent.altKey,
        );
        const safeEnd = Math.max(
          initialStart + 0.2,
          Math.min(totalDuration, nextEnd),
        );
        setSnapGuideTime(snappedTo);
        setDraggingState({ idx, start: initialStart, end: safeEnd });
        onUpdateSegmentTiming(idx, initialStart, safeEnd, firstMove);
      }
      firstMove = false;
    };

    const onUp = () => {
      setDraggingState(null);
      setSnapGuideTime(null);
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
    if (e.button !== 0) return;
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
      const rawStart = Math.max(
        0,
        Math.min(totalDuration - duration, initialStart + dt),
      );
      const { time: nextStart, snappedTo } = snapCandidateTime(
        rawStart,
        idx,
        moveEvent.altKey,
      );
      const safeStart = Math.max(0, Math.min(totalDuration - duration, nextStart));
      const safeEnd = Number((safeStart + duration).toFixed(2));
      setSnapGuideTime(snappedTo);
      setDraggingState({ idx, start: safeStart, end: safeEnd });
      onUpdateSegmentTiming(idx, safeStart, safeEnd, firstMove);
      firstMove = false;
    };

    const onUp = () => {
      setDraggingState(null);
      setSnapGuideTime(null);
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

  clipCallbacksRef.current = {
    startMoveDrag,
    startTrimDrag,
    onClipClick: (idx, start) => {
      if (suppressClipClickRef.current) return;
      onSelectSegment(idx);
      onSeek(start);
    },
  };

  const handleClipMoveDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, idx: number) => {
      clipCallbacksRef.current.startMoveDrag(e, idx);
    },
    [],
  );

  const handleClipTrimDrag = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      idx: number,
      edge: "start" | "end",
    ) => {
      clipCallbacksRef.current.startTrimDrag(e, idx, edge);
    },
    [],
  );

  const handleClipClick = useCallback((idx: number, start: number) => {
    clipCallbacksRef.current.onClipClick(idx, start);
  }, []);

  const handleClipContextMenu = useCallback(
    (idx: number) => {
      onSelectSegment(idx);
    },
    [onSelectSegment],
  );

  const toolsMenuItems: MenuProps["items"] = useMemo(
    () => [
      {
        key: "presets-hdr",
        type: "group",
        label: "Quick Mix Presets",
        children: [
          {
            key: "preset-clean",
            icon: bgVolume === 0 ? <CheckOutlined /> : <SoundOutlined />,
            label: "Clean Khmer Voice (0% Original)",
            disabled: running,
            onClick: () => {
              onBgVolumeChange(0);
              onDuckChange(false);
              onRemoveVocalsChange(false);
            },
          },
          {
            key: "preset-music",
            icon:
              bgVolume > 0 && removeVocals && duck ? (
                <CheckOutlined />
              ) : (
                <AudioOutlined />
              ),
            label: "Music Bed (25% · Remove Vocals · Duck)",
            disabled: running,
            onClick: () => {
              onBgVolumeChange(0.25);
              onRemoveVocalsChange(true);
              onDuckChange(true);
            },
          },
          {
            key: "preset-balanced",
            icon:
              bgVolume > 0 && !removeVocals && duck ? (
                <CheckOutlined />
              ) : (
                <ThunderboltOutlined />
              ),
            label: "Balanced Original (15% · Auto-Duck)",
            disabled: running,
            onClick: () => {
              onBgVolumeChange(0.15);
              onRemoveVocalsChange(false);
              onDuckChange(true);
            },
          },
        ],
      },
      { type: "divider" },
      {
        key: "toggles-hdr",
        type: "group",
        label: "Studio Tool Toggles",
        children: [
          {
            key: "toggle-duck",
            icon: bgVolume > 0 && duck ? <CheckOutlined /> : undefined,
            label: "Auto-Duck Background",
            disabled: running,
            onClick: () => {
              const next = !(bgVolume > 0 && duck);
              if (next && bgVolume === 0) onBgVolumeChange(0.15);
              onDuckChange(next);
            },
          },
          {
            key: "toggle-vocals",
            icon: bgVolume > 0 && removeVocals ? <CheckOutlined /> : undefined,
            label: "Remove Original Vocals",
            disabled: running,
            onClick: () => {
              const next = !(bgVolume > 0 && removeVocals);
              if (next && bgVolume === 0) onBgVolumeChange(0.25);
              onRemoveVocalsChange(next);
            },
          },
          {
            key: "toggle-norm",
            icon: normalizeDub ? <CheckOutlined /> : undefined,
            label: "Normalize Dub (-16 LUFS)",
            disabled: running,
            onClick: () => onNormalizeDubChange(!normalizeDub),
          },
          {
            key: "toggle-gaps",
            icon: fitGaps ? <CheckOutlined /> : undefined,
            label: "Auto-Borrow Gaps",
            disabled: running,
            onClick: () => onFitGapsChange(!fitGaps),
          },
          {
            key: "toggle-burn",
            icon: burnSubtitles ? <CheckOutlined /> : undefined,
            label: "Burn Khmer Subtitles",
            disabled: running,
            onClick: () => onBurnSubtitlesChange(!burnSubtitles),
          },
        ],
      },
      ...(onSaveToolDefaults || onResetToolDefaults
        ? [
            { type: "divider" as const },
            ...(onSaveToolDefaults
              ? [
                  {
                    key: "save-defaults",
                    icon: <SaveOutlined />,
                    label: "Save Current Settings as Default",
                    disabled: running,
                    onClick: onSaveToolDefaults,
                  },
                ]
              : []),
            ...(onResetToolDefaults
              ? [
                  {
                    key: "reset-defaults",
                    icon: <ReloadOutlined />,
                    label: "Reset Tools to Defaults",
                    disabled: running,
                    onClick: onResetToolDefaults,
                  },
                ]
              : []),
          ]
        : []),
    ],
    [
      bgVolume,
      removeVocals,
      duck,
      normalizeDub,
      fitGaps,
      burnSubtitles,
      running,
      onBgVolumeChange,
      onDuckChange,
      onRemoveVocalsChange,
      onNormalizeDubChange,
      onFitGapsChange,
      onBurnSubtitlesChange,
      onSaveToolDefaults,
      onResetToolDefaults,
    ],
  );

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
      <Splitter.Panel defaultSize={300} min={200} max={420} collapsible>
        <Dropdown trigger={["contextMenu"]} menu={{ items: toolsMenuItems }}>
          <aside className="tools-panel">
            <div className="tools-header">
              <span className="tools-title">STUDIO MIX &amp; TOOLS</span>
              <Space size={2} className="tools-header-actions">
                {activeToolsCount > 0 && (
                  <Tag
                    color="blue"
                    className="tools-active-count"
                    style={{
                      marginInlineEnd: 2,
                      fontSize: 10,
                      lineHeight: "16px",
                      paddingInline: 5,
                    }}
                  >
                    {activeToolsCount} on
                  </Tag>
                )}
                {onSaveToolDefaults && (
                  <Tooltip title="Save current video & tool settings as default">
                    <Button
                      size="small"
                      type="text"
                      className="tools-header-btn tools-header-btn-secondary"
                      icon={<SaveOutlined />}
                      disabled={running}
                      onClick={onSaveToolDefaults}
                      aria-label="Save tool defaults"
                    />
                  </Tooltip>
                )}
                {onResetToolDefaults && (
                  <Tooltip title="Reset video & tool settings to factory defaults">
                    <Button
                      size="small"
                      type="text"
                      className="tools-header-btn tools-header-btn-secondary"
                      icon={<ReloadOutlined />}
                      disabled={running}
                      onClick={onResetToolDefaults}
                      aria-label="Reset tool defaults"
                    />
                  </Tooltip>
                )}
                <Dropdown
                  trigger={["click"]}
                  placement="topRight"
                  menu={{ items: toolsMenuItems }}
                >
                  <Button
                    size="small"
                    type="text"
                    className="tools-header-btn"
                    icon={<MoreOutlined />}
                    disabled={running}
                    aria-label="Mix presets and tools menu"
                    title="Mix presets & tools menu (or right-click panel)"
                  />
                </Dropdown>
              </Space>
            </div>

          {!collapsed && (
            <div className="tools-grid">
              <div className={`tool-card ${bgVolume > 0 ? "tool-active" : ""}`}>
                <div className="tool-card-top">
                  <SoundOutlined />
                  <span title="Original audio mix level">Original</span>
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
                  <span className="tool-sub" title="Normalize dubbed speech to -16 LUFS">
                    Normalize
                  </span>
                  <Switch
                    size="small"
                    checked={normalizeDub}
                    disabled={running}
                    onChange={onNormalizeDubChange}
                  />
                </div>
                <div className="tool-card-top" style={{ justifyContent: "space-between" }}>
                  <span className="tool-sub" title="Borrow nearby gaps to avoid speeding up the voice">
                    Fit Gaps
                  </span>
                  <Switch
                    size="small"
                    checked={fitGaps}
                    disabled={running}
                    onChange={onFitGapsChange}
                  />
                </div>
              </div>

              <div
                className={`tool-card ${bgVolume > 0 && duck ? "tool-active-cyan" : ""}`}
                title="Lower the original audio automatically whenever Khmer speech plays"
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
              </div>

              <div
                className={`tool-card ${bgVolume > 0 && removeVocals ? "tool-active-cyan" : ""}`}
                title="Remove the original speech and keep only music and sound effects"
              >
                <div className="tool-card-top">
                  <AudioOutlined />
                  <span title="Remove the original speech and keep music and sound effects">
                    Mute Speech
                  </span>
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
                {diarize && (
                  <Select
                    size="small"
                    value={numSpeakers}
                    onChange={onNumSpeakersChange}
                    disabled={running}
                    style={{ width: "100%" }}
                    options={[
                      { value: "", label: "Auto speakers" },
                      { value: "2", label: "2 speakers" },
                      { value: "3", label: "3 speakers" },
                      { value: "4", label: "4 speakers" },
                    ]}
                  />
                )}
              </div>

              {onMarkCutStart && (
                <div
                  className={`tool-card ${cutRanges.length > 0 || pendingCutStart !== null ? "tool-active" : ""}`}
                  title="Mark unwanted parts (intro, outro, dead air) to cut from the video"
                >
                  <div className="tool-card-top">
                    <ScissorOutlined />
                    <span>Cut Parts</span>
                    {cutRanges.length > 0 && (
                      <Tag
                        color="error"
                        style={{
                          marginLeft: "auto",
                          marginInlineEnd: 0,
                          fontSize: 10,
                          lineHeight: "16px",
                          paddingInline: 5,
                        }}
                      >
                        -{cutRanges.reduce((sum, r) => sum + Math.max(0, r.end - r.start), 0).toFixed(1)}s
                      </Tag>
                    )}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                    <Button
                      size="small"
                      type={pendingCutStart !== null ? "primary" : "default"}
                      ghost={pendingCutStart !== null}
                      disabled={running || cuttingVideo || !hasVideo}
                      style={{ fontSize: 10, height: 22, paddingInline: 4 }}
                      onClick={onMarkCutStart}
                      title="Set cut start at current playhead"
                    >
                      {pendingCutStart !== null ? `In ${formatTimecode(pendingCutStart)}` : "Cut In"}
                    </Button>
                    <Button
                      size="small"
                      disabled={
                        running ||
                        cuttingVideo ||
                        !hasVideo ||
                        pendingCutStart === null ||
                        Math.abs(currentTime - pendingCutStart) < 0.1
                      }
                      style={{ fontSize: 10, height: 22, paddingInline: 4 }}
                      onClick={onMarkCutEnd}
                      title="Set cut end at current playhead"
                    >
                      Cut Out
                    </Button>
                    <Button
                      size="small"
                      disabled={running || cuttingVideo || !hasVideo || currentTime < 0.2}
                      style={{ fontSize: 10, height: 22, paddingInline: 4 }}
                      onClick={onCutIntro}
                      title="Cut from 0:00 up to current playhead"
                    >
                      Cut Intro
                    </Button>
                    <Button
                      size="small"
                      disabled={
                        running ||
                        cuttingVideo ||
                        !hasVideo ||
                        (videoDuration || waveformDuration) - currentTime < 0.2
                      }
                      style={{ fontSize: 10, height: 22, paddingInline: 4 }}
                      onClick={onCutOutro}
                      title="Cut from current playhead to end of video"
                    >
                      Cut Outro
                    </Button>
                  </div>
                  {cutRanges.length > 0 && (
                    <>
                      <div className="cut-chip-list">
                        {cutRanges.map((r, idx) => (
                          <span key={`${r.start}-${r.end}-${idx}`} className="cut-chip">
                            {formatTimecode(r.start)}–{formatTimecode(r.end)}
                            <button
                              type="button"
                              aria-label={`Remove cut ${idx + 1}`}
                              disabled={running || cuttingVideo}
                              onClick={() => onRemoveCutRange?.(idx)}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <Button
                          size="small"
                          type="primary"
                          danger
                          loading={cuttingVideo}
                          disabled={running || !hasVideo}
                          style={{ flex: 1, fontSize: 10.5, height: 24 }}
                          onClick={onApplyCuts}
                        >
                          Apply Cuts ({cutRanges.length})
                        </Button>
                        <Button
                          size="small"
                          disabled={running || cuttingVideo}
                          style={{ fontSize: 10.5, height: 24, paddingInline: 6 }}
                          onClick={onClearCutRanges}
                        >
                          Clear
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div
                className={`tool-card ${subtitleFormat !== "none" || burnSubtitles ? "tool-active" : ""}`}
              >
                <div className="tool-card-top">
                  <FileTextOutlined />
                  <span>Subtitles</span>
                  <Switch
                    size="small"
                    checked={burnSubtitles}
                    disabled={running}
                    style={{ marginLeft: "auto" }}
                    onChange={onBurnSubtitlesChange}
                    title="Burn Khmer subtitles into the exported video"
                  />
                </div>
                <Select
                  size="small"
                  value={subtitleFormat}
                  onChange={onSubtitleFormatChange}
                  disabled={running}
                  style={{ width: "100%" }}
                  options={[
                    { value: "none", label: "None" },
                    { value: "srt", label: "Export .SRT" },
                    { value: "vtt", label: "Export .VTT" },
                  ]}
                />
                {(subtitleFormat !== "none" || burnSubtitles) && (
                  <Checkbox
                    checked={dualSubtitles}
                    onChange={(e) => onDualSubtitlesChange(e.target.checked)}
                    disabled={running}
                  >
                    <span style={{ fontSize: 11 }}>Show source + Khmer</span>
                  </Checkbox>
                )}
                {burnSubtitles && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {(
                        [
                          { key: "cinema", label: "Cinema", size: 20, margin: 28, pos: "bottom" as const, box: false, style: "classic" as const },
                          { key: "mask", label: "Mask", size: 20, margin: 28, pos: "bottom" as const, box: true, style: "classic" as const },
                          { key: "top", label: "Top", size: 20, margin: 16, pos: "top" as const, box: true, style: "classic" as const },
                          { key: "capcut", label: "CapCut", size: 24, margin: 36, pos: "bottom" as const, box: false, style: "capcut" as const },
                          { key: "karaoke", label: "Karaoke", size: 24, margin: 36, pos: "bottom" as const, box: true, style: "karaoke" as const },
                        ] as const
                      ).map((preset) => {
                        const active =
                          subtitleStyle === preset.style &&
                          (preset.style !== "classic" ||
                            (subtitleFontSize === preset.size &&
                              subtitleMarginV === preset.margin &&
                              subtitlePosition === preset.pos &&
                              subtitleBox === preset.box));
                        return (
                          <Button
                            key={preset.key}
                            size="small"
                            type={active ? "primary" : "default"}
                            ghost={active}
                            disabled={running}
                            style={{ flex: "1 1 30%", fontSize: 10, paddingInline: 4, height: 22 }}
                            onClick={() => {
                              onSubtitleFontSizeChange(preset.size);
                              onSubtitleMarginVChange(preset.margin);
                              onSubtitlePositionChange?.(preset.pos);
                              onSubtitleBoxChange?.(preset.box);
                              onSubtitleStyleChange?.(preset.style);
                            }}
                          >
                            {preset.label}
                          </Button>
                        );
                      })}
                    </div>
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
                      {onSubtitlePositionChange && (
                        <Select
                          size="small"
                          value={subtitlePosition}
                          onChange={onSubtitlePositionChange}
                          disabled={running}
                          options={[
                            { value: "bottom", label: "Bottom" },
                            { value: "top", label: "Top" },
                          ]}
                        />
                      )}
                      {onSubtitleBoxChange && (
                        <Checkbox
                          checked={subtitleBox}
                          onChange={(e) => onSubtitleBoxChange(e.target.checked)}
                          disabled={running}
                        >
                          <span style={{ fontSize: 11 }}>Mask Box</span>
                        </Checkbox>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {onBlurRegionChange && (
                <div
                  className={`tool-card ${blurRegion.enabled ? "tool-active" : ""}`}
                  title="Blur or cover original hardcoded subtitles or channel logos before burning Khmer captions"
                >
                  <div className="tool-card-top">
                    <AimOutlined />
                    <span>Cover Sub/Logo</span>
                    <Switch
                      size="small"
                      checked={blurRegion.enabled}
                      disabled={running}
                      style={{ marginLeft: "auto" }}
                      onChange={(checked) =>
                        onBlurRegionChange({ ...blurRegion, enabled: checked })
                      }
                    />
                  </div>
                  {blurRegion.enabled && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", gap: 3 }}>
                        {BLUR_REGION_PRESETS.map((preset) => (
                          <Button
                            key={preset.key}
                            size="small"
                            disabled={running}
                            style={{ flex: 1, fontSize: 9.5, paddingInline: 3, height: 21 }}
                            onClick={() =>
                              onBlurRegionChange({
                                ...blurRegion,
                                x: preset.x,
                                y: preset.y,
                                w: preset.w,
                                h: preset.h,
                              })
                            }
                          >
                            {preset.label}
                          </Button>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        {(["blur", "solid"] as const).map((mode) => (
                          <Button
                            key={mode}
                            size="small"
                            type={blurRegion.mode === mode ? "primary" : "default"}
                            ghost={blurRegion.mode === mode}
                            disabled={running}
                            style={{ flex: 1, fontSize: 10, height: 21 }}
                            onClick={() => onBlurRegionChange({ ...blurRegion, mode })}
                          >
                            {mode === "blur" ? "Blur" : "Solid Bar"}
                          </Button>
                        ))}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <div>
                          <div className="tool-sub" style={{ fontSize: 10 }}>
                            Y {Math.round(blurRegion.y * 100)}%
                          </div>
                          <Slider
                            min={0}
                            max={92}
                            step={1}
                            value={Math.round(blurRegion.y * 100)}
                            disabled={running}
                            onChange={(v) => {
                              const y = v / 100;
                              onBlurRegionChange({
                                ...blurRegion,
                                y,
                                h: Math.min(blurRegion.h, Math.max(0.04, 1 - y)),
                              });
                            }}
                            style={{ margin: "2px 4px" }}
                          />
                        </div>
                        <div>
                          <div className="tool-sub" style={{ fontSize: 10 }}>
                            H {Math.round(blurRegion.h * 100)}%
                          </div>
                          <Slider
                            min={4}
                            max={40}
                            step={1}
                            value={Math.round(blurRegion.h * 100)}
                            disabled={running}
                            onChange={(v) => {
                              const h = Math.min(v / 100, Math.max(0.04, 1 - blurRegion.y));
                              onBlurRegionChange({ ...blurRegion, h });
                            }}
                            style={{ margin: "2px 4px" }}
                          />
                        </div>
                        <div>
                          <div className="tool-sub" style={{ fontSize: 10 }}>
                            X {Math.round(blurRegion.x * 100)}%
                          </div>
                          <Slider
                            min={0}
                            max={90}
                            step={1}
                            value={Math.round(blurRegion.x * 100)}
                            disabled={running}
                            onChange={(v) => {
                              const x = v / 100;
                              onBlurRegionChange({
                                ...blurRegion,
                                x,
                                w: Math.min(blurRegion.w, Math.max(0.06, 1 - x)),
                              });
                            }}
                            style={{ margin: "2px 4px" }}
                          />
                        </div>
                        <div>
                          <div className="tool-sub" style={{ fontSize: 10 }}>
                            W {Math.round(blurRegion.w * 100)}%
                          </div>
                          <Slider
                            min={6}
                            max={100}
                            step={1}
                            value={Math.round(blurRegion.w * 100)}
                            disabled={running}
                            onChange={(v) => {
                              const w = Math.min(v / 100, Math.max(0.06, 1 - blurRegion.x));
                              onBlurRegionChange({ ...blurRegion, w });
                            }}
                            style={{ margin: "2px 4px" }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          </aside>
        </Dropdown>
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
            <Tooltip title="Hear audio-only Khmer dub + background mix without encoding MP4">
              <Button
                size="small"
                icon={mixPreviewPlaying ? <PauseCircleOutlined /> : <SoundOutlined />}
                type={mixPreviewPlaying ? "primary" : "default"}
                loading={mixPreviewLoading}
                onClick={onPreviewMix}
                disabled={running || !hasVideo || segments.length === 0}
              >
                {mixPreviewPlaying ? "Stop Mix" : "Preview Mix"}
              </Button>
            </Tooltip>
            <Tooltip title="Synthesize all Khmer lines and merge the dubbed audio into an MP4">
              <Button
                size="small"
                type="primary"
                icon={<PlaySquareOutlined />}
                onClick={onRenderDub}
                disabled={running || !hasVideo || segments.length === 0}
              >
                Render Dub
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
                {onSplitActive && (
                  <Tooltip title="Split selected line at playhead (or midpoint)">
                    <Button
                      icon={<ScissorOutlined />}
                      onClick={onSplitActive}
                      disabled={
                        running ||
                        segments[activeIndex].end - segments[activeIndex].start < 0.4
                      }
                    />
                  </Tooltip>
                )}
              </Space.Compact>
            )}
          </Space>

          <Space size={6} className="tl-zoom">
            <Tooltip title="Fit entire video into timeline">
              <Button
                size="small"
                icon={<ColumnWidthOutlined />}
                onClick={fitTimelineToView}
              >
                Fit
              </Button>
            </Tooltip>
            <Slider
              min={20}
              max={160}
              step={4}
              value={pxPerSec}
              onChange={setPxPerSec}
              style={{ width: 82, margin: 0 }}
              tooltip={{ formatter: (v) => `${v}px/s (Ctrl+Wheel)` }}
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
              <div className="ruler-corner">{formatTimecode(currentTime)}</div>
              <div className="track-label">
                <span className="track-dot track-dot-blue" />
                <span>Audio</span>
              </div>
              <div className="track-label">
                <span className="track-dot track-dot-emerald" />
                <span>T1 Khmer Dub</span>
              </div>
            </div>

            <div
              className="timeline-scroll"
              ref={trackScrollRef}
              onWheel={handleTimelineWheel}
            >
              <div
                ref={canvasRef}
                className="timeline-canvas"
                style={{ width: `${trackWidth}px` }}
                onPointerDown={handleTimelinePointerDown}
              >
                <TimelineGridAndRuler ticks={ticks} pxPerSec={pxPerSec} />

                <div className="track-lane track-lane-video">
                  {(hasVideo || maxSegmentEnd > 0) && (
                    <div
                      className="video-strip"
                      style={{
                        width: `${Math.max((videoDuration || waveformDuration || maxSegmentEnd || 10) * pxPerSec, 80)}px`,
                      }}
                    >
                      <div
                        className="video-played-overlay"
                        style={{
                          width: `${Math.min(100, Math.max(0, (currentTime / Math.max(videoDuration || waveformDuration || maxSegmentEnd || 1, 0.1)) * 100))}%`,
                        }}
                      />
                      <div className="video-centerline" />
                      {waveformPeaks.length > 0 && (
                        <WaveformCanvas peaks={waveformPeaks} theme={theme} />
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

                <TimelineClipsTrack
                  segments={segments}
                  speakers={speakers}
                  previewMeta={previewMeta}
                  activeIndex={activeIndex}
                  draggingState={draggingState}
                  pxPerSec={pxPerSec}
                  theme={theme}
                  running={running}
                  onStartMoveDrag={handleClipMoveDrag}
                  onStartTrimDrag={handleClipTrimDrag}
                  onClipClick={handleClipClick}
                  onClipContextMenu={handleClipContextMenu}
                  onSeek={onSeek}
                  onUpdateSegmentTiming={onUpdateSegmentTiming}
                  onPreviewSegment={onPreviewSegment}
                  onSplitSegment={onSplitSegment}
                  onMergeWithNext={onMergeWithNext}
                  onAddAfter={onAddAfter}
                  onRemoveSegment={onRemoveSegment}
                />

                {cutRanges.map((r, idx) => (
                  <div
                    key={`cut-ov-${r.start}-${r.end}-${idx}`}
                    className="timeline-cut-overlay"
                    style={{
                      left: `${r.start * pxPerSec}px`,
                      width: `${Math.max(4, (r.end - r.start) * pxPerSec)}px`,
                    }}
                  />
                ))}

                {pendingCutStart !== null && (
                  <div
                    className="timeline-cut-in-marker"
                    style={{ left: `${pendingCutStart * pxPerSec}px` }}
                  />
                )}

                {snapGuideTime !== null && (
                  <div
                    className="snap-guide"
                    style={{ left: `${snapGuideTime * pxPerSec}px` }}
                  />
                )}

                <div
                  className={`playhead ${isScrubbing ? "playhead-scrubbing" : ""}`}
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
