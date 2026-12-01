"use client";

interface LandingScreenProps {
  onStart: () => void;
  starting: boolean;
}

export default function LandingScreen({ onStart, starting }: LandingScreenProps) {
  return (
    <div className="landing-root" data-testid="landing-screen">
      <div className="landing-scanlines" />
      <div className="landing-vignette" />

      <div className="relative z-10 flex flex-col items-center gap-8 px-6 text-center">
        <div className="flex flex-col gap-3">
          <h1 className="landing-title text-4xl sm:text-6xl">Ultron</h1>
          <p className="landing-subtitle text-xs sm:text-sm">A synthetic intelligence, awake</p>
        </div>

        <button
          className="start-button"
          onClick={onStart}
          disabled={starting}
          data-testid="start-conversation-button"
        >
          {starting ? "Initializing..." : "Start Conversation"}
        </button>
      </div>

      <div className="corner-bracket border-l border-t" style={{ top: "5%", left: "5%" }} />
      <div className="corner-bracket border-r border-t" style={{ top: "5%", right: "5%" }} />
      <div className="corner-bracket border-l border-b" style={{ bottom: "5%", left: "5%" }} />
      <div className="corner-bracket border-r border-b" style={{ bottom: "5%", right: "5%" }} />
    </div>
  );
}
