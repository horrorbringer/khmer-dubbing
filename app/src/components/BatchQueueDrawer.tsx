import {
  CheckCircleOutlined,
  ClearOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  RedoOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  Button,
  Drawer,
  Empty,
  Progress,
  Segmented,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { BatchQueueItem } from "../types";
import { formatFileSize, getBaseName } from "../types";

interface BatchQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  items: BatchQueueItem[];
  batchMode: "full" | "prepare";
  onBatchModeChange: (mode: "full" | "prepare") => void;
  batchOutputDir: string;
  onPickOutputDir: () => void;
  onClearOutputDir: () => void;
  batchRunning: boolean;
  stopRequested: boolean;
  pipelineRunning: boolean;
  activeVideoPath: string;
  onImportFolder: () => void;
  onAddVideos: () => void;
  onStartBatch: () => void;
  onStopBatch: () => void;
  onRetryFailed: () => void;
  onRetryItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onClearCompleted: () => void;
  onClearAll: () => void;
  onLoadEpisode: (item: BatchQueueItem) => void;
  onRevealPath: (path: string) => void;
}

export function BatchQueueDrawer({
  open,
  onClose,
  items,
  batchMode,
  onBatchModeChange,
  batchOutputDir,
  onPickOutputDir,
  onClearOutputDir,
  batchRunning,
  stopRequested,
  pipelineRunning,
  activeVideoPath,
  onImportFolder,
  onAddVideos,
  onStartBatch,
  onStopBatch,
  onRetryFailed,
  onRetryItem,
  onRemoveItem,
  onClearCompleted,
  onClearAll,
  onLoadEpisode,
  onRevealPath,
}: BatchQueueDrawerProps) {
  const pendingCount = items.filter((i) => i.status === "pending").length;
  const doneCount = items.filter((i) => i.status === "done").length;
  const errorCount = items.filter((i) => i.status === "error").length;
  const progressPct =
    items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  return (
    <Drawer
      placement="right"
      size={540}
      open={open}
      onClose={onClose}
      title={
        <Space size={8}>
          <FolderAddOutlined />
          <span>Batch Folder Queue &amp; Episodes</span>
          {items.length > 0 && (
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              {items.length} episodes
            </Tag>
          )}
        </Space>
      }
      extra={
        <Space size={6}>
          <Button
            size="small"
            icon={<FolderAddOutlined />}
            onClick={onImportFolder}
            disabled={batchRunning}
          >
            Import Folder
          </Button>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={onAddVideos}
            disabled={batchRunning}
          >
            Add Videos
          </Button>
        </Space>
      }
      footer={
        <div className="batch-footer">
          <Space size={6}>
            {batchRunning ? (
              <Button
                danger
                icon={<PauseCircleOutlined />}
                onClick={onStopBatch}
                disabled={stopRequested}
              >
                {stopRequested ? "Stopping after current..." : "Stop After Current"}
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                onClick={onStartBatch}
                disabled={pipelineRunning || pendingCount === 0}
              >
                Start Batch ({pendingCount} pending)
              </Button>
            )}

            {errorCount > 0 && !batchRunning && (
              <Button icon={<RedoOutlined />} onClick={onRetryFailed}>
                Retry Failed ({errorCount})
              </Button>
            )}
          </Space>

          <Space size={6}>
            {doneCount > 0 && !batchRunning && (
              <Button size="small" onClick={onClearCompleted}>
                Clear Done
              </Button>
            )}
            {items.length > 0 && !batchRunning && (
              <Button
                size="small"
                danger
                icon={<ClearOutlined />}
                onClick={onClearAll}
              >
                Clear All
              </Button>
            )}
          </Space>
        </div>
      }
    >
      <div className="batch-drawer-body">
        <div className="batch-settings-card">
          <div className="batch-setting-row">
            <Typography.Text strong style={{ fontSize: 12 }}>
              Pipeline Mode
            </Typography.Text>
            <Segmented
              size="small"
              value={batchMode}
              disabled={batchRunning}
              onChange={(v) => onBatchModeChange(v as "full" | "prepare")}
              options={[
                { label: "Full Dub (M1–M4)", value: "full" },
                { label: "Prepare Scripts (M1–M2)", value: "prepare" },
              ]}
            />
          </div>

          <div className="batch-setting-row">
            <Typography.Text strong style={{ fontSize: 12 }}>
              Output Folder
            </Typography.Text>
            <Space size={6} style={{ minWidth: 0 }}>
              <Typography.Text
                type="secondary"
                ellipsis={{ tooltip: batchOutputDir || "Same folder as each source video" }}
                style={{ fontSize: 12, maxWidth: 220 }}
              >
                {batchOutputDir ? getBaseName(batchOutputDir) : "Same as source video"}
              </Typography.Text>
              <Button
                size="small"
                onClick={onPickOutputDir}
                disabled={batchRunning}
              >
                Choose
              </Button>
              {batchOutputDir && (
                <Button
                  size="small"
                  onClick={onClearOutputDir}
                  disabled={batchRunning}
                >
                  Reset
                </Button>
              )}
            </Space>
          </div>

          {items.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div className="batch-progress-meta">
                <Space size={6}>
                  <Tag color="default">{pendingCount} pending</Tag>
                  <Tag color="success">{doneCount} done</Tag>
                  {errorCount > 0 && <Tag color="error">{errorCount} failed</Tag>}
                </Space>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {doneCount}/{items.length}
                </Typography.Text>
              </div>
              <Progress
                percent={progressPct}
                size="small"
                status={batchRunning ? "active" : errorCount > 0 ? "exception" : "normal"}
              />
            </div>
          )}
        </div>

        <div className="batch-list">
          {items.length === 0 ? (
            <div className="batch-empty">
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <Space orientation="vertical" size={2}>
                    <Typography.Text strong>
                      No episodes queued yet
                    </Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Click <strong>Import Folder</strong> to load all videos in a folder, or <strong>Add Videos</strong> to pick specific clips.
                    </Typography.Text>
                  </Space>
                }
              >
                <Button
                  type="primary"
                  icon={<FolderAddOutlined />}
                  onClick={onImportFolder}
                >
                  Import Folder
                </Button>
              </Empty>
            </div>
          ) : (
            items.map((item, idx) => {
              const isLoaded = activeVideoPath === item.videoPath;
              return (
                <div
                  key={item.id}
                  className={`batch-item ${
                    item.status === "running"
                      ? "batch-item-running"
                      : isLoaded
                        ? "batch-item-loaded"
                        : ""
                  }`}
                >
                  <div className="batch-item-main">
                    <div className="batch-item-title">
                      <Tag
                        color={isLoaded ? "blue" : "default"}
                        style={{ marginInlineEnd: 0 }}
                      >
                        Ep {idx + 1}
                      </Tag>
                      <Typography.Text
                        strong
                        ellipsis={{ tooltip: item.videoPath }}
                        style={{ flex: 1, minWidth: 0, fontSize: 13 }}
                      >
                        {item.name}
                      </Typography.Text>
                      {item.sizeBytes ? (
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                          {formatFileSize(item.sizeBytes)}
                        </Typography.Text>
                      ) : null}
                    </div>

                    <div className="batch-item-sub">
                      <Typography.Text
                        type="secondary"
                        ellipsis={{ tooltip: item.outputPath }}
                        style={{ fontSize: 11, flex: 1, minWidth: 0 }}
                      >
                        → {getBaseName(item.outputPath)}
                      </Typography.Text>

                      {item.status === "pending" && (
                        <Tag style={{ marginInlineEnd: 0 }}>Pending</Tag>
                      )}
                      {item.status === "running" && (
                        <Tag
                          color="processing"
                          icon={<SyncOutlined spin />}
                          style={{ marginInlineEnd: 0 }}
                        >
                          Dubbing...
                        </Tag>
                      )}
                      {item.status === "done" && (
                        <Tag
                          color="success"
                          icon={<CheckCircleOutlined />}
                          style={{ marginInlineEnd: 0 }}
                        >
                          Done
                        </Tag>
                      )}
                      {item.status === "error" && (
                        <Tooltip title={item.error || "Pipeline error"}>
                          <Tag
                            color="error"
                            icon={<CloseCircleOutlined />}
                            style={{ marginInlineEnd: 0, cursor: "help" }}
                          >
                            Failed
                          </Tag>
                        </Tooltip>
                      )}
                    </div>
                  </div>

                  <Space size={4} className="batch-item-actions">
                    <Tooltip title="Open this episode in Studio">
                      <Button
                        size="small"
                        type={isLoaded ? "primary" : "default"}
                        ghost={isLoaded}
                        icon={<PlayCircleOutlined />}
                        onClick={() => onLoadEpisode(item)}
                        disabled={pipelineRunning && item.status === "running"}
                      />
                    </Tooltip>

                    {item.status === "done" && (
                      <Tooltip title="Show dubbed file in Explorer">
                        <Button
                          size="small"
                          icon={<FolderOpenOutlined />}
                          onClick={() =>
                            onRevealPath(
                              batchMode === "prepare" && item.translatedJson
                                ? item.translatedJson
                                : item.outputPath,
                            )
                          }
                        />
                      </Tooltip>
                    )}

                    {(item.status === "done" || item.status === "error") &&
                      !batchRunning && (
                        <Tooltip title="Reset to pending">
                          <Button
                            size="small"
                            icon={<RedoOutlined />}
                            onClick={() => onRetryItem(item.id)}
                          />
                        </Tooltip>
                      )}

                    <Tooltip title="Remove from queue">
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => onRemoveItem(item.id)}
                        disabled={item.status === "running"}
                      />
                    </Tooltip>
                  </Space>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Drawer>
  );
}
