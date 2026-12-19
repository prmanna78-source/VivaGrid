'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import type { ButtonSize, ButtonVariant } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { useToast } from '@/components/ui/Toast';
import { Waiting } from '@/components/ui/Waiting';
import { ApiError, api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type DemoOut = components['schemas']['DemoOut'];

export interface DemoButtonProps {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  inlineStatus?: boolean;
  onError?: (error: ApiError | null) => void;
}

export function DemoButton({
  label = 'Try the demo',
  variant = 'primary',
  size = 'default',
  inlineStatus = false,
  onError,
}: DemoButtonProps) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [showWaiting, setShowWaiting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (!busy) {
      return;
    }
    const timer = window.setTimeout(() => setShowWaiting(true), 450);
    return () => window.clearTimeout(timer);
  }, [busy]);

  async function handleStartDemo() {
    setBusy(true);
    setShowWaiting(false);
    setError(null);
    onError?.(null);
    try {
      const result = await api<DemoOut>('/demo', { method: 'POST' });
      router.push(`/rounds/${result.round_id}`);
    } catch (error_) {
      const apiErr =
        error_ instanceof ApiError
          ? error_
          : new ApiError(0, 'DEMO_FAILED', 'Could not start the demo round.');
      setError(apiErr);
      onError?.(apiErr);
      if (!inlineStatus) {
        toast.push({ message: apiErr.message, tone: 'correction', durationMs: 7000 });
      }
      setBusy(false);
      setShowWaiting(false);
    }
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        busy={busy}
        onClick={() => {
          void handleStartDemo();
        }}
      >
        {busy ? 'Opening demo' : label}
      </Button>
      {inlineStatus && showWaiting ? <Waiting /> : null}
      {inlineStatus && error ? <ErrorNote error={error} /> : null}
    </>
  );
}
