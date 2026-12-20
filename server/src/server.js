import http from "node:http";
import mongoose from "mongoose";
import app from "./app.js";
import { env } from "./config.js";
import { attachSockets } from "./sockets/index.js";
import { cleanupMedia } from "./routes/media.js";
import { Call } from "./models.js";

await mongoose.connect(env.MONGODB_URI);
await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
await Call.updateMany(
  { status: { $in: ["ringing", "answered"] } },
  { status: "missed", endedAt: new Date() },
);
const server = http.createServer(app);
const io = attachSockets(server);
server.listen(env.PORT, () =>
  console.log(`Keep in Touch API listening on port ${env.PORT}`),
);
const job = setInterval(
  () => cleanupMedia().catch(() => console.error("Media cleanup failed")),
  3600000,
);
async function shutdown() {
  clearInterval(job);
  await new Promise((resolve) => io.close(resolve));
  await mongoose.disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
