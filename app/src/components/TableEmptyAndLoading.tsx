import {
  CodeOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Button, Empty, Progress, Skeleton, Space, Steps, Typography } from "antd";
import { STAGES, getBaseName } from "../types";

interface TableEmptyStateProps {
  running: boolean;
  videoPath: string;
  currentStep: number;
  statusLabel: string;
  latestLog: string;
  onPickVideo: () => void;
  onTranscribe: () => void;
  onLoadJson: () => void;
  onOpenLogs: () => void;
}

export function TableEmptyAndLoading({
  running,
  videoPath,
  currentStep,
  statusLabel,
  latestLog,
  onPickVideo,
  onTranscribe,
  onLoadJson,
  onOpenLogs,
}: TableEmptyStateProps) {
  if (running) {
    const progressPct =
      currentStep <= 0
        ? 18
        : Math.min(95, Math.round((currentStep / STAGES.length) * 85));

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
              {videoPath
                ? `Analyzing ${getBaseName(videoPath)} with Whisper ASR & Khmer translation`
                : "Running local AI dubbing pipeline"}
            </Typography.Text>
          </div>

          <div style={{ width: "min(400px, 100%)" }}>
            <Progress percent={progressPct} status="active" size="small" />
          </div>

          <div style={{ width: "min(420px, 100%)" }}>
            <Steps
              size="small"
              current={Math.max(0, Math.min(1, currentStep - 1))}
              items={STAGES.slice(0, 2).map((stage) => ({
                title: stage.name,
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

        <div className="skeleton-list" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="skeleton-row">
              <Skeleton.Input active size="small" style={{ width: 32, minWidth: 32 }} />
              <Skeleton.Input active size="small" style={{ width: "100%" }} />
              <Skeleton.Input active size="small" style={{ width: "100%" }} />
              <Skeleton active title={false} paragraph={{ rows: 2, width: ["55%", "95%"] }} />
              <Skeleton.Input active size="small" style={{ width: "100%" }} />
              <Skeleton.Button active size="small" />
            </div>
          ))}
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
                : "No transcript segments loaded yet"}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
              {videoPath
                ? "Run Transcribe (M1–M2) to extract dialogue and translate it into editable Khmer dub lines."
                : "Choose a video file and click Transcribe (M1–M2), or load an existing translated JSON."}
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
              Transcribe &amp; Translate (M1–M2)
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
        </Space>
      </Empty>

      <div className="empty-flow-hints">
        <span>1. Open Video</span>
        <i>→</i>
        <span>2. Transcribe &amp; Edit Khmer</span>
        <i>→</i>
        <span>3. Render Dub</span>
      </div>
    </div>
  );
}
