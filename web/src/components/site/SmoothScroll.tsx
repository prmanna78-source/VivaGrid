'use client';

import 'lenis/dist/lenis.css';
import Lenis from 'lenis';
import { useEffect } from 'react';

const HEADER_HEIGHT = 64;

export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const lenis = new Lenis({
      allowNestedScroll: true,
      anchors: { offset: -HEADER_HEIGHT },
      autoRaf: true,
    });
    return () => lenis.destroy();
  }, []);

  return null;
}
