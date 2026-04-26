// Storage abstraction – persists uploaded files either on local disk or to S3,
// driven by UPLOAD_DRIVER. Returns { filePath, fileUrl } for the DB row.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { config } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

const localDir = path.isAbsolute(config.upload.dir)
  ? config.upload.dir
  : path.join(ROOT, config.upload.dir);

if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });

let s3 = null;
function getS3() {
  if (s3) return s3;
  if (config.upload.driver !== 's3') return null;
  if (!config.s3.bucket || !config.s3.accessKeyId || !config.s3.secretAccessKey) {
    throw new Error('S3 driver selected but AWS credentials / bucket are missing.');
  }
  s3 = new S3Client({
    region: config.s3.region,
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });
  return s3;
}

function keyFor(originalName) {
  const ext = (path.extname(originalName) || '').toLowerCase();
  return `${Date.now()}-${uuidv4()}${ext}`;
}

export async function saveUpload({ buffer, originalName, mimeType }) {
  const key = keyFor(originalName);

  if (config.upload.driver === 's3') {
    const client = getS3();
    await client.send(
      new PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
      })
    );
    const base = config.s3.publicUrlBase
      || `https://${config.s3.bucket}.s3.${config.s3.region}.amazonaws.com`;
    return {
      filePath: `s3://${config.s3.bucket}/${key}`,
      fileUrl: `${base.replace(/\/$/, '')}/${key}`,
    };
  }

  // local
  const absPath = path.join(localDir, key);
  fs.writeFileSync(absPath, buffer);
  const fileUrl = `${config.upload.publicBaseUrl.replace(/\/$/, '')}/uploads/${key}`;
  return {
    filePath: path.relative(ROOT, absPath),
    fileUrl,
  };
}

export const localUploadDir = localDir;
