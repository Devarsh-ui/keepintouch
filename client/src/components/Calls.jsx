import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Camera,
  CameraOff,
  Maximize,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  PictureInPicture2,
  SwitchCamera,
  Video,
  Volume2,
} from "lucide-react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "./common";
import { emit, refresh, request, showError, socket, store } from "../store";
import { playCallTone, unlockCallAudio } from "../services/callAudio";
import {
  hasActivePushSubscription,
  showLocalNotification,
} from "../services/push";

const Context = createContext(null);
export const useCalls = () => useContext(Context);
const CALL_KEY = "kit-active-call";
const CALL_MIN_KEY = "kit-call-minimized";
function readSavedCall() {
  try {
    const raw = sessionStorage.getItem(CALL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function readSavedMinimized() {
  try {
    return sessionStorage.getItem(CALL_MIN_KEY) === "1";
  } catch {
    return false;
  }
}
export function CallsProvider({ children }) {
  const user = useSelector((state) => state.user);
  const navigate = useNavigate();
  const location = useLocation();
  const [call, setCall] = useState(readSavedCall);
  const [minimized, setMinimized] = useState(readSavedMinimized);
  const [working, setWorking] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [signalingOnline, setSignalingOnline] = useState(socket.connected);
  const [audioReady, setAudioReady] = useState(false);
  const current = useRef(call);
  const busy = useRef(false);
  const earlyAvailability = useRef(null);
  const answerPlayed = useRef(call?.status === "answered" ? call._id : null);
  const restored = useRef(false);
  const pc = useRef(null);
  const local = useRef(null);
  const remote = useRef(null);
  const candidates = useRef([]);
  const disconnectTimer = useRef(null);
  const [stream, setStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [connection, setConnection] = useState("Connecting");
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true);
  const [duration, setDuration] = useState(0);
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const preferences = user?.notifications || {};
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  function update(value) {
    current.current = value;
    setCall(value);
    try {
      if (value) sessionStorage.setItem(CALL_KEY, JSON.stringify(value));
      else {
        sessionStorage.removeItem(CALL_KEY);
        sessionStorage.removeItem(CALL_MIN_KEY);
      }
    } catch {}
  }
  useEffect(() => {
    try {
      if (call) sessionStorage.setItem(CALL_MIN_KEY, minimized ? "1" : "0");
    } catch {}
  }, [minimized, call?._id]);
  function resetPeer() {
    clearTimeout(disconnectTimer.current);
    if (pc.current) pc.current.onconnectionstatechange = null;
    pc.current?.close();
    pc.current = null;
    remote.current = null;
    candidates.current = [];
    setRemoteStream(null);
  }
  function cleanup(clearStorage = true) {
    resetPeer();
    local.current?.getTracks().forEach((track) => track.stop());
    local.current = null;
    setStream(null);
    setMuted(false);
    setCamera(true);
    setDuration(0);
    setConnection("Connecting");
    setMinimized(false);
    earlyAvailability.current = null;
    if (clearStorage) update(null);
    else {
      current.current = null;
      setCall(null);
    }
  }
  async function media(type) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "Microphone or camera access requires a secure (HTTPS or localhost) connection.",
      );
    return navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video",
    });
  }
  async function ensureSocket() {
    if (!navigator.onLine) return false;
    if (socket.connected) return true;
    if (!store.getState().token) await refresh().catch(() => {});
    if (!store.getState().token) return false;
    socket.connect();
    return new Promise((resolve) => {
      if (socket.connected) return resolve(true);
      const timer = setTimeout(() => {
        socket.off("connect", onConnect);
        resolve(socket.connected);
      }, 3500);
      const onConnect = () => {
        clearTimeout(timer);
        resolve(true);
      };
      socket.once("connect", onConnect);
    });
  }
  function setLocalMedia(value) {
    local.current = value;
    setStream(value);
  }
  async function signalEnd(id, reject = false) {
    const action = reject ? "reject" : "end";
    try {
      if (socket.connected) await emit(`call:${action}`, { id });
      else await request("post", `/calls/${id}/${action}`);
    } catch {
      await request("post", `/calls/${id}/${action}`).catch(() => {});
    }
  }
  async function peer(id) {
    if (pc.current) return pc.current;
    const iceServers = await request("get", "/calls/ice");
    if (current.current?._id !== id) throw new Error("Call has ended");
    const connection = new RTCPeerConnection({ iceServers });
    pc.current = connection;
    for (const track of local.current?.getTracks() || [])
      connection.addTrack(track, local.current);
    connection.ontrack = (event) => {
      remote.current = event.streams[0] || new MediaStream([event.track]);
      setRemoteStream(remote.current);
    };
    connection.onicecandidate = (event) => {
      if (event.candidate)
        emit("call:ice", { id, signal: event.candidate.toJSON() }).catch(
          showError,
        );
    };
    connection.onconnectionstatechange = () => {
      if (current.current?._id !== id) return;
      setConnection(connection.connectionState);
      clearTimeout(disconnectTimer.current);
      if (connection.connectionState === "disconnected") {
        disconnectTimer.current = setTimeout(() => {
          signalEnd(id, false);
          cleanup();
        }, 15000);
      }
      if (connection.connectionState === "failed") {
        signalEnd(id, false);
        cleanup();
      }
    };
    return connection;
  }
  async function flush(connection) {
    for (const candidate of candidates.current)
      await connection.addIceCandidate(candidate);
    candidates.current = [];
  }
  async function start(conversation, type, person) {
    if (current.current) { showError(new Error("You're already on a call.")); return; }
    if (busy.current) return;
    unlockCallAudio().then(setAudioReady).catch(() => {});
    busy.current = true;
    setWorking(true);
    try {
      if (!(await ensureSocket())) {
        playCallTone("unavailable", preferences);
        showError(new Error("You're not connected. Try again when you're online."));
        return;
      }
      const value = await media(type);
      if (current.current) { value.getTracks().forEach(track => track.stop()); return; }
      setLocalMedia(value);
      const row = await emit("call:start", { conversation, type }).catch(
        async (err) => {
          if (
            !["Session expired", "Unauthorized", "Connection unavailable"].includes(
              err?.message,
            )
          )
            throw err;
          await refresh().catch(() => {});
          if (!(await ensureSocket())) throw err;
          return emit("call:start", { conversation, type });
        },
      );
      const reachable = earlyAvailability.current?.id === row._id ? earlyAvailability.current.reachable : row.recipientReachable;
      setMinimized(false);
      update({ ...row, peer: person, direction: "outgoing", recipientReachable: reachable });
    } catch (err) {
      cleanup();
      showError(err);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  async function accept() {
    const row = current.current;
    if (!row || row.status !== "ringing" || busy.current) return;
    unlockCallAudio().then(setAudioReady).catch(() => {});
    busy.current = true;
    setWorking(true);
    try {
      if (!(await ensureSocket()))
        throw new Error("You're not connected. Try again when you're online.");
      const value = await media(row.type);
      if (current.current?._id !== row._id) { value.getTracks().forEach(track => track.stop()); return; }
      setLocalMedia(value);
      await peer(row._id);
      if (current.current?._id !== row._id) return;
      const accepted = await emit("call:accept", { id: row._id });
      if (current.current?._id === row._id) update({ ...current.current, ...accepted });
    } catch (err) {
      if (current.current?._id === row._id) {
        showError(err);
        emit("call:reject", { id: row._id }).catch(() => {});
        cleanup();
      }
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  async function end(reject = false) {
    const row = current.current;
    if (!row) return;
    cleanup();
    await signalEnd(row._id, reject);
  }
  useEffect(() => {
    if (!user) return;
    let staleTimer;
    const clearStale = () => {
      clearTimeout(staleTimer);
      restored.current = true;
    };
    const scheduleStaleCheck = () => {
      clearTimeout(staleTimer);
      if (current.current && !restored.current) {
        staleTimer = setTimeout(() => {
          if (current.current && !restored.current) cleanup();
        }, 4000);
      }
    };
    const incoming = (row) => {
      clearStale();
      if (!current.current) {
        setMinimized(true);
        update({ ...row, direction: "incoming" });
        if (document.hidden && !hasActivePushSubscription()) {
          showLocalNotification(
            `Incoming ${row.type} call from ${row.peer?.name || "Your contact"}`,
            {
              body: "Tap to answer",
              tag: "kit-call",
              renotify: true,
              requireInteraction: true,
              data: { link: `/app/chats/${row.conversation}` },
            },
          );
        }
      }
      if (current.current?._id === row._id && !current.current.otherDevice)
        emit("call:alerting", { id: row._id }).catch(() => {});
    };
    const restore = async (row) => {
      clearStale();
      if (row.status === "answered") answerPlayed.current = row._id;
      update(row);
      try {
        if (!local.current) {
          const value = await media(row.type);
          if (current.current?._id !== row._id) {
            value.getTracks().forEach((track) => track.stop());
            return;
          }
          setLocalMedia(value);
        }
        if (row.status === "answered") {
          resetPeer();
          const conn = await peer(row._id);
          if (current.current?._id !== row._id) return;
          if (row.direction === "outgoing") {
            const offer = await conn.createOffer();
            await conn.setLocalDescription(offer);
            await emit("call:offer", {
              id: row._id,
              signal: { type: offer.type, sdp: offer.sdp },
            });
          } else {
            await emit("call:rejoin", { id: row._id });
          }
        }
      } catch (err) {
        showError(err);
      }
    };
    const otherDevice = (row) => {
      clearStale();
      answerPlayed.current = row._id;
      resetPeer();
      local.current?.getTracks().forEach((track) => track.stop());
      local.current = null;
      setStream(null);
      setMinimized(true);
      update({ ...row, direction: "incoming", otherDevice: true });
    };
    const rejoin = async ({ id }) => {
      const active = current.current;
      if (!active || active._id !== id || active.direction !== "outgoing")
        return;
      try {
        resetPeer();
        const conn = await peer(id);
        const offer = await conn.createOffer();
        await conn.setLocalDescription(offer);
        await emit("call:offer", {
          id,
          signal: { type: offer.type, sdp: offer.sdp },
        });
      } catch (err) {
        showError(err);
      }
    };
    const availability = (row) => {
      if (current.current?._id === row.id && current.current.status === "ringing") update({ ...current.current, recipientReachable: row.reachable });
      else if (!current.current) earlyAvailability.current = row;
    };
    const accepted = async (row) => {
      const active = current.current;
      if (!active || active._id !== row._id) return;
      update({ ...active, ...row });
      if (active.direction === "outgoing")
        try {
          const connection = await peer(row._id);
          const offer = await connection.createOffer();
          await connection.setLocalDescription(offer);
          await emit("call:offer", {
            id: row._id,
            signal: { type: offer.type, sdp: offer.sdp },
          });
        } catch (err) {
          if (current.current?._id === row._id) { showError(err); end(); }
        }
    };
    const offer = async ({ id, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      try {
        if (pc.current) resetPeer();
        const connection = await peer(id);
        await connection.setRemoteDescription(signal);
        await flush(connection);
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        await emit("call:answer", {
          id,
          signal: { type: answer.type, sdp: answer.sdp },
        });
      } catch (err) {
        showError(err);
        end();
      }
    };
    const answer = async ({ id, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      try {
        await pc.current.setRemoteDescription(signal);
        await flush(pc.current);
      } catch (err) {
        showError(err);
        end();
      }
    };
    const ice = async ({ id, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      try {
        if (pc.current?.remoteDescription)
          await pc.current.addIceCandidate(signal);
        else candidates.current.push(signal);
      } catch (err) {
        showError(err);
      }
    };
    const ended = (row) => {
      clearStale();
      if (current.current?._id === row._id) cleanup();
    };
    if (socket.connected) scheduleStaleCheck();
    const bindings = {
      connect: scheduleStaleCheck,
      "call:incoming": incoming,
      "call:restore": restore,
      "call:other-device": otherDevice,
      "call:rejoin": rejoin,
      "call:availability": availability,
      "call:accepted": accepted,
      "call:offer": offer,
      "call:answer": answer,
      "call:ice": ice,
      "call:end": ended,
    };
    for (const [event, handler] of Object.entries(bindings))
      socket.on(event, handler);
    return () => {
      clearTimeout(staleTimer);
      for (const [event, handler] of Object.entries(bindings))
        socket.off(event, handler);
      cleanup(false);
    };
  }, [user?._id]);
  useEffect(() => {
    const unlock = () => { if (user) unlockCallAudio().then(setAudioReady).catch(() => {}); };
    const updateOnline = () => setOnline(navigator.onLine);
    const updateSignaling = () => setSignalingOnline(socket.connected);
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    socket.on("connect", updateSignaling);
    socket.on("disconnect", updateSignaling);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      socket.off("connect", updateSignaling);
      socket.off("disconnect", updateSignaling);
    };
  }, [user?._id]);
  const canSignal = online && signalingOnline;
  const ringingTone = call?.otherDevice ? null : call?.status === "ringing" ? !canSignal ? "unavailable" : call.direction === "incoming" ? "incoming" : call.recipientReachable !== false ? "ringback" : "unavailable" : null;
  const connectionLost = !call?.otherDevice && call?.status === "answered" && (!online || ["disconnected", "failed"].includes(connection));
  useEffect(() => {
    const tone = ringingTone || (connectionLost ? "unavailable" : null);
    if (!tone) return;
    return playCallTone(tone, preferencesRef.current, Boolean(ringingTone));
  }, [ringingTone, connectionLost, call?._id, preferences.ringtone, preferences.ringtoneVolume, preferences.callTones]);
  useEffect(() => {
    if (call?.otherDevice || call?.status !== "answered" || answerPlayed.current === call._id) return;
    answerPlayed.current = call._id;
    return playCallTone("connected", preferencesRef.current);
  }, [call?._id, call?.status, call?.otherDevice]);
  useEffect(() => {
    if (call?.status !== "ringing") return;
    const remaining = Math.max(5000, Math.min(40000, 40000 - (Date.now() - new Date(call.createdAt))));
    const timeout = setTimeout(() => { if (current.current?._id === call._id && current.current.status === "ringing") cleanup(); }, remaining);
    return () => clearTimeout(timeout);
  }, [call?._id, call?.status]);
  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = stream;
  }, [stream, call?.status, minimized]);
  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream;
  }, [remoteStream, call?.status, minimized]);
  useEffect(() => {
    document.body.classList.toggle("has-call-bar", Boolean(call && minimized));
    return () => document.body.classList.remove("has-call-bar");
  }, [call?._id, minimized]);
  useEffect(() => {
    if (call?.status !== "answered") return;
    const tick = () =>
      setDuration(
        Math.max(
          0,
          Math.floor((Date.now() - new Date(call.answeredAt)) / 1000),
        ),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [call?.status, call?.answeredAt]);
  async function switchCamera() {
    try {
      const track = local.current?.getVideoTracks()[0];
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (device) => device.kind === "videoinput",
      );
      const index = devices.findIndex(
        (device) => device.deviceId === track?.getSettings().deviceId,
      );
      if (devices.length < 2) return;
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: devices[(index + 1) % devices.length].deviceId },
        },
      });
      const next = fresh.getVideoTracks()[0];
      await pc.current
        ?.getSenders()
        .find((sender) => sender.track?.kind === "video")
        ?.replaceTrack(next);
      local.current.removeTrack(track);
      track.stop();
      local.current.addTrack(next);
      setStream(new MediaStream(local.current.getTracks()));
    } catch (err) {
      showError(err);
    }
  }
  const clock = `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`;
  const statusText = call?.otherDevice
    ? `Accepted on another device · Ongoing · ${clock}`
    : call?.status === "answered"
      ? `${connectionLost ? "Reconnecting…" : connection === "connected" ? "Connected" : "Connecting…"} · ${clock}`
      : !canSignal
        ? "Waiting for connection…"
        : call?.direction === "incoming"
          ? `Incoming ${call.type} call`
          : call?.recipientReachable !== false
            ? "Ringing…"
            : "Waiting for contact to connect…";
  function backToChats() {
    setMinimized(true);
    if (!location.pathname.startsWith("/app/chats/")) navigate(`/app/chats/${call.conversation}`);
  }
  return (
    <Context.Provider value={{ start }}>
      {call && minimized && (
        <div
          className={`call-top-bar ${call.status === "answered" ? "is-live" : ""}`}
          role="region"
          aria-label="Ongoing call"
        >
          <button
            type="button"
            className="call-top-info"
            onClick={() => setMinimized(false)}
            title="Open call screen"
          >
            <span className="call-top-dot" aria-hidden="true" />
            <Phone size={15} />
            <strong>{call.peer?.name || "Your contact"}</strong>
            <span>
              {call.type === "video" ? "Video call" : "Voice call"} ·{" "}
              {statusText}
            </span>
          </button>
          <div className="call-top-actions">
            {call.otherDevice ? (
              <>
                <button
                  type="button"
                  className="call-top-btn"
                  onClick={() => setMinimized(false)}
                  aria-label="Open call details"
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  type="button"
                  className="call-top-btn decline"
                  onClick={() => cleanup()}
                  aria-label="Dismiss notice"
                >
                  Dismiss
                </button>
              </>
            ) : (
              <>
                {!audioReady &&
                  ringingTone &&
                  preferences.ringtoneVolume !== 0 &&
                  (ringingTone !== "incoming"
                    ? preferences.callTones !== false
                    : preferences.ringtone !== "silent") && (
                    <button
                      type="button"
                      className="call-top-btn"
                      onClick={() =>
                        unlockCallAudio().then(setAudioReady).catch(showError)
                      }
                      aria-label="Enable call sound"
                    >
                      <Volume2 size={15} />
                    </button>
                  )}
                {call.status === "ringing" && call.direction === "incoming" ? (
                  <button
                    type="button"
                    className="call-top-btn accept"
                    onClick={accept}
                    aria-label="Accept call"
                    disabled={working || !online}
                  >
                    <Phone size={15} />
                    <span>Accept</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="call-top-btn"
                      onClick={() => {
                        local.current
                          ?.getAudioTracks()
                          .forEach((track) => (track.enabled = muted));
                        setMuted(!muted);
                      }}
                      aria-label={muted ? "Unmute" : "Mute"}
                    >
                      {muted ? <MicOff size={15} /> : <Mic size={15} />}
                    </button>
                    {call.type === "video" && (
                      <button
                        type="button"
                        className="call-top-btn"
                        onClick={() => {
                          local.current
                            ?.getVideoTracks()
                            .forEach((track) => (track.enabled = !camera));
                          setCamera(!camera);
                        }}
                        aria-label="Toggle camera"
                      >
                        {camera ? <Camera size={15} /> : <CameraOff size={15} />}
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="call-top-btn"
                  onClick={() => setMinimized(false)}
                  aria-label="Open call"
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  type="button"
                  className="call-top-btn decline"
                  onClick={() =>
                    end(call.status === "ringing" && call.direction === "incoming")
                  }
                  aria-label="End or reject call"
                >
                  <PhoneOff size={15} />
                </button>
              </>
            )}
          </div>
          {!call.otherDevice && !(call.type === "video" && call.status === "answered") && (
            <audio ref={remoteVideo} autoPlay />
          )}
        </div>
      )}
      {children}
      {call && (!minimized || (!call.otherDevice && call.type === "video" && call.status === "answered")) && (
        <div className={`call-screen ${minimized ? "call-dock" : ""}`} role={minimized ? "region" : "dialog"} aria-label={minimized ? "Minimized video call" : "Call"}>
          <div className="call-header">
            <div className="call-heading"><strong>{minimized ? call.peer?.name || "Your contact" : `Keep in Touch · ${call.type} call`}</strong><span role="status">{statusText}</span></div>
            <button className="call-minimize" type="button" onClick={minimized ? () => setMinimized(false) : backToChats} aria-label={minimized ? "Open call" : "Minimize call and return to chats"} title={minimized ? "Open call" : "Back to chats"}>{minimized ? <Maximize2 size={20}/> : <MessageCircle size={20}/>}<span>{minimized ? "Open call" : "Back to chats"}</span></button>
          </div>
          {!call.otherDevice && call.type === "video" && call.status === "answered" ? (
            <div className="video-frame">
              <video ref={remoteVideo} autoPlay playsInline />
              <video
                ref={localVideo}
                className="local-video"
                muted
                autoPlay
                playsInline
              />
            </div>
          ) : (
            <div className="call-person">
              <Avatar person={call.peer} size={112} />
              <h2>{call.peer?.name || "Your contact"}</h2>
              <p>
                {statusText}
              </p>
              {!call.otherDevice && <audio ref={remoteVideo} autoPlay />}
            </div>
          )}
          {!minimized && !call.otherDevice && !audioReady && ringingTone && preferences.ringtoneVolume !== 0 && (ringingTone !== "incoming" ? preferences.callTones !== false : preferences.ringtone !== "silent") && <button type="button" className="btn btn-outline call-enable-sound" onClick={() => unlockCallAudio().then(setAudioReady).catch(showError)}><Volume2 size={17}/> Enable call sound</button>}
          {!minimized && (call.otherDevice ? (
            <div className="call-controls">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => cleanup()}
              >
                Dismiss
              </button>
            </div>
          ) : (
            <div className="call-controls">
            {call.status === "ringing" && call.direction === "incoming" ? (
              <button
                className="call-button accept"
                onClick={accept}
                aria-label="Accept call"
                disabled={working || !online}
              >
                <Phone />
              </button>
            ) : (
              <>
                <button
                  className="call-button"
                  onClick={() => {
                    local.current
                      ?.getAudioTracks()
                      .forEach((track) => (track.enabled = muted));
                    setMuted(!muted);
                  }}
                  aria-label={muted ? "Unmute" : "Mute"}
                >
                  {muted ? <MicOff /> : <Mic />}
                </button>
                {call.type === "video" && (
                  <>
                    <button
                      className="call-button"
                      onClick={() => {
                        local.current
                          ?.getVideoTracks()
                          .forEach((track) => (track.enabled = !camera));
                        setCamera(!camera);
                      }}
                      aria-label="Toggle camera"
                    >
                      {camera ? <Camera /> : <CameraOff />}
                    </button>
                    {!minimized && <><button
                      className="call-button"
                      onClick={switchCamera}
                      aria-label="Switch camera"
                    >
                      <SwitchCamera />
                    </button>
                    <button
                      className="call-button"
                      onClick={() =>
                        remoteVideo.current
                          ?.requestFullscreen?.()
                          .catch(showError)
                      }
                      aria-label="Fullscreen"
                    >
                      <Maximize />
                    </button>
                    {document.pictureInPictureEnabled && (
                      <button
                        className="call-button"
                        aria-label="Picture in picture"
                        onClick={() =>
                          remoteVideo.current
                            ?.requestPictureInPicture?.()
                            .catch(showError)
                        }
                      >
                        <PictureInPicture2 />
                      </button>
                    )}
                    </>}
                  </>
                )}
              </>
            )}
            <button
              className="call-button decline"
              onClick={() =>
                end(call.status === "ringing" && call.direction === "incoming")
              }
              aria-label="End or reject call"
            >
              <PhoneOff />
            </button>
          </div>
          ))}
        </div>
      )}
    </Context.Provider>
  );
}
