import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { generateKeyPairSync } from "crypto";
import app from "../../src/app.js";
import { connectTestDb, disconnectTestDb, clearTestDb } from "../setup/memoryDb.js";
import User from "../../src/models/User.js";
import { getGoogleClientId } from "../../src/config/google.js";

const CLIENT_ID = "test-client.apps.googleusercontent.com";

// Stand in for Google: sign tokens with our own key and serve its public half.
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const attacker = generateKeyPairSync("rsa", { modulusLength: 2048 });

function idToken(claims = {}, { key = google.privateKey, ...options } = {}) {
  return jwt.sign(
    { sub: "google-123", email: "Shopper@Gmail.com", email_verified: true, name: "Shopper", ...claims },
    key,
    {
      algorithm: "RS256",
      keyid: "test-key",
      audience: CLIENT_ID,
      issuer: "https://accounts.google.com",
      expiresIn: "1h",
      ...options,
    }
  );
}

const signIn = (credential) => request(app).post("/api/auth/google").send({ credential });

describe("POST /api/auth/google - integration", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    vi.stubGlobal("fetch", async () =>
      Response.json({ keys: [{ ...google.publicKey.export({ format: "jwk" }), kid: "test-key" }] })
    );
    await connectTestDb();
    await User.init();
  }, 60000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it("creates a shopper account once and returns a session", async () => {
    const first = await signIn(idToken());
    const second = await signIn(idToken());

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.user).toMatchObject({ email: "shopper@gmail.com", role: "user" });
    expect(jwt.verify(first.body.token, process.env.JWT_SECRET).userId).toBe(first.body.user.id);
    expect(await User.countDocuments()).toBe(1);
  });

  it("links an existing shopper and removes the unverified password", async () => {
    await User.create({ name: "Old", email: "shopper@gmail.com", password: "password123" });

    const res = await signIn(idToken());
    const user = await User.findOne({ email: "shopper@gmail.com" });

    expect(res.status).toBe(200);
    expect(user.googleId).toBe("google-123");
    expect(user.password).toBeUndefined();

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "shopper@gmail.com", password: "password123" });
    expect(login.status).toBe(401);
    expect(login.body.message).toMatch(/Continue with Google/);
  });

  it.each([
    ["seller", { role: "seller" }],
    ["admin", { role: "admin" }],
    ["blocked shopper", { isBlocked: true }],
  ])("403: refuses a %s and leaves the account unchanged", async (_label, extra) => {
    await User.create({ name: "X", email: "shopper@gmail.com", password: "password123", ...extra });

    const res = await signIn(idToken());
    const user = await User.findOne({ email: "shopper@gmail.com" });

    expect(res.status).toBe(403);
    expect(user.googleId).toBeUndefined();
    expect(user.password).toBe("password123");
  });

  it.each([
    ["another app's token", idToken({}, { audience: "someone-else" })],
    ["a forged signature", idToken({}, { key: attacker.privateKey })],
    ["a wrong issuer", idToken({}, { issuer: "https://evil.example" })],
    ["an expired token", idToken({}, { expiresIn: -60 })],
    ["an unverified email", idToken({ email_verified: false })],
    ["garbage", "not-a-token"],
  ])("401: rejects %s", async (_label, credential) => {
    const res = await signIn(credential);
    expect(res.status).toBe(401);
    expect(await User.countDocuments()).toBe(0);
  });

  it("400: requires a credential", async () => {
    expect((await signIn(undefined)).status).toBe(400);
  });

  it("falls back to the built-in client ID when none is configured", async () => {
    delete process.env.GOOGLE_CLIENT_ID;

    // A token issued for another app is still refused
    const other = await signIn(idToken());
    const ours = await signIn(idToken({}, { audience: getGoogleClientId() }));
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;

    expect(other.status).toBe(401);
    expect(ours.status).toBe(200);
  });
});
