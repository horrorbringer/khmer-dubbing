import { Button, Typography } from "antd";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PreviewMeta, Segment } from "../types";
import { ScriptRow } from "./ScriptRow";
import { TableEmptyAndLoading } from "./TableEmptyAndLoading";

const VIRTUALIZE_THRESHOLD = 35;
const ESTIMATED_ROW_HEIGHT = 114;
const OVERSCAN_PX = 520;

export interface FilteredRowItem {
  seg: Segment;
  idx: number;
}

export interface VirtualizedScriptListHandle {
  scrollToSegment: (idx: number) => void;
}

interface VirtualizedScriptListProps {
  segments: Segment[];
  filteredRows: FilteredRowItem[];
  speakers: string[];
  speakerVoices: Record<string, string>;
  ttsVoice: string;
  previewMeta: Record<number, PreviewMeta>;
  activeIndex: number | null;
  currentTime: number;
  running: boolean;
  retranslating: boolean;
  previewingIdx: number | null;
  retranslatingIdx: number | null;
  ttsBackend: string;
  translateBackend: string;
  translatedJsonPath: string;
  videoPath: string;
  currentStep: number;
  statusLabel: string;
  latestLog: string;
  runningMode?: "prepare" | "render" | "full" | null;
  liveProgressPct?: number;
  liveStageDetail?: string | null;
  elapsedSec?: number;
  onPickVideo: () => void;
  onTranscribe: () => void;
  onLoadJson: () => void;
  onImportSubtitle?: () => void;
  onOpenLogs: () => void;
  onResetFilters: () => void;
  onSelect: (idx: number) => void;
  onUpdateSegment: (
    idx: number,
    patch: Partial<Segment>,
    recordHistory?: boolean,
  ) => void;
  onSeek: (time: number) => void;
  onSpeakerVoiceChange: (speaker: string, voice: string) => void;
  onPreviewSegment: (idx: number) => void;
  onRetranslateSegment: (idx: number) => void;
  onSplitSegment?: (idx: number) => void;
  onMergeWithNext?: (idx: number) => void;
  onAddAfter: (idx: number) => void;
  onRemoveSegment: (idx: number) => void;
}

function findOffsetIndex(offsets: number[], targetY: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= targetY) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Windowed container for transcript rows so long videos (hundreds of lines)
 * keep only visible rows + overscan mounted in the DOM.
 */
export const VirtualizedScriptList = forwardRef<
  VirtualizedScriptListHandle,
  VirtualizedScriptListProps
>(function VirtualizedScriptList(
  {
    segments,
    filteredRows,
    speakers,
    speakerVoices,
    ttsVoice,
    previewMeta,
    activeIndex,
    currentTime,
    running,
    retranslating,
    previewingIdx,
    retranslatingIdx,
    ttsBackend,
    translateBackend,
    translatedJsonPath,
    videoPath,
    currentStep,
    statusLabel,
    latestLog,
    runningMode,
    liveProgressPct,
    liveStageDetail,
    elapsedSec,
    onPickVideo,
    onTranscribe,
    onLoadJson,
    onImportSubtitle,
    onOpenLogs,
    onResetFilters,
    onSelect,
    onUpdateSegment,
    onSeek,
    onSpeakerVoiceChange,
    onPreviewSegment,
    onRetranslateSegment,
    onSplitSegment,
    onMergeWithNext,
    onAddAfter,
    onRemoveSegment,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const rowHeightsRef = useRef<Map<number, number>>(new Map());
  const rafScrollRef = useRef<number | null>(null);

  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);
  const [measureVersion, setMeasureVersion] = useState(0);

  const useVirtualization = filteredRows.length > VIRTUALIZE_THRESHOLD;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const nextH = el.clientHeight;
      if (nextH > 0) setViewportHeight(nextH);
    };
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (rafScrollRef.current !== null) {
        window.cancelAnimationFrame(rafScrollRef.current);
      }
    };
  }, []);

  // Drop stale measured heights when segment count changes noticeably.
  useEffect(() => {
    const map = rowHeightsRef.current;
    for (const key of map.keys()) {
      if (key >= segments.length) map.delete(key);
    }
  }, [segments.length]);

  const handleScroll = useCallback(() => {
    if (!useVirtualization || rafScrollRef.current !== null) return;
    rafScrollRef.current = window.requestAnimationFrame(() => {
      rafScrollRef.current = null;
      const el = containerRef.current;
      if (el) setScrollTop(el.scrollTop);
    });
  }, [useVirtualization]);

  const registerRowRef = useCallback(
    (idx: number, el: HTMLDivElement | null) => {
      rowRefs.current[idx] = el;
      if (!el) return;
      const measured = el.offsetHeight;
      if (measured > 20) {
        const prev = rowHeightsRef.current.get(idx);
        if (prev === undefined || Math.abs(prev - measured) > 2) {
          rowHeightsRef.current.set(idx, measured);
          setMeasureVersion((v) => v + 1);
        }
      }
    },
    [],
  );

  const offsets = useMemo(() => {
    if (!useVirtualization) return [];
    const list = new Array<number>(filteredRows.length + 1);
    list[0] = 0;
    for (let i = 0; i < filteredRows.length; i += 1) {
      const rowIdx = filteredRows[i].idx;
      const h = rowHeightsRef.current.get(rowIdx) ?? ESTIMATED_ROW_HEIGHT;
      list[i + 1] = list[i] + h;
    }
    return list;
    // measureVersion forces offset recalculation after newly mounted rows measure
  }, [useVirtualization, filteredRows, measureVersion]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToSegment: (idx: number) => {
        const mountedEl = rowRefs.current[idx];
        if (mountedEl) {
          mountedEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        const scroller = containerRef.current;
        if (!scroller || !useVirtualization) return;
        const pos = filteredRows.findIndex((item) => item.idx === idx);
        if (pos < 0 || pos >= offsets.length) return;
        const top = Math.max(0, offsets[pos] - 32);
        scroller.scrollTo({ top, behavior: "smooth" });
      },
    }),
    [filteredRows, offsets, useVirtualization],
  );

  const { visibleRows, topSpacerPx, bottomSpacerPx } = useMemo(() => {
    if (!useVirtualization) {
      return {
        visibleRows: filteredRows,
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      };
    }
    const total = offsets[offsets.length - 1] ?? 0;
    const minY = Math.max(0, scrollTop - OVERSCAN_PX);
    const maxY = scrollTop + viewportHeight + OVERSCAN_PX;
    const startPos = findOffsetIndex(offsets, minY);
    const endPos = Math.min(
      filteredRows.length,
      findOffsetIndex(offsets, maxY) + 1,
    );
    const topPx = offsets[startPos] ?? 0;
    const bottomPx = Math.max(0, total - (offsets[endPos] ?? total));
    return {
      visibleRows: filteredRows.slice(startPos, endPos),
      topSpacerPx: topPx,
      bottomSpacerPx: bottomPx,
    };
  }, [useVirtualization, filteredRows, offsets, scrollTop, viewportHeight]);

  const canRetranslate = Boolean(translatedJsonPath);
  const canDelete = segments.length > 1;

  return (
    <div ref={containerRef} className="table-body" onScroll={handleScroll}>
      {segments.length === 0 ? (
        <TableEmptyAndLoading
          running={running}
          videoPath={videoPath}
          currentStep={currentStep}
          statusLabel={statusLabel}
          latestLog={latestLog}
          runningMode={runningMode}
          liveProgressPct={liveProgressPct}
          liveStageDetail={liveStageDetail}
          elapsedSec={elapsedSec}
          onPickVideo={onPickVideo}
          onTranscribe={onTranscribe}
          onLoadJson={onLoadJson}
          onImportSubtitle={onImportSubtitle}
          onOpenLogs={onOpenLogs}
        />
      ) : filteredRows.length === 0 ? (
        <div className="table-empty-card">
          <Typography.Text strong>
            No lines match your current filter.
          </Typography.Text>
          <Button size="small" onClick={onResetFilters}>
            Reset filters
          </Button>
        </div>
      ) : (
        <>
          {topSpacerPx > 0 && (
            <div style={{ height: `${topSpacerPx}px` }} aria-hidden="true" />
          )}
          {visibleRows.map(({ seg, idx }) => (
            <ScriptRow
              key={idx}
              idx={idx}
              seg={seg}
              nextSeg={segments[idx + 1]}
              speakers={speakers}
              speakerVoice={
                speakerVoices[seg.speaker || "SPEAKER_00"] || ttsVoice
              }
              preview={previewMeta[idx]}
              isActive={activeIndex === idx}
              isPlayingAtPlayhead={
                currentTime >= seg.start && currentTime <= seg.end
              }
              running={running}
              retranslating={retranslating}
              isPreviewLoading={previewingIdx === idx}
              isRetranslateLoading={retranslating && retranslatingIdx === idx}
              ttsBackend={ttsBackend}
              translateBackend={translateBackend}
              canRetranslate={canRetranslate}
              canDelete={canDelete}
              canMergeNext={idx < segments.length - 1}
              registerRowRef={registerRowRef}
              onSelect={onSelect}
              onUpdateSegment={onUpdateSegment}
              onSeek={onSeek}
              onSpeakerVoiceChange={onSpeakerVoiceChange}
              onPreviewSegment={onPreviewSegment}
              onRetranslateSegment={onRetranslateSegment}
              onSplitSegment={onSplitSegment}
              onMergeWithNext={onMergeWithNext}
              onAddAfter={onAddAfter}
              onRemoveSegment={onRemoveSegment}
            />
          ))}
          {bottomSpacerPx > 0 && (
            <div style={{ height: `${bottomSpacerPx}px` }} aria-hidden="true" />
          )}
        </>
      )}
    </div>
  );
});
