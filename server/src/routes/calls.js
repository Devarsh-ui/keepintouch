import express from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { Call, Member, Setting, User } from "../models.js";
import { env } from "../config.js";
import { fail, objectId } from "../security.js";
import {
  allowed,
  emitOtherSessions,
  emitSession,
  emitUser,
  notify,
  requireMember,
  userOnline,
  visibleUser,
} from "../services/social.js";

export const callRouter = express.Router();
const active = new Map();
const participants = new Map();
const timeouts = new Map();
const emitCall = (call, event, data) => {
  emitUser(call.caller, event, data);
  emitUser(call.recipient, event, data);
};
async function end(call, status) {
  const row = await Call.findOneAndUpdate(
    { _id: call.id, status: { $in: ["ringing", "answered"] } },
    { status, endedAt: new Date() },
    { returnDocument: "after" },
  );
  clearTimeout(timeouts.get(call.id));
  timeouts.delete(call.id);
  participants.delete(call.id);
  const cleanupRow = row || call;
  for (const id of [String(cleanupRow.caller), String(cleanupRow.recipient)])
    if (active.get(id) === call.id) active.delete(id);
  if (!row) return;
  emitCall(row, "call:end", row);
  emitCall(row, "call:history", row);
  if (status === "missed")
    await notify(row.recipient, "calls", "Missed call", `/app/chats/${row.conversation}`);
}
async function clearIfStale(userId) {
  const id = active.get(userId);
  if (!id || id === "pending") return;
  const existing = await Call.findById(id);
  if (!existing || !["ringing", "answered"].includes(existing.status)) {
    clearTimeout(timeouts.get(id));
    timeouts.delete(id);
    participants.delete(id);
    active.delete(userId);
    if (existing) {
      for (const participant of [
        String(existing.caller),
        String(existing.recipient),
      ])
        if (active.get(participant) === id) active.delete(participant);
    }
    return;
  }
  if (
    existing.status === "ringing" &&
    Date.now() - existing.createdAt.getTime() > 40_000
  ) {
    await end(existing, "missed");
    return;
  }
  if (
    existing.status === "answered" &&
    !userOnline(String(existing.caller)) &&
    !userOnline(String(existing.recipient))
  ) {
    await end(existing, "completed");
  }
}
callRouter.get("/ice", (req, res) => {
  const servers = env.STUN_URLS.split(",")
    .filter(Boolean)
    .map((urls) => ({ urls }));
  if (env.TURN_URLS) {
    const username = `${Math.floor(Date.now() / 1000) + 3600}:${req.user.id}`;
    servers.push({
      urls: env.TURN_URLS.split(",").filter(Boolean),
      username,
      credential: crypto
        .createHmac("sha1", env.TURN_SHARED_SECRET)
        .update(username)
        .digest("base64"),
    });
  }
  res.json(servers);
});
callRouter.get("/", async (req, res) => {
  const rows = await Call.find({
    $or: [{ caller: req.user.id }, { recipient: req.user.id }],
  })
    .sort({ createdAt: -1 })
    .limit(100);
  res.json(
    await Promise.all(
      rows.map(async (row) => ({
        ...row.toObject(),
        direction: String(row.caller) === req.user.id ? "outgoing" : "incoming",
        peer: await visibleUser(
          req.user.id,
          await User.findById(
            String(row.caller) === req.user.id ? row.recipient : row.caller,
          ),
        ),
      })),
    ),
  );
});
callRouter.post("/:id/:action", async (req, res) => {
  const id = objectId.parse(req.params.id);
  const action = z.enum(["end", "reject"]).parse(req.params.action);
  const call = await Call.findOne({
    _id: id,
    $or: [{ caller: req.user.id }, { recipient: req.user.id }],
    status: { $in: ["ringing", "answered"] },
  });
  if (call) {
    const caller = String(call.caller) === req.user.id;
    const nextStatus =
      call.status === "answered"
        ? "completed"
        : caller
          ? "cancelled"
          : "rejected";
    if (action === "end" || call.status === "ringing")
      await end(call, nextStatus);
  }
  res.json({ success: true });
});
export async function callStart(user, socket, input) {
  const data = z
    .object({ conversation: objectId, type: z.enum(["voice", "video"]) })
    .parse(input);
  if ((await Setting.findOne({ key: "calling" }))?.value === false)
    fail(503, "Calling is unavailable");
  const { conversation } = await requireMember(
    user.id,
    data.conversation,
    "send",
  );
  if (conversation.type !== "direct")
    fail(400, "Only personal calls are supported");
  const other = await Member.findOne({
    conversation: conversation.id,
    user: { $ne: user.id },
  });
  const recipient = String(other?.user);
  if (!(await allowed(user.id, recipient, "calls")))
    fail(403, "Calling unavailable");
  await Promise.all([clearIfStale(user.id), clearIfStale(recipient)]);
  if (active.has(user.id) || active.has(recipient)) fail(409, "User is busy");
  active.set(user.id, "pending");
  active.set(recipient, "pending");
  let call;
  try {
    call = await Call.create({
      caller: user.id,
      recipient,
      conversation: conversation.id,
      type: data.type,
    });
  } catch (error) {
    active.delete(user.id);
    active.delete(recipient);
    throw error;
  }
  active.set(user.id, call.id);
  active.set(recipient, call.id);
  participants.set(call.id, {
    caller: socket.data.auth.session.id,
    recipient: null,
  });
  timeouts.set(
    call.id,
    setTimeout(() => end(call, "missed").catch(() => {}), 35_000),
  );
  const row = { ...call.toObject(), peer: { _id: user.id, name: user.name } };
  emitUser(recipient, "call:incoming", row);
  emitCall(call, "call:history", call);
  notify(
    recipient,
    "calls",
    `Incoming ${call.type} call from ${user.name}`,
    `/app/chats/${conversation.id}`,
    "Tap to answer",
  ).catch(() => {});
  return { ...call.toObject(), recipientReachable: userOnline(recipient) };
}
export async function callEvent(user, socket, event, input) {
  const data = z
    .object({ id: objectId, signal: z.unknown().optional() })
    .parse(input);
  const call = await Call.findOne({
    _id: data.id,
    $or: [{ caller: user.id }, { recipient: user.id }],
    status: { $in: ["ringing", "answered"] },
  });
  if (!call) fail(404, "Call unavailable");
  await requireMember(user.id, call.conversation, "send");
  const caller = String(call.caller) === user.id;
  const sessions = participants.get(call.id);
  if (!sessions) fail(409, "Call state unavailable");
  const sessionId = socket.data.auth.session.id;
  if (
    (caller && sessions.caller !== sessionId) ||
    (!caller && sessions.recipient && sessions.recipient !== sessionId)
  )
    fail(403, "Call is active on another device");
  if (event === "alerting") {
    if (caller || call.status !== "ringing") fail(403, "Call unavailable");
    emitSession(sessions.caller, "call:availability", { id: call.id, reachable: true });
    return { success: true };
  }
  if (event === "accept") {
    if (caller || call.status !== "ringing") fail(403, "Call unavailable");
    const accepted = await Call.findOneAndUpdate(
      { _id: call.id, status: "ringing" },
      { status: "answered", answeredAt: new Date() },
      { returnDocument: "after" },
    );
    if (!accepted) fail(409, "Call already answered");
    sessions.recipient = sessionId;
    clearTimeout(timeouts.get(call.id));
    timeouts.delete(call.id);
    const callerUser = await User.findById(call.caller).select("name avatar");
    emitSession(sessions.caller, "call:accepted", accepted);
    emitSession(sessions.recipient, "call:accepted", accepted);
    emitCall(accepted, "call:history", accepted);
    emitOtherSessions(call.recipient, sessionId, "call:other-device", {
      ...accepted.toObject(),
      peer: callerUser
        ? { _id: callerUser.id, name: callerUser.name, avatar: callerUser.avatar }
        : undefined,
    });
    return accepted;
  }
  if (event === "rejoin") {
    if (caller || call.status !== "answered") fail(403, "Call unavailable");
    emitSession(sessions.caller, "call:rejoin", { id: call.id });
    return { success: true };
  }
  if (event === "end" || event === "reject") {
    await end(
      call,
      call.status === "answered"
        ? "completed"
        : caller
          ? "cancelled"
          : "rejected",
    );
    return { success: true };
  }
  if (call.status !== "answered") fail(409, "Call has not been answered");
  if ((event === "offer" && !caller) || (event === "answer" && caller))
    fail(403, "Invalid signaling direction");
  const signal =
    event === "ice"
      ? z
          .object({
            candidate: z.string().max(4096),
            sdpMid: z.string().nullable().optional(),
            sdpMLineIndex: z.number().nullable().optional(),
            usernameFragment: z.string().nullable().optional(),
          })
          .parse(data.signal)
      : z
          .object({ type: z.literal(event), sdp: z.string().max(100000) })
          .parse(data.signal);
  emitSession(caller ? sessions.recipient : sessions.caller, `call:${event}`, {
    id: call.id,
    signal,
  });
  return { success: true };
}
export async function disconnectCalls(user, { ringingOnly = false } = {}) {
  const id = active.get(user);
  if (!id || id === "pending") return;
  const call = await Call.findById(id);
  if (!call || !["ringing", "answered"].includes(call.status)) return;
  if (call.status === "ringing" && String(call.recipient) === user) return;
  if (ringingOnly && call.status === "answered") return;
  await end(call, call.status === "answered" ? "completed" : "cancelled");
}
export async function restoreIncomingCall(user, socket) {
  const id = active.get(user);
  if (!id || id === "pending" || !socket.connected) return;
  const call = await Call.findOne({
    _id: id,
    $or: [{ caller: user }, { recipient: user }],
    status: { $in: ["ringing", "answered"] },
  });
  if (!call || !socket.connected) return;
  const isCaller = String(call.caller) === user;
  const otherId = isCaller ? call.recipient : call.caller;
  const other = await User.findById(otherId).select("name avatar");
  const peer = other
    ? { _id: other.id, name: other.name, avatar: other.avatar }
    : undefined;
  const sessions = participants.get(call.id);
  const sessionId = socket.data.auth.session.id;
  if (call.status === "ringing") {
    if (!isCaller) {
      socket.emit("call:incoming", { ...call.toObject(), peer });
    } else if (sessions?.caller === sessionId) {
      socket.emit("call:restore", {
        ...call.toObject(),
        direction: "outgoing",
        peer,
        recipientReachable: userOnline(String(call.recipient)),
      });
    }
    return;
  }
  const activeOnThisDevice = isCaller
    ? sessions?.caller === sessionId
    : !sessions?.recipient || sessions.recipient === sessionId;
  if (activeOnThisDevice) {
    socket.emit("call:restore", {
      ...call.toObject(),
      direction: isCaller ? "outgoing" : "incoming",
      peer,
      activeOnThisDevice: true,
    });
  } else if (!isCaller) {
    socket.emit("call:other-device", {
      ...call.toObject(),
      peer,
    });
  }
}
export async function notifyCallUnreachable(user) {
  const id = active.get(user);
  if (!id || id === "pending" || userOnline(user)) return;
  const call = await Call.findOne({ _id: id, recipient: user, status: "ringing" });
  const sessions = call && participants.get(call.id);
  if (sessions && !userOnline(user)) emitSession(sessions.caller, "call:availability", { id: call.id, reachable: false });
}
