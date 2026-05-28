const { z } = require('zod');
const logger = require('../utils/logger');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).optional(),
  PORT: z.string().optional(),
  BASE_URL: z.string().url('BASE_URL must be a valid URL'),

  OPENAI_API_KEY: z.string().min(1, 'OPENAI_API_KEY is required'),

  TWILIO_ACCOUNT_SID: z.string().min(1, 'TWILIO_ACCOUNT_SID is required'),
  TWILIO_AUTH_TOKEN: z.string().min(1, 'TWILIO_AUTH_TOKEN is required'),
  TWILIO_PHONE_NUMBER: z
    .string()
    .regex(/^\+[1-9]\d{1,14}$/, 'TWILIO_PHONE_NUMBER must be E.164 format'),

  VAPI_API_KEY: z.string().min(1, 'VAPI_API_KEY is required'),
  VAPI_ASSISTANT_ID: z.string().min(1, 'VAPI_ASSISTANT_ID is required'),
  VAPI_PHONE_NUMBER_ID: z.string().optional(),

  CALENDLY_API_KEY: z.string().min(1, 'CALENDLY_API_KEY is required'),

  VAPI_SERVER_URL_SECRET: z.string().optional(),
  CALENDLY_TIMEZONE: z.string().optional(),
  SYNC_VAPI_ASSISTANT_ON_START: z.string().optional(),
});

/**
 * Validate required environment variables on startup.
 * In development, logs warnings for missing optional vars but still requires core keys.
 */
function validateEnv() {
  const envForValidation = {
    ...process.env,
    TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER?.replace(/\s/g, ''),
  };

  const result = envSchema.safeParse(envForValidation);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    logger.error('Environment validation failed', {
      issues: result.error.issues,
    });

    const error = new Error(
      `Missing or invalid environment variables:\n${formatted}\n\nCopy .env.example to .env and fill in all values.`
    );
    error.statusCode = 500;
    throw error;
  }

  if (!process.env.VAPI_PHONE_NUMBER_ID) {
    logger.warn(
      'VAPI_PHONE_NUMBER_ID is not set — inbound Vapi call registration via API will be skipped (TwiML stream still works)'
    );
  }

  logger.info('Environment validation passed');
  return result.data;
}

module.exports = validateEnv;
