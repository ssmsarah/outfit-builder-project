import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Product from "../models/Product.js";
import { invalidateSearchIndex } from "../services/searchService.js";
import { toUserResponse } from "./authController.js";

// The signed-in user's own details
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ user: toUserResponse(user) });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch your account",
      error: error.message,
    });
  }
};

// Seller profile. Email and PAN/VAT are what the account was verified with,
// so they cannot be changed here.
export const updateProfile = async (req, res) => {
  try {
    const labels = {
      name: "Seller name",
      storeName: "Store name",
      phone: "Phone number",
      address: "Business address",
    };
    const changes = {};

    for (const [field, label] of Object.entries(labels)) {
      const value = req.body[field];

      if (typeof value !== "string" || !value.trim()) {
        return res.status(400).json({ message: `${label} is required` });
      }

      changes[field] = value.trim();
    }

    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const renamed = user.storeName !== changes.storeName;

    user.set(changes);
    await user.save();

    // Products keep a copy of the store name
    if (renamed) {
      await Product.updateMany({ seller: user._id }, { store: user.storeName });
      invalidateSearchIndex();
    }

    res.status(200).json({
      message: "Profile updated successfully",
      user: toUserResponse(user),
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to update your profile",
      error: error.message,
    });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        message: "Current and new password are required",
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        message: "New password must be at least 8 characters",
      });
    }

    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.password) {
      return res.status(400).json({
        message: "This account uses Google and has no password",
      });
    }

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.status(200).json({ message: "Password changed successfully" });
  } catch (error) {
    res.status(500).json({
      message: "Failed to change password",
      error: error.message,
    });
  }
};
