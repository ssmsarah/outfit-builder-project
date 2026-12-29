import express from "express";

import {
  placeOrder,
  getMyOrders,
  getOrder,
  getSellerOrders,
  updateItemStatus,
} from "../controllers/orderController.js";
import { protect, requireRole } from "../middleware/authMiddleware.js";

import { SHIPPING_FEE, FREE_SHIPPING_FROM } from "../config/shipping.js";

const router = express.Router();

// Public: lets the cart and checkout show the same charge the server will apply
router.get("/shipping-rule", (req, res) =>
  res.json({ fee: SHIPPING_FEE, freeFrom: FREE_SHIPPING_FROM })
);

router.use(protect);

router.post("/", placeOrder);
router.get("/my-orders", getMyOrders);
router.get("/seller-orders", requireRole("seller"), getSellerOrders);
router.patch(
  "/:orderId/items/:itemId/status",
  requireRole("seller"),
  updateItemStatus
);
router.get("/:id", getOrder);

export default router;
