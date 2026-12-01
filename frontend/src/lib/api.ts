import type { SendMessageResponse, StartConversationResponse } from "./types";

// Configurable so the frontend can point at a backend running anywhere;
// defaults to the local FastAPI dev server.
const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") || "http://localhost:8000";

export class ApiError extends Error {}

async function asJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore -- non-JSON error body
    }
    throw new ApiError(`${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export async function startConversation(): Promise<StartConversationResponse> {
  const res = await fetch(`${API_BASE}/api/conversation/start`, { method: "POST" });
  return asJson<StartConversationResponse>(res);
}

export async function sendMessage(
  sessionId: string,
  text: string
): Promise<SendMessageResponse> {
  const res = await fetch(`${API_BASE}/api/conversation/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId, text }),
  });
  return asJson<SendMessageResponse>(res);
}

export function audioUrlFor(path: string): string {
  // backend returns a path like /api/audio/<file>.wav
  return `${API_BASE}${path}`;
}
