// Multer instance configured for image uploads (jpg/png/gif, max 10MB by default).
// Uses memoryStorage so the storage abstraction can route to local disk or S3.

import multer from 'multer';
import path from 'node:path';
import { config, ALLOWED_MIME_TYPES, ALLOWED_EXTENSIONS } from '../utils/config.js';

const storage = multer.memoryStorage();

function fileFilter(_req, file, cb) {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = (path.extname(file.originalname) || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      Object.assign(new Error('Only JPG, PNG, GIF files are allowed'), { status: 400 })
    );
  }
  cb(null, true);
}

export const uploadSingle = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.upload.maxSizeMb * 1024 * 1024 },
}).single('file');
