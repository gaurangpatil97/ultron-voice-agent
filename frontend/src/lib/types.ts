export type ChatRole = "user" | "ultron" | "status";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
}

export interface StartConversationResponse {
  session_id: string;
  voice_ready: boolean;
  voice_status_detail?: string;
  llm_mode: "live" | "mock";
}

export interface SendMessageResponse {
  session_id: string;
  reply_text: string;
  audio_url: string;
  turn_index: number;
}

export interface AudioLevels {
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  amplitude: number; // 0..1, overall RMS-ish level
}
