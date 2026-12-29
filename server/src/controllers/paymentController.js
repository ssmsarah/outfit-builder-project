import crypto from "crypto";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { getClientUrl, getEsewaConfig, getKhaltiConfig, ONLINE_METHODS } from "../config/payments.js";
import { cancelUnpaidOrder } from "../services/orderLifecycle.js";
import {
  buildEsewaForm,
  confirmFromEsewaReply,
  initiateKhalti,
  parseEsewaCallback,
  reconcileOrder,
} from "../services/paymentService.js";

// Which ways of paying the shop currently offers
export const getPaymentMethods = (req, res) => {
  res.json({
    cod: true,
    esewa: getEsewaConfig().enabled,
    khalti: getKhaltiConfig().enabled,
  });
};

// The shopper's own order, still waiting for an online payment
const loadPayableOrder = async (req, res, method) => {
  const { orderId } = req.body;

  if (!mongoose.isValidObjectId(orderId)) {
    res.status(404).json({ message: "Order not found" });
    return null;
  }

  const order = await Order.findOne({ _id: orderId, customer: req.user.userId });

  if (!order) {
    res.status(404).json({ message: "Order not found" });
    return null;
  }

  if (order.paymentMethod !== method) {
    res.status(400).json({ message: "This order was not placed with this payment method" });
    return null;
  }

  if (order.paymentStatus === "paid") {
    res.status(400).json({ message: "This order is already paid" });
    return null;
  }

  if (order.status !== "pending" || order.paymentStatus !== "pending") {
    res.status(400).json({ message: "This order can no longer be paid. Please place it again." });
    return null;
  }

  return order;
};

// POST /payments/esewa/initiate  { orderId } -> { url, fields } to post to eSewa
export const initiateEsewa = async (req, res) => {
  try {
    if (!getEsewaConfig().enabled) {
      return res.status(503).json({ message: "eSewa payment is not available right now" });
    }

    const order = await loadPayableOrder(req, res, "esewa");
    if (!order) return;

    // A fresh id for every attempt, so a retry is never rejected as a duplicate
    const uuid = `${order._id}-${crypto.randomBytes(3).toString("hex")}`;

    order.payment = { ...(order.payment?.toObject?.() || {}), esewaUuid: uuid };
    await order.save();

    const base = `${getClientUrl()}/payment/esewa/${order._id}`;

    res.json(
      buildEsewaForm({
        order,
        uuid,
        successUrl: `${base}/success`,
        failureUrl: `${base}/failure`,
      })
    );
  } catch (error) {
    res.status(500).json({ message: "Could not start the eSewa payment", error: error.message });
  }
};

// POST /payments/khalti/initiate  { orderId } -> { paymentUrl }
export const initiateKhaltiPayment = async (req, res) => {
  try {
    if (!getKhaltiConfig().enabled) {
      return res.status(503).json({ message: "Khalti payment is not available right now" });
    }

    const order = await loadPayableOrder(req, res, "khalti");
    if (!order) return;

    const user = await User.findById(req.user.userId).select("name email");
    const client = getClientUrl();

    const data = await initiateKhalti({
      order,
      user,
      returnUrl: `${client}/payment/khalti/${order._id}`,
      websiteUrl: client,
    });

    order.payment = { ...(order.payment?.toObject?.() || {}), khaltiPidx: data.pidx };
    await order.save();

    res.json({ paymentUrl: data.payment_url });
  } catch (error) {
    res.status(502).json({ message: "Could not start the Khalti payment", error: error.message });
  }
};

/*
 * POST /payments/verify  { orderId, data? }
 * Called by the page the gateway sends the shopper back to. Nothing in the
 * browser is trusted: the order is paid only if the gateway itself confirms it.
 *  - eSewa: `data` is the signed reply from the redirect URL.
 */
export const verifyPayment = async (req, res) => {
  try {
    const { orderId, data } = req.body;

    if (!mongoose.isValidObjectId(orderId)) {
      return res.status(404).json({ message: "Order not found" });
    }

    const order = await Order.findOne({ _id: orderId, customer: req.user.userId });

    if (!order || !ONLINE_METHODS.includes(order.paymentMethod)) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.paymentStatus === "paid") {
      return res.json({ paid: true, order });
    }

    if (order.paymentMethod === "esewa") {
      const reply = data ? parseEsewaCallback(data) : null;

      // A forged or altered reply is rejected
      if (data && (!reply || reply.transaction_uuid !== order.payment?.esewaUuid)) {
        return res.status(400).json({ message: "Payment details could not be verified" });
      }

      // A genuine signed reply confirms the payment straight away
      const confirmed = reply && (await confirmFromEsewaReply(order, reply));

      if (confirmed?.late) {
        return res.status(409).json({
          paid: true,
          message:
            "Your payment arrived after the order expired. Please contact us with your order number so we can fix it.",
        });
      }

      if (confirmed?.paid) {
        return res.json({ paid: true, order: await Order.findById(order._id) });
      }
    }

    const result = await reconcileOrder(order);

    if (!result.paid) {
      return res.json({ paid: false, state: result.state || "unpaid" });
    }

    const fresh = await Order.findById(order._id);

    if (result.late) {
      return res.status(409).json({
        paid: true,
        message:
          "Your payment arrived after the order expired. Please contact us with your order number so we can fix it.",
      });
    }

    res.json({ paid: true, order: fresh });
  } catch (error) {
    res.status(502).json({ message: "Could not confirm the payment yet", error: error.message });
  }
};

/*
 * POST /payments/cancel  { orderId }
 * The shopper backed out of (or failed) the gateway. If the gateway says it
 * was not paid, the order is cancelled and its stock goes back on sale.
 */
export const cancelPayment = async (req, res) => {
  try {
    const { orderId, force } = req.body;

    if (!mongoose.isValidObjectId(orderId)) {
      return res.status(404).json({ message: "Order not found" });
    }

    const order = await Order.findOne({ _id: orderId, customer: req.user.userId });

    if (!order || !ONLINE_METHODS.includes(order.paymentMethod)) {
      return res.status(404).json({ message: "Order not found" });
    }

    // If it was in fact paid, keep it. If the gateway cannot be asked, do not
    // guess: cancelling a paid order would lose the shopper's money.
    let paid;
    try {
      ({ paid } = await reconcileOrder(order));
    } catch {
      // The shopper may explicitly say they never reached the payment page
      // (e.g. the gateway would not load). Any payment that does turn up
      // later is still recorded and flagged for follow-up.
      if (force !== true) {
        return res.status(502).json({ message: "Could not confirm the payment status. Please try again." });
      }
      paid = false;
    }

    if (paid) return res.json({ paid: true });

    await cancelUnpaidOrder(order._id);
    res.json({ paid: false, cancelled: true });
  } catch (error) {
    res.status(500).json({ message: "Could not cancel the payment", error: error.message });
  }
};
