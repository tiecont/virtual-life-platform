'use client';

import { useCallback, useState } from 'react';
import type { PetDesignAxes, SuggestedNewTrait } from '@aetheria/pet-prompt-compiler';
import { useAdminSession } from '../../../../../operations/modules/shell/presentation/admin-session-context';
import { readFileAsDataUrl } from '../helpers/pet-draft';

export function useReferenceDeconstructor({
  wingRatioPercent,
  onApplyDeconstructed,
}: {
  wingRatioPercent: number;
  onApplyDeconstructed: (payload: {
    axes: PetDesignAxes;
    petId?: string;
    petName?: string;
    attackStyle?: 'melee' | 'ranged';
  }) => void;
}) {
  const { session, setNotice } = useAdminSession();

  const [showDeconstructor, setShowDeconstructor] = useState(false);
  const [deconstructing, setDeconstructing] = useState(false);
  const [refImageDataUrl, setRefImageDataUrl] = useState('');
  const [refMimeType, setRefMimeType] = useState('image/png');
  const [refFileName, setRefFileName] = useState('');
  const [refHint, setRefHint] = useState('');
  const [refDragActive, setRefDragActive] = useState(false);
  const [refAnalysisMessage, setRefAnalysisMessage] = useState('');
  const [refErrorMessage, setRefErrorMessage] = useState('');
  const [suggestedNewTraits, setSuggestedNewTraits] = useState<SuggestedNewTrait[]>([]);

  const handleSelectReferenceFile = useCallback(async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setRefErrorMessage('Vui lòng chọn file ảnh PNG, JPEG hoặc WebP.');
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setRefImageDataUrl(dataUrl);
    setRefMimeType(file.type || 'image/png');
    setRefFileName(file.name);
    setRefErrorMessage('');
    setRefAnalysisMessage('');
    setSuggestedNewTraits([]);
  }, []);

  const handleDeconstructReference = useCallback(async () => {
    if (!session) return;
    if (!refImageDataUrl) {
      setRefErrorMessage('Kéo-thả hoặc chọn 1 ảnh tham khảo trước khi bóc tách DNA.');
      return;
    }
    setDeconstructing(true);
    setRefErrorMessage('');
    setRefAnalysisMessage('');
    setSuggestedNewTraits([]);
    try {
      const res = await fetch('/api/admin/pet-studio/deconstruct-reference', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': session.csrfToken,
        },
        body: JSON.stringify({
          imageBase64: refImageDataUrl,
          mimeType: refMimeType,
          hint: refHint.trim() || undefined,
          currentWingRatio: wingRatioPercent,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        provider?: string;
        model?: string;
        axes?: PetDesignAxes;
        attackStyle?: 'melee' | 'ranged';
        suggestedPetId?: string;
        suggestedPetName?: string;
        analysisNotes?: string;
        ipSafetyNotice?: string;
        suggestedNewTraits?: SuggestedNewTrait[];
      };
      if (!res.ok || !data.ok || !data.axes) {
        const msg = data.message ?? `Reference Deconstructor báo lỗi (${res.status})`;
        setRefErrorMessage(msg);
        setNotice(msg);
        return;
      }
      onApplyDeconstructed({
        axes: data.axes,
        petId: data.suggestedPetId,
        petName: data.suggestedPetName,
        attackStyle: data.attackStyle,
      });
      setSuggestedNewTraits(Array.isArray(data.suggestedNewTraits) ? data.suggestedNewTraits : []);
      const summary = `${data.ipSafetyNotice ?? ''} [${data.provider}/${data.model}] ${data.analysisNotes ?? ''}`.trim();
      setRefAnalysisMessage(summary);
      setNotice(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reference Deconstructor thất bại';
      setRefErrorMessage(msg);
      setNotice(msg);
    } finally {
      setDeconstructing(false);
    }
  }, [
    onApplyDeconstructed,
    refHint,
    refImageDataUrl,
    refMimeType,
    session,
    setNotice,
    wingRatioPercent,
  ]);

  const dismissSuggestedTrait = useCallback((category: string, id: string) => {
    setSuggestedNewTraits((prev) =>
      prev.filter((item) => !(item.category === category && item.id === id)),
    );
  }, []);

  return {
    showDeconstructor,
    setShowDeconstructor,
    deconstructing,
    refImageDataUrl,
    refFileName,
    refHint,
    setRefHint,
    refDragActive,
    setRefDragActive,
    refAnalysisMessage,
    refErrorMessage,
    suggestedNewTraits,
    dismissSuggestedTrait,
    handleSelectReferenceFile,
    handleDeconstructReference,
  };
}
