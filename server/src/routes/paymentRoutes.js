import express from "express";

import {
  getPaymentMethods,
  initiateEsewa,
  initiateKhaltiPayment,
  verifyPayment,
  cancelPayment,
} from "../controllers/paymentController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/methods", getPaymentMethods);

router.post("/esewa/initiate", protect, initiateEsewa);
router.post("/khalti/initiate", protect, initiateKhaltiPayment);
router.post("/verify", protect, verifyPayment);
router.post("/cancel", protect, cancelPayment);

export default router;
