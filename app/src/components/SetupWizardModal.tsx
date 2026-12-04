import {
  CheckCircleOutlined,
  CloudDownloadOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  ToolOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Descriptions,
  Modal,
  Space,
  Tag,
  Typography,
} from "antd";
import type { EnvStatus } from "../types";

interface SetupWizardModalProps {
  open: boolean;
  envStatus: EnvStatus | null;
  checking: boolean;
  installing: "python" | "ffmpeg" | "cuda" | null;
  setupLogs: string[];
  setupError: string;
  onClose: () => void;
  onRecheck: () => void;
  onInstallPython: () => void;
  onInstallFfmpeg: () => void;
  onInstallCuda: () => void;
}

const RUNTIME_LABELS: Record<EnvStatus["runtimeMode"], string> = {
  bundled: "Bundled Standalone Runtime",
  venv: "Local Project (.venv)",
  appdata: "AppData Managed (.venv)",
  system: "System Python",
};

/**
 * First-run and repair wizard for Python, ML dependencies, and FFmpeg.
 */
export function SetupWizardModal({
  open,
  envStatus,
  checking,
  installing,
  setupLogs,
  setupError,
  onClose,
  onRecheck,
  onInstallPython,
  onInstallFfmpeg,
  onInstallCuda,
}: SetupWizardModalProps) {
  const busy = checking || installing !== null;
  const missingCore =
    !envStatus ||
    !envStatus.pipelineOk ||
    !envStatus.pythonOk ||
    !envStatus.ffmpegOk;
  const hasMissingPkgs = Boolean(envStatus && envStatus.missingPackages.length > 0);
  const canInstallPython = Boolean(
    envStatus?.pipelineOk &&
      (!envStatus.pythonOk || hasMissingPkgs) &&
      envStatus.runtimeMode !== "bundled",
  );
  const canEnableCuda = Boolean(
    envStatus?.pipelineOk &&
      envStatus?.pythonOk &&
      envStatus?.gpuName &&
      !envStatus?.cudaOk &&
      envStatus?.runtimeMode !== "bundled",
  );

  return (
    <Modal
      open={open}
      onCancel={() => {
        if (!installing) onClose();
      }}
      mask={{ closable: !installing }}
      closable={!installing}
      width={620}
      title={
        <Space size={8}>
          <ToolOutlined />
          <span>Runtime & Dependency Setup Wizard</span>
        </Space>
      }
      footer={
        <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
          <Space wrap>
            <Button
              icon={<SyncOutlined spin={checking} />}
              onClick={onRecheck}
              disabled={busy}
            >
              Re-check
            </Button>
            {envStatus && !envStatus.ffmpegOk && (
              <Button
                icon={<CloudDownloadOutlined />}
                loading={installing === "ffmpeg"}
                disabled={busy}
                onClick={onInstallFfmpeg}
              >
                Install FFmpeg (winget)
              </Button>
            )}
            {canInstallPython && (
              <Button
                type="primary"
                icon={<CloudDownloadOutlined />}
                loading={installing === "python"}
                disabled={busy}
                onClick={onInstallPython}
              >
                {!envStatus?.pythonFound
                  ? "Create .venv & Install Packages"
                  : "Install / Repair Python Packages"}
              </Button>
            )}
            {canEnableCuda && (
              <Button
                icon={<ThunderboltOutlined />}
                loading={installing === "cuda"}
                disabled={busy}
                onClick={onInstallCuda}
              >
                Enable CUDA Acceleration
              </Button>
            )}
          </Space>
          <Button
            type={missingCore ? "default" : "primary"}
            disabled={installing !== null}
            onClick={onClose}
          >
            {missingCore ? "Continue Anyway" : "Done"}
          </Button>
        </Space>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Alert
          type={missingCore ? "warning" : hasMissingPkgs ? "info" : "success"}
          showIcon
          icon={missingCore || hasMissingPkgs ? <WarningOutlined /> : <CheckCircleOutlined />}
          title={
            envStatus?.setupHint ||
            "Checking Python, ML packages, pipeline scripts, and FFmpeg..."
          }
        />

        {setupError && (
          <Alert type="error" showIcon title={setupError} />
        )}

        {envStatus && (
          <Descriptions size="small" bordered column={1}>
            <Descriptions.Item label="Runtime Mode">
              <Tag color={envStatus.runtimeMode === "bundled" ? "cyan" : "blue"}>
                {RUNTIME_LABELS[envStatus.runtimeMode] ?? envStatus.runtimeMode}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Pipeline Scripts">
              <Tag color={envStatus.pipelineOk ? "success" : "error"}>
                {envStatus.pipelineOk ? "OK" : "Missing"}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Python Core Runtime">
              <Tag color={envStatus.pythonOk ? "success" : "error"}>
                {envStatus.pythonOk
                  ? "Ready"
                  : envStatus.pythonFound
                    ? "Missing Core Packages"
                    : "Python Not Found"}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="GPU / CUDA Acceleration">
              {envStatus.cudaOk ? (
                <Tag color="success">
                  CUDA Active ({envStatus.gpuName || "NVIDIA GPU"})
                </Tag>
              ) : envStatus.gpuName ? (
                <Tag color="warning">
                  {envStatus.gpuName} detected (running CPU mode)
                </Tag>
              ) : (
                <Tag color="default">CPU Mode (No NVIDIA GPU detected)</Tag>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="FFmpeg / FFprobe">
              <Space size={6}>
                <Tag color={envStatus.ffmpegOk ? "success" : "error"}>
                  ffmpeg: {envStatus.ffmpegOk ? "OK" : "Missing"}
                </Tag>
                <Tag color={envStatus.ffprobeOk ? "success" : "warning"}>
                  ffprobe: {envStatus.ffprobeOk ? "OK" : "Missing"}
                </Tag>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Missing Packages">
              {envStatus.missingPackages.length === 0 ? (
                <Tag color="success">All Installed</Tag>
              ) : (
                <Space size={4} wrap>
                  {envStatus.missingPackages.map((pkg) => (
                    <Tag key={pkg} color="warning">
                      {pkg}
                    </Tag>
                  ))}
                </Space>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Python Executable">
              <Typography.Text
                code
                style={{ fontSize: 11, wordBreak: "break-all" }}
              >
                {envStatus.pythonPath}
              </Typography.Text>
            </Descriptions.Item>
          </Descriptions>
        )}

        {setupLogs.length > 0 && (
          <div>
            <Typography.Text
              type="secondary"
              style={{ fontSize: 12, display: "block", marginBottom: 4 }}
            >
              Installer Output
            </Typography.Text>
            <pre
              style={{
                maxHeight: 180,
                overflowY: "auto",
                padding: 10,
                margin: 0,
                borderRadius: 6,
                background: "var(--bg-elevated)",
                border: "1px solid var(--border)",
                fontSize: 11,
                lineHeight: 1.45,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {setupLogs.slice(-80).join("\n")}
            </pre>
          </div>
        )}
      </div>
    </Modal>
  );
}
