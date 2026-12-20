import readline from "node:readline/promises";
import { Writable } from "node:stream";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "../src/config.js";
import { User, Setting } from "../src/models.js";
import { email, password, phone, username } from "../src/security.js";

if (!process.stdin.isTTY)
  throw new Error("Run this command from an interactive terminal");
let hidden = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!hidden) process.stdout.write(chunk, encoding);
    callback();
  },
});
const prompt = readline.createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
try {
  await mongoose.connect(env.MONGODB_URI);
  await User.init();
  await Setting.init();
  if (await User.exists({ role: "admin" }))
    throw new Error("An administrator already exists");
  const name = z
    .string()
    .trim()
    .min(2)
    .max(80)
    .parse(await prompt.question("Full name: "));
  const handle = username.parse(await prompt.question("Username: "));
  const address = email.parse(await prompt.question("Email: "));
  const number = phone.parse(await prompt.question("International phone: "));
  process.stdout.write("Password (hidden): ");
  hidden = true;
  const secret = password.parse(await prompt.question(""));
  hidden = false;
  process.stdout.write("\n");
  await User.create({
    name,
    username: handle,
    email: address,
    phone: number,
    password: await bcrypt.hash(secret, 12),
    role: "admin",
    emailVerified: true,
    termsAcceptedAt: new Date(),
  });
  console.log("Super administrator created.");
} catch (error) {
  console.error(
    error instanceof z.ZodError
      ? "Invalid administrator details"
      : error.code === 11000
        ? "Account details already exist"
        : "Administrator initialization failed",
  );
  process.exitCode = 1;
} finally {
  prompt.close();
  await mongoose.disconnect();
}
