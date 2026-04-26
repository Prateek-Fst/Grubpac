import 'dotenv/config';

const num = (v, d) => (v == null || v === '' ? d : Number(v));

export const config = {
  port: num(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV || 'development',

  supabase: {
    url: process.env.SUPABASE_URL,
    anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  upload: {
    driver: (process.env.UPLOAD_DRIVER || 'local').toLowerCase(),
    dir: process.env.UPLOAD_DIR || 'uploads',
    maxSizeMb: num(process.env.MAX_FILE_SIZE_MB, 10),
    publicBaseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${num(process.env.PORT, 4000)}`,
  },

  s3: {
    region: process.env.AWS_REGION || 'ap-south-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    bucket: process.env.S3_BUCKET || '',
    publicUrlBase: process.env.S3_PUBLIC_URL_BASE || '',
  },

  redis: {
    url: process.env.REDIS_URL || '',
    liveCacheTtl: num(process.env.LIVE_CACHE_TTL_SECONDS, 10),
  },

  rateLimit: {
    windowMs: num(process.env.PUBLIC_RATE_LIMIT_WINDOW_MS, 60_000),
    max: num(process.env.PUBLIC_RATE_LIMIT_MAX, 120),
  },
};

export const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif']);
export const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif']);
