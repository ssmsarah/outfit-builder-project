import express from "express";
import crypto from "crypto";

import { getEsewaConfig, isEsewaMock } from "../config/payments.js";

/*
 * A pretend eSewa payment page, for development when eSewa's real test server
 * cannot be reached. Only works with ESEWA_MOCK=true outside production.
 * It checks the signed form like eSewa would, then sends the shopper back with
 * a reply signed with the same secret.
 */
const router = express.Router();

router.use((req, res, next) => (isEsewaMock() ? next() : res.status(404).json({ message: "Not found" })));

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const sign = (secret, fields, names) =>
  crypto.createHmac("sha256", secret).update(names.map((n) => `${n}=${fields[n]}`).join(",")).digest("base64");

router.post("/esewa-mock/form", express.urlencoded({ extended: false }), (req, res) => {
  const { secret } = getEsewaConfig();
  const form = req.body || {};
  const names = String(form.signed_field_names || "").split(",");
  const expected = sign(secret, form, names);

  const page = (body) =>
    res.type("html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>eSewa (test simulator)</title>
<body style="font-family:system-ui;max-width:420px;margin:60px auto;padding:0 16px;text-align:center">${body}</body>`);

  if (form.signature !== expected) {
    return page(`<h2 style="color:#b00020">Invalid signature</h2><p>The payment form was not signed correctly.</p>`);
  }

  const reply = {
    transaction_code: `MOCK${Date.now().toString(36).toUpperCase()}`,
    status: "COMPLETE",
    total_amount: form.total_amount,
    transaction_uuid: form.transaction_uuid,
    product_code: form.product_code,
    signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
  };
  reply.signature = sign(secret, reply, reply.signed_field_names.split(","));
  const data = Buffer.from(JSON.stringify(reply)).toString("base64");

  page(`
    <p style="color:#888;font-size:12px;margin:0">TEST SIMULATOR &ndash; no real money moves</p>
    <h2 style="color:#60bb46">eSewa</h2>
    <p>Pay <strong>Rs. ${escapeHtml(form.total_amount)}</strong> to Shoppea?</p>
    <p>
      <a href="${escapeHtml(form.success_url)}?data=${encodeURIComponent(data)}"
         style="display:inline-block;padding:12px 28px;border-radius:8px;background:#60bb46;color:#fff;text-decoration:none;font-weight:600">Pay now</a>
      <a href="${escapeHtml(form.failure_url)}"
         style="display:inline-block;padding:12px 28px;border-radius:8px;border:1px solid #ccc;color:#444;text-decoration:none;margin-left:8px">Cancel</a>
    </p>`);
});

// A real status check never finds a payment here: the signed reply is what confirms it
router.get("/esewa-mock/status", (req, res) => res.json({ status: "PENDING" }));

export default router;
