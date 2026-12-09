'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminSession } from '../../../../../operations/modules/shell/presentation/admin-session-context';
import type { RawUploadEntry } from '../../../../../../server/local-studio';
import { readFileAsDataUrl } from '../helpers/pet-draft';

export type PendingRawMap = Record<string, RawUploadEntry & { dataUrl: string }>;

export function useAudioIntakePreview() {
  const { setNotice } = useAdminSession();

  const [pendingRaw, setPendingRaw] = useState<PendingRawMap>({});
  const [audioMetrics, setAudioMetrics] = useState<Record<string, { durationSec: number }>>({});
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBuffersRef = useRef<Record<string, AudioBuffer>>({});

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const clearPendingRaw = useCallback(() => {
    setPendingRaw({});
  }, []);

  const getPendingRawList = useCallback(
    () => Object.values(pendingRaw),
    [pendingRaw],
  );

  const handleSelectRawFile = useCallback(async (slot: string, file: File | null) => {
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const comma = dataUrl.indexOf(',');
    const contentBase64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;

    setPendingRaw((prev) => ({
      ...prev,
      [slot]: {
        slot,
        fileName: file.name,
        contentBase64,
        contentType: file.type || 'application/octet-stream',
        dataUrl,
      },
    }));

    if (file.type.startsWith('audio/') || /\.(wav|ogg|mp3)$/i.test(file.name)) {
      try {
        const ctx = audioCtxRef.current ?? new AudioContext();
        audioCtxRef.current = ctx;
        const arrayBuf = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        audioBuffersRef.current[slot] = decoded;
        setAudioMetrics((prev) => ({
          ...prev,
          [slot]: { durationSec: Number(decoded.duration.toFixed(2)) },
        }));
      } catch {
        setAudioMetrics((prev) => ({ ...prev, [slot]: { durationSec: 0 } }));
      }
    }
  }, []);

  const playWebAudioSlot = useCallback(
    (slot: string) => {
      const buffer = audioBuffersRef.current[slot];
      const ctx = audioCtxRef.current;
      if (!buffer || !ctx) {
        setNotice(`Hãy chọn file âm thanh cho "${slot}" trước khi nghe thử qua Web Audio API.`);
        return;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    },
    [setNotice],
  );

  return {
    pendingRaw,
    audioMetrics,
    clearPendingRaw,
    getPendingRawList,
    handleSelectRawFile,
    playWebAudioSlot,
  };
}
