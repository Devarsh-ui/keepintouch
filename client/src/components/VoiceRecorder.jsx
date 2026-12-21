import React, { useRef, useState, useEffect } from "react";
import { Mic, Square, X, Send } from "lucide-react";
import { showError } from "../store";
import { VoicePlayer } from "./VoicePlayer";

export function VoiceRecorder({ send, disabled }) {
  const recorder = useRef(null);
  const stream = useRef(null);
  const chunks = useRef([]);
  const cancelled = useRef(false);
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);
  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  async function start() {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const mime = [
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find((value) => MediaRecorder.isTypeSupported(value));
      recorder.current = new MediaRecorder(
        stream.current,
        mime ? { mimeType: mime } : {},
      );
      chunks.current = [];
      cancelled.current = false;
      recorder.current.ondataavailable = (event) => {
        if (event.data?.size) chunks.current.push(event.data);
      };
      recorder.current.onstop = () => {
        stream.current?.getTracks().forEach((track) => track.stop());
        if (!cancelled.current && chunks.current.length) {
          const type = recorder.current.mimeType || "audio/webm";
          const ext = type.includes("mp4")
            ? "m4a"
            : type.includes("ogg")
              ? "ogg"
              : "webm";
          setFile(
            new File(chunks.current, `voice-${Date.now()}.${ext}`, { type }),
          );
        }
        setRecording(false);
      };
      recorder.current.start();
      setElapsed(0);
      setRecording(true);
    } catch (err) {
      stream.current?.getTracks().forEach((track) => track.stop());
      showError(err);
    }
  }
  function stop(cancel = false) {
    cancelled.current = cancel;
    if (recorder.current?.state && recorder.current.state !== "inactive") {
      recorder.current.stop();
    } else {
      stream.current?.getTracks().forEach((track) => track.stop());
      setRecording(false);
    }
  }
  return recording ? (
    <div className="voice-controls">
      <span className="record-dot" />
      <span>
        {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
      </span>
      <button
        type="button"
        className="icon-button"
        onClick={() => stop()}
        aria-label="Stop recording"
      >
        <Square size={19} />
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={() => stop(true)}
        aria-label="Cancel recording"
      >
        <X size={19} />
      </button>
    </div>
  ) : file ? (
    <div className="voice-controls voice-preview-wrap">
      <VoicePlayer src={url} compact />
      <button
        type="button"
        className="icon-button"
        disabled={sending}
        onClick={() => setFile(null)}
        aria-label="Discard recording"
      >
        <X size={18} />
      </button>
      <button
        type="button"
        className="icon-button send-voice-btn"
        disabled={sending}
        onClick={async () => {
          setSending(true);
          try {
            await send(file, "voice");
            setFile(null);
          } finally {
            setSending(false);
          }
        }}
        aria-label="Send recording"
      >
        <Send size={18} />
      </button>
    </div>
  ) : (
    <button
      type="button"
      className="icon-button"
      disabled={disabled}
      onClick={start}
      aria-label="Record voice message"
    >
      <Mic size={22} />
    </button>
  );
}
