import {
  AimOutlined,
  CaretRightOutlined,
  DeleteOutlined,
  MergeCellsOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  ScissorOutlined,
  SlidersOutlined,
  TranslationOutlined,
} from "@ant-design/icons";
import {
  Badge,
  Button,
  Dropdown,
  Input,
  InputNumber,
  type MenuProps,
  Popover,
  Select,
  Slider,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { memo, useCallback, useMemo } from "react";
import type { PreviewMeta, Segment } from "../types";
import {
  EDGE_VOICES,
  getSegmentWarning,
  getSpeakerPalette,
} from "../types";

const EDGE_VOICE_OPTIONS = EDGE_VOICES.map((v) => ({
  value: v.id,
  label: v.label,
}));

export interface ScriptRowProps {
  idx: number;
  seg: Segment;
  nextSeg?: Segment;
  speakers: string[];
  speakerVoice: string;
  preview?: PreviewMeta;
  isActive: boolean;
  isPlayingAtPlayhead: boolean;
  running: boolean;
  retranslating: boolean;
  isPreviewLoading: boolean;
  isRetranslateLoading: boolean;
  ttsBackend: string;
  translateBackend: string;
  canRetranslate: boolean;
  canDelete: boolean;
  canMergeNext?: boolean;
  registerRowRef: (idx: number, el: HTMLDivElement | null) => void;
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

/**
 * Memoized script row component so `<video onTimeUpdate>` playback ticks only
 * re-render rows whose playhead highlight actually changed.
 */
export const ScriptRow = memo(function ScriptRow({
  idx,
  seg,
  nextSeg,
  speakers,
  speakerVoice,
  preview,
  isActive,
  isPlayingAtPlayhead,
  running,
  retranslating,
  isPreviewLoading,
  isRetranslateLoading,
  ttsBackend,
  translateBackend,
  canRetranslate,
  canDelete,
  canMergeNext = false,
  registerRowRef,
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
}: ScriptRowProps) {
  const warning = getSegmentWarning(seg, preview, nextSeg);
  const slotDur = Math.max(0, seg.end - seg.start);
  const speakerKey = seg.speaker || "SPEAKER_00";

  const speakerOptions = useMemo(
    () =>
      speakers.map((spk) => {
        const spkPalette = getSpeakerPalette(spk, speakers);
        return {
          value: spk,
          label: (
            <Space size={5}>
              <span
                className="speaker-dot"
                style={{ background: spkPalette.dot }}
              />
              <span>{spk}</span>
            </Space>
          ),
        };
      }),
    [speakers],
  );

  const attachRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerRowRef(idx, el);
    },
    [idx, registerRowRef],
  );

  const rate = Math.round(seg.rate ?? 0);
  const pitch = Math.round(seg.pitch ?? 0);
  const hasTuning = rate !== 0 || pitch !== 0;

  const rowMenuItems: MenuProps["items"] = useMemo(
    () => [
      {
        key: "preview",
        icon: <CaretRightOutlined />,
        label: "Preview Khmer TTS",
        disabled: running || retranslating || !seg.km_text.trim(),
        onClick: () => onPreviewSegment(idx),
      },
      {
        key: "retranslate",
        icon: <TranslationOutlined />,
        label: `Re-translate Line (${translateBackend})`,
        disabled:
          running || retranslating || !canRetranslate || !seg.source_text.trim(),
        onClick: () => onRetranslateSegment(idx),
      },
      {
        key: "seek",
        icon: <AimOutlined />,
        label: `Seek Playhead (${seg.start.toFixed(1)}s)`,
        onClick: () => onSeek(seg.start),
      },
      { type: "divider" },
      {
        key: "add",
        icon: <PlusOutlined />,
        label: "Insert Line Below",
        disabled: running || retranslating,
        onClick: () => onAddAfter(idx),
      },
      ...(onSplitSegment
        ? [
            {
              key: "split",
              icon: <ScissorOutlined />,
              label: "Split Line",
              disabled: running || retranslating || slotDur < 0.4,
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
              disabled: running || retranslating || !canMergeNext,
              onClick: () => onMergeWithNext(idx),
            },
          ]
        : []),
      {
        key: "reset-tuning",
        icon: <ReloadOutlined />,
        label: "Reset Rate / Pitch",
        disabled: running || retranslating || !hasTuning,
        onClick: () => onUpdateSegment(idx, { rate: 0, pitch: 0 }),
      },
      { type: "divider" },
      {
        key: "delete",
        icon: <DeleteOutlined />,
        label: "Delete Line",
        danger: true,
        disabled: running || retranslating || !canDelete,
        onClick: () => onRemoveSegment(idx),
      },
    ],
    [
      idx,
      running,
      retranslating,
      seg.km_text,
      seg.source_text,
      seg.start,
      translateBackend,
      canRetranslate,
      slotDur,
      canMergeNext,
      hasTuning,
      canDelete,
      onPreviewSegment,
      onRetranslateSegment,
      onSeek,
      onAddAfter,
      onSplitSegment,
      onMergeWithNext,
      onUpdateSegment,
      onRemoveSegment,
    ],
  );

  return (
    <Dropdown trigger={["contextMenu"]} menu={{ items: rowMenuItems }}>
      <div
        ref={attachRef}
        className={`table-row ${isActive ? "row-selected" : ""} ${isPlayingAtPlayhead ? "row-playing" : ""}`}
        onClick={() => onSelect(idx)}
        onContextMenu={() => onSelect(idx)}
      >
      <div className="col-idx">
        <Badge
          status={warning ? "warning" : preview ? "success" : "default"}
          title={
            warning ??
            (preview ? `Previewed (${preview.duration.toFixed(2)}s)` : "Ready")
          }
        />
        <span>{idx + 1}</span>
      </div>

      <div className="col-time">
        <div className="time-inputs">
          <InputNumber
            size="small"
            min={0}
            step={0.1}
            precision={1}
            controls={false}
            value={seg.start}
            onChange={(val) =>
              onUpdateSegment(idx, {
                start: typeof val === "number" ? val : 0,
              })
            }
            disabled={running}
            style={{ width: "100%" }}
          />
          <InputNumber
            size="small"
            min={0}
            step={0.1}
            precision={1}
            controls={false}
            value={seg.end}
            onChange={(val) =>
              onUpdateSegment(idx, {
                end: typeof val === "number" ? val : 0,
              })
            }
            disabled={running}
            style={{ width: "100%" }}
          />
        </div>
        <div className="time-meta">
          <span>{slotDur.toFixed(1)}s</span>
          <Tooltip title="Seek video to this line">
            <Button
              size="small"
              type="text"
              icon={<AimOutlined />}
              onClick={(e) => {
                e.stopPropagation();
                onSeek(seg.start);
              }}
              style={{ height: 20, width: 20, padding: 0 }}
            />
          </Tooltip>
        </div>
      </div>

      <div className="col-speaker">
        <Select
          size="small"
          value={speakerKey}
          onChange={(val) => onUpdateSegment(idx, { speaker: val })}
          disabled={running}
          style={{ width: "100%" }}
          options={speakerOptions}
        />
      </div>

      <div className="col-text">
        {seg.source_text && (
          <Typography.Text
            type="secondary"
            ellipsis={{ tooltip: seg.source_text }}
            style={{ fontSize: 12 }}
          >
            {seg.source_text}
          </Typography.Text>
        )}
        <Input.TextArea
          autoSize={{ minRows: 1, maxRows: 4 }}
          className="row-km-input"
          value={seg.km_text}
          onChange={(e) => onUpdateSegment(idx, { km_text: e.target.value })}
          placeholder="Enter Khmer dub text..."
          disabled={running}
        />
        {(warning || preview) && (
          <Space size={4} wrap>
            {warning && (
              <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                {warning}
              </Tag>
            )}
            {preview && (
              <Tag color="success" style={{ marginInlineEnd: 0 }}>
                TTS {preview.duration.toFixed(2)}s
                {preview.tempo > 1 ? ` (${preview.tempo.toFixed(2)}x)` : ""}
              </Tag>
            )}
          </Space>
        )}
      </div>

      <div className="col-voice">
        <div style={{ display: "flex", alignItems: "center", gap: 4, width: "100%" }}>
          {ttsBackend === "edge" ? (
            <Select
              size="small"
              value={speakerVoice}
              onChange={(val) => onSpeakerVoiceChange(speakerKey, val)}
              disabled={running}
              style={{ flex: 1, minWidth: 0 }}
              popupMatchSelectWidth={false}
              options={EDGE_VOICE_OPTIONS}
            />
          ) : (
            <Typography.Text type="secondary" style={{ fontSize: 12, flex: 1 }}>
              {ttsBackend === "gtts" ? "gTTS Khmer" : "MMS Offline"}
            </Typography.Text>
          )}

          <Popover
            trigger="click"
            placement="left"
            title="Line Speech Tuning"
            content={
              <div
                style={{ width: 210 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ marginBottom: 10 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                    }}
                  >
                    <span>Speed delta</span>
                    <span>
                      {rate >= 0 ? "+" : ""}
                      {rate}%
                    </span>
                  </div>
                  <Slider
                    min={-30}
                    max={40}
                    step={5}
                    value={rate}
                    onChange={(val) =>
                      onUpdateSegment(idx, { rate: val }, false)
                    }
                  />
                </div>
                {ttsBackend === "edge" && (
                  <div style={{ marginBottom: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 12,
                      }}
                    >
                      <span>Pitch delta</span>
                      <span>
                        {pitch >= 0 ? "+" : ""}
                        {pitch}Hz
                      </span>
                    </div>
                    <Slider
                      min={-20}
                      max={20}
                      step={2}
                      value={pitch}
                      onChange={(val) =>
                        onUpdateSegment(idx, { pitch: val }, false)
                      }
                    />
                  </div>
                )}
                <Button
                  size="small"
                  block
                  disabled={!hasTuning}
                  onClick={() => onUpdateSegment(idx, { rate: 0, pitch: 0 })}
                >
                  Reset to 0
                </Button>
              </div>
            }
          >
            <Tooltip
              title={
                !hasTuning
                  ? "Tune line speed & pitch"
                  : `Rate ${rate >= 0 ? "+" : ""}${rate}% · Pitch ${pitch >= 0 ? "+" : ""}${pitch}Hz`
              }
            >
              <Button
                size="small"
                icon={<SlidersOutlined />}
                type={hasTuning ? "primary" : "default"}
                ghost={hasTuning}
                disabled={running}
                onClick={(e) => e.stopPropagation()}
                aria-label="Rate / Pitch"
              />
            </Tooltip>
          </Popover>
        </div>
      </div>

      <div className="col-audio">
        <Space size={4}>
          <Tooltip title="Preview Khmer TTS">
            <Button
              size="small"
              type="primary"
              ghost
              icon={<CaretRightOutlined />}
              loading={isPreviewLoading}
              disabled={running || retranslating || !seg.km_text.trim()}
              onClick={(e) => {
                e.stopPropagation();
                onPreviewSegment(idx);
              }}
              aria-label={`Preview line ${idx + 1}`}
            />
          </Tooltip>
          <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            menu={{ items: rowMenuItems }}
          >
            <Button
              size="small"
              icon={<MoreOutlined />}
              loading={isRetranslateLoading}
              disabled={running || retranslating}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Line ${idx + 1} actions`}
              title="Line actions (or right-click row)"
            />
          </Dropdown>
        </Space>
      </div>
      </div>
    </Dropdown>
  );
});
