import React, { useRef, useState, useEffect } from "react";
import { Mic, Square, X, Send } from "lucide-react";
import { showError } from "../store";
export function VoiceRecorder({ send, disabled, lavender = false }) {
  const recorder = useRef(null);
  const stream = useRef(null);
  const chunks = useRef([]);
  const cancelled = useRef(false);
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [recording, setRecording] = useState(false);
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
      recorder.current.ondataavailable = (event) =>
        chunks.current.push(event.data);
      recorder.current.onstop = () => {
        stream.current.getTracks().forEach((track) => track.stop());
        if (!cancelled.current) {
          const type = recorder.current.mimeType;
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
    recorder.current?.stop();
  }
  return recording ? (
    <div className="voice-controls">
      <span className="record-dot" />
      {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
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
    <div className="voice-controls">
      <audio src={url} controls />
      <button
        type="button"
        className="icon-button"
        onClick={() => setFile(null)}
        aria-label="Discard recording"
      >
        <X />
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={async () => {
          await send(file, "voice");
          setFile(null);
        }}
        aria-label="Send recording"
      >
        <Send />
      </button>
    </div>
  ) : (
    <button
      type="button"
      className={lavender ? "mic-lavender-btn" : "icon-button"}
      disabled={disabled}
      onClick={start}
      aria-label="Record voice message"
      title="Record voice note"
    >
      <Mic size={lavender ? 19 : 22} />
    </button>
  );
}
