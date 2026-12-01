import crypto from "crypto";
import Upload from "../models/Upload.js";
import { detectImageType } from "../utils/detectImageType.js";

export const uploadImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No image file provided" });
    }

    const type = detectImageType(req.file.buffer);

    if (!type) {
      return res.status(400).json({
        message: "Only JPG, PNG, GIF, WEBP or AVIF images are allowed",
      });
    }

    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${type.ext}`;

    await Upload.create({
      filename,
      contentType: type.mime,
      data: req.file.buffer,
      uploadedBy: req.user.userId,
    });

    res.status(201).json({ imageUrl: `/uploads/${filename}` });
  } catch (error) {
    res.status(500).json({
      message: "Failed to upload image",
      error: error.message,
    });
  }
};

// Serves images saved by uploadImage
export const getUploadedImage = async (req, res) => {
  try {
    const image = await Upload.findOne({ filename: req.params.filename });

    if (!image) {
      return res.status(404).json({ message: "Image not found" });
    }

    res.set({
      "Content-Type": image.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    res.send(image.data);
  } catch (error) {
    res.status(500).json({ message: "Failed to load image" });
  }
};
