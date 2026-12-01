import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import app from "../../src/app.js";
import { connectTestDb, disconnectTestDb, clearTestDb } from "../setup/memoryDb.js";
import User from "../../src/models/User.js";
import Product from "../../src/models/Product.js";
import Order from "../../src/models/Order.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMGKQAAAABJRU5ErkJggg==",
  "base64"
);

const tokenFor = (user) =>
  jwt.sign({ userId: user._id.toString(), role: user.role }, process.env.JWT_SECRET);
const bearer = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

const makeSeller = async (extra = {}) =>
  User.create({
    name: "Seller",
    storeName: "Old Store",
    email: "seller@example.com",
    password: await bcrypt.hash("oldpassword", 4),
    role: "seller",
    sellerStatus: "approved",
    ...extra,
  });
const makeShopper = () =>
  User.create({ name: "Shopper", email: "shopper@example.com", password: "password123" });
const makeProduct = (seller, extra = {}) =>
  Product.create({
    name: "White Shirt",
    category: ["tops"],
    price: 1000,
    stock: 5,
    image: "/uploads/a.png",
    store: seller.storeName,
    seller: seller._id,
    ...extra,
  });

describe("security and account fixes", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    await connectTestDb();
  }, 60000);
  afterAll(disconnectTestDb);
  beforeEach(clearTestDb);

  describe("signup", () => {
    it("never creates an admin", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({ name: "X", email: "x@example.com", password: "secret123", role: "admin" });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe("user");
      expect(await User.countDocuments({ role: "admin" })).toBe(0);
    });

    it("signs a shopper in, but not a seller awaiting approval", async () => {
      const shopper = await request(app)
        .post("/api/auth/signup")
        .send({ name: "A", email: "a@example.com", password: "secret123" });
      const seller = await request(app).post("/api/auth/signup").send({
        name: "B", email: "b@example.com", password: "secret123", role: "seller",
        storeName: "S", phone: "98", address: "KTM", panVat: "123456789",
      });

      expect(shopper.body.token).toBeTruthy();
      expect(seller.status).toBe(201);
      expect(seller.body.token).toBeUndefined();
    });

    it("400: rejects a short password", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({ name: "A", email: "a@example.com", password: "123" });
      expect(res.status).toBe(400);
    });
  });

  describe("image upload", () => {
    const send = (user, data, name) =>
      request(app).post("/api/upload").set(bearer(user)).attach("image", data, { filename: name, contentType: "image/png" });

    it("stores a real image and serves it back with a safe extension", async () => {
      const res = await send(await makeSeller(), PNG, "photo.html");

      expect(res.status).toBe(201);
      expect(res.body.imageUrl).toMatch(/^\/uploads\/[\w-]+\.png$/);

      const image = await request(app).get(res.body.imageUrl);
      expect(image.status).toBe(200);
      expect(image.headers["content-type"]).toBe("image/png");
      expect(image.headers["x-content-type-options"]).toBe("nosniff");
      expect(Buffer.compare(image.body, PNG)).toBe(0);
    });

    it("400: rejects a web page disguised as an image", async () => {
      const res = await send(await makeSeller(), Buffer.from("<script>alert(1)</script>"), "x.html");
      expect(res.status).toBe(400);
    });

    it("400: rejects an image over 4 MB", async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]);
      const res = await send(await makeSeller(), big, "big.png");
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/4 MB/);
    });

    it("403: shoppers cannot upload", async () => {
      expect((await send(await makeShopper(), PNG, "a.png")).status).toBe(403);
    });
  });

  describe("orders", () => {
    const address = { name: "B", phone: "98", address: "KTM" };
    const order = (user, items) =>
      request(app).post("/api/orders").set(bearer(user)).send({ items, shippingAddress: address });
    const stock = async (product) => (await Product.findById(product._id)).stock;

    it.each([-10, 0, 1.5, "abc"])("400: quantity %s changes nothing", async (quantity) => {
      const product = await makeProduct(await makeSeller());
      const res = await order(await makeShopper(), [{ productId: product._id, quantity }]);

      expect(res.status).toBe(400);
      expect(await stock(product)).toBe(5);
    });

    it("gives stock back when a later line fails", async () => {
      const seller = await makeSeller();
      const first = await makeProduct(seller);
      const second = await makeProduct(seller);
      const res = await order(await makeShopper(), [
        { productId: first._id, quantity: 2 },
        { productId: second._id, quantity: 99 },
      ]);

      expect(res.status).toBe(400);
      expect(await stock(first)).toBe(5);
      expect(await stock(second)).toBe(5);
      expect(await Order.countDocuments()).toBe(0);
    });

    it("never sells more than the stock when orders arrive together", async () => {
      const product = await makeProduct(await makeSeller(), { stock: 1 });
      const shopper = await makeShopper();
      const results = await Promise.all(
        [1, 2, 3].map(() => order(shopper, [{ productId: product._id, quantity: 1 }]))
      );

      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(await stock(product)).toBe(0);
    });
  });

  describe("ratings and reviews", () => {
    it("ignores ratings and ownership sent by a seller", async () => {
      const seller = await makeSeller();
      const product = await makeProduct(seller);

      await request(app).put(`/api/products/${product._id}`).set(bearer(seller))
        .send({ price: 900, ratingAvg: 5, numReviews: 999, $inc: { numReviews: 5 } });
      const created = await request(app).post("/api/products").set(bearer(seller))
        .send({ name: "N", category: ["tops"], price: 1, image: "/uploads/a.png", ratingAvg: 5, numReviews: 50 });

      const saved = await Product.findById(product._id);
      expect(saved).toMatchObject({ price: 900, ratingAvg: 0, numReviews: 0 });
      expect(created.body).toMatchObject({ ratingAvg: 0, numReviews: 0, store: "Old Store" });
    });

    it("403: a seller cannot review their own product", async () => {
      const seller = await makeSeller();
      const product = await makeProduct(seller);
      const res = await request(app).post(`/api/reviews/${product._id}`).set(bearer(seller)).send({ rating: 5 });
      expect(res.status).toBe(403);
    });
  });

  describe("seller profile and password", () => {
    const details = { name: "New Name", storeName: "New Store", phone: "99", address: "Patan" };

    it("saves the profile, renames the store on products, and keeps email and PAN", async () => {
      const seller = await makeSeller({ panVat: "111111111" });
      const product = await makeProduct(seller);

      const res = await request(app).patch("/api/auth/me").set(bearer(seller))
        .send({ ...details, email: "evil@example.com", panVat: "999999999", role: "admin" });
      const me = await request(app).get("/api/auth/me").set(bearer(seller));

      expect(res.status).toBe(200);
      expect(me.body.user).toMatchObject({
        ...details, email: "seller@example.com", panVat: "111111111", role: "seller", sellerStatus: "approved",
      });
      expect(me.body.user.password).toBeUndefined();
      expect((await Product.findById(product._id)).store).toBe("New Store");
    });

    it("400: requires every field, and 403 for shoppers", async () => {
      const bad = await request(app).patch("/api/auth/me").set(bearer(await makeSeller()))
        .send({ ...details, storeName: " " });
      const shopper = await request(app).patch("/api/auth/me").set(bearer(await makeShopper())).send(details);
      expect(bad.status).toBe(400);
      expect(shopper.status).toBe(403);
    });

    it("changes the password only with the correct current one", async () => {
      const seller = await makeSeller();
      const change = (currentPassword, newPassword) =>
        request(app).put("/api/auth/password").set(bearer(seller)).send({ currentPassword, newPassword });
      const login = (password) =>
        request(app).post("/api/auth/login").send({ email: seller.email, password });

      expect((await change("wrong", "brandnewpass")).status).toBe(400);
      expect((await change("oldpassword", "short")).status).toBe(400);
      expect((await change("oldpassword", "brandnewpass")).status).toBe(200);
      expect((await login("oldpassword")).status).toBe(401);
      expect((await login("brandnewpass")).status).toBe(200);
    });
  });
});
