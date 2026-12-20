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
  if (!row) return;
  clearTimeout(timeouts.get(call.id));
  timeouts.delete(call.id);
  participants.delete(call.id);
  for (const id of [String(row.caller), String(row.recipient)])
    if (active.get(id) === row.id) active.delete(id);
  emitCall(row, "call:end", row);
  emitCall(row, "call:history", row);
  if (status === "missed")
    await notify(row.recipient, "calls", "Missed call", "/app/calls");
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
    "/app/calls",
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
    emitSession(sessions.caller, "call:accepted", accepted);
    emitSession(sessions.recipient, "call:accepted", accepted);
    emitCall(accepted, "call:history", accepted);
    emitOtherSessions(call.recipient, sessionId, "call:end", accepted);
    return accepted;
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
export async function disconnectCalls(user) {
  const id = active.get(user);
  if (id && id !== "pending") {
    const call = await Call.findById(id);
    if (call?.status === "ringing" && String(call.recipient) === user) return;
    if (call)
      await end(call, call.status === "answered" ? "completed" : "cancelled");
  }
}
export async function restoreIncomingCall(user, socket) {
  const id = active.get(user);
  if (!id || id === "pending") return;
  const call = await Call.findOne({ _id: id, recipient: user, status: "ringing" });
  if (!call || !socket.connected) return;
  const caller = await User.findById(call.caller).select("name");
  if (caller && socket.connected) socket.emit("call:incoming", { ...call.toObject(), peer: { _id: caller.id, name: caller.name } });
}
export async function notifyCallUnreachable(user) {
  const id = active.get(user);
  if (!id || id === "pending" || userOnline(user)) return;
  const call = await Call.findOne({ _id: id, recipient: user, status: "ringing" });
  const sessions = call && participants.get(call.id);
  if (sessions && !userOnline(user)) emitSession(sessions.caller, "call:availability", { id: call.id, reachable: false });
}
