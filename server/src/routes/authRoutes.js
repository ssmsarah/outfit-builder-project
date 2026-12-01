import express from "express";

import {
  signup,
  login,
  googleLogin,
} from "../controllers/authController.js";
import {
  getMe,
  updateProfile,
  changePassword,
} from "../controllers/accountController.js";
import { protect, requireRole } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/signup", signup);

router.post("/login", login);

router.post("/google", googleLogin);

router.get("/me", protect, getMe);

router.patch("/me", protect, requireRole("seller"), updateProfile);

router.put("/password", protect, changePassword);

export default router;