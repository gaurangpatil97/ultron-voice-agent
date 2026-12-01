"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatPanel from "./ChatPanel";
import { audioUrlFor, sendMessage, startConversation } from "@/lib/api";
import { AudioAnalyzer } from "@/lib/audioAnalyzer";
import type { ChatMessage } from "@/lib/types";
import type { HologramHandle } from "./HologramCanvas";

// Three.js touches window/canvas -- must never be part of the server render.
const HologramCanvas = dynamic(() => import("./HologramCanvas"), { ssr: false });

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `m${idCounter}`;
}

export default function ConversationScreen() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [voiceReady, setVoiceReady] = useState<boolean | null>(null);
  const [llmMode, setLlmMode] = useState<"live" | "mock" | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyzerRef = useRef<AudioAnalyzer | null>(null);
  const hologramRef = useRef<HologramHandle | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    startConversation()
      .then((res) => {
        if (cancelled) return;
        setSessionId(res.session_id);
        setVoiceReady(res.voice_ready);
        setLlmMode(res.llm_mode);
        setMessages([
          {
            id: nextId(),
            role: "status",
            text: res.voice_ready
              ? "Connection established."
              : `Connection established. Voice generation is not available yet: ${
                  res.voice_status_detail || "unknown reason (backend did not report one)."
                }`,
          },
        ]);
      })
      .catch(() => {
        if (!cancelled) {
          setVoiceReady(false);
          setMessages([{ id: nextId(), role: "status", text: "Failed to reach the backend. Is it running?" }]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setInitializing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // continuous rAF loop feeding live audio levels into the hologram
  useEffect(() => {
    function loop() {
      const analyzer = analyzerRef.current;
      const audio = audioRef.current;
      if (analyzer && audio) {
        const levels = analyzer.getLevels();
        const speaking = !audio.paused && !audio.ended;
        hologramRef.current?.setAudioLevels(levels);
        hologramRef.current?.setSpeaking(speaking);
        // Debug hook (test/dev only): lets an automated check confirm real
        // frequency data is flowing from the played audio into the
        // hologram, not just that playback started.
        (window as unknown as { __ultronAudioLevels?: unknown }).__ultronAudioLevels = {
          ...levels,
          speaking,
        };
      }
      rafRef.current = requestAnimationFrame(loop);
    }
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const ensureAnalyzer = useCallback(() => {
    if (!analyzerRef.current && audioRef.current) {
      analyzerRef.current = new AudioAnalyzer(audioRef.current);
    }
    analyzerRef.current?.resume();
  }, []);

  const playAudio = useCallback(
    async (url: string) => {
      const audio = audioRef.current;
      if (!audio) return;
      ensureAnalyzer();
      audio.src = url;
      try {
        await audio.play();
        setNeedsAudioUnlock(false);
      } catch {
        setNeedsAudioUnlock(true);
      }
    },
    [ensureAnalyzer]
  );

  const handleSend = useCallback(
    async (text: string) => {
      ensureAnalyzer();
      setBusy(true);
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "user", text },
        { id: "pending", role: "status", text: "Ultron is responding..." },
      ]);
      try {
        let activeSessionId = sessionId;
        if (!activeSessionId) {
          const started = await startConversation();
          activeSessionId = started.session_id;
          setSessionId(started.session_id);
          setVoiceReady(started.voice_ready);
          setLlmMode(started.llm_mode);
        }
        const res = await sendMessage(activeSessionId, text);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== "pending"),
          { id: nextId(), role: "ultron", text: res.reply_text },
        ]);
        setBusy(false);
        await playAudio(audioUrlFor(res.audio_url));
      } catch (err) {
        const detail = err instanceof Error ? err.message : "Unknown error";
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== "pending"),
          { id: nextId(), role: "status", text: `Something went wrong: ${detail}` },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [sessionId, playAudio, ensureAnalyzer]
  );

  return (
    <div className="conversation-root" data-testid="conversation-screen">
      <HologramCanvas ref={hologramRef} />

      <div className="hud-top">
        <span>ULTRON // CONVERSATIONAL INTERFACE</span>
        <div className="flex items-center gap-4">
          <span data-testid="llm-mode">
            {llmMode === null
              ? initializing
                ? "LLM: ..."
                : "LLM: OFFLINE"
              : llmMode === "live"
                ? "LLM: LIVE"
                : "LLM: MOCK"}
          </span>
          <span data-testid="voice-status">
            {voiceReady === null ? "INITIALIZING" : voiceReady ? "VOICE ONLINE" : "VOICE OFFLINE"}
          </span>
        </div>
      </div>

      {needsAudioUnlock && (
        <button
          className="audio-unlock-hint"
          onClick={() => {
            audioRef.current?.play().then(() => setNeedsAudioUnlock(false));
          }}
        >
          Tap to enable audio
        </button>
      )}

      {/* crossOrigin is required for the Web Audio AnalyserNode to read real
          frequency data from audio served by a different origin/port (the
          FastAPI backend) -- without it, Web Audio silently taints the
          output to zeroes and the hologram would stop reacting to speech
          even though playback sounds fine. The backend's CORS middleware
          allows this origin explicitly (see backend/app/config.py). */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        data-testid="audio-element"
        onError={(e) => {
          console.warn("Audio source load error:", e);
          setNeedsAudioUnlock(true);
        }}
      />

      <ChatPanel
        messages={messages}
        onSend={handleSend}
        busy={busy}
        initializing={initializing}
      />
    </div>
  );
}
