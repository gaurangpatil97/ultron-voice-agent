"use client";

import { useState } from "react";
import LandingScreen from "@/components/LandingScreen";
import ConversationScreen from "@/components/ConversationScreen";

export default function Home() {
  const [view, setView] = useState<"landing" | "conversation">("landing");
  const [starting, setStarting] = useState(false);

  function handleStart() {
    setStarting(true);
    // Small deliberate beat before the cut to full-screen conversation --
    // reads as a "system waking up" transition rather than an instant jump.
    setTimeout(() => {
      setView("conversation");
      setStarting(false);
    }, 350);
  }

  if (view === "conversation") {
    return <ConversationScreen />;
  }

  return <LandingScreen onStart={handleStart} starting={starting} />;
}
