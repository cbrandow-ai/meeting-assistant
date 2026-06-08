"use client";

import { useState } from "react";
import HomeScreen from "@/components/HomeScreen";
import MeetingScreen from "@/components/MeetingScreen";
import SummaryScreen from "@/components/SummaryScreen";

export default function Page() {
  // "home" | "meeting" | "summary"
  const [screen, setScreen] = useState("home");
  const [transcript, setTranscript] = useState("");

  function startMeeting() {
    setTranscript("");
    setScreen("meeting");
  }

  function endMeeting(finalTranscript) {
    setTranscript(finalTranscript);
    setScreen("summary");
  }

  function goHome() {
    setScreen("home");
  }

  if (screen === "meeting") {
    return <MeetingScreen onEnd={endMeeting} onCancel={goHome} />;
  }

  if (screen === "summary") {
    return <SummaryScreen transcript={transcript} onDone={goHome} />;
  }

  return <HomeScreen onStart={startMeeting} />;
}
