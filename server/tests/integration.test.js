import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { io as connectSocket } from "socket.io-client";

const uri = process.env.KIT_INTEGRATION_URI;
test(
  "isolated API, authentication, messaging and access-control integration",
  { skip: !uri, timeout: 90000 },
  async () => {
    const dbName = `kit_test_${crypto.randomBytes(8).toString("hex")}`;
    Object.assign(process.env, {
      NODE_ENV: "test",
      MONGODB_URI: uri,
      CLIENT_URL: "http://localhost:5173",
      SERVER_URL: "http://localhost:4000",
      JWT_ACCESS_SECRET: "a".repeat(40),
      JWT_REFRESH_SECRET: "b".repeat(40),
      OTP_HASH_SECRET: "c".repeat(40),
      CLOUDINARY_CLOUD_NAME: "test",
      CLOUDINARY_API_KEY: "test",
      CLOUDINARY_API_SECRET: "test",
      BREVO_API_KEY: "test",
      BREVO_SENDER_EMAIL: "test@example.com",
    });
    const fetchReal = globalThis.fetch;
    const codes = new Map();
    globalThis.fetch = async (url, options) => {
      if (url === "https://api.brevo.com/v3/smtp/email") {
        const payload = JSON.parse(options.body);
        codes.set(
          payload.to[0].email,
          /Your code is (\d{6})/.exec(payload.htmlContent)?.[1],
        );
        return new Response(JSON.stringify({ messageId: "test-delivery" }), {
          status: 201,
        });
      }
      return fetchReal(url, options);
    };
    const { default: app } = await import("../src/app.js");
    const { attachSockets } = await import("../src/sockets/index.js");
    const { User, Challenge, Message, Media } = await import(
      "../src/models.js"
    );
    const server = http.createServer(app);
    const realtime = attachSockets(server);
    const sockets = [];
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
    await Promise.all(
      Object.values(mongoose.models).map((model) => model.init()),
    );
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const req = async (method, path, data, access, cookie) => {
      const response = await fetchReal(origin + "/api" + path, {
        method: method.toUpperCase(),
        headers: {
          "content-type": "application/json",
          ...(access && { authorization: `Bearer ${access}` }),
          ...(cookie && { cookie }),
        },
        ...(data !== undefined && { body: JSON.stringify(data) }),
      });
      const body = await response.text();
      assert.doesNotThrow(
        () => JSON.parse(body),
        `${method} ${path}: HTTP ${response.status} returned ${body.slice(0, 100)}`,
      );
      return {
        status: response.status,
        data: JSON.parse(body),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const account = (name, phone) => ({
      name,
      username: name.toLowerCase(),
      email: `${name.toLowerCase()}@example.com`,
      phone,
      password: "ValidPass123!",
      confirmPassword: "ValidPass123!",
      terms: true,
    });
    async function socket(access, onIncoming) {
      const client = connectSocket(origin, {
        transports: ["websocket"],
        auth: { token: access },
        reconnection: false,
      });
      sockets.push(client);
      client.on("message:pending", (rows, acknowledge) => acknowledge(true));
      if (onIncoming) client.on("call:incoming", onIncoming);
      await new Promise((resolve, reject) => {
        client.once("connect", resolve);
        client.once("connect_error", reject);
      });
      return client;
    }
    const event = (client, name, data) =>
      client.timeout(5000).emitWithAck(name, data);
    try {
      const alice = account("Alice", "+12025550123");
      const bob = account("Bob", "+12025550124");
      const charlie = account("Charlie", "+12025550125");
      assert.equal((await req("get", "/users/me")).status, 401);
      const registered = await req("post", "/auth/register", alice);
      assert.equal(registered.status, 201);
      assert.ok(
        !JSON.stringify(registered.data).includes(codes.get(alice.email)),
      );
      assert.equal((await req("post", "/auth/register", alice)).status, 409);
      assert.equal(
        (await req("post", "/auth/resend", { email: alice.email })).status,
        429,
      );
      const wrongCode =
        codes.get(alice.email) === "000000" ? "111111" : "000000";
      assert.equal(
        (
          await req("post", "/auth/verify", {
            email: alice.email,
            code: wrongCode,
          })
        ).status,
        400,
      );
      const a = await req("post", "/auth/verify", {
        email: alice.email,
        code: codes.get(alice.email),
      });
      assert.equal(a.status, 200);
      assert.ok(a.cookie);
      assert.equal(
        (
          await req("post", "/auth/verify", {
            email: alice.email,
            code: codes.get(alice.email),
          })
        ).status,
        400,
      );
      const aToken = a.data.accessToken;
      const aId = a.data.user._id;
      for (const entry of [bob, charlie])
        assert.equal((await req("post", "/auth/register", entry)).status, 201);
      await Challenge.updateOne(
        { address: charlie.email },
        { expiresAt: new Date(Date.now() - 1000) },
      );
      assert.equal(
        (
          await req("post", "/auth/verify", {
            email: charlie.email,
            code: codes.get(charlie.email),
          })
        ).status,
        400,
      );
      const b = await req("post", "/auth/verify", {
        email: bob.email,
        code: codes.get(bob.email),
      });
      const bToken = b.data.accessToken;
      const bId = b.data.user._id;
      await Challenge.updateOne(
        { address: charlie.email },
        { sentAt: new Date(Date.now() - 61000) },
      );
      assert.equal(
        (await req("post", "/auth/resend", { email: charlie.email })).status,
        200,
      );
      const c = await req("post", "/auth/verify", {
        email: charlie.email,
        code: codes.get(charlie.email),
      });
      assert.equal(c.status, 200);
      const cToken = c.data.accessToken;
      const admin = await User.create({
        name: "QA Admin",
        username: "adminqa",
        email: "admin@example.test",
        phone: "+12025550129",
        password: await bcrypt.hash("AdminQATest123!", 12),
        role: "admin",
        emailVerified: true,
      });
      const adminLogin = await req("post", "/auth/login", {
        identifier: admin.username,
        password: "AdminQATest123!",
      });
      assert.equal(adminLogin.status, 200);
      const adminToken = adminLogin.data.accessToken;
      assert.equal(
        (await req("get", "/admin/overview", undefined, adminToken)).status,
        200,
      );
      assert.equal(
        (await req("get", "/admin/overview", undefined, aToken)).status,
        403,
      );
      assert.equal(
        (await req("post", "/users/connections", { user: bId }, aToken)).status,
        200,
      );
      const connections = await req(
        "get",
        "/users/connections",
        undefined,
        bToken,
      );
      assert.equal(connections.data.length, 1);
      assert.equal(
        (
          await req(
            "patch",
            `/users/connections/${connections.data[0]._id}`,
            { action: "accept" },
            bToken,
          )
        ).status,
        200,
      );
      const chat = await req("post", "/chat/direct", { user: bId }, aToken);
      assert.equal(chat.status, 200);
      const id = chat.data._id;
      assert.equal(
        (await req("get", `/chat/${id}/messages`, undefined, cToken)).status,
        403,
      );
      const invitation = await req("post", "/users/invitations", {}, aToken);
      const invitationToken = invitation.data.url.split("/").at(-1);
      assert.equal(
        (
          await req(
            "get",
            `/users/invitations/${invitationToken}`,
            undefined,
            cToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (await req("post", `/users/invitations/${invitationToken}`, {}, cToken))
          .status,
        200,
      );
      const media = await Media.create({
        publicId: "qa/attachment",
        resourceType: "image",
        deliveryType: "private",
        format: "png",
        filename: "attachment.png",
        mime: "image/png",
        bytes: 5,
        uploader: aId,
        conversation: id,
        category: "attachment",
      });
      assert.equal(
        (await req("get", `/media/${media.id}`, undefined, cToken)).status,
        403,
      );
      const unsupported = new FormData();
      unsupported.append("conversation", id);
      unsupported.append("file", new Blob(["unsafe type"]), "file.exe");
      const rejected = await fetchReal(`${origin}/api/media`, {
        method: "POST",
        headers: { authorization: `Bearer ${aToken}` },
        body: unsupported,
      });
      assert.equal(rejected.status, 415);
      const illegal = connectSocket(origin, {
        transports: ["websocket"],
        auth: { token: "invalid" },
        reconnection: false,
      });
      sockets.push(illegal);
      await new Promise((resolve) => illegal.once("connect_error", resolve));
      assert.equal(illegal.connected, false);
      let sa = await socket(aToken);
      let sb = await socket(bToken);
      const incoming = new Promise((resolve) => sb.once("message", resolve));
      const payload = {
        conversation: id,
        clientId: crypto.randomUUID(),
        text: "Hello Bob",
      };
      const sent = await event(sa, "message:send", payload);
      assert.ok(sent.data, JSON.stringify(sent));
      const received = await incoming;
      assert.equal(received.text, payload.text);
      const repeated = await event(sa, "message:send", payload);
      assert.equal(repeated.data._id, received._id);
      assert.equal(
        (await event(sa, "auth:refresh", { token: aToken })).data.success,
        true,
      );
      const httpRepeated = await req("post", "/chat/messages", payload, aToken);
      assert.equal(httpRepeated.status, 201);
      assert.equal(httpRepeated.data._id, received._id);
      assert.equal(
        await Message.countDocuments({ clientId: payload.clientId }),
        1,
      );
      assert.equal(sent.data.receipts.length, 0);
      assert.equal(
        (await event(sb, "message:delivered", { id: received._id })).error,
        undefined,
      );
      const delivered = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        aToken,
      );
      assert.ok(delivered.data.messages[0].receipts[0].deliveredAt);
      assert.equal(delivered.data.messages[0].receipts[0].readAt, undefined);
      assert.equal(
        (
          await req(
            "post",
            `/chat/${id}/read`,
            { messages: [received._id] },
            bToken,
          )
        ).status,
        200,
      );
      const history = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        aToken,
      );
      assert.equal(
        history.data.messages[0].receipts[0].readAt.length > 0,
        true,
      );
      assert.equal(
        (
          await req(
            "patch",
            `/chat/messages/${received._id}`,
            { action: "edit", text: "Tampered" },
            bToken,
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await req(
            "patch",
            `/chat/messages/${received._id}`,
            { action: "edit", text: "Edited by Alice" },
            aToken,
          )
        ).status,
        200,
      );
      for (let i = 0; i < 42; i++)
        await Message.create({
          conversation: id,
          sender: aId,
          clientId: crypto.randomUUID(),
          text: `Message ${i}`,
        });
      const page = await req("get", `/chat/${id}/messages`, undefined, aToken);
      assert.equal(page.data.messages.length, 40);
      assert.equal(page.data.hasMore, true);
      const next = await req(
        "get",
        `/chat/${id}/messages?before=${page.data.messages[0]._id}`,
        undefined,
        aToken,
      );
      assert.equal(next.data.messages.length, 3);
      const edit = await req(
        "get",
        `/chat/${id}/messages?q=Edited%20by%20Alice`,
        undefined,
        bToken,
      );
      assert.equal(edit.data.messages[0].text, "Edited by Alice");
      assert.ok(edit.data.messages[0].editedAt);
      const privateMessage = await event(sa, "message:send", {
        conversation: id,
        clientId: crypto.randomUUID(),
        text: "Delete for me test",
      });
      assert.ok(privateMessage.data);
      const hiddenEvent = new Promise((resolve) =>
        sb.once("message:hidden", resolve),
      );
      assert.equal(
        (
          await req(
            "patch",
            `/chat/messages/${privateMessage.data._id}`,
            { action: "hide" },
            bToken,
          )
        ).status,
        200,
      );
      assert.equal((await hiddenEvent)._id, privateMessage.data._id);
      assert.equal(
        (
          await req(
            "get",
            `/chat/${id}/messages?q=Delete%20for%20me`,
            undefined,
            bToken,
          )
        ).data.messages.length,
        0,
      );
      assert.equal(
        (
          await req(
            "get",
            `/chat/${id}/messages?q=Delete%20for%20me`,
            undefined,
            aToken,
          )
        ).data.messages.length,
        1,
      );
      const everyoneMessage = await event(sa, "message:send", {
        conversation: id,
        clientId: crypto.randomUUID(),
        text: "Delete for everyone test",
      });
      assert.ok(everyoneMessage.data);
      const deletedEvent = new Promise((resolve) =>
        sb.once("message:update", resolve),
      );
      assert.equal(
        (
          await req(
            "patch",
            `/chat/messages/${everyoneMessage.data._id}`,
            { action: "delete" },
            aToken,
          )
        ).status,
        200,
      );
      assert.ok((await deletedEvent).deletedAt);
      const deletedHistory = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        bToken,
      );
      const tombstone = deletedHistory.data.messages.find(
        (row) => row._id === everyoneMessage.data._id,
      );
      assert.ok(tombstone.deletedAt);
      assert.equal(tombstone.text, "");
      const group = await req(
        "post",
        "/chat/groups",
        { name: "Friends", members: [bId] },
        aToken,
      );
      assert.equal(group.status, 201);
      assert.equal(
        (
          await req(
            "patch",
            `/chat/${group.data._id}/group`,
            { name: "Unauthorized" },
            bToken,
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await req(
            "post",
            "/users/reports",
            { target: bId, reason: "Spam" },
            aToken,
          )
        ).status,
        201,
      );
      const callHistoryEvent = new Promise((resolve) =>
        sb.once("call:history", resolve),
      );
      const call = await event(sa, "call:start", {
        conversation: id,
        type: "voice",
      });
      assert.ok(call.data, JSON.stringify(call));
      assert.equal((await callHistoryEvent)._id, call.data._id);
      const ringingTimeline = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        bToken,
      );
      assert.equal(
        ringingTimeline.data.calls.find((row) => row._id === call.data._id)
          .status,
        "ringing",
      );
      assert.equal(
        (await event(sb, "call:reject", { id: call.data._id })).error,
        undefined,
      );
      assert.equal(
        (await req("get", "/calls", undefined, aToken)).data[0].status,
        "rejected",
      );
      const bLogin2 = await req("post", "/auth/login", {
        identifier: bob.username,
        password: "ValidPass123!",
      });
      assert.equal(bLogin2.status, 200);
      const sb2 = await socket(bLogin2.data.accessToken);
      const videoOtherDevice = new Promise((resolve) =>
        sb2.once("call:other-device", resolve),
      );
      const videoIncoming1 = new Promise((resolve) =>
        sb.once("call:incoming", resolve),
      );
      const videoIncoming2 = new Promise((resolve) =>
        sb2.once("call:incoming", resolve),
      );
      const video = await event(sa, "call:start", {
        conversation: id,
        type: "video",
      });
      assert.ok(video.data);
      assert.equal((await videoIncoming1)._id, video.data._id);
      assert.equal((await videoIncoming2)._id, video.data._id);
      assert.equal(
        (await event(sb, "call:accept", { id: video.data._id })).error,
        undefined,
      );
      assert.equal((await videoOtherDevice)._id, video.data._id);
      const callerDropped = new Promise((resolve) =>
        realtime.sockets.sockets.get(sa.id).once("disconnect", resolve),
      );
      sa.disconnect();
      await callerDropped;
      let restoredCall;
      const restorePromise = new Promise((resolve) => {
        restoredCall = resolve;
      });
      const saRestored = connectSocket(origin, {
        transports: ["websocket"],
        auth: { token: aToken },
        reconnection: false,
      });
      sockets.push(saRestored);
      saRestored.on("call:restore", restoredCall);
      await new Promise((resolve, reject) => {
        saRestored.once("connect", resolve);
        saRestored.once("connect_error", reject);
      });
      sa = saRestored;
      assert.equal((await restorePromise)._id, video.data._id);
      const rejoinNotice = new Promise((resolve) =>
        saRestored.once("call:rejoin", resolve),
      );
      assert.equal(
        (await event(sb, "call:rejoin", { id: video.data._id })).error,
        undefined,
      );
      assert.equal((await rejoinNotice).id, video.data._id);
      const activeTimeline = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        aToken,
      );
      assert.equal(
        activeTimeline.data.calls.find((row) => row._id === video.data._id)
          .status,
        "answered",
      );
      const offerEvent = new Promise((resolve) =>
        sb.once("call:offer", resolve),
      );
      assert.equal(
        (
          await event(saRestored, "call:offer", {
            id: video.data._id,
            signal: { type: "offer", sdp: "v=0" },
          })
        ).error,
        undefined,
      );
      assert.equal((await offerEvent).signal.type, "offer");
      const answerEvent = new Promise((resolve) =>
        saRestored.once("call:answer", resolve),
      );
      assert.equal(
        (
          await event(sb, "call:answer", {
            id: video.data._id,
            signal: { type: "answer", sdp: "v=0" },
          })
        ).error,
        undefined,
      );
      assert.equal((await answerEvent).signal.type, "answer");
      assert.equal(
        (await event(saRestored, "call:end", { id: video.data._id })).error,
        undefined,
      );
      sb2.disconnect();
      const callTimeline = await req(
        "get",
        `/chat/${id}/messages`,
        undefined,
        bToken,
      );
      assert.equal(callTimeline.data.calls.length, 2);
      assert.equal(
        callTimeline.data.calls.find((row) => row._id === call.data._id).status,
        "rejected",
      );
      assert.equal(
        callTimeline.data.calls.find((row) => row._id === video.data._id)
          .status,
        "completed",
      );
      assert.equal(
        callTimeline.data.messages.length + callTimeline.data.calls.length,
        40,
      );
      assert.ok(callTimeline.data.nextCursor);
      const disconnected = new Promise(resolve => realtime.sockets.sockets.get(sb.id).once("disconnect", resolve));
      sb.disconnect();
      await disconnected;
      const waitingCall = await event(sa, "call:start", { conversation: id, type: "voice" });
      assert.ok(waitingCall.data);
      assert.equal(waitingCall.data.recipientReachable, false);
      const pendingMessage = await event(sa, "message:send", {
        conversation: id,
        clientId: crypto.randomUUID(),
        text: "Pending delivery test",
      });
      assert.ok(pendingMessage.data);
      const pendingReceipt = new Promise((resolve) => {
        const listener = (row) => {
          if (row.message === pendingMessage.data._id) {
            sa.off("receipt", listener);
            resolve(row);
          }
        };
        sa.on("receipt", listener);
      });
      let incomingCall;
      const replay = new Promise(resolve => { incomingCall = resolve; });
      sb = await socket(bToken, incomingCall);
      assert.ok((await pendingReceipt).deliveredAt);
      assert.equal((await replay)._id, waitingCall.data._id);
      const availability = new Promise(resolve => sa.once("call:availability", resolve));
      assert.equal((await event(sb, "call:alerting", { id: waitingCall.data._id })).error, undefined);
      assert.equal((await availability).reachable, true);
      assert.equal((await event(sb, "call:reject", { id: waitingCall.data._id })).error, undefined);
      const preferences = await req("patch", "/users/me", { privacy: { receipts: false }, notifications: { ringtone: "chime", ringtoneVolume: 35, callTones: false } }, bToken);
      assert.equal(preferences.status, 200);
      const savedPreferences = await req("get", "/users/me", undefined, bToken);
      assert.equal(savedPreferences.data.privacy.receipts, false);
      assert.equal(savedPreferences.data.notifications.ringtone, "chime");
      assert.equal(savedPreferences.data.notifications.ringtoneVolume, 35);
      assert.equal(savedPreferences.data.notifications.callTones, false);
      assert.equal((await req("patch", "/users/me", { notifications: { ringtone: "invalid" } }, bToken)).status, 400);
      assert.equal((await req("post", `/chat/${id}/read`, { messages: [pendingMessage.data._id] }, bToken)).status, 200);
      const unreadReceipt = await req("get", `/chat/${id}/messages?q=Pending%20delivery%20test`, undefined, aToken);
      assert.ok(unreadReceipt.data.messages[0].receipts[0].deliveredAt);
      assert.equal(unreadReceipt.data.messages[0].receipts[0].readAt, undefined);
      assert.equal((await req("patch", "/users/me", { privacy: { receipts: true } }, bToken)).status, 200);
      assert.equal((await req("post", `/chat/${id}/read`, { messages: [pendingMessage.data._id] }, bToken)).status, 200);
      const seenReceipt = await req("get", `/chat/${id}/messages?q=Pending%20delivery%20test`, undefined, aToken);
      assert.ok(seenReceipt.data.messages[0].receipts[0].readAt);
      const sc = await socket(cToken);
      const bIncomingConf = new Promise((resolve) => sb.once("call:incoming", resolve));
      const confCall = await event(sa, "call:start", { conversation: id, type: "video" });
      assert.ok(confCall.data);
      assert.equal((await bIncomingConf)._id, confCall.data._id);
      assert.equal((await event(sb, "call:accept", { id: confCall.data._id })).error, undefined);
      const cIncomingConf = new Promise((resolve) => sc.once("call:incoming", resolve));
      const invited = await event(sa, "call:invite", { id: confCall.data._id, user: c.data.user._id });
      assert.equal(invited.error, undefined, JSON.stringify(invited));
      assert.equal(invited.data.group, true);
      assert.equal((await cIncomingConf).group, true);
      const bJoinedNotice = new Promise((resolve) => sb.once("call:participant-joined", resolve));
      assert.equal((await event(sc, "call:accept", { id: confCall.data._id })).error, undefined);
      assert.equal((await bJoinedNotice).user, c.data.user._id);
      const bMeshOffer = new Promise((resolve) => sb.once("call:offer", resolve));
      assert.equal((await event(sc, "call:offer", { id: confCall.data._id, target: bId, signal: { type: "offer", sdp: "v=0" } })).error, undefined);
      assert.equal((await bMeshOffer).from, c.data.user._id);
      const cMeshAnswer = new Promise((resolve) => sc.once("call:answer", resolve));
      assert.equal((await event(sb, "call:answer", { id: confCall.data._id, target: c.data.user._id, signal: { type: "answer", sdp: "v=0" } })).error, undefined);
      assert.equal((await cMeshAnswer).from, bId);
      const bMediaState = new Promise((resolve) => sb.once("call:media-state", resolve));
      assert.equal((await event(sa, "call:media-state", { id: confCall.data._id, camera: false, muted: true })).error, undefined);
      assert.equal((await bMediaState).camera, false);
      const bLeftNotice = new Promise((resolve) => sb.once("call:participant-left", resolve));
      assert.equal((await event(sc, "call:end", { id: confCall.data._id })).error, undefined);
      assert.equal((await bLeftNotice).user, c.data.user._id);
      assert.equal((await event(sa, "call:end", { id: confCall.data._id })).error, undefined);
      sc.disconnect();
      assert.equal(
        (
          await req(
            "patch",
            `/admin/users/${c.data.user._id}`,
            { action: "suspended", reason: "Isolated QA restriction" },
            adminToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (await req("get", "/users/me", undefined, cToken)).status,
        401,
      );
      assert.equal(
        (
          await req(
            "put",
            "/admin/settings/maintenance",
            { value: { enabled: true, message: "Scheduled check" } },
            adminToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (await req("get", "/admin/settings", undefined, adminToken)).data
          .maintenance.enabled,
        true,
      );
      assert.equal(
        (
          await req(
            "put",
            "/admin/settings/maintenance",
            { value: { enabled: false, message: "" } },
            adminToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await req(
            "delete",
            `/admin/users/${c.data.user._id}`,
            { reason: "QA cleanup" },
            adminToken,
          )
        ).status,
        200,
      );
      assert.equal(
        (await req("get", `/admin/users/${c.data.user._id}`, undefined, adminToken))
          .status,
        404,
      );
      assert.equal(
        (await req("post", "/users/blocks", { user: bId }, aToken)).status,
        200,
      );
      assert.equal(
        (
          await event(sb, "message:send", {
            conversation: id,
            clientId: crypto.randomUUID(),
            text: "Blocked",
          })
        ).status,
        403,
      );
      assert.equal(
        (await req("delete", `/users/blocks/${bId}`, undefined, aToken)).status,
        200,
      );
      const afterUnblock = await event(sb, "message:send", {
        conversation: id,
        clientId: crypto.randomUUID(),
        text: "After unblock",
      });
      assert.ok(afterUnblock.data, JSON.stringify(afterUnblock));
      const unblockCall = await event(sb, "call:start", {
        conversation: id,
        type: "voice",
      });
      assert.ok(unblockCall.data, JSON.stringify(unblockCall));
      await event(sb, "call:end", { id: unblockCall.data._id });
      assert.equal(
        (await req("post", "/auth/forgot", { email: bob.email })).status,
        200,
      );
      assert.equal(
        (
          await req("post", "/auth/reset", {
            email: bob.email,
            code: codes.get(bob.email),
            password: "DifferentPass123!",
          })
        ).status,
        200,
      );
      assert.equal(
        (await req("get", "/users/me", undefined, bToken)).status,
        401,
      );
      const login = await req("post", "/auth/login", {
        identifier: "bob",
        password: "DifferentPass123!",
      });
      assert.equal(login.status, 200);
      const pwaLogin = await req("post", "/auth/login", {
        identifier: "bob",
        password: "DifferentPass123!",
        pwa: true,
      });
      assert.equal(pwaLogin.status, 200);
      assert.ok(pwaLogin.data.refreshToken);
      const bobSessions = await req("get", "/users/sessions", undefined, pwaLogin.data.accessToken);
      const currentPwa = bobSessions.data.find((s) => s.current);
      const webSession = bobSessions.data.find((s) => !s.current);
      assert.equal(currentPwa.pwa, true);
      assert.equal(webSession.pwa, false);
      assert.ok(new Date(currentPwa.expiresAt).getTime() - Date.now() > 365 * 86400000);
      assert.ok(new Date(webSession.expiresAt).getTime() - Date.now() <= 2 * 86400000);
      // Body-based refresh without cookie + rotation grace window should keep PWA session alive
      const pwaRefresh = await req("post", "/auth/refresh", {
        pwa: true,
        refreshToken: pwaLogin.data.refreshToken,
      });
      assert.equal(pwaRefresh.status, 200);
      assert.ok(pwaRefresh.data.refreshToken);
      assert.notEqual(pwaRefresh.data.refreshToken, pwaLogin.data.refreshToken);
      const pwaGraceRetry = await req("post", "/auth/refresh", {
        pwa: true,
        refreshToken: pwaLogin.data.refreshToken,
      });
      assert.equal(pwaGraceRetry.status, 200);
      assert.ok(pwaGraceRetry.data.refreshToken);
      const afterPwaRefresh = await req("get", "/users/sessions", undefined, pwaGraceRetry.data.accessToken);
      assert.equal(afterPwaRefresh.data.find((s) => s.current).pwa, true);
      const refreshed = await req(
        "post",
        "/auth/refresh",
        {},
        undefined,
        login.cookie,
      );
      assert.equal(refreshed.status, 200);
      assert.equal(
        (await req("post", "/auth/refresh", {}, undefined, login.cookie))
          .status,
        401,
      );
      assert.equal(
        (await req("get", "/users/me", undefined, refreshed.data.accessToken))
          .status,
        401,
      );
      await req("post", "/auth/logout", {}, aToken);
      assert.equal(
        (await req("get", "/users/me", undefined, aToken)).status,
        401,
      );
    } finally {
      for (const socket of sockets) socket.disconnect();
      await new Promise((resolve) => realtime.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      globalThis.fetch = fetchReal;
    }
  },
);
