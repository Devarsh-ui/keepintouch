import React, { useEffect, useRef, useState } from "react";
import { Mic, Pause, Send, Trash2 } from "lucide-react";
import { showError } from "../store";

const BAR_COUNT = 28;

export function VoiceRecorder({ send, disabled, onActiveChange }) {
  const recorder = useRef(null);
  const stream = useRef(null);
  const chunks = useRef([]);
  const modeRef = useRef("discard"); // "discard" | "send"
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sending, setSending] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState(() => Array(BAR_COUNT).fill(0.18));

  useEffect(() => {
    onActiveChange?.(recording);
  }, [recording, onActiveChange]);

  useEffect(() => {
    if (!recording || paused) return;
    const id = setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => clearInterval(id);
  }, [recording, paused]);

  function stopMeter() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioCtxRef.current?.close?.().catch(() => {});
    audioCtxRef.current = null;
  }

  useEffect(
    () => () => {
      stopMeter();
      stream.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  function startMeter(mediaStream) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(mediaStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let tick = 0;
      const sample = () => {
        if (recorder.current?.state === "recording") {
          tick += 1;
          if (tick % 4 === 0) {
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const level = Math.min(
              1,
              Math.max(0.14, sum / (data.length * 140)),
            );
            setBars((prev) => [...prev.slice(1), level]);
          }
        }
        rafRef.current = requestAnimationFrame(sample);
      };
      rafRef.current = requestAnimationFrame(sample);
    } catch {}
  }

  async function start() {
    if (disabled || recording || sending) return;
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
      modeRef.current = "discard";
      recorder.current.ondataavailable = (event) => {
        if (event.data?.size) chunks.current.push(event.data);
      };
      recorder.current.onstop = async () => {
        stopMeter();
        stream.current?.getTracks().forEach((track) => track.stop());
        const shouldSend = modeRef.current === "send" && chunks.current.length > 0;
        const recordedType = recorder.current?.mimeType || "audio/webm";
        const collected = [...chunks.current];
        chunks.current = [];
        setRecording(false);
        setPaused(false);
        setElapsed(0);
        setBars(Array(BAR_COUNT).fill(0.18));
        if (shouldSend) {
          setSending(true);
          try {
            const ext = recordedType.includes("mp4")
              ? "m4a"
              : recordedType.includes("ogg")
                ? "ogg"
                : "webm";
            const file = new File(collected, `voice-${Date.now()}.${ext}`, {
              type: recordedType,
            });
            await send(file, "voice");
          } catch (err) {
            showError(err);
          } finally {
            setSending(false);
          }
        }
      };
      recorder.current.start(200);
      startMeter(stream.current);
      setElapsed(0);
      setPaused(false);
      setBars(Array(BAR_COUNT).fill(0.18));
      setRecording(true);
    } catch (err) {
      stopMeter();
      stream.current?.getTracks().forEach((track) => track.stop());
      showError(err);
    }
  }

  function finish(mode) {
    modeRef.current = mode;
    if (recorder.current?.state && recorder.current.state !== "inactive") {
      recorder.current.stop();
    } else {
      stopMeter();
      stream.current?.getTracks().forEach((track) => track.stop());
      setRecording(false);
      setPaused(false);
    }
  }

  function togglePause() {
    const rec = recorder.current;
    if (!rec || rec.state === "inactive") return;
    if (rec.state === "recording" && typeof rec.pause === "function") {
      rec.pause();
      setPaused(true);
    } else if (rec.state === "paused" && typeof rec.resume === "function") {
      rec.resume();
      setPaused(false);
    }
  }

  if (!recording) {
    return (
      <button
        type="button"
        className="send-button mic-action"
        disabled={disabled || sending}
        onClick={start}
        aria-label="Record voice message"
        title="Voice message"
      >
        <Mic size={20} />
      </button>
    );
  }

  return (
    <div className="whatsapp-voice-bar" role="region" aria-label="Voice recording">
      <button
        type="button"
        className="voice-trash-btn"
        onClick={() => finish("discard")}
        aria-label="Cancel voice message"
        title="Delete recording"
      >
        <Trash2 size={20} />
      </button>
      <span className={`record-dot ${paused ? "paused" : ""}`} aria-hidden="true" />
      <span className="voice-timer">
        {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
      </span>
      <div className="voice-wave" aria-hidden="true">
        {bars.map((level, index) => (
          <span
            key={index}
            className="voice-wave-bar"
            style={{ height: `${Math.round(level * 22)}px` }}
          />
        ))}
      </div>
      {typeof recorder.current?.pause === "function" && (
        <button
          type="button"
          className="voice-pause-btn"
          onClick={togglePause}
          aria-label={paused ? "Resume recording" : "Pause recording"}
          title={paused ? "Resume" : "Pause"}
        >
          {paused ? <Mic size={19} /> : <Pause size={19} />}
        </button>
      )}
      <button
        type="button"
        className="send-button voice-send-btn"
        disabled={sending}
        onClick={() => finish("send")}
        aria-label="Send voice message"
        title="Send voice message"
      >
        <Send size={20} />
      </button>
    </div>
  );
}
