import express from "express";
import { z } from "zod";
import {
  Conversation,
  Member,
  Message,
  Media,
  Receipt,
  User,
  Call,
} from "../models.js";
import { fail, objectId } from "../security.js";
import {
  allowed,
  blocked,
  broadcastConversation,
  connected,
  directConversation,
  emitUser,
  notify,
  requireMember,
  visibleUser,
} from "../services/social.js";

export const chatRouter = express.Router();
const messageInput = z.object({
  conversation: objectId,
  clientId: z.string().uuid(),
  text: z.string().trim().max(8000).default(""),
  media: objectId.optional(),
  replyTo: objectId.optional(),
  forward: objectId.optional(),
});
async function presentMessages(messages, user) {
  if (!messages.length) return [];
  const rows = messages.map((message) => message.toObject());
  const senderIds = [...new Set(rows.map((row) => String(row.sender)))];
  const mediaIds = rows
    .filter((row) => row.media && !row.deletedAt)
    .map((row) => row.media);
  const ownIds = rows
    .filter((row) => String(row.sender) === String(user))
    .map((row) => row._id);
  const [senders, attachments, receipts] = await Promise.all([
    User.find({ _id: { $in: senderIds } })
      .select("name username")
      .lean(),
    mediaIds.length
      ? Media.find({ _id: { $in: mediaIds } })
          .select("filename mime bytes category")
          .lean()
      : [],
    ownIds.length
      ? Receipt.find({ message: { $in: ownIds } })
          .select("message user deliveredAt readAt")
          .lean()
      : [],
  ]);
  const people = new Map(senders.map((sender) => [String(sender._id), sender]));
  const media = new Map(attachments.map((item) => [String(item._id), item]));
  const byMessage = new Map();
  for (const receipt of receipts) {
    const key = String(receipt.message);
    if (!byMessage.has(key)) byMessage.set(key, []);
    byMessage.get(key).push(receipt);
  }
  return rows.map((row) => {
    const senderId = String(row.sender);
    row.sender = people.get(senderId) || { name: "Deleted account" };
    row.media = !row.deletedAt ? media.get(String(row.media)) || null : null;
    if (row.deletedAt) {
      row.text = "";
      row.reactions = [];
    }
    if (senderId === String(user))
      row.receipts = byMessage.get(String(row._id)) || [];
    delete row.hiddenBy;
    return row;
  });
}
export async function presentMessage(message, user) {
  return (await presentMessages([message], user))[0];
}
export async function sendMessage(user, input) {
  const data = messageInput.parse(input);
  const { conversation } = await requireMember(
    user.id,
    data.conversation,
    "send",
  );
  let message = await Message.findOne({
    sender: user.id,
    clientId: data.clientId,
  });
  if (message) {
    if (String(message.conversation) !== data.conversation)
      fail(409, "Message identifier already in use");
    return presentMessage(message, user.id);
  }
  if (
    data.media &&
    !(await Media.exists({
      _id: data.media,
      uploader: user.id,
      conversation: conversation.id,
    }))
  )
    fail(403, "Attachment unavailable");
  if (
    data.replyTo &&
    !(await Message.exists({
      _id: data.replyTo,
      conversation: conversation.id,
      deletedAt: null,
      hiddenBy: { $ne: user.id },
    }))
  )
    fail(400, "Reply unavailable");
  if (data.forward) {
    const original = await Message.findOne({
      _id: data.forward,
      deletedAt: null,
      hiddenBy: { $ne: user.id },
    });
    if (!original) fail(404, "Message unavailable");
    await requireMember(user.id, original.conversation);
    data.text = original.text;
    data.media = original.media;
  }
  if (!data.text && !data.media) fail(400, "Enter a message or attachment");
  if (data.media) {
    const updated = await Media.updateOne(
      { _id: data.media, deletingAt: null },
      { lastUsedAt: new Date() },
    );
    if (!updated.matchedCount) fail(404, "Attachment unavailable");
  }
  try {
    message = await Message.create({
      ...data,
      sender: user.id,
      forwarded: Boolean(data.forward),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    message = await Message.findOne({
      sender: user.id,
      clientId: data.clientId,
    });
    if (String(message.conversation) !== data.conversation)
      fail(409, "Message identifier already in use");
    return presentMessage(message, user.id);
  }
  await Conversation.updateOne(
    { _id: conversation.id },
    { $max: { lastMessage: message._id } },
  );
  const row = await presentMessage(message, user.id);
  delete row.receipts;
  await broadcastConversation(conversation.id, "message", row);
  const members = await Member.find({
    conversation: conversation.id,
    user: { $ne: user.id },
    muted: { $ne: true },
  });
  Promise.allSettled(
    members.map((member) =>
      notify(
        member.user,
        conversation.type === "group" ? "group" : "personal",
        `New message from ${user.name}`,
        `/app/chats/${conversation.id}`,
        data.text || "Attachment",
      ),
    ),
  );
  return { ...row, receipts: [] };
}
export async function receipt(user, messageId, read = false) {
  const message = await Message.findById(objectId.parse(messageId));
  if (!message || String(message.sender) === user.id) return;
  await requireMember(user.id, message.conversation);
  await recordReceipts(user, [message], read);
}
async function recordReceipts(user, messages, read) {
  if (!messages.length) return;
  const time = new Date();
  const stamps = {
    deliveredAt: time,
    ...(read && user.privacy.receipts && { readAt: time }),
  };
  const operations = messages.map((message) => ({
    updateOne: {
      filter: { message: message._id, user: user.id },
      update: { $min: stamps },
      upsert: true,
    },
  }));
  try {
    await Receipt.bulkWrite(operations, { ordered: false });
  } catch (error) {
    if (
      error.code !== 11000 &&
      !(
        error.writeErrors?.length &&
        error.writeErrors.every((item) => item.code === 11000)
      )
    )
      throw error;
    await Receipt.bulkWrite(
      operations.map((operation) => ({
        updateOne: { ...operation.updateOne, upsert: false },
      })),
      { ordered: false },
    );
  }
  const senderByMessage = new Map(
    messages.map((message) => [String(message._id), message.sender]),
  );
  const rows = await Receipt.find({
    message: { $in: messages.map((message) => message._id) },
    user: user.id,
  }).lean();
  for (const row of rows)
    emitUser(senderByMessage.get(String(row.message)), "receipt", row);
}
export async function syncPendingDeliveries(user, socket) {
  const memberships = await Member.find({ user: user.id }).populate(
    "conversation",
    "restricted",
  );
  const conversations = memberships
    .filter((member) => member.conversation && !member.conversation.restricted)
    .map((member) => ({
      conversation: member.conversation._id,
      ...(member.clearedAt && { createdAt: { $gt: member.clearedAt } }),
    }));
  if (!conversations.length) return;
  let cursor;
  while (socket.connected) {
    const rows = await Message.aggregate([
      {
        $match: {
          $or: conversations,
          sender: { $ne: user._id },
          hiddenBy: { $ne: user._id },
          ...(cursor && { _id: { $gt: cursor } }),
        },
      },
      { $sort: { _id: 1 } },
      {
        $lookup: {
          from: Receipt.collection.name,
          localField: "_id",
          foreignField: "message",
          pipeline: [
            { $match: { user: user._id, deliveredAt: { $exists: true } } },
            { $project: { _id: 1 } },
          ],
          as: "delivered",
        },
      },
      { $match: { delivered: { $size: 0 } } },
      { $limit: 100 },
      {
        $project: {
          _id: 1,
          sender: 1,
          conversation: 1,
          text: 1,
          media: 1,
          deletedAt: 1,
          createdAt: 1,
        },
      },
    ]);
    if (!rows.length || !socket.connected) return;
    const acknowledged = await socket
      .timeout(10000)
      .emitWithAck("message:pending", rows);
    if (acknowledged !== true || !socket.connected) return;
    await recordReceipts(user, rows, false);
    cursor = rows.at(-1)._id;
    if (rows.length < 100) return;
  }
}
chatRouter.get("/conversations", async (req, res) => {
  const memberships = await Member.find({ user: req.user.id })
    .populate("conversation")
    .sort({ pinned: -1, updatedAt: -1 });
  const rows = await Promise.all(
    memberships.map(async (member) => {
      const conversation = member.conversation;
      if (!conversation || conversation.restricted) return null;
      let peer;
      let isConnected = true;
      if (conversation.type === "direct") {
        const other = await Member.findOne({
          conversation: conversation.id,
          user: { $ne: req.user.id },
        });
        peer =
          other &&
          (await visibleUser(req.user.id, await User.findById(other.user)));
        if (!peer) return null;
        isConnected = await connected(req.user.id, other.user);
      }
      const filter = {
        conversation: conversation.id,
        hiddenBy: { $ne: req.user.id },
        ...(member.clearedAt && { createdAt: { $gt: member.clearedAt } }),
      };
      const [last, unreadCount, lastCall] = await Promise.all([
        Message.findOne(filter).sort({ _id: -1 }),
        Message.countDocuments({
          ...filter,
          sender: { $ne: req.user.id },
          createdAt: {
            $gt: new Date(
              Math.max(
                member.readAt?.getTime() || 0,
                member.clearedAt?.getTime() || 0,
              ),
            ),
          },
        }),
        conversation.type === "direct" || conversation.type === "group"
          ? Call.findOne({
              conversation: conversation.id,
              $or: [
                { caller: req.user.id },
                { recipient: req.user.id },
                { participants: req.user.id },
              ],
              ...(member.clearedAt && { createdAt: { $gt: member.clearedAt } }),
            })
              .sort({ _id: -1 })
              .lean()
          : null,
      ]);
      return {
        ...conversation.toObject(),
        peer,
        connected: isConnected,
        settings: {
          pinned: member.pinned,
          archived: member.archived,
          muted: member.muted,
          unread: member.unread,
          role: member.role,
        },
        last,
        lastCall,
        unreadCount,
      };
    }),
  );
  const visibleRows = rows.filter(Boolean);
  const previews = await presentMessages(
    visibleRows.map((row) => row.last).filter(Boolean),
    req.user.id,
  );
  const previewById = new Map(previews.map((row) => [String(row._id), row]));
  for (const row of visibleRows)
    if (row.last) row.last = previewById.get(String(row.last._id));
  const activity = (row) =>
    Math.max(
      new Date(row.last?.createdAt || row.createdAt),
      new Date(row.lastCall?.createdAt || row.createdAt),
    );
  res.json(
    visibleRows.sort(
      (a, b) =>
        Number(Boolean(b.settings.pinned)) -
          Number(Boolean(a.settings.pinned)) || activity(b) - activity(a),
    ),
  );
});
chatRouter.post("/direct", async (req, res) =>
  res.json(
    await directConversation(req.user.id, objectId.parse(req.body.user)),
  ),
);
chatRouter.post("/groups", async (req, res) => {
  const data = z
    .object({
      name: z.string().trim().min(2).max(80),
      description: z.string().max(500).default(""),
      members: z.array(objectId).max(100).default([]),
    })
    .parse(req.body);
  for (const user of new Set(data.members))
    if (
      !(await connected(req.user.id, user)) ||
      !(await allowed(req.user.id, user, "groups"))
    )
      fail(403, "A selected member is unavailable");
  const conversation = await Conversation.create({
    type: "group",
    name: data.name,
    description: data.description,
    creator: req.user.id,
  });
  await Member.create([
    { conversation: conversation.id, user: req.user.id, role: "admin" },
    ...[...new Set(data.members)].map((user) => ({
      conversation: conversation.id,
      user,
    })),
  ]);
  await Promise.allSettled(
    data.members.map((user) =>
      notify(
        user,
        "group",
        `Added to ${data.name}`,
        `/app/chats/${conversation.id}`,
      ),
    ),
  );
  res.status(201).json(conversation);
});
chatRouter.get("/:id/members", async (req, res) => {
  await requireMember(req.user.id, req.params.id);
  const rows = await Member.find({ conversation: req.params.id });
  res.json(
    (
      await Promise.all(
        rows.map(async (row) => ({
          role: row.role,
          user: await visibleUser(req.user.id, await User.findById(row.user)),
        })),
      )
    ).filter((row) => row.user),
  );
});
chatRouter.patch("/:id/group", async (req, res) => {
  const { conversation, membership } = await requireMember(
    req.user.id,
    req.params.id,
    "edit",
  );
  if (conversation.type !== "group") fail(400, "Group required");
  const data = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      description: z.string().max(500).optional(),
      permissions: z
        .object({
          send: z.enum(["members", "admins"]),
          edit: z.enum(["members", "admins"]),
          add: z.enum(["members", "admins"]),
          invite: z.enum(["members", "admins"]),
        })
        .partial()
        .optional(),
    })
    .parse(req.body);
  if (data.permissions && membership.role !== "admin")
    fail(403, "Administrator required");
  if (data.permissions)
    Object.assign(conversation.permissions, data.permissions);
  delete data.permissions;
  Object.assign(conversation, data);
  await conversation.save();
  await broadcastConversation(conversation.id, "conversation", conversation.id);
  res.json(conversation);
});
chatRouter.post("/:id/members", async (req, res) => {
  const { conversation } = await requireMember(
    req.user.id,
    req.params.id,
    "add",
  );
  const target = objectId.parse(req.body.user);
  if (
    conversation.type !== "group" ||
    !(await connected(req.user.id, target)) ||
    !(await allowed(req.user.id, target, "groups"))
  )
    fail(403, "Member unavailable");
  await Member.updateOne(
    { conversation: conversation.id, user: target },
    { $setOnInsert: { conversation: conversation.id, user: target } },
    { upsert: true },
  );
  await notify(
    target,
    "group",
    `Added to ${conversation.name}`,
    `/app/chats/${conversation.id}`,
  );
  res.json({ success: true });
});
chatRouter.patch("/:id/members/:user", async (req, res) => {
  const { conversation, membership } = await requireMember(
    req.user.id,
    req.params.id,
  );
  if (conversation.type !== "group" || membership.role !== "admin")
    fail(403, "Administrator required");
  const target = objectId.parse(req.params.user);
  const role = z.enum(["member", "admin"]).parse(req.body.role);
  if (target === req.user.id) fail(400, "Cannot change your own role");
  await Member.updateOne(
    { conversation: conversation.id, user: target },
    { role },
  );
  res.json({ success: true });
});
chatRouter.delete("/:id/members/:user", async (req, res) => {
  const { conversation, membership } = await requireMember(
    req.user.id,
    req.params.id,
  );
  const target = objectId.parse(req.params.user);
  if (
    conversation.type !== "group" ||
    (target !== req.user.id && membership.role !== "admin")
  )
    fail(403, "Action unavailable");
  if (
    target === req.user.id &&
    membership.role === "admin" &&
    (await Member.countDocuments({
      conversation: conversation.id,
      role: "admin",
    })) === 1 &&
    (await Member.countDocuments({ conversation: conversation.id })) > 1
  )
    fail(400, "Assign another group administrator first");
  await Member.deleteOne({ conversation: conversation.id, user: target });
  res.json({ success: true });
});
chatRouter.patch("/:id/settings", async (req, res) => {
  const { membership } = await requireMember(req.user.id, req.params.id);
  const data = z
    .object({
      pinned: z.boolean(),
      archived: z.boolean(),
      muted: z.boolean(),
      unread: z.boolean(),
      clear: z.boolean(),
    })
    .partial()
    .parse(req.body);
  if (data.clear) membership.clearedAt = new Date();
  delete data.clear;
  Object.assign(membership, data);
  await membership.save();
  res.json({ success: true });
});
chatRouter.get("/:id/shared", async (req, res) => {
  const { membership } = await requireMember(req.user.id, req.params.id);
  const filter = {
    conversation: req.params.id,
    deletedAt: null,
    hiddenBy: { $ne: req.user.id },
    ...(membership.clearedAt && { createdAt: { $gt: membership.clearedAt } }),
  };
  const [attachments, texts] = await Promise.all([
    Message.find({ ...filter, media: { $ne: null } })
      .sort({ _id: -1 })
      .limit(100)
      .populate("media", "filename mime bytes category"),
    Message.find({ ...filter, text: { $regex: "https?://" } })
      .sort({ _id: -1 })
      .select("text")
      .limit(100),
  ]);
  const links = [
    ...new Set(
      texts.flatMap((row) => row.text.match(/https?:\/\/[^\s<>]+/g) || []),
    ),
  ].slice(0, 100);
  res.json({
    attachments: attachments.map((row) => row.media).filter(Boolean),
    links,
  });
});
chatRouter.get("/:id/messages", async (req, res) => {
  const { membership, conversation } = await requireMember(
    req.user.id,
    req.params.id,
  );
  const cursor = objectId.optional().parse(req.query.before);
  const q = z.string().max(200).optional().parse(req.query.q);
  const filter = {
    conversation: req.params.id,
    hiddenBy: { $ne: req.user.id },
    ...(cursor && { _id: { $lt: cursor } }),
    ...(membership.clearedAt && { createdAt: { $gt: membership.clearedAt } }),
    ...(q && {
      text: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" },
      deletedAt: null,
    }),
  };
  const [messages, calls] = await Promise.all([
    Message.find(filter).sort({ _id: -1 }).limit(41),
    !q
      ? Call.find({
          conversation: conversation.id,
          $or: [
            { caller: req.user.id },
            { recipient: req.user.id },
            { participants: req.user.id },
          ],
          ...(cursor && { _id: { $lt: cursor } }),
          ...(membership.clearedAt && {
            createdAt: { $gt: membership.clearedAt },
          }),
        })
          .sort({ _id: -1 })
          .limit(41)
      : [],
  ]);
  const timeline = [
    ...messages.map((row) => ({ row, kind: "message" })),
    ...calls.map((row) => ({ row, kind: "call" })),
  ].sort((a, b) => String(b.row._id).localeCompare(String(a.row._id)));
  const hasMore = timeline.length > 40;
  const page = timeline.slice(0, 40).reverse();
  res.json({
    messages: await presentMessages(
      page.filter((item) => item.kind === "message").map((item) => item.row),
      req.user.id,
    ),
    calls: page.filter((item) => item.kind === "call").map((item) => item.row),
    nextCursor: hasMore ? page[0].row.id : null,
    hasMore,
  });
});
chatRouter.post("/:id/read", async (req, res) => {
  const { membership } = await requireMember(req.user.id, req.params.id);
  const ids = z
    .array(objectId)
    .max(100)
    .parse(req.body.messages || []);
  const rows = await Message.find({
    _id: { $in: ids },
    conversation: req.params.id,
    sender: { $ne: req.user.id },
    hiddenBy: { $ne: req.user.id },
  });
  const latest = rows.reduce(
    (date, row) => (row.createdAt > date ? row.createdAt : date),
    membership.readAt || new Date(0),
  );
  await Promise.all([
    Member.updateOne(
      { _id: membership.id },
      { $max: { readAt: latest }, $set: { unread: false } },
    ),
    recordReceipts(req.user, rows, true),
  ]);
  res.json({ success: true });
});
chatRouter.post("/messages", async (req, res) =>
  res.status(201).json(await sendMessage(req.user, req.body)),
);
chatRouter.patch("/messages/:id", async (req, res) => {
  const message = await Message.findById(objectId.parse(req.params.id));
  if (!message || message.hiddenBy.some((id) => String(id) === req.user.id))
    fail(404, "Message unavailable");
  await requireMember(req.user.id, message.conversation);
  const data = z
    .object({
      action: z.enum(["edit", "delete", "hide", "react"]),
      text: z.string().trim().max(8000).optional(),
      emoji: z.string().max(16).optional(),
    })
    .parse(req.body);
  if (
    ["edit", "delete"].includes(data.action) &&
    String(message.sender) !== req.user.id
  )
    fail(403, "Only the sender can change this message");
  if (data.action === "hide") {
    await Message.updateOne(
      { _id: message.id },
      { $addToSet: { hiddenBy: req.user.id } },
    );
    emitUser(req.user.id, "message:hidden", {
      _id: message.id,
      conversation: String(message.conversation),
    });
    return res.json({ success: true });
  }
  if (message.deletedAt) fail(400, "Message deleted");
  let changes;
  if (data.action === "edit") {
    if (!data.text || !message.text) fail(400, "Text required");
    changes = { text: data.text, editedAt: new Date() };
  }
  if (data.action === "delete") {
    changes = { deletedAt: new Date(), text: "", reactions: [], media: null };
  }
  if (data.action === "react") {
    message.reactions = message.reactions.filter(
      (item) => String(item.user) !== req.user.id,
    );
    if (data.emoji)
      message.reactions.push({ user: req.user.id, emoji: data.emoji });
    changes = { reactions: message.reactions };
  }
  const updated = await Message.findOneAndUpdate(
    { _id: message.id, deletedAt: null, hiddenBy: { $ne: req.user.id } },
    { $set: changes },
    { returnDocument: "after" },
  );
  if (!updated) fail(409, "Message has changed");
  const row = await presentMessage(updated, req.user.id);
  delete row.receipts;
  await broadcastConversation(message.conversation, "message:update", row);
  res.json(row);
});
