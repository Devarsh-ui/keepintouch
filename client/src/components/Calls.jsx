import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Bluetooth,
  Camera,
  CameraOff,
  Check,
  Headphones,
  Maximize,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Smartphone,
  SwitchCamera,
  UserPlus,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "./common";
import { emit, refresh, request, showError, socket, store, toast } from "../store";
import { playCallTone, setCallAudioSink, unlockCallAudio } from "../services/callAudio";
import {
  hasActivePushSubscription,
  showLocalNotification,
} from "../services/push";

const Context = createContext(null);
export const useCalls = () => useContext(Context);
const CALL_KEY = "kit-active-call";
const CALL_MIN_KEY = "kit-call-minimized";
const PRIMARY_PEER = "__primary__";
const RING_MS = 40_000;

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

function classifyAudioLabel(label = "") {
  const lower = label.toLowerCase();
  if (/bluetooth|buds|airpods|hands-free|hf\b|a2dp|wireless/.test(lower))
    return "bluetooth";
  if (/headphone|headset|earphone|usb audio/.test(lower)) return "headphones";
  if (/earpiece|receiver|handset/.test(lower)) return "earpiece";
  if (/speaker/.test(lower)) return "speaker";
  return "earpiece";
}

function isHeadphoneDevice(label = "") {
  const kind = classifyAudioLabel(label);
  return kind === "bluetooth" || kind === "headphones";
}

function AudioDeviceIcon({ kind, size = 16 }) {
  if (kind === "bluetooth") return <Bluetooth size={size} />;
  if (kind === "headphones") return <Headphones size={size} />;
  if (kind === "speaker") return <Volume2 size={size} />;
  return <Smartphone size={size} />;
}

function ConferenceTile({
  stream,
  person,
  videoCall,
  cameraOff = false,
  statusLabel,
  attachMedia,
  sinkId,
}) {
  const mediaRef = useRef(null);
  const showAvatar =
    cameraOff || !stream?.getVideoTracks?.().some((t) => t.readyState === "live");

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    attachMedia(el);
    el.srcObject = stream || null;
    if (stream) {
      el.play?.().catch(() => {});
      if (sinkId && typeof el.setSinkId === "function") {
        el.setSinkId(sinkId).catch(() => {});
      }
    }
    return () => attachMedia(null);
  }, [stream, sinkId, videoCall]);

  return (
    <div className="conference-tile">
      {videoCall ? (
        <>
          <video ref={mediaRef} autoPlay playsInline />
          {showAvatar && (
            <div className="conference-avatar-fallback">
              <Avatar person={person} size={64} />
              <span>{cameraOff ? "Camera off" : ""}</span>
            </div>
          )}
        </>
      ) : (
        <div className="conference-voice-tile">
          <Avatar person={person} size={68} />
          <audio ref={mediaRef} autoPlay />
        </div>
      )}
      <div className="conference-tile-label">
        <span>{person?.name || "Participant"}</span>
        {statusLabel && <small>{statusLabel}</small>}
      </div>
    </div>
  );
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
  const [stream, setStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [connection, setConnection] = useState("Connecting");
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [duration, setDuration] = useState(0);
  const [dockPos, setDockPos] = useState(null);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [audioInputs, setAudioInputs] = useState([]);
  const [audioRoute, setAudioRoute] = useState("earpiece");
  const [selectedOutput, setSelectedOutput] = useState("");
  const [selectedInput, setSelectedInput] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState("");
  const [connections, setConnections] = useState([]);
  const [invitingId, setInvitingId] = useState("");
  const [remoteMediaState, setRemoteMediaState] = useState({});

  const current = useRef(call);
  const userRef = useRef(user);
  userRef.current = user;
  const busy = useRef(false);
  const earlyAvailability = useRef(null);
  const answerPlayed = useRef(call?.status === "answered" ? call._id : null);
  const restored = useRef(false);
  const peersRef = useRef(new Map());
  const remoteStreamsRef = useRef(new Map());
  const peerStatesRef = useRef(new Map());
  const candidatesRef = useRef(new Map());
  const iceCacheRef = useRef(null);
  const local = useRef(null);
  const disconnectTimer = useRef(null);
  const dockRef = useRef(null);
  const dragRef = useRef(null);
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const remoteTileElsRef = useRef(new Map());
  const switchingCamera = useRef(false);
  const facingModeRef = useRef("user");
  const wakeLockRef = useRef(null);
  const renegotiatingRef = useRef(false);
  const lastRecoveryRef = useRef(0);
  const mutedRef = useRef(false);
  const cameraRef = useRef(true);
  const selectedOutputRef = useRef("");
  const audioRouteRef = useRef("earpiece");
  const pipWindowRef = useRef(null);
  const pendingCallActionRef = useRef(null);

  mutedRef.current = muted;
  cameraRef.current = camera;
  selectedOutputRef.current = selectedOutput;
  audioRouteRef.current = audioRoute;

  const preferences = user?.notifications || {};
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const sinkSupported =
    typeof HTMLMediaElement !== "undefined" &&
    typeof HTMLMediaElement.prototype.setSinkId === "function";
  const selectOutputSupported =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.selectAudioOutput === "function";

  function primaryPeerId(row = current.current) {
    if (!row) return PRIMARY_PEER;
    const selfId = userRef.current?._id;
    if (row.direction === "outgoing" || String(row.caller) === String(selfId)) {
      return row.recipient || PRIMARY_PEER;
    }
    return row.caller || PRIMARY_PEER;
  }

  function syncRemoteStreamsState() {
    setRemoteStreams(Object.fromEntries(remoteStreamsRef.current.entries()));
  }

  function syncAggregateConnectionState() {
    const states = [...peerStatesRef.current.values()];
    if (!states.length) return;
    if (states.includes("connected")) setConnection("connected");
    else if (states.includes("connecting") || states.includes("new"))
      setConnection("connecting");
    else if (states.includes("disconnected")) setConnection("disconnected");
    else if (states.includes("failed")) setConnection("failed");
  }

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

  function closePeer(peerKey) {
    const conn = peersRef.current.get(peerKey);
    if (conn) {
      conn.onconnectionstatechange = null;
      conn.close();
      peersRef.current.delete(peerKey);
    }
    peerStatesRef.current.delete(peerKey);
    remoteStreamsRef.current.delete(peerKey);
    candidatesRef.current.delete(peerKey);
    syncRemoteStreamsState();
    syncAggregateConnectionState();
  }

  function resetPeers() {
    clearTimeout(disconnectTimer.current);
    for (const conn of peersRef.current.values()) {
      conn.onconnectionstatechange = null;
      conn.close();
    }
    peersRef.current.clear();
    peerStatesRef.current.clear();
    remoteStreamsRef.current.clear();
    candidatesRef.current.clear();
    setRemoteStreams({});
  }

  function clearCallNotifications() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.getNotifications?.() || [])
      .then((notes) => {
        for (const note of notes) {
          if (note.tag === "kit-call" || note.tag?.startsWith("kit-call-")) {
            note.close();
          }
        }
      })
      .catch(() => {});
  }

  function pipTargetVideo() {
    const remoteEl = remoteVideo.current;
    if (
      remoteEl &&
      remoteEl.tagName === "VIDEO" &&
      remoteEl.readyState >= 1 &&
      remoteEl.videoWidth > 0
    ) {
      return remoteEl;
    }
    for (const el of remoteTileElsRef.current.values()) {
      if (el?.tagName === "VIDEO" && el.readyState >= 1 && el.videoWidth > 0) {
        return el;
      }
    }
    const localEl = localVideo.current;
    if (localEl && localEl.tagName === "VIDEO" && localEl.readyState >= 1) {
      return localEl;
    }
    return remoteEl?.tagName === "VIDEO" ? remoteEl : localEl;
  }

  async function openDocumentPip(active) {
    if (!window.documentPictureInPicture?.requestWindow) return false;
    if (pipWindowRef.current && !pipWindowRef.current.closed) return true;
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 300,
        height: active.type === "video" ? 230 : 140,
      });
      pipWindowRef.current = pipWin;
      const doc = pipWin.document;
      doc.body.style.cssText =
        "margin:0;padding:12px;background:#191826;color:#fff;font-family:system-ui,sans-serif;display:flex;flex-direction:column;justify-content:space-between;height:100vh;box-sizing:border-box;";
      const header = doc.createElement("div");
      header.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;";
      const titleEl = doc.createElement("strong");
      titleEl.textContent = active.group
        ? active.conversationName || "Conference call"
        : active.peer?.name || "Active call";
      const badgeEl = doc.createElement("span");
      badgeEl.style.opacity = "0.75";
      badgeEl.textContent = active.type === "video" ? "Video call" : "Voice call";
      header.append(titleEl, badgeEl);
      doc.body.appendChild(header);

      const firstStream =
        remoteStreamsRef.current.get(primaryPeerId(active)) ||
        remoteStreamsRef.current.values().next().value;
      if (active.type === "video" && firstStream) {
        const vid = doc.createElement("video");
        vid.autoplay = true;
        vid.playsInline = true;
        vid.muted = true;
        vid.srcObject = firstStream;
        vid.style.cssText =
          "width:100%;flex:1;min-height:90px;object-fit:cover;border-radius:10px;margin:8px 0;background:#111;";
        doc.body.appendChild(vid);
        vid.play?.().catch(() => {});
      }

      const controls = doc.createElement("div");
      controls.style.cssText = "display:flex;gap:8px;justify-content:center;";
      const muteBtn = doc.createElement("button");
      muteBtn.textContent = mutedRef.current ? "Unmute" : "Mute";
      muteBtn.style.cssText =
        "border:0;border-radius:8px;padding:8px 12px;background:#2f2e42;color:#fff;cursor:pointer;font-weight:600;";
      muteBtn.onclick = () => {
        toggleMute();
        muteBtn.textContent = mutedRef.current ? "Unmute" : "Mute";
      };
      const endBtn = doc.createElement("button");
      endBtn.textContent = "End";
      endBtn.style.cssText =
        "border:0;border-radius:8px;padding:8px 14px;background:#be465e;color:#fff;cursor:pointer;font-weight:600;";
      endBtn.onclick = () => {
        pipWin.close();
        end(false);
      };
      controls.append(muteBtn, endBtn);
      doc.body.appendChild(controls);
      pipWin.addEventListener("pagehide", () => {
        if (pipWindowRef.current === pipWin) pipWindowRef.current = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  async function enterSystemPip() {
    const active = current.current;
    if (!active || active.otherDevice || active.status !== "answered") {
      return false;
    }
    if (active.type === "video") {
      const target = pipTargetVideo();
      if (target) {
        if (document.pictureInPictureElement === target) return true;
        try {
          if (
            document.pictureInPictureEnabled &&
            typeof target.requestPictureInPicture === "function"
          ) {
            if (target.paused) await target.play().catch(() => {});
            await target.requestPictureInPicture();
            return true;
          }
          if (
            typeof target.webkitSupportsPresentationMode === "function" &&
            target.webkitSupportsPresentationMode("picture-in-picture")
          ) {
            if (target.paused) await target.play().catch(() => {});
            target.webkitSetPresentationMode("picture-in-picture");
            return true;
          }
        } catch {}
      }
    }
    return openDocumentPip(active);
  }

  async function exitSystemPip() {
    try {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      pipWindowRef.current = null;
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      }
      const target = pipTargetVideo();
      if (
        target?.webkitPresentationMode === "picture-in-picture" &&
        typeof target.webkitSetPresentationMode === "function"
      ) {
        target.webkitSetPresentationMode("inline");
      }
    } catch {}
  }

  function releaseWakeLock() {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    lock?.release?.().catch(() => {});
  }

  async function requestWakeLock() {
    if (
      wakeLockRef.current ||
      document.visibilityState !== "visible" ||
      !navigator.wakeLock?.request ||
      !current.current ||
      current.current.otherDevice
    ) {
      return;
    }
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!current.current || document.visibilityState !== "visible") {
        lock.release?.().catch(() => {});
        return;
      }
      wakeLockRef.current = lock;
      lock.addEventListener?.("release", () => {
        if (wakeLockRef.current === lock) wakeLockRef.current = null;
      });
    } catch {}
  }

  function clearMediaSession() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = "none";
      navigator.mediaSession.metadata = null;
    } catch {}
    for (const action of [
      "hangup",
      "togglemicrophone",
      "togglecamera",
      "enterpictureinpicture",
    ]) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {}
    }
  }

  function emitMediaState(cameraOn = cameraRef.current, mutedOn = mutedRef.current) {
    const activeId = current.current?._id;
    if (!activeId || !socket.connected || current.current?.otherDevice) return;
    emit("call:media-state", {
      id: activeId,
      camera: Boolean(cameraOn),
      muted: Boolean(mutedOn),
    }).catch(() => {});
  }

  function toggleMute() {
    const nextMuted = !mutedRef.current;
    local.current
      ?.getAudioTracks()
      .forEach((track) => (track.enabled = !nextMuted));
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    emitMediaState(cameraRef.current, nextMuted);
  }

  function toggleCamera() {
    const nextCamera = !cameraRef.current;
    local.current
      ?.getVideoTracks()
      .forEach((track) => (track.enabled = nextCamera));
    cameraRef.current = nextCamera;
    setCamera(nextCamera);
    emitMediaState(nextCamera, mutedRef.current);
  }

  function cleanup(clearStorage = true) {
    resetPeers();
    releaseWakeLock();
    clearMediaSession();
    exitSystemPip();
    clearCallNotifications();
    renegotiatingRef.current = false;
    lastRecoveryRef.current = 0;
    iceCacheRef.current = null;
    local.current?.getTracks().forEach((track) => track.stop());
    local.current = null;
    setStream(null);
    setMuted(false);
    setCamera(true);
    setRemoteMediaState({});
    facingModeRef.current = "user";
    setDuration(0);
    setConnection("Connecting");
    setMinimized(false);
    setDockPos(null);
    setAudioMenuOpen(false);
    setInviteOpen(false);
    setAudioRoute("earpiece");
    setSelectedOutput("");
    setSelectedInput("");
    setCallAudioSink("").catch(() => {});
    earlyAvailability.current = null;
    if (clearStorage) update(null);
    else {
      current.current = null;
      setCall(null);
    }
  }

  async function acquireMedia(constraints) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      if (err?.name !== "NotReadableError") throw err;
      await new Promise((resolve) => setTimeout(resolve, 150));
      return navigator.mediaDevices.getUserMedia(constraints);
    }
  }

  async function media(type) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "Microphone or camera access requires a secure (HTTPS or localhost) connection.",
      );
    const captured = await acquireMedia({
      audio: true,
      video: type === "video" ? { facingMode: "user" } : false,
    });
    if (type === "video") {
      const detected = captured.getVideoTracks()[0]?.getSettings?.().facingMode;
      facingModeRef.current =
        detected === "environment" ? "environment" : "user";
    }
    const audioId = captured.getAudioTracks()[0]?.getSettings?.().deviceId;
    if (audioId) setSelectedInput(audioId);
    return captured;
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

  async function replaceSenderTracks(kind, nextTrack) {
    for (const conn of peersRef.current.values()) {
      const sender = conn
        .getSenders()
        .find((item) => item.track?.kind === kind);
      if (sender) await sender.replaceTrack(nextTrack);
    }
  }

  async function refreshAudioDevices(autoApply = false) {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === "audiooutput");
      const inputs = devices.filter((d) => d.kind === "audioinput");
      setAudioOutputs(outputs);
      setAudioInputs(inputs);
      const hasHeadphones =
        outputs.some((d) => isHeadphoneDevice(d.label)) ||
        inputs.some((d) => isHeadphoneDevice(d.label));
      if (autoApply) {
        const nextRoute = hasHeadphones ? "headphones" : "earpiece";
        await setAudioRouteMode(nextRoute, { outputs, inputs, silent: true });
      }
    } catch {}
  }

  async function applyAudioOutput(deviceId, explicitRoute = null) {
    selectedOutputRef.current = deviceId;
    setSelectedOutput(deviceId);
    const targets = [
      remoteVideo.current,
      ...remoteTileElsRef.current.values(),
    ].filter(Boolean);
    let applied = false;
    for (const el of targets) {
      if (typeof el.setSinkId === "function") {
        try {
          await el.setSinkId(deviceId);
          applied = true;
        } catch (err) {
          showError(err);
          return false;
        }
      }
    }
    await setCallAudioSink(deviceId);
    const chosen = audioOutputs.find((d) => d.deviceId === deviceId);
    if (explicitRoute) {
      setAudioRoute(explicitRoute);
      audioRouteRef.current = explicitRoute;
    } else if (chosen) {
      const nextRoute = isHeadphoneDevice(chosen.label)
        ? "headphones"
        : classifyAudioLabel(chosen.label) === "speaker"
          ? "speaker"
          : "earpiece";
      setAudioRoute(nextRoute);
      audioRouteRef.current = nextRoute;
    }
    if (chosen && isHeadphoneDevice(chosen.label)) {
      const matchingMic = audioInputs.find(
        (d) =>
          (d.groupId && d.groupId === chosen.groupId) ||
          isHeadphoneDevice(d.label),
      );
      if (matchingMic && matchingMic.deviceId !== selectedInput) {
        switchAudioInput(matchingMic.deviceId).catch(() => {});
      }
    }
    return applied;
  }

  async function setAudioRouteMode(
    mode,
    { outputs = audioOutputs, inputs = audioInputs, silent = false } = {},
  ) {
    setAudioRoute(mode);
    audioRouteRef.current = mode;

    if (mode === "headphones") {
      const hpOut = outputs.find((d) => isHeadphoneDevice(d.label));
      const hpIn =
        inputs.find((d) => hpOut?.groupId && d.groupId === hpOut.groupId) ||
        inputs.find((d) => isHeadphoneDevice(d.label));

      if (hpOut && sinkSupported) {
        await applyAudioOutput(hpOut.deviceId, "headphones");
      } else if (!hpOut && !hpIn && !silent) {
        if (selectOutputSupported) {
          await pickSystemAudioOutput("headphones");
          return;
        }
        store.dispatch(
          toast(
            "Connect wired or Bluetooth headphones to switch audio strictly to headphones.",
          ),
        );
        return;
      }
      if (hpIn && hpIn.deviceId !== selectedInput) {
        await switchAudioInput(hpIn.deviceId, false);
      }
      if (!silent) setAudioMenuOpen(false);
      return;
    }

    if (mode === "speaker") {
      const spkOut =
        outputs.find(
          (d) =>
            classifyAudioLabel(d.label) === "speaker" &&
            !isHeadphoneDevice(d.label),
        ) || outputs.find((d) => d.deviceId === "default");
      const spkIn = inputs.find((d) => /speakerphone|speaker/i.test(d.label));
      if (spkOut && sinkSupported) {
        await applyAudioOutput(spkOut.deviceId, "speaker");
      } else if (!spkIn && !silent) {
        store.dispatch(
          toast(
            "Use your phone's speaker button or volume panel if your browser locks loudspeaker routing.",
          ),
        );
      }
      if (spkIn && spkIn.deviceId !== selectedInput) {
        await switchAudioInput(spkIn.deviceId, false);
      }
      if (!silent) setAudioMenuOpen(false);
      return;
    }

    // Default "earpiece": Phone receiver / built-in mic (never speaker or headphones if avoidable)
    const earOut =
      outputs.find((d) => /earpiece|receiver|handset/i.test(d.label)) ||
      outputs.find((d) => d.deviceId === "communications") ||
      outputs.find(
        (d) =>
          !isHeadphoneDevice(d.label) &&
          classifyAudioLabel(d.label) !== "speaker",
      ) ||
      outputs.find((d) => d.deviceId === "default");
    const earIn =
      inputs.find(
        (d) =>
          d.deviceId !== "default" &&
          !isHeadphoneDevice(d.label) &&
          !/speakerphone/i.test(d.label),
      ) || inputs.find((d) => d.deviceId === "default");

    if (earOut && sinkSupported) {
      await applyAudioOutput(earOut.deviceId, "earpiece");
    } else if (sinkSupported) {
      await applyAudioOutput("", "earpiece");
    }
    if (earIn && earIn.deviceId !== selectedInput) {
      await switchAudioInput(earIn.deviceId, false);
    }
    if (!silent) setAudioMenuOpen(false);
  }

  async function pickSystemAudioOutput(explicitRoute = null) {
    if (!selectOutputSupported) return;
    try {
      const chosen = await navigator.mediaDevices.selectAudioOutput();
      await refreshAudioDevices(false);
      if (chosen?.deviceId) {
        await applyAudioOutput(chosen.deviceId, explicitRoute);
        setAudioMenuOpen(false);
      }
    } catch (err) {
      if (err?.name !== "AbortError") showError(err);
    }
  }

  async function switchAudioInput(deviceId, closeMenu = true) {
    const streamNow = local.current;
    if (!streamNow || !deviceId) return;
    const oldTrack = streamNow.getAudioTracks()[0];
    try {
      const fresh = await acquireMedia({
        audio: { deviceId: { exact: deviceId } },
      });
      const next = fresh.getAudioTracks()[0];
      if (!next) return;
      next.enabled = !mutedRef.current;
      await replaceSenderTracks("audio", next);
      if (oldTrack) {
        streamNow.removeTrack(oldTrack);
        oldTrack.stop();
      }
      streamNow.addTrack(next);
      setSelectedInput(next.getSettings?.().deviceId || deviceId);
      setStream(new MediaStream(streamNow.getTracks()));
      if (closeMenu) setAudioMenuOpen(false);
    } catch (err) {
      showError(err);
    }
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

  async function getIceServers() {
    if (iceCacheRef.current) return iceCacheRef.current;
    const iceServers = await request("get", "/calls/ice");
    iceCacheRef.current = iceServers;
    return iceServers;
  }

  async function peer(id, peerKey = primaryPeerId()) {
    const existing = peersRef.current.get(peerKey);
    if (existing) return existing;
    const iceServers = await getIceServers();
    if (current.current?._id !== id) throw new Error("Call has ended");
    const conn = new RTCPeerConnection({ iceServers });
    peersRef.current.set(peerKey, conn);
    peerStatesRef.current.set(peerKey, conn.connectionState);
    for (const track of local.current?.getTracks() || [])
      conn.addTrack(track, local.current);
    conn.ontrack = (event) => {
      remoteStreamsRef.current.set(
        peerKey,
        event.streams[0] || new MediaStream([event.track]),
      );
      syncRemoteStreamsState();
    };
    conn.onicecandidate = (event) => {
      if (event.candidate) {
        emit("call:ice", {
          id,
          ...(peerKey !== PRIMARY_PEER ? { target: peerKey } : {}),
          signal: event.candidate.toJSON(),
        }).catch(showError);
      }
    };
    conn.onconnectionstatechange = () => {
      if (current.current?._id !== id) return;
      peerStatesRef.current.set(peerKey, conn.connectionState);
      syncAggregateConnectionState();
      if (current.current?.group) {
        if (
          conn.connectionState === "failed" &&
          document.visibilityState === "visible" &&
          navigator.onLine &&
          socket.connected
        ) {
          renegotiatePeer(current.current, false, peerKey).catch(() => {});
        }
        return;
      }
      clearTimeout(disconnectTimer.current);
      if (
        conn.connectionState === "disconnected" ||
        conn.connectionState === "failed"
      ) {
        if (
          conn.connectionState === "failed" &&
          document.visibilityState === "visible" &&
          navigator.onLine &&
          socket.connected &&
          current.current?.status === "answered" &&
          !current.current.otherDevice
        ) {
          renegotiatePeer(current.current).catch(() => {});
        }
        disconnectTimer.current = setTimeout(() => {
          signalEnd(id, false);
          cleanup();
        }, 60000);
      }
    };
    return conn;
  }

  async function flush(conn, peerKey = primaryPeerId()) {
    const queued = candidatesRef.current.get(peerKey) || [];
    for (const candidate of queued) await conn.addIceCandidate(candidate);
    candidatesRef.current.set(peerKey, []);
  }

  async function ensureLiveMedia(type, expectedId) {
    const cur = local.current;
    const hasAudio = cur
      ?.getAudioTracks()
      .some((track) => track.readyState === "live");
    const hasVideo =
      type !== "video" ||
      cur?.getVideoTracks().some((track) => track.readyState === "live");
    if (hasAudio && hasVideo) return;

    const fresh = await media(type);
    if (current.current?._id !== expectedId) {
      fresh.getTracks().forEach((track) => track.stop());
      return;
    }
    fresh
      .getAudioTracks()
      .forEach((track) => (track.enabled = !mutedRef.current));
    fresh
      .getVideoTracks()
      .forEach((track) => (track.enabled = cameraRef.current));
    for (const kind of ["audio", "video"]) {
      const nextTrack = fresh.getTracks().find((track) => track.kind === kind);
      if (nextTrack) await replaceSenderTracks(kind, nextTrack);
    }
    local.current?.getTracks().forEach((track) => track.stop());
    setLocalMedia(fresh);
  }

  async function sendOfferToPeer(id, peerKey) {
    closePeer(peerKey);
    const conn = await peer(id, peerKey);
    if (current.current?._id !== id) return;
    const offer = await conn.createOffer();
    await conn.setLocalDescription(offer);
    await emit("call:offer", {
      id,
      ...(peerKey !== PRIMARY_PEER ? { target: peerKey } : {}),
      signal: { type: offer.type, sdp: offer.sdp },
    });
  }

  async function renegotiatePeer(row, preserveHealthy = true, onlyPeer = null) {
    if (!row || row.status !== "answered" || row.otherDevice) return;
    const selfId = userRef.current?._id;
    const targets = onlyPeer
      ? [onlyPeer]
      : row.group
        ? (row.joined || []).filter((pid) => String(pid) !== String(selfId))
        : [primaryPeerId(row)];

    const unhealthy = targets.filter((key) => {
      const conn = peersRef.current.get(key);
      return (
        !preserveHealthy ||
        !conn ||
        !["connected", "connecting"].includes(conn.connectionState)
      );
    });
    if (!unhealthy.length) return;
    if (renegotiatingRef.current) return;
    if (peersRef.current.size && Date.now() - lastRecoveryRef.current < 4000)
      return;
    renegotiatingRef.current = true;
    lastRecoveryRef.current = Date.now();
    try {
      if (!(await ensureSocket())) return;
      if (current.current?._id !== row._id) return;
      if (row.group) {
        for (const targetKey of unhealthy) {
          await sendOfferToPeer(row._id, targetKey);
        }
      } else if (row.direction === "outgoing" || String(row.caller) === String(selfId)) {
        await sendOfferToPeer(row._id, unhealthy[0]);
      } else {
        closePeer(unhealthy[0]);
        await peer(row._id, unhealthy[0]);
        await emit("call:rejoin", { id: row._id });
      }
    } finally {
      renegotiatingRef.current = false;
    }
  }

  async function start(conversation, type, person) {
    if (current.current) {
      showError(new Error("You're already on a call."));
      return;
    }
    if (busy.current) return;
    unlockCallAudio().then(setAudioReady).catch(() => {});
    busy.current = true;
    setWorking(true);
    try {
      if (!(await ensureSocket())) {
        playCallTone("unavailable", preferences);
        showError(
          new Error("You're not connected. Try again when you're online."),
        );
        return;
      }
      const value = await media(type);
      if (current.current) {
        value.getTracks().forEach((track) => track.stop());
        return;
      }
      setLocalMedia(value);
      const row = await emit("call:start", { conversation, type }).catch(
        async (err) => {
          if (
            ![
              "Session expired",
              "Unauthorized",
              "Connection unavailable",
            ].includes(err?.message)
          )
            throw err;
          await refresh().catch(() => {});
          if (!(await ensureSocket())) throw err;
          return emit("call:start", { conversation, type });
        },
      );
      const reachable =
        earlyAvailability.current?.id === row._id
          ? earlyAvailability.current.reachable
          : row.recipientReachable;
      setMinimized(false);
      update({
        ...row,
        peer: person,
        direction: "outgoing",
        recipientReachable: reachable,
      });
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
      if (current.current?._id !== row._id) {
        value.getTracks().forEach((track) => track.stop());
        return;
      }
      setLocalMedia(value);
      if (!row.group) {
        await peer(row._id, primaryPeerId(row));
      }
      if (current.current?._id !== row._id) return;
      const accepted = await emit("call:accept", { id: row._id });
      if (current.current?._id === row._id) {
        const merged = { ...current.current, ...accepted };
        update(merged);
        if (merged.group) {
          const selfId = userRef.current?._id;
          for (const targetId of merged.joined || []) {
            if (String(targetId) !== String(selfId)) {
              await sendOfferToPeer(merged._id, String(targetId));
            }
          }
        }
      }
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

  async function inviteContact(personId) {
    const row = current.current;
    if (!row || invitingId) return;
    setInvitingId(personId);
    try {
      const updated = await emit("call:invite", { id: row._id, user: personId });
      if (current.current?._id === row._id) {
        update({ ...current.current, ...updated });
      }
      store.dispatch(toast("Call invitation sent"));
    } catch (err) {
      showError(err);
    } finally {
      setInvitingId("");
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const action = params.get("callAction");
    const callId = params.get("callId");
    if (action && callId) {
      pendingCallActionRef.current = { action, callId };
    }
  }, [location.search]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onSwMessage = (event) => {
      if (event.data?.type === "CALL_NOTIFICATION_ACTION") {
        pendingCallActionRef.current = {
          action: event.data.action,
          callId: event.data.callId,
        };
        const active = current.current;
        if (
          active &&
          active._id === event.data.callId &&
          active.status === "ringing"
        ) {
          pendingCallActionRef.current = null;
          if (event.data.action === "answer") accept();
          else if (event.data.action === "decline") end(true);
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () =>
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
  }, []);

  useEffect(() => {
    const pending = pendingCallActionRef.current;
    if (
      !pending ||
      !call ||
      call._id !== pending.callId ||
      call.status !== "ringing"
    )
      return;
    pendingCallActionRef.current = null;
    if (pending.action === "answer") accept();
    else if (pending.action === "decline") end(true);
  }, [call?._id, call?.status]);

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
      }
      if (current.current?._id === row._id && !current.current.otherDevice)
        emit("call:alerting", { id: row._id }).catch(() => {});
    };
    const restore = async (row) => {
      clearStale();
      if (row.status === "answered") answerPlayed.current = row._id;
      update(row);
      try {
        await ensureLiveMedia(row.type, row._id);
        if (current.current?._id !== row._id) return;
        if (row.status === "answered") {
          await renegotiatePeer(row, true);
        }
      } catch (err) {
        showError(err);
      }
    };
    const otherDevice = (row) => {
      clearStale();
      clearCallNotifications();
      answerPlayed.current = row._id;
      resetPeers();
      local.current?.getTracks().forEach((track) => track.stop());
      local.current = null;
      setStream(null);
      setMinimized(true);
      update({ ...row, direction: "incoming", otherDevice: true });
    };
    const rejoin = async ({ id, from }) => {
      const active = current.current;
      if (!active || active._id !== id) return;
      if (!active.group && active.direction !== "outgoing") return;
      const peerKey = from || primaryPeerId(active);
      try {
        await sendOfferToPeer(id, peerKey);
      } catch (err) {
        showError(err);
      }
    };
    const availability = (row) => {
      if (current.current?._id === row.id && current.current.status === "ringing")
        update({ ...current.current, recipientReachable: row.reachable });
      else if (!current.current) earlyAvailability.current = row;
    };
    const accepted = async (row) => {
      const active = current.current;
      if (!active || active._id !== row._id) return;
      const merged = { ...active, ...row };
      update(merged);
      if (!merged.group && active.direction === "outgoing") {
        try {
          await sendOfferToPeer(row._id, primaryPeerId(merged));
        } catch (err) {
          if (current.current?._id === row._id) {
            showError(err);
            end();
          }
        }
      }
    };
    const participantsChanged = (row) => {
      const active = current.current;
      if (!active || active._id !== row._id) return;
      update({ ...active, ...row });
    };
    const participantLeft = (row) => {
      const active = current.current;
      if (!active || active._id !== row._id) return;
      if (row.user) closePeer(String(row.user));
      update({ ...active, ...row });
    };
    const offer = async ({ id, from, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      const peerKey = from || primaryPeerId();
      try {
        if (peersRef.current.has(peerKey)) closePeer(peerKey);
        const conn = await peer(id, peerKey);
        await conn.setRemoteDescription(signal);
        await flush(conn, peerKey);
        const answer = await conn.createAnswer();
        await conn.setLocalDescription(answer);
        await emit("call:answer", {
          id,
          ...(peerKey !== PRIMARY_PEER ? { target: peerKey } : {}),
          signal: { type: answer.type, sdp: answer.sdp },
        });
      } catch (err) {
        showError(err);
        if (!current.current?.group) end();
      }
    };
    const answer = async ({ id, from, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      const peerKey = from || primaryPeerId();
      try {
        const conn = peersRef.current.get(peerKey);
        if (!conn) return;
        await conn.setRemoteDescription(signal);
        await flush(conn, peerKey);
      } catch (err) {
        showError(err);
        if (!current.current?.group) end();
      }
    };
    const ice = async ({ id, from, signal }) => {
      if (current.current?._id !== id || current.current.otherDevice) return;
      const peerKey = from || primaryPeerId();
      try {
        const conn = peersRef.current.get(peerKey);
        if (conn?.remoteDescription) await conn.addIceCandidate(signal);
        else {
          const queue = candidatesRef.current.get(peerKey) || [];
          queue.push(signal);
          candidatesRef.current.set(peerKey, queue);
        }
      } catch (err) {
        showError(err);
      }
    };
    const ended = (row) => {
      clearStale();
      if (current.current?._id === row._id) cleanup();
    };
    const mediaStateChanged = ({ id, from, camera: camOn, muted: isMuted }) => {
      if (current.current?._id !== id || !from) return;
      setRemoteMediaState((prev) => ({
        ...prev,
        [from]: {
          ...prev[from],
          ...(typeof camOn === "boolean" ? { camera: camOn } : {}),
          ...(typeof isMuted === "boolean" ? { muted: isMuted } : {}),
        },
      }));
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
      "call:media-state": mediaStateChanged,
      "call:participants": participantsChanged,
      "call:participant-joined": participantsChanged,
      "call:participant-left": participantLeft,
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
    const unlock = () => {
      if (user) unlockCallAudio().then(setAudioReady).catch(() => {});
    };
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

  // Refresh audio output / Bluetooth devices whenever call is active or devices change.
  useEffect(() => {
    if (!call || call.otherDevice) return;
    refreshAudioDevices(call.status === "answered");
    const onDeviceChange = () => refreshAudioDevices(true);
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () =>
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
  }, [call?._id, call?.status, call?.otherDevice]);

  // Load accepted connections when opening the Add Member sheet.
  useEffect(() => {
    if (!inviteOpen) return;
    request("get", "/users/connections")
      .then((rows) => setConnections(Array.isArray(rows) ? rows : []))
      .catch(() => {});
  }, [inviteOpen]);

  const canSignal = online && signalingOnline;
  const ringingTone = call?.otherDevice
    ? null
    : call?.status === "ringing"
      ? !canSignal
        ? "unavailable"
        : call.direction === "incoming"
          ? "incoming"
          : call.recipientReachable !== false
            ? "ringback"
            : "unavailable"
      : null;
  const connectionLost =
    !call?.otherDevice &&
    call?.status === "answered" &&
    (!online || ["disconnected", "failed"].includes(connection));

  useEffect(() => {
    const tone = ringingTone || (connectionLost ? "unavailable" : null);
    if (!tone) return;
    return playCallTone(tone, preferencesRef.current, Boolean(ringingTone));
  }, [
    ringingTone,
    connectionLost,
    call?._id,
    preferences.ringtone,
    preferences.ringtoneVolume,
    preferences.callTones,
  ]);

  // Continuous 40-second local notification ring fallback when push isn't active and app is backgrounded.
  useEffect(() => {
    if (
      !call ||
      call.otherDevice ||
      call.status !== "ringing" ||
      call.direction !== "incoming"
    ) {
      clearCallNotifications();
      return;
    }
    const pulseLocal = () => {
      if (!document.hidden || hasActivePushSubscription()) return;
      showLocalNotification(
        `Incoming ${call.type} call from ${call.peer?.name || call.conversationName || "Your contact"}`,
        {
          body: "Incoming call… Tap to answer",
          tag: `kit-call-${call._id}`,
          renotify: true,
          requireInteraction: true,
          vibrate: [500, 250, 500, 250, 500],
          data: { link: `/app/chats/${call.conversation}`, callId: call._id },
        },
      );
    };
    pulseLocal();
    const timer = setInterval(pulseLocal, 7000);
    return () => clearInterval(timer);
  }, [call?._id, call?.status, call?.direction, call?.otherDevice]);

  useEffect(() => {
    if (
      call?.otherDevice ||
      call?.status !== "answered" ||
      answerPlayed.current === call._id
    )
      return;
    answerPlayed.current = call._id;
    return playCallTone("connected", preferencesRef.current);
  }, [call?._id, call?.status, call?.otherDevice]);

  useEffect(() => {
    if (call?.status !== "ringing") return;
    const remaining = Math.max(
      5000,
      Math.min(RING_MS, RING_MS - (Date.now() - new Date(call.createdAt))),
    );
    const timeout = setTimeout(() => {
      if (
        current.current?._id === call._id &&
        current.current.status === "ringing"
      )
        cleanup();
    }, remaining);
    return () => clearTimeout(timeout);
  }, [call?._id, call?.status]);

  useEffect(() => {
    if (localVideo.current) {
      localVideo.current.srcObject = stream;
      localVideo.current.play?.().catch(() => {});
    }
  }, [stream, call?.status, minimized, call?.group]);

  const singlePeerKey = primaryPeerId(call);
  const remoteEntries = Object.entries(remoteStreams);
  const primaryRemoteStream =
    remoteStreams[singlePeerKey] || remoteEntries[0]?.[1] || null;
  const conferenceGrid = Boolean(
    call?.group && remoteEntries.length > 0 && (remoteEntries.length > 1 || (call?.participants?.length || 0) > 2),
  );

  useEffect(() => {
    const el = remoteVideo.current;
    if (!el) return;
    el.srcObject = primaryRemoteStream;
    if ("autoPictureInPicture" in el) el.autoPictureInPicture = true;
    if (primaryRemoteStream) {
      el.play?.().catch(() => {});
      if (
        selectedOutputRef.current &&
        typeof el.setSinkId === "function"
      ) {
        el.setSinkId(selectedOutputRef.current).catch(() => {});
      }
    }
    const keepPlaying = () => el.play?.().catch(() => {});
    el.addEventListener("leavepictureinpicture", keepPlaying);
    return () => el.removeEventListener("leavepictureinpicture", keepPlaying);
  }, [primaryRemoteStream, call?.status, minimized, conferenceGrid]);

  useEffect(() => {
    if (!call || call.otherDevice || call.status !== "answered") {
      clearMediaSession();
      releaseWakeLock();
      return;
    }
    requestWakeLock();
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: call.group
            ? call.conversationName || "Group call"
            : call.peer?.name || "Your contact",
          artist: `Keep in Touch · ${call.type === "video" ? "Video call" : "Voice call"}`,
          artwork: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          ],
        });
        navigator.mediaSession.playbackState = "playing";
      } catch {}
      const bindAction = (action, handler) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {}
      };
      bindAction("hangup", () => end(false));
      bindAction("togglemicrophone", () => toggleMute());
      bindAction(
        "togglecamera",
        call.type === "video" ? () => toggleCamera() : null,
      );
      bindAction(
        "enterpictureinpicture",
        () => {
          enterSystemPip();
        },
      );
    }
    const handleBackgroundTransition = () => {
      const active = current.current;
      if (!active || active.otherDevice || active.status !== "answered") return;
      if (document.visibilityState === "hidden") {
        releaseWakeLock();
        enterSystemPip();
        return;
      }
      requestWakeLock();
      exitSystemPip();
      remoteVideo.current?.play?.().catch(() => {});
      ensureLiveMedia(active.type, active._id)
        .then(() => ensureSocket())
        .then((connected) =>
          connected ? renegotiatePeer(current.current, true) : null,
        )
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", handleBackgroundTransition);
    window.addEventListener("online", handleBackgroundTransition);
    return () => {
      document.removeEventListener(
        "visibilitychange",
        handleBackgroundTransition,
      );
      window.removeEventListener("online", handleBackgroundTransition);
      clearMediaSession();
      releaseWakeLock();
    };
  }, [
    call?._id,
    call?.status,
    call?.type,
    call?.otherDevice,
    call?.group,
    call?.conversationName,
    call?.peer?.name,
  ]);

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
    const streamNow = local.current;
    if (!streamNow || switchingCamera.current) return;
    switchingCamera.current = true;
    setSwitching(true);
    let stoppedTrack = false;
    const oldTrack = streamNow.getVideoTracks()[0];
    const previousDeviceId = oldTrack?.getSettings?.().deviceId;
    const wasEnabled = oldTrack ? oldTrack.enabled : camera;

    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (device) => device.kind === "videoinput",
      );
      if (devices.length < 2) return;

      const currentFacing =
        oldTrack?.getSettings?.().facingMode || facingModeRef.current || "user";
      const targetFacing =
        currentFacing === "environment" ? "user" : "environment";
      const currentIndex = devices.findIndex(
        (device) => device.deviceId === previousDeviceId,
      );
      const otherDevices = [];
      const start = currentIndex >= 0 ? currentIndex + 1 : 0;
      for (let i = 0; i < devices.length; i += 1) {
        const candidate = devices[(start + i) % devices.length];
        if (candidate?.deviceId && candidate.deviceId !== previousDeviceId) {
          otherDevices.push(candidate);
        }
      }

      if (oldTrack) {
        streamNow.removeTrack(oldTrack);
        oldTrack.stop();
        stoppedTrack = true;
        await new Promise((resolve) => setTimeout(resolve, 60));
      }

      const attempts = [
        {
          constraint: { facingMode: { exact: targetFacing } },
          facing: targetFacing,
        },
        ...otherDevices.map((device) => ({
          constraint: { deviceId: { exact: device.deviceId } },
          facing: null,
        })),
      ];

      let fresh = null;
      let usedFacing = null;
      let lastError = null;
      for (const attempt of attempts) {
        try {
          const candidateStream = await acquireMedia({
            video: attempt.constraint,
          });
          const candidateId = candidateStream
            .getVideoTracks()[0]
            ?.getSettings?.().deviceId;
          if (
            previousDeviceId &&
            candidateId &&
            candidateId === previousDeviceId &&
            otherDevices.length > 0
          ) {
            candidateStream.getTracks().forEach((t) => t.stop());
            continue;
          }
          fresh = candidateStream;
          usedFacing = attempt.facing;
          break;
        } catch (err) {
          lastError = err;
        }
      }

      if (!fresh) throw lastError || new Error("Could not switch camera.");
      if (local.current !== streamNow || !current.current) {
        fresh.getTracks().forEach((t) => t.stop());
        return;
      }

      const next = fresh.getVideoTracks()[0];
      next.enabled = wasEnabled;
      const detectedFacing = next.getSettings?.().facingMode;
      if (detectedFacing === "user" || detectedFacing === "environment") {
        facingModeRef.current = detectedFacing;
      } else if (usedFacing) {
        facingModeRef.current = usedFacing;
      }

      await replaceSenderTracks("video", next);
      streamNow.addTrack(next);
      setStream(new MediaStream(streamNow.getTracks()));
    } catch (err) {
      if (
        stoppedTrack &&
        local.current === streamNow &&
        current.current &&
        !streamNow.getVideoTracks().length
      ) {
        try {
          const fallback = await acquireMedia({
            video: previousDeviceId
              ? { deviceId: { exact: previousDeviceId } }
              : { facingMode: "user" },
          }).catch(() => acquireMedia({ video: true }));
          const restoredTrack = fallback?.getVideoTracks()[0];
          if (restoredTrack && local.current === streamNow && current.current) {
            restoredTrack.enabled = wasEnabled;
            await replaceSenderTracks("video", restoredTrack);
            streamNow.addTrack(restoredTrack);
            setStream(new MediaStream(streamNow.getTracks()));
          } else {
            fallback?.getTracks().forEach((t) => t.stop());
          }
        } catch {}
      }
      showError(err);
    } finally {
      switchingCamera.current = false;
      setSwitching(false);
    }
  }

  const clock = `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`;
  const activeCount = new Set([
    ...(call?.joined || []),
    ...(call?.ringing || []),
  ]).size;
  const callTitle = call?.group
    ? call.conversationName ||
      `Conference call (${Math.max(2, activeCount)} people)`
    : call?.peer?.name || "Your contact";

  const statusText = call?.otherDevice
    ? `Accepted on another device · Ongoing · ${clock}`
    : call?.status === "answered"
      ? `${connectionLost ? "Reconnecting…" : connection === "connected" ? "Connected" : "Connecting…"} · ${clock}`
      : !canSignal
        ? "Waiting for connection…"
        : call?.direction === "incoming"
          ? `Incoming ${call.group ? "group " : ""}${call.type} call`
          : call?.recipientReachable !== false
            ? "Ringing…"
            : "Waiting for contact to connect…";

  useEffect(() => {
    const onResize = () => {
      setDockPos((prev) => {
        if (!prev || !dockRef.current) return prev;
        const rect = dockRef.current.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - rect.width - 8);
        const maxY = Math.max(54, window.innerHeight - rect.height - 8);
        return {
          x: Math.min(Math.max(8, prev.x), maxX),
          y: Math.min(Math.max(54, prev.y), maxY),
        };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function startDockDrag(event) {
    if (!minimized || event.button > 0) return;
    if (event.target.closest("button, a, input, select")) return;
    const node = dockRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    dragRef.current = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
    const onMove = (moveEvent) => {
      if (!dragRef.current) return;
      const maxX = Math.max(8, window.innerWidth - dragRef.current.width - 8);
      const maxY = Math.max(
        54,
        window.innerHeight - dragRef.current.height - 8,
      );
      setDockPos({
        x: Math.min(
          Math.max(8, moveEvent.clientX - dragRef.current.offsetX),
          maxX,
        ),
        y: Math.min(
          Math.max(54, moveEvent.clientY - dragRef.current.offsetY),
          maxY,
        ),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function backToChats() {
    setMinimized(true);
    if (
      call?.conversation &&
      location.pathname !== `/app/chats/${call.conversation}`
    ) {
      navigate(`/app/chats/${call.conversation}`);
    }
  }

  const activeOutputObj = audioOutputs.find(
    (d) => d.deviceId === selectedOutput,
  );
  const currentOutputKind = classifyAudioLabel(activeOutputObj?.label || "");
  const isSingleLiveVideo = Boolean(
    call && !call.otherDevice && call.type === "video" && call.status === "answered" && !conferenceGrid,
  );

  // Build conference participant list (joined + ringing, excluding self)
  const conferencePeers = (() => {
    if (!call?.group) return [];
    const selfId = String(user?._id || "");
    const profilesById = new Map(
      (call.participantProfiles || []).map((p) => [String(p._id), p]),
    );
    const activeIds = [
      ...new Set([
        ...(call.joined || []).map(String),
        ...(call.ringing || []).map(String),
      ]),
    ].filter((pid) => pid && pid !== selfId);
    const joinedSet = new Set((call.joined || []).map(String));
    return activeIds.map((pid) => ({
      id: pid,
      person: profilesById.get(pid) || { _id: pid, name: "Participant" },
      stream: remoteStreams[pid] || null,
      statusLabel: joinedSet.has(pid) ? "" : "Ringing…",
    }));
  })();

  const existingCallMemberIds = new Set([
    ...(call?.joined || []).map(String),
    ...(call?.ringing || []).map(String),
  ]);
  const filteredInvitees = connections
    .filter((row) => row.state === "accepted")
    .map((row) => row.user || row.peer)
    .filter(Boolean)
    .filter((person) =>
      `${person.name} ${person.username || ""}`
        .toLowerCase()
        .includes(inviteSearch.trim().toLowerCase()),
    );

  return (
    <Context.Provider value={{ call, start, end, minimized, setMinimized }}>
      {call && minimized && (
        <div
          className="call-top-bar"
          role="region"
          aria-label="Active call bar"
        >
          <button
            type="button"
            className="call-top-info"
            onClick={() => setMinimized(false)}
            title="Open call screen"
          >
            <span className="call-top-dot" aria-hidden="true" />
            <Phone size={15} />
            <strong>{callTitle}</strong>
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
                      onClick={toggleMute}
                      aria-label={muted ? "Unmute" : "Mute"}
                    >
                      {muted ? <MicOff size={15} /> : <Mic size={15} />}
                    </button>
                    {call.type === "video" && (
                      <button
                        type="button"
                        className="call-top-btn"
                        onClick={toggleCamera}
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
                    end(
                      call.status === "ringing" &&
                        call.direction === "incoming",
                    )
                  }
                  aria-label="End or reject call"
                >
                  <PhoneOff size={15} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {children}
      {call &&
        (!minimized ||
          (!call.otherDevice &&
            call.type === "video" &&
            call.status === "answered")) && (
          <div
            ref={dockRef}
            onPointerDown={startDockDrag}
            style={
              minimized && dockPos
                ? {
                    left: `${dockPos.x}px`,
                    top: `${dockPos.y}px`,
                    right: "auto",
                    bottom: "auto",
                  }
                : undefined
            }
            className={`call-screen ${minimized ? "call-dock" : ""}`}
            role={minimized ? "region" : "dialog"}
            aria-label={minimized ? "Minimized video call" : "Call"}
          >
            <div className="call-header">
              <div className="call-heading">
                <strong>
                  {minimized
                    ? callTitle
                    : `Keep in Touch · ${call.group ? "Conference " : ""}${call.type} call`}
                </strong>
                <span role="status">{statusText}</span>
              </div>
              <button
                className="call-minimize"
                type="button"
                onClick={minimized ? () => setMinimized(false) : backToChats}
                aria-label={
                  minimized
                    ? "Open call"
                    : "Minimize call and return to chats"
                }
                title={minimized ? "Open call" : "Back to chats"}
              >
                {minimized ? (
                  <Maximize2 size={20} />
                ) : (
                  <MessageCircle size={20} />
                )}
                <span>{minimized ? "Open call" : "Back to chats"}</span>
              </button>
            </div>

            {!call.otherDevice &&
            call.type === "video" &&
            call.status === "answered" ? (
              conferenceGrid ? (
                <div className="video-frame conference-frame">
                  <div className="conference-grid">
                    {conferencePeers.map((item) => (
                      <ConferenceTile
                        key={item.id}
                        stream={item.stream}
                        person={item.person}
                        videoCall
                        cameraOff={remoteMediaState[item.id]?.camera === false}
                        statusLabel={item.statusLabel}
                        sinkId={selectedOutput}
                        attachMedia={(el) => {
                          if (el) remoteTileElsRef.current.set(item.id, el);
                          else remoteTileElsRef.current.delete(item.id);
                        }}
                      />
                    ))}
                  </div>
                  <div className="local-video-wrap">
                    <video
                      ref={localVideo}
                      className="local-video"
                      muted
                      autoPlay
                      playsInline
                    />
                    {!camera && (
                      <div className="local-avatar-fallback">
                        <Avatar person={user} size={minimized ? 30 : 48} />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="video-frame">
                  <video ref={remoteVideo} autoPlay playsInline />
                  {(remoteMediaState[singlePeerKey]?.camera === false ||
                    !primaryRemoteStream
                      ?.getVideoTracks?.()
                      .some((t) => t.readyState === "live")) && (
                    <div className="video-avatar-fallback">
                      <Avatar
                        person={call.peer || { name: callTitle }}
                        size={minimized ? 56 : 112}
                      />
                      <span>
                        {remoteMediaState[singlePeerKey]?.camera === false
                          ? `${call.peer?.name || "Caller"} turned off camera`
                          : "Connecting video…"}
                      </span>
                    </div>
                  )}
                  <div className="local-video-wrap">
                    <video
                      ref={localVideo}
                      className="local-video"
                      muted
                      autoPlay
                      playsInline
                    />
                    {!camera && (
                      <div className="local-avatar-fallback">
                        <Avatar person={user} size={minimized ? 30 : 48} />
                      </div>
                    )}
                  </div>
                </div>
              )
            ) : call.group &&
              call.status === "answered" &&
              conferencePeers.length > 0 &&
              !call.otherDevice ? (
              <div className="conference-voice-stage">
                <div className="conference-grid voice">
                  {conferencePeers.map((item) => (
                    <ConferenceTile
                      key={item.id}
                      stream={item.stream}
                      person={item.person}
                      videoCall={false}
                      statusLabel={item.statusLabel}
                      sinkId={selectedOutput}
                      attachMedia={(el) => {
                        if (el) remoteTileElsRef.current.set(item.id, el);
                        else remoteTileElsRef.current.delete(item.id);
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="call-person">
                <Avatar person={call.peer || { name: callTitle }} size={112} />
                <h2>{callTitle}</h2>
                <p>{statusText}</p>
              </div>
            )}

            {/* Single unambiguous remote media <audio> for voice calls & ringing background keeps MediaSession reliable */}
            {!call.otherDevice && !isSingleLiveVideo && !conferenceGrid && !call.group && (
              <audio ref={remoteVideo} autoPlay />
            )}

            {!minimized &&
              !call.otherDevice &&
              !audioReady &&
              ringingTone &&
              preferences.ringtoneVolume !== 0 &&
              (ringingTone !== "incoming"
                ? preferences.callTones !== false
                : preferences.ringtone !== "silent") && (
                <button
                  type="button"
                  className="btn btn-outline call-enable-sound"
                  onClick={() =>
                    unlockCallAudio().then(setAudioReady).catch(showError)
                  }
                >
                  <Volume2 size={17} /> Enable call sound
                </button>
              )}

            {!minimized &&
              (call.otherDevice ? (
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
                <div className="call-controls-wrap">
                  {audioMenuOpen && (
                    <div className="call-popover" role="dialog" aria-label="Audio output and microphone">
                      <div className="call-popover-head">
                        <strong>Audio route</strong>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => setAudioMenuOpen(false)}
                          aria-label="Close audio options"
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <div className="call-route-grid" role="group" aria-label="Switch audio mode">
                        <button
                          type="button"
                          className={`call-route-btn ${audioRoute === "earpiece" ? "active" : ""}`}
                          onClick={() => setAudioRouteMode("earpiece")}
                        >
                          <Smartphone size={17} />
                          <span>Phone</span>
                        </button>
                        <button
                          type="button"
                          className={`call-route-btn ${audioRoute === "speaker" ? "active" : ""}`}
                          onClick={() => setAudioRouteMode("speaker")}
                        >
                          <Volume2 size={17} />
                          <span>Speaker</span>
                        </button>
                        <button
                          type="button"
                          className={`call-route-btn ${audioRoute === "headphones" ? "active" : ""}`}
                          onClick={() => setAudioRouteMode("headphones")}
                        >
                          <Headphones size={17} />
                          <span>Headphones</span>
                        </button>
                      </div>
                      <div className="call-popover-section">
                        <small>Output devices (only selected output receives sound)</small>
                        {audioOutputs.length ? (
                          audioOutputs.map((device, idx) => {
                            const kind = classifyAudioLabel(device.label);
                            const active =
                              device.deviceId === selectedOutput ||
                              (!selectedOutput && device.deviceId === "default");
                            return (
                              <button
                                key={device.deviceId || idx}
                                type="button"
                                className={`call-device-option ${active ? "active" : ""}`}
                                onClick={() => {
                                  applyAudioOutput(device.deviceId).then(() =>
                                    setAudioMenuOpen(false),
                                  );
                                }}
                              >
                                <AudioDeviceIcon kind={kind} />
                                <span>
                                  {device.label ||
                                    (kind === "bluetooth"
                                      ? "Bluetooth audio"
                                      : `Speaker ${idx + 1}`)}
                                </span>
                                {active && <Check size={15} />}
                              </button>
                            );
                          })
                        ) : (
                          <p className="call-device-hint">
                            {sinkSupported
                              ? "No alternate outputs listed yet. Plug in or pair headphones to select them."
                              : "This mobile browser manages speaker & Bluetooth output through your phone's audio panel."}
                          </p>
                        )}
                        {selectOutputSupported && (
                          <button
                            type="button"
                            className="btn btn-outline call-device-picker-btn"
                            onClick={() => pickSystemAudioOutput()}
                          >
                            <Bluetooth size={15} /> Choose Bluetooth / device
                          </button>
                        )}
                      </div>
                      {audioInputs.length > 1 && (
                        <div className="call-popover-section">
                          <small>Microphone (Phone / Bluetooth mic)</small>
                          {audioInputs.map((device, idx) => {
                            const kind = classifyAudioLabel(device.label);
                            const active = device.deviceId === selectedInput;
                            return (
                              <button
                                key={device.deviceId || idx}
                                type="button"
                                className={`call-device-option ${active ? "active" : ""}`}
                                onClick={() => switchAudioInput(device.deviceId)}
                              >
                                <AudioDeviceIcon kind={kind} />
                                <span>
                                  {device.label || `Microphone ${idx + 1}`}
                                </span>
                                {active && <Check size={15} />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {inviteOpen && (
                    <div className="call-popover call-invite-popover" role="dialog" aria-label="Add member to call">
                      <div className="call-popover-head">
                        <strong>Add people to call</strong>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => setInviteOpen(false)}
                          aria-label="Close invite list"
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <input
                        className="form-control call-invite-search"
                        placeholder="Search contacts…"
                        value={inviteSearch}
                        onChange={(e) => setInviteSearch(e.target.value)}
                      />
                      <div className="call-invite-list">
                        {filteredInvitees.length ? (
                          filteredInvitees.map((person) => {
                            const inCall = existingCallMemberIds.has(
                              String(person._id),
                            );
                            return (
                              <div key={person._id} className="call-invite-row">
                                <Avatar person={person} size={34} />
                                <div className="call-invite-meta">
                                  <strong>{person.name}</strong>
                                  {person.username && (
                                    <small>@{person.username}</small>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={inCall || invitingId === person._id}
                                  onClick={() => inviteContact(person._id)}
                                >
                                  {inCall
                                    ? "In call"
                                    : invitingId === person._id
                                      ? "Inviting…"
                                      : "Add"}
                                </button>
                              </div>
                            );
                          })
                        ) : (
                          <p className="call-device-hint">
                            No matching contacts found.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="call-controls">
                    {call.status === "ringing" &&
                    call.direction === "incoming" ? (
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
                          onClick={toggleMute}
                          aria-label={muted ? "Unmute" : "Mute"}
                        >
                          {muted ? <MicOff /> : <Mic />}
                        </button>
                        <button
                          className={`call-button ${audioMenuOpen ? "active" : ""}`}
                          onClick={() => {
                            refreshAudioDevices();
                            setInviteOpen(false);
                            setAudioMenuOpen((prev) => !prev);
                          }}
                          aria-label="Speaker and headphone audio"
                          title="Phone / Speaker / Headphones"
                        >
                          <AudioDeviceIcon
                            kind={
                              audioRoute === "headphones"
                                ? isHeadphoneDevice(activeOutputObj?.label || "")
                                  ? classifyAudioLabel(activeOutputObj?.label || "")
                                  : "headphones"
                                : audioRoute === "speaker"
                                  ? "speaker"
                                  : "earpiece"
                            }
                            size={22}
                          />
                        </button>
                        {call.type === "video" && (
                          <>
                            <button
                              className="call-button"
                              onClick={toggleCamera}
                              aria-label="Toggle camera"
                            >
                              {camera ? <Camera /> : <CameraOff />}
                            </button>
                            <button
                              className="call-button"
                              onClick={switchCamera}
                              disabled={switching}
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
                          </>
                        )}
                        {(call.type === "video"
                          ? document.pictureInPictureEnabled ||
                            typeof HTMLVideoElement?.prototype
                              ?.webkitSetPresentationMode === "function" ||
                            Boolean(window.documentPictureInPicture?.requestWindow)
                          : Boolean(
                              window.documentPictureInPicture?.requestWindow,
                            )) && (
                          <button
                            className="call-button"
                            aria-label="Picture in picture"
                            onClick={() =>
                              enterSystemPip().then((ok) => {
                                if (!ok)
                                  showError(
                                    new Error(
                                      "Picture-in-picture is unavailable on this browser.",
                                    ),
                                  );
                              })
                            }
                          >
                            <PictureInPicture2 />
                          </button>
                        )}
                        <button
                          className={`call-button ${inviteOpen ? "active" : ""}`}
                          onClick={() => {
                            setAudioMenuOpen(false);
                            setInviteOpen((prev) => !prev);
                          }}
                          aria-label="Add member to call"
                          title="Add member"
                        >
                          <UserPlus />
                        </button>
                      </>
                    )}
                    <button
                      className="call-button decline"
                      onClick={() =>
                        end(
                          call.status === "ringing" &&
                            call.direction === "incoming",
                        )
                      }
                      aria-label="End or reject call"
                    >
                      <PhoneOff />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
    </Context.Provider>
  );
}
