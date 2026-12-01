import multer from "multer";

export const MAX_IMAGE_MB = 4;

// The file is held in memory, checked, then saved to the database.
// (Vercel rejects request bodies larger than about 4.5 MB.)
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 },
});
