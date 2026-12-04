'use client';

import { useState } from 'react';

interface SaveButtonProps {
  onSave: () => Promise<void>;
  lastSavedAt?: string | null;
  disabled?: boolean;
}

export default function SaveButton({ onSave, lastSavedAt, disabled = false }: SaveButtonProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : '存档失败');
    } finally {
      setSaving(false);
    }
  };

  const timeLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('zh-CN', { hour12: false })
    : null;

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={saving || disabled}
        className="pixel-btn pixel-btn-primary text-xs"
      >
        {saving ? '存档中…' : '保存进度'}
      </button>
      {timeLabel && !error && (
        <span className="text-[10px] text-muted">上次存档 {timeLabel}</span>
      )}
      {error && <span className="text-[10px] text-danger">{error}</span>}
    </div>
  );
}
