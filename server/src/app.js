import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";

import { connectDB } from "./config/db.js";
import productRoutes from "./routes/productRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import wishlistRoutes from "./routes/wishlistRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import devRoutes from "./routes/devRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import storeRoutes from "./routes/storeRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import outfitRecommendationRoutes from "./routes/outfitRecommendationRoutes.js";
import interactionRoutes from "./routes/interactionRoutes.js";
import itemSearchRoutes from "./routes/itemSearchRoutes.js";
import { getUploadedImage } from "./controllers/uploadController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

app.use(cors());
app.use(express.json());

// Older images that ship with the code. Used locally; Vercel ignores
// express.static and serves public/** itself.
app.use(
  "/uploads",
  express.static(path.join(__dirname, "..", "public", "uploads"), {
    setHeaders: (res) => res.set("X-Content-Type-Options", "nosniff"),
  })
);

// Vercel may load this file without running index.js, so make sure the
// database is connected before any route that needs it runs.
const requireDatabase = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) await connectDB();
    next();
  } catch {
    res.status(500).json({ message: "Database unavailable" });
  }
};

app.use("/api", requireDatabase);

// Images uploaded by sellers
app.get("/uploads/:filename", requireDatabase, getUploadedImage);

app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/dev", devRoutes); // 404 unless ESEWA_MOCK=true outside production
app.use("/api/reviews", reviewRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/outfits", outfitRecommendationRoutes);
app.use("/api/interactions", interactionRoutes);
app.use("/api/items", itemSearchRoutes);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

export default app;