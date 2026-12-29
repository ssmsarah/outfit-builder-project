import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import app from "../../src/app.js";
import { connectTestDb, disconnectTestDb, clearTestDb } from "../setup/memoryDb.js";
import User from "../../src/models/User.js";
import Product from "../../src/models/Product.js";
import Order from "../../src/models/Order.js";
import { expireUnpaidOrders } from "../../src/services/paymentService.js";

const ESEWA_SECRET = "test-esewa-secret";
const bearer = (user) => ({
  Authorization: `Bearer ${jwt.sign({ userId: user._id.toString(), role: user.role }, process.env.JWT_SECRET)}`,
});

const esewaReply = (fields, secret = ESEWA_SECRET) => {
  const names = "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names";
  const data = { transaction_code: "000ABC", status: "COMPLETE", product_code: "EPAYTEST", signed_field_names: names, ...fields };
  data.signature = crypto
    .createHmac("sha256", secret)
    .update(names.split(",").map((n) => `${n}=${data[n]}`).join(","))
    .digest("base64");
  return Buffer.from(JSON.stringify(data)).toString("base64");
};

// Fake eSewa and Khalti servers: what each one says about a payment
let gateway;
const defaultFetch = async (url, options = {}) => {
  const u = String(url);
  if (u.includes("/epayment/initiate/")) {
    gateway.khaltiInitBody = JSON.parse(options.body);
    return Response.json({ pidx: "pidx-1", payment_url: "https://khalti.test/pay/pidx-1" });
  }
  if (u.includes("/epayment/lookup/")) return Response.json(gateway.khalti);
  if (u.includes("/transaction/status/")) return Response.json(gateway.esewa);
  throw new Error("unexpected request " + u);
};
const fakeFetch = vi.fn(defaultFetch);

describe("online payments (eSewa and Khalti) - integration", () => {
  let shopper, seller, product;

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.ESEWA_SECRET_KEY = ESEWA_SECRET;
    process.env.KHALTI_SECRET_KEY = "test-khalti-key";
    process.env.CLIENT_URL = "https://shop.test";
    vi.stubGlobal("fetch", fakeFetch);
    await connectTestDb();
  }, 60000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.ESEWA_SECRET_KEY;
    delete process.env.KHALTI_SECRET_KEY;
    delete process.env.CLIENT_URL;
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    gateway = { khalti: { status: "Pending" }, esewa: { status: "PENDING" } };
    fakeFetch.mockReset();
    fakeFetch.mockImplementation(defaultFetch);
    seller = await User.create({
      name: "Seller", storeName: "S", email: "seller@example.com", password: "password123",
      role: "seller", sellerStatus: "approved",
    });
    product = await Product.create({
      name: "Shirt", category: ["tops"], price: 1000, stock: 5, image: "/uploads/a.png",
      store: "S", seller: seller._id,
    });
    shopper = await User.create({
      name: "Shopper", email: "shopper@example.com", password: "password123",
      cart: [{ product: product._id, quantity: 2 }],
    });
  });

  const order = (method, user = shopper, quantity = 2) =>
    request(app)
      .post("/api/orders")
      .set(bearer(user))
      .send({
        items: [{ productId: product._id, quantity }],
        shippingAddress: { name: "A", phone: "98", address: "KTM" },
        paymentMethod: method,
      });

  it("lists the methods that are available", async () => {
    const res = await request(app).get("/api/payments/methods");
    expect(res.body).toEqual({ cod: true, esewa: true, khalti: true });
  });

  it("only offers a gateway whose keys are set", async () => {
    delete process.env.KHALTI_SECRET_KEY;
    expect((await request(app).get("/api/payments/methods")).body.khalti).toBe(false);
    expect((await order("khalti")).status).toBe(400);
    process.env.KHALTI_SECRET_KEY = "test-khalti-key";
  });

  it("cash on delivery still works the old way", async () => {
    const res = await order(undefined);
    expect(res.status).toBe(201);
    expect(res.body.paymentMethod).toBe("cod");
    expect(res.body.paymentStatus).toBe("pending");
    expect((await User.findById(shopper._id)).cart).toHaveLength(0);
  });

  it("rejects an unknown payment method", async () => {
    expect((await order("bitcoin")).status).toBe(400);
  });

  describe("Khalti", () => {
    it("pays an order: reserves stock, keeps the cart until paid, then confirms with Khalti", async () => {
      const placed = await order("khalti");
      expect(placed.status).toBe(201);
      expect((await Product.findById(product._id)).stock).toBe(3);
      expect((await User.findById(shopper._id)).cart).toHaveLength(1); // not emptied yet

      const start = await request(app)
        .post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(start.body.paymentUrl).toBe("https://khalti.test/pay/pidx-1");
      expect(gateway.khaltiInitBody.amount).toBe(210000); // Rs. 2,100 (items + shipping) in paisa
      expect(gateway.khaltiInitBody.return_url).toBe(`https://shop.test/payment/khalti/${placed.body._id}`);

      // Shopper comes back, but Khalti says not completed
      const notYet = await request(app).post("/api/payments/verify").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(notYet.body.paid).toBe(false);
      expect((await Order.findById(placed.body._id)).paymentStatus).toBe("pending");

      gateway.khalti = { status: "Completed", total_amount: 210000, transaction_id: "TXN1" };
      const done = await request(app).post("/api/payments/verify").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(done.body.paid).toBe(true);

      const saved = await Order.findById(placed.body._id);
      expect(saved.paymentStatus).toBe("paid");
      expect(saved.payment.transactionId).toBe("TXN1");
      expect((await User.findById(shopper._id)).cart).toHaveLength(0);
    });

    it("does not accept a payment for the wrong amount", async () => {
      const placed = await order("khalti");
      await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      gateway.khalti = { status: "Completed", total_amount: 1000, transaction_id: "TXN1" };

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(res.body.paid).toBe(false);
      expect((await Order.findById(placed.body._id)).paymentStatus).toBe("pending");
    });
  });

  describe("eSewa", () => {
    it("builds a correctly signed payment form", async () => {
      const placed = await order("esewa");
      const res = await request(app).post("/api/payments/esewa/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });

      const { fields, url } = res.body;
      expect(url).toContain("esewa.com.np");
      expect(fields.total_amount).toBe("2100");
      expect(fields.success_url).toBe(`https://shop.test/payment/esewa/${placed.body._id}/success`);
      expect(fields.success_url).not.toContain("?");

      const expected = crypto
        .createHmac("sha256", ESEWA_SECRET)
        .update(`total_amount=2100,transaction_uuid=${fields.transaction_uuid},product_code=EPAYTEST`)
        .digest("base64");
      expect(fields.signature).toBe(expected);
    });

    const startEsewa = async () => {
      const placed = await order("esewa");
      const res = await request(app).post("/api/payments/esewa/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      return { id: placed.body._id, uuid: res.body.fields.transaction_uuid };
    };

    it("marks the order paid when eSewa's reply is genuine and eSewa confirms it", async () => {
      const { id, uuid } = await startEsewa();
      gateway.esewa = { status: "COMPLETE", total_amount: "2100.0", ref_id: "REF9" };

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ total_amount: "2,100.0", transaction_uuid: uuid }) });

      expect(res.body.paid).toBe(true);
      const saved = await Order.findById(id);
      expect(saved.paymentStatus).toBe("paid");
      expect(saved.payment.transactionId).toBe("000ABC");
      expect((await User.findById(shopper._id)).cart).toHaveLength(0);
    });

    it("rejects a reply signed with the wrong key", async () => {
      const { id, uuid } = await startEsewa();
      gateway.esewa = { status: "COMPLETE", total_amount: "2100" };

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ total_amount: "2100", transaction_uuid: uuid }, "attacker-key") });

      expect(res.status).toBe(400);
      expect((await Order.findById(id)).paymentStatus).toBe("pending");
    });

    it("rejects a genuine reply that belongs to a different attempt", async () => {
      const { id } = await startEsewa();
      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ total_amount: "2100", transaction_uuid: "someone-else" }) });
      expect(res.status).toBe(400);
    });

    it("confirms straight from a genuine signed reply, without calling eSewa", async () => {
      const { id, uuid } = await startEsewa();
      fakeFetch.mockClear();

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ total_amount: "2100.0", transaction_uuid: uuid }) });

      expect(res.body.paid).toBe(true);
      expect(fakeFetch).not.toHaveBeenCalled();
    });

    it("a genuine reply for the wrong amount is not accepted", async () => {
      const { id, uuid } = await startEsewa();
      gateway.esewa = { status: "PENDING", total_amount: "2100" };

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ total_amount: "10", transaction_uuid: uuid }) });

      expect(res.body.paid).toBe(false);
      expect((await Order.findById(id)).paymentStatus).toBe("pending");
    });

    it("a signed reply that is not COMPLETE falls back to asking eSewa", async () => {
      const { id, uuid } = await startEsewa();
      gateway.esewa = { status: "PENDING", total_amount: "2100" };

      const res = await request(app).post("/api/payments/verify").set(bearer(shopper))
        .send({ orderId: id, data: esewaReply({ status: "PENDING", total_amount: "2100", transaction_uuid: uuid }) });

      expect(res.body.paid).toBe(false);
      expect((await Order.findById(id)).paymentStatus).toBe("pending");
    });
  });


  describe("local eSewa simulator (development only)", () => {
    const formPost = (fields) =>
      request(app).post("/api/dev/esewa-mock/form").type("form").send(fields);

    afterEach(() => {
      delete process.env.ESEWA_MOCK;
      process.env.NODE_ENV = "test";
    });

    it("does not exist unless switched on", async () => {
      expect((await formPost({})).status).toBe(404);
    });

    it("never works in production, even when switched on", async () => {
      process.env.ESEWA_MOCK = "true";
      process.env.NODE_ENV = "production";
      expect((await formPost({})).status).toBe(404);
    });

    it("rejects a badly signed form", async () => {
      process.env.ESEWA_MOCK = "true";
      const res = await formPost({ total_amount: "2100", signature: "nope", signed_field_names: "total_amount" });
      expect(res.text).toContain("Invalid signature");
    });

    it("lets a shopper pay for an order end to end", async () => {
      process.env.ESEWA_MOCK = "true";
      const placed = await order("esewa");
      const start = await request(app).post("/api/payments/esewa/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(start.body.url).toContain("/api/dev/esewa-mock/form");

      const page = await formPost(start.body.fields);
      const link = page.text.match(/href="([^"]*\?data=[^"]+)"/)[1];
      const data = decodeURIComponent(link.split("?data=")[1]);

      const verified = await request(app).post("/api/payments/verify").set(bearer(shopper)).send({ orderId: placed.body._id, data });
      expect(verified.body.paid).toBe(true);
      expect((await Order.findById(placed.body._id)).paymentStatus).toBe("paid");
    });
  });

  describe("safety", () => {
    it("another shopper cannot pay, verify or cancel someone else's order", async () => {
      const placed = await order("khalti");
      const other = await User.create({ name: "O", email: "o@example.com", password: "password123" });

      for (const path of ["/khalti/initiate", "/verify", "/cancel"]) {
        const res = await request(app).post(`/api/payments${path}`).set(bearer(other)).send({ orderId: placed.body._id });
        expect(res.status).toBe(404);
      }
    });

    it("needs a login", async () => {
      expect((await request(app).post("/api/payments/verify").send({})).status).toBe(401);
    });

    it("cannot start a Khalti payment for an eSewa order", async () => {
      const placed = await order("esewa");
      const res = await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(res.status).toBe(400);
    });

    it("sellers do not see an online order until it is paid", async () => {
      const placed = await order("khalti");
      const seeOrders = () => request(app).get("/api/orders/seller-orders").set(bearer(seller));

      expect((await seeOrders()).body).toHaveLength(0);

      await Order.updateOne({ _id: placed.body._id }, { paymentStatus: "paid" });
      expect((await seeOrders()).body).toHaveLength(1);
    });

    it("cash on delivery orders reach the seller straight away", async () => {
      await order("cod");
      const res = await request(app).get("/api/orders/seller-orders").set(bearer(seller));
      expect(res.body).toHaveLength(1);
    });
  });

  describe("abandoned and cancelled payments", () => {
    it("cancelling gives the stock back and keeps the cart", async () => {
      const placed = await order("khalti");
      await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect((await Product.findById(product._id)).stock).toBe(3);

      const res = await request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(res.body.cancelled).toBe(true);

      const saved = await Order.findById(placed.body._id);
      expect(saved.status).toBe("cancelled");
      expect(saved.paymentStatus).toBe("failed");
      expect((await Product.findById(product._id)).stock).toBe(5);
      expect((await User.findById(shopper._id)).cart).toHaveLength(1);
    });

    it("cancelling twice never gives the stock back twice", async () => {
      const placed = await order("khalti");
      const cancel = () => request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id });
      await cancel();
      await cancel();
      expect((await Product.findById(product._id)).stock).toBe(5);
    });

    it("never cancels an order Khalti says was paid", async () => {
      const placed = await order("khalti");
      await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      gateway.khalti = { status: "Completed", total_amount: 210000, transaction_id: "T" };

      const res = await request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(res.body.paid).toBe(true);
      expect((await Order.findById(placed.body._id)).status).toBe("pending");
    });

    it("does not cancel when the gateway cannot be reached", async () => {
      const placed = await order("khalti");
      await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      fakeFetch.mockImplementationOnce(async () => { throw new Error("network down"); });

      const res = await request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id });
      expect(res.status).toBe(502);
      expect((await Order.findById(placed.body._id)).status).toBe("pending");
    });

    it("lets the shopper cancel on purpose when the gateway never loaded", async () => {
      const placed = await order("esewa");
      await request(app).post("/api/payments/esewa/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      fakeFetch.mockImplementation(async () => { throw new Error("eSewa unreachable"); });

      const res = await request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id, force: true });

      expect(res.body.cancelled).toBe(true);
      expect((await Product.findById(product._id)).stock).toBe(5);
    });

    it("expires old unpaid orders, but records the ones that were paid", async () => {
      const unpaid = await order("khalti");
      const paid = await order("khalti", shopper, 1);
      for (const o of [unpaid, paid]) {
        await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: o.body._id });
      }
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await Order.collection.updateMany({}, { $set: { createdAt: old } });

      await Order.updateOne({ _id: paid.body._id }, { "payment.khaltiPidx": "paid-pidx" });
      fakeFetch.mockImplementation(async (url, options = {}) => {
        const { pidx } = JSON.parse(options.body || "{}");
        return Response.json(
          pidx === "paid-pidx"
            ? { status: "Completed", total_amount: 110000, transaction_id: "T2" }
            : { status: "Expired" }
        );
      });

      await expireUnpaidOrders();

      expect((await Order.findById(unpaid.body._id)).status).toBe("cancelled");
      expect((await Order.findById(paid.body._id)).paymentStatus).toBe("paid");
      expect((await Product.findById(product._id)).stock).toBe(5 - 1); // only the paid unit stays sold
    });

    it("a payment that arrives after the order expired is recorded and flagged", async () => {
      const placed = await order("khalti");
      await request(app).post("/api/payments/khalti/initiate").set(bearer(shopper)).send({ orderId: placed.body._id });
      await request(app).post("/api/payments/cancel").set(bearer(shopper)).send({ orderId: placed.body._id });

      gateway.khalti = { status: "Completed", total_amount: 210000, transaction_id: "LATE" };
      const res = await request(app).post("/api/payments/verify").set(bearer(shopper)).send({ orderId: placed.body._id });

      expect(res.status).toBe(409);
      expect((await Order.findById(placed.body._id)).payment.transactionId).toBe("LATE");
    });
  });
});
