import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../../src/app.js";
import { connectTestDb, disconnectTestDb, clearTestDb } from "../setup/memoryDb.js";
import User from "../../src/models/User.js";
import Product from "../../src/models/Product.js";
import { shippingFor, SHIPPING_FEE, FREE_SHIPPING_FROM } from "../../src/config/shipping.js";

const bearer = (user) => ({
  Authorization: `Bearer ${jwt.sign({ userId: user._id.toString(), role: user.role }, process.env.JWT_SECRET)}`,
});

describe("shipping charge", () => {
  let shopper, seller;

  const product = (price, extra = {}) =>
    Product.create({
      name: "Item", category: ["tops"], price, stock: 10, image: "/uploads/a.png",
      store: "S", seller: seller._id, ...extra,
    });

  const order = (items, body = {}) =>
    request(app).post("/api/orders").set(bearer(shopper)).send({
      items: items.map(([p, quantity]) => ({ productId: p._id, quantity })),
      shippingAddress: { name: "A", phone: "98", address: "KTM" },
      ...body,
    });

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    await connectTestDb();
  }, 60000);
  afterAll(disconnectTestDb);

  beforeEach(async () => {
    await clearTestDb();
    seller = await User.create({
      name: "Seller", storeName: "S", email: "seller@example.com", password: "password123",
      role: "seller", sellerStatus: "approved",
    });
    shopper = await User.create({ name: "Shopper", email: "shopper@example.com", password: "password123" });
  });

  it("is a flat Rs. 100, free from Rs. 3000", () => {
    expect(SHIPPING_FEE).toBe(100);
    expect(FREE_SHIPPING_FROM).toBe(3000);
    expect(shippingFor(500)).toBe(100);
    expect(shippingFor(2999)).toBe(100);
    expect(shippingFor(3000)).toBe(0);
    expect(shippingFor(8000)).toBe(0);
  });

  it("adds Rs. 100 to a small order", async () => {
    const res = await order([[await product(1000), 2]]);

    expect(res.status).toBe(201);
    expect(res.body.shippingCharge).toBe(100);
    expect(res.body.totalAmount).toBe(2100);
  });

  it("is free once the items reach Rs. 3000", async () => {
    const res = await order([[await product(1500), 2]]);

    expect(res.body.shippingCharge).toBe(0);
    expect(res.body.totalAmount).toBe(3000);
  });

  it("charges one fee for an order with items from several products", async () => {
    const res = await order([[await product(400), 1], [await product(600), 1]]);

    expect(res.body.shippingCharge).toBe(100);
    expect(res.body.totalAmount).toBe(1100);
  });

  it("counts the discounted price, not the original, towards free shipping", async () => {
    // Rs. 4000 with 25% off is Rs. 3000 -> free; with 30% off it is Rs. 2800 -> charged
    const exact = await order([[await product(4000, { discountType: "percentage", discountValue: 25 }), 1]]);
    const below = await order([[await product(4000, { discountType: "percentage", discountValue: 30 }), 1]]);

    expect(exact.body.totalAmount).toBe(3000);
    expect(exact.body.shippingCharge).toBe(0);
    expect(below.body.totalAmount).toBe(2900);
    expect(below.body.shippingCharge).toBe(100);
  });

  it("ignores a shipping charge sent by the browser", async () => {
    const res = await order([[await product(1000), 1]], { shippingCharge: 0, totalAmount: 1 });

    expect(res.body.shippingCharge).toBe(100);
    expect(res.body.totalAmount).toBe(1100);
  });

  it("tells the cart and checkout the rule", async () => {
    const res = await request(app).get("/api/orders/shipping-rule");
    expect(res.body).toEqual({ fee: 100, freeFrom: 3000 });
  });
});
