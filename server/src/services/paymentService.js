import crypto from "crypto";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { getEsewaConfig, getKhaltiConfig, ONLINE_METHODS } from "../config/payments.js";
import { cancelUnpaidOrder } from "./orderLifecycle.js";

// An online order that is not paid within this time is cancelled
export const PAYMENT_WINDOW_MS = 60 * 60 * 1000;

const TIMEOUT_MS = 6000;

/* ---------------------------------------------------------
   eSewa (ePay v2)
   --------------------------------------------------------- */

const esewaSign = (secret, fields, names) =>
  crypto
    .createHmac("sha256", secret)
    .update(names.map((name) => `${name}=${fields[name]}`).join(","))
    .digest("base64");

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const toNumber = (value) => Number(String(value).replace(/,/g, ""));

// The fields the shopper's browser posts to eSewa to start a payment
export const buildEsewaForm = ({ order, uuid, successUrl, failureUrl }) => {
  const { secret, productCode, formUrl } = getEsewaConfig();
  const total = String(order.totalAmount);

  const fields = {
    amount: total,
    tax_amount: "0",
    total_amount: total,
    transaction_uuid: uuid,
    product_code: productCode,
    product_service_charge: "0",
    product_delivery_charge: "0",
    success_url: successUrl,
    failure_url: failureUrl,
    signed_field_names: "total_amount,transaction_uuid,product_code",
  };

  fields.signature = esewaSign(secret, fields, fields.signed_field_names.split(","));

  return { url: formUrl, fields };
};

// Checks what eSewa sent back to the browser (base64 JSON with a signature)
export const parseEsewaCallback = (encoded) => {
  const { secret } = getEsewaConfig();

  let data;
  try {
    data = JSON.parse(Buffer.from(String(encoded), "base64").toString("utf8"));
  } catch {
    return null;
  }

  if (!data || typeof data.signed_field_names !== "string" || !data.signature) return null;

  const names = data.signed_field_names.split(",");
  const expected = esewaSign(secret, data, names);

  return safeEqual(expected, data.signature) ? data : null;
};

/*
 * A reply signed with our secret key can only have come from eSewa, so a
 * signed COMPLETE reply for the right order and amount is enough to confirm
 * the payment without another round trip to eSewa.
 */
export const confirmFromEsewaReply = async (order, reply) => {
  const { productCode } = getEsewaConfig();

  const genuine =
    reply?.status === "COMPLETE" &&
    reply.transaction_uuid === order.payment?.esewaUuid &&
    reply.product_code === productCode &&
    toNumber(reply.total_amount) === order.totalAmount;

  if (!genuine) return null;

  const { late } = await markOrderPaid(order._id, reply.transaction_code || reply.transaction_uuid);
  return { paid: true, late };
};

const esewaStatus = async (order) => {
  const { statusUrl, productCode } = getEsewaConfig();
  const query = new URLSearchParams({
    product_code: productCode,
    total_amount: String(order.totalAmount),
    transaction_uuid: order.payment.esewaUuid,
  });

  const response = await fetch(`${statusUrl}?${query}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return null;

  const body = await response.json();
  const paid = body.status === "COMPLETE" && toNumber(body.total_amount) === order.totalAmount;

  return { paid, transactionId: body.ref_id || order.payment.esewaUuid };
};

/* ---------------------------------------------------------
   Khalti (ePayment v2) - amounts are in paisa
   --------------------------------------------------------- */

const khaltiCall = async (path, body) => {
  const { secret, baseUrl } = getKhaltiConfig();

  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { Authorization: `Key ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const reason = data.detail || data.error_key || data.amount?.[0] || "request failed";
    throw new Error(`Khalti: ${reason}`);
  }

  return data;
};

export const initiateKhalti = ({ order, user, returnUrl, websiteUrl }) =>
  khaltiCall("/epayment/initiate/", {
    return_url: returnUrl,
    website_url: websiteUrl,
    amount: Math.round(order.totalAmount * 100),
    purchase_order_id: String(order._id),
    purchase_order_name: `Shoppea order #${String(order._id).slice(-8).toUpperCase()}`,
    customer_info: {
      name: order.shippingAddress.name || user?.name || "Customer",
      email: user?.email || undefined,
      phone: order.shippingAddress.phone,
    },
  });

const khaltiStatus = async (order) => {
  const data = await khaltiCall("/epayment/lookup/", { pidx: order.payment.khaltiPidx });

  const paid =
    data.status === "Completed" && Number(data.total_amount) === Math.round(order.totalAmount * 100);

  return { paid, transactionId: data.transaction_id || order.payment.khaltiPidx, state: data.status };
};

/* ---------------------------------------------------------
   Shared
   --------------------------------------------------------- */

/*
 * Marks an unpaid order as paid, exactly once. If the order had already been
 * cancelled for not paying in time but the money did arrive, it is recorded
 * as paid and `late` is returned so the shopper is told to contact us.
 */
export const markOrderPaid = async (orderId, transactionId) => {
  const paidFields = {
    paymentStatus: "paid",
    "payment.transactionId": transactionId,
    "payment.paidAt": new Date(),
  };

  const order = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: "pending", status: "pending" },
    { $set: paidFields },
    { new: true }
  );

  if (order) {
    // The cart is only emptied once the order is really paid
    await User.findByIdAndUpdate(order.customer, {
      $pull: { cart: { product: { $in: order.items.map((item) => item.product) } } },
    });
    return { order, late: false };
  }

  const late = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: "failed", status: "cancelled" },
    { $set: paidFields },
    { new: true }
  );

  return { order: late, late: !!late };
};

// Asks the gateway whether this order was paid, and records it if so
export const reconcileOrder = async (order) => {
  if (order.paymentStatus === "paid") return { paid: true };
  if (!ONLINE_METHODS.includes(order.paymentMethod)) return { paid: false };

  let result = null;

  if (order.paymentMethod === "esewa" && order.payment?.esewaUuid && getEsewaConfig().enabled) {
    result = await esewaStatus(order);
  } else if (order.paymentMethod === "khalti" && order.payment?.khaltiPidx && getKhaltiConfig().enabled) {
    result = await khaltiStatus(order);
  }

  if (!result?.paid) return { paid: false, state: result?.state };

  const { late } = await markOrderPaid(order._id, result.transactionId);
  return { paid: true, late };
};

/*
 * Serverless hosting has no timers, so unpaid online orders are cleaned up
 * whenever someone places or lists orders. Each is checked with the gateway
 * first, in case the shopper paid but never came back to the site.
 */
export const expireUnpaidOrders = async () => {
  try {
    const stale = await Order.find({
      paymentMethod: { $in: ONLINE_METHODS },
      paymentStatus: "pending",
      status: "pending",
      createdAt: { $lt: new Date(Date.now() - PAYMENT_WINDOW_MS) },
    }).limit(10);

    // Checked side by side, and never allowed to hold up the shopper for long;
    // anything not finished now is picked up by the next request.
    const work = Promise.allSettled(
      stale.map(async (order) => {
        const { paid } = await reconcileOrder(order);
        if (!paid) await cancelUnpaidOrder(order._id);
      })
    );

    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 3000))]);
  } catch (error) {
    console.error("Expiring unpaid orders failed:", error.message);
  }
};
