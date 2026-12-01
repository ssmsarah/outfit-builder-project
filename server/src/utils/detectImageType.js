// Identifies an image from its first bytes. The file name and the type sent by
// the browser can say anything, so neither is trusted.
const startsWith = (buffer, bytes, offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, i) => buffer[offset + i] === byte);

const ascii = (text) => [...Buffer.from(text, "ascii")];

const IMAGE_TYPES = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  { ext: "png", mime: "image/png", test: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { ext: "gif", mime: "image/gif", test: (b) => startsWith(b, ascii("GIF87a")) || startsWith(b, ascii("GIF89a")) },
  { ext: "webp", mime: "image/webp", test: (b) => startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8) },
  { ext: "avif", mime: "image/avif", test: (b) => startsWith(b, ascii("ftypavif"), 4) },
];

export const detectImageType = (buffer) =>
  IMAGE_TYPES.find((type) => type.test(buffer)) || null;
