import net from "node:net";

const port = Number(process.env.PORT || 4000);
const deadline = Date.now() + 15000;

function check() {
  const socket = net.connect({ host: "127.0.0.1", port }, () => {
    socket.destroy();
    process.exit(0);
  });
  socket.on("error", () => {
    socket.destroy();
    if (Date.now() >= deadline) process.exit(0);
    setTimeout(check, 150);
  });
}

check();
