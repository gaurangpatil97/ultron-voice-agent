"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { UltronHologram } from "@/three/UltronHologram";
import type { AudioLevels } from "@/lib/types";

export interface HologramHandle {
  setAudioLevels: (levels: AudioLevels) => void;
  setSpeaking: (speaking: boolean) => void;
}

const HologramCanvas = forwardRef<HologramHandle>(function HologramCanvas(_props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UltronHologram | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const engine = new UltronHologram(containerRef.current);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    setAudioLevels: (levels: AudioLevels) => engineRef.current?.setAudioLevels(levels),
    setSpeaking: (speaking: boolean) => engineRef.current?.setSpeaking(speaking),
  }));

  return <div ref={containerRef} className="hologram-layer" data-testid="hologram-canvas" />;
});

export default HologramCanvas;
