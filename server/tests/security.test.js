import test from "node:test";
import assert from "node:assert/strict";

Object.assign(process.env, {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017/kit_test",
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
const {
  email,
  password,
  phone,
  username,
  hash,
  same,
  token,
  pair,
  objectId,
  authenticate,
} = await import("../src/security.js");

test("registration normalizes and validates identity", () => {
  assert.equal(email.parse(" Example@EXAMPLE.COM "), "example@example.com");
  assert.equal(username.parse("Hello_Kit"), "hello_kit");
  assert.equal(phone.parse("+1 202 555 0123"), "+12025550123");
  assert.throws(() => email.parse({ $ne: null }));
  assert.throws(() => username.parse("user<script>"));
  assert.throws(() => phone.parse("+1 12"));
});
test("password policy and bcrypt byte boundary", () => {
  assert.equal(password.parse("GoodPass1!"), "GoodPass1!");
  for (const invalid of [
    "short1!",
    "password1!",
    "PASSWORD1!",
    "Password!",
    "Password1",
    "Aa1!" + "é".repeat(40),
  ])
    assert.throws(() => password.parse(invalid));
});
test("secrets are random and compared safely", () => {
  const first = token();
  const second = token();
  assert.notEqual(first, second);
  assert.equal(first.length, 43);
  assert.equal(hash(first).length, 64);
  assert.equal(same(hash(first), hash(first)), true);
  assert.equal(same(hash(first), hash(second)), false);
});
test("canonical relationship key and identifier validation", () => {
  assert.equal(pair("b", "a"), pair("a", "b"));
  assert.throws(() => objectId.parse({ $ne: null }));
  assert.throws(() => objectId.parse("1234"));
});
test("unauthenticated token is rejected without accessing database", async () => {
  await assert.rejects(
    authenticate("invalid-token"),
    (error) => error.status === 401,
  );
});
