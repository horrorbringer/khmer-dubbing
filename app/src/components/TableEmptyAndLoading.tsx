import {
  CodeOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Button, Empty, Progress, Space, Steps, Typography } from "antd";
import { STAGES, formatElapsedSec, getBaseName } from "../types";

interface TableEmptyStateProps {
  running: boolean;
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
}

export function TableEmptyAndLoading({
  running,
  videoPath,
  currentStep,
  statusLabel,
  latestLog,
  runningMode,
  liveProgressPct,
  liveStageDetail,
  elapsedSec = 0,
  onPickVideo,
  onTranscribe,
  onLoadJson,
  onImportSubtitle,
  onOpenLogs,
}: TableEmptyStateProps) {
  if (running) {
    const visibleStages = runningMode === "full" ? STAGES : STAGES.slice(0, 2);
    const progressPct =
      typeof liveProgressPct === "number"
        ? liveProgressPct
        : currentStep <= 0
          ? 15
          : Math.min(95, Math.round((currentStep / visibleStages.length) * 85));

    const stageSubtitle =
      liveStageDetail ||
      (currentStep >= 4
        ? "Mixing dubbed audio & muxing final MP4"
        : currentStep === 3
          ? "Synthesizing Khmer voices for each speaker"
          : currentStep === 2
            ? "Translating transcript into natural spoken Khmer"
            : videoPath
              ? `Analyzing ${getBaseName(videoPath)} with speech recognition & speaker detection`
              : "Running local AI dubbing pipeline");

    return (
      <div className="transcribe-loading-wrap">
        <div className="loading-hero-card">
          <div className="loading-orb" aria-hidden="true">
            <div className="loading-ring" />
            <div className="eq-bars">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>

          <div className="loading-copy">
            <Typography.Title level={5} style={{ margin: 0 }}>
              {statusLabel || "Processing video..."}
            </Typography.Title>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {stageSubtitle}
              {elapsedSec > 0 ? ` · ${formatElapsedSec(elapsedSec)}` : ""}
            </Typography.Text>
          </div>

          <div style={{ width: "min(400px, 100%)" }}>
            <Progress percent={progressPct} status="active" size="small" />
          </div>

          <div style={{ width: "min(460px, 100%)" }}>
            <Steps
              size="small"
              current={Math.max(0, Math.min(visibleStages.length - 1, currentStep - 1))}
              items={visibleStages.map((stage) => ({
                title:
                  stage.step === 1
                    ? "Transcribe"
                    : stage.step === 3
                      ? "Khmer Voice"
                      : stage.name,
                status:
                  currentStep > stage.step
                    ? "finish"
                    : currentStep === stage.step || (currentStep === 0 && stage.step === 1)
                      ? "process"
                      : "wait",
              }))}
            />
          </div>

          <div className="loading-log-preview">
            <Typography.Text
              code
              ellipsis={{ tooltip: latestLog }}
              style={{ flex: 1, minWidth: 0, fontSize: 11, textAlign: "left" }}
            >
              {latestLog || "Initializing Python worker & loading speech model..."}
            </Typography.Text>
            <Button size="small" icon={<CodeOutlined />} onClick={onOpenLogs}>
              View Logs
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="table-empty-card">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <Space orientation="vertical" size={4}>
            <Typography.Text strong style={{ fontSize: 15 }}>
              {videoPath
                ? `Ready to transcribe: ${getBaseName(videoPath)}`
                : "Start a new dubbing project"}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
              {videoPath
                ? "Create a transcript, review the Khmer lines, then export the dubbed video."
                : "Open a video, or bring in an existing transcript or subtitle file."}
            </Typography.Text>
          </Space>
        }
      >
        <Space wrap>
          {videoPath ? (
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              onClick={onTranscribe}
            >
              Create Transcript
            </Button>
          ) : (
            <Button
              type="primary"
              icon={<FolderOpenOutlined />}
              onClick={onPickVideo}
            >
              Open Video
            </Button>
          )}
          <Button icon={<FileTextOutlined />} onClick={onLoadJson}>
            Load JSON
          </Button>
          {onImportSubtitle && (
            <Button icon={<FileTextOutlined />} onClick={onImportSubtitle}>
              Import Subtitles
            </Button>
          )}
        </Space>
      </Empty>

      <div className="empty-flow-hints">
        <span>1. Open a video</span>
        <i>→</i>
        <span>2. Transcribe &amp; edit Khmer</span>
        <i>→</i>
        <span>3. Export the dub</span>
      </div>
    </div>
  );
}
