import {
  BookOutlined,
  CheckOutlined,
  DeleteOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Empty, Input, Modal, Space, Tag, Typography } from "antd";
import type { GlossaryEntry } from "../types";

interface GlossaryModalProps {
  open: boolean;
  onClose: () => void;
  entries: GlossaryEntry[];
  onChange: (entries: GlossaryEntry[]) => void;
  hasSegments: boolean;
  onApplyToCurrent: () => void;
}

export function GlossaryModal({
  open,
  onClose,
  entries,
  onChange,
  hasSegments,
  onApplyToCurrent,
}: GlossaryModalProps) {
  function handleAdd() {
    onChange([
      ...entries,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: "",
        target: "",
      },
    ]);
  }

  function handleUpdate(id: string, patch: Partial<GlossaryEntry>) {
    onChange(entries.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }

  function handleDelete(id: string) {
    onChange(entries.filter((e) => e.id !== id));
  }

  const validCount = entries.filter(
    (e) => e.source.trim() && e.target.trim(),
  ).length;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={620}
      title={
        <Space size={8}>
          <BookOutlined />
          <span>Khmer Translation Glossary</span>
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>
            {validCount} active
          </Tag>
        </Space>
      }
      footer={
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Space size={6}>
            <Button icon={<PlusOutlined />} onClick={handleAdd}>
              Add Term
            </Button>
            <Button
              icon={<CheckOutlined />}
              disabled={!hasSegments || validCount === 0}
              onClick={onApplyToCurrent}
              title="Replace matching source terms across currently loaded Khmer lines"
            >
              Apply to Current Lines
            </Button>
          </Space>
          <Button type="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <Space orientation="vertical" size={10} style={{ width: "100%" }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Lock character names, titles, or recurring phrases so every episode
          uses consistent Khmer wording during translation.
        </Typography.Text>

        {entries.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No glossary terms yet (e.g. Xiao Ming → សៀវមីង)"
          >
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              Add First Term
            </Button>
          </Empty>
        ) : (
          <div
            style={{
              maxHeight: 300,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              paddingRight: 4,
            }}
          >
            {entries.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 18px 1fr auto",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Input
                  size="small"
                  value={entry.source}
                  onChange={(e) =>
                    handleUpdate(entry.id, { source: e.target.value })
                  }
                  placeholder="Source term (e.g. Xiao Ming)"
                />
                <Typography.Text
                  type="secondary"
                  style={{ textAlign: "center", fontSize: 12 }}
                >
                  →
                </Typography.Text>
                <Input
                  size="small"
                  value={entry.target}
                  onChange={(e) =>
                    handleUpdate(entry.id, { target: e.target.value })
                  }
                  placeholder="Fixed Khmer term (e.g. សៀវមីង)"
                />
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => handleDelete(entry.id)}
                  aria-label="Remove glossary term"
                />
              </div>
            ))}
          </div>
        )}
      </Space>
    </Modal>
  );
}
