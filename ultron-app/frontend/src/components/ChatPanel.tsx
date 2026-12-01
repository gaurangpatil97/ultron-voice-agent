"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types";

interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  busy: boolean;
  initializing?: boolean;
}

export default function ChatPanel({
  messages,
  onSend,
  busy,
  initializing = false,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy || initializing) return;
    onSend(text);
    setDraft("");
  }

  return (
    <div className="chat-panel" data-testid="chat-panel">
      <div className="chat-log" ref={logRef} data-testid="chat-log">
        {messages.map((m) => (
          <div
            key={m.id}
            className={
              m.role === "user" ? "bubble bubble-user" : m.role === "ultron" ? "bubble bubble-ultron" : "bubble bubble-status"
            }
            data-testid={`bubble-${m.role}`}
          >
            {m.text}
          </div>
        ))}
      </div>
      <form className="input-row" onSubmit={submit}>
        <input
          className="text-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            initializing
              ? "Connecting..."
              : busy
                ? "Ultron is responding..."
                : "Speak to Ultron..."
          }
          disabled={busy || initializing}
          data-testid="message-input"
          autoComplete="off"
        />
        <button
          className="send-button"
          type="submit"
          disabled={busy || initializing || !draft.trim()}
          data-testid="send-button"
        >
          Send
        </button>
      </form>
    </div>
  );
}
