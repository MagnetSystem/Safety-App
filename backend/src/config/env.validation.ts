import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),
  CORS_ORIGINS: Joi.string().default(''),

  DATABASE_URL: Joi.string().uri().required(),
  DATABASE_POOL_SIZE: Joi.number().integer().min(1).max(90).optional(),
  DIRECT_URL: Joi.string().uri().optional(),
  REDIS_URL: Joi.string().uri().allow('').optional(),

  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  // Google OAuth client IDs whose sign-ins we accept, comma-separated. Empty turns Google sign-in off.
  GOOGLE_CLIENT_IDS: Joi.string().allow('').optional(),

  // S3-compatible evidence storage (Cloudflare R2 in production).
  S3_ENDPOINT: Joi.string().uri().allow('').optional(),
  S3_REGION: Joi.string().default('auto'),
  S3_ACCESS_KEY_ID: Joi.string().allow('').optional(),
  S3_SECRET_ACCESS_KEY: Joi.string().allow('').optional(),
  S3_EVIDENCE_BUCKET: Joi.string().default('evidence'),

  SEED_SUPER_ADMIN_EMAIL: Joi.string().email().optional(),
  SEED_SUPER_ADMIN_PASSWORD: Joi.string().min(8).optional(),

  // Email (password reset, contact support). Set the Resend key, or SMTP_* for another
  // provider. With neither nothing is sent; outside production the email is logged.
  RESEND_API_KEY: Joi.string().allow('').optional(),
  SMTP_URL: Joi.string().allow('').optional(),
  SMTP_HOST: Joi.string().allow('').optional(),
  SMTP_PORT: Joi.number().optional(),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),
  MAIL_FROM: Joi.string().default('Sayaa <no-reply@sayaa.in>'),
  // Where "Contact support" messages go.
  SUPPORT_EMAIL: Joi.string().email().default('support@magnetsys.com'),

  // Where password-reset links point.
  ADMIN_PORTAL_URL: Joi.string()
    .uri()
    .empty('')
    .default('https://admin.sayaa.in'),
});
