import React, { useEffect, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";

const SPEEDS = [1, 1.5, 2, 0.75];

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function VoicePlayer({ src, compact = false, onDownload }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const syncDuration = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      } else if (el.seekable?.length) {
        const end = el.seekable.end(el.seekable.length - 1);
        if (Number.isFinite(end) && end > 0) setDuration(end);
      }
    };
    const onTime = () => {
      setCurrent(el.currentTime || 0);
      syncDuration();
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setCurrent(0);
      el.currentTime = 0;
    };
    el.addEventListener("loadedmetadata", syncDuration);
    el.addEventListener("durationchange", syncDuration);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("loadedmetadata", syncDuration);
      el.removeEventListener("durationchange", syncDuration);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
  }, [src]);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el || !src) return;
    if (el.paused) {
      await el.play().catch(() => {});
    } else {
      el.pause();
    }
  }

  function seek(event) {
    const el = audioRef.current;
    if (!el || !duration) return;
    const next = Number(event.target.value);
    el.currentTime = next;
    setCurrent(next);
  }

  function cycleSpeed() {
    const nextIndex = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIndex);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIndex];
    }
  }

  const max = duration > 0 ? duration : Math.max(current, 1);

  return (
    <div className={`voice-player ${compact ? "compact" : ""}`}>
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        className="voice-play-btn"
        onClick={togglePlay}
        disabled={!src}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <div className="voice-track">
        <input
          type="range"
          min={0}
          max={max}
          step="0.05"
          value={Math.min(current, max)}
          onChange={seek}
          aria-label="Voice note progress"
          disabled={!src}
        />
        <div className="voice-meta">
          <span>
            {playing || current > 0
              ? formatClock(current)
              : formatClock(duration)}
          </span>
          <button
            type="button"
            className="voice-speed-btn"
            onClick={cycleSpeed}
            aria-label="Change playback speed"
          >
            {SPEEDS[speedIndex]}×
          </button>
        </div>
      </div>
      {onDownload && (
        <button
          type="button"
          className="voice-download-btn"
          onClick={onDownload}
          title="Save voice note"
          aria-label="Download voice note"
        >
          <Download size={15} />
        </button>
      )}
    </div>
  );
}
