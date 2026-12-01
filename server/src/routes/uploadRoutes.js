import express from "express";

import { uploadImage } from "../controllers/uploadController.js";
import { upload, MAX_IMAGE_MB } from "../middleware/uploadMiddleware.js";
import { protect, requireRole } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, requireRole("seller"), (req, res, next) => {
  upload.single("image")(req, res, (err) => {
    if (err) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? `Image must be ${MAX_IMAGE_MB} MB or smaller`
          : err.message;
      return res.status(400).json({ message });
    }
    next();
  });
}, uploadImage);

export default router;
