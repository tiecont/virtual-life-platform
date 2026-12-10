'use client';

import type { ReactNode } from 'react';
import styles from './layer-rig-tools.module.css';

export function RigFileDrop({ label, disabled, onFile, children }: {
  label: string;
  disabled: boolean;
  onFile: (file: File) => void;
  children?: ReactNode;
}) {
  return (
    <label className={styles.drop} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault();
      const file = event.dataTransfer.files[0];
      if (file && !disabled) onFile(file);
    }}>
      <span>{label}</span>
      {children}
      <input type="file" aria-label={label} accept="image/png,image/jpeg,image/webp" disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onFile(file);
        }} />
    </label>
  );
}
