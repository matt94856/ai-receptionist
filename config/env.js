require('dotenv').config();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),

  openaiApiKey: process.env.OPENAI_API_KEY,

  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER?.replace(/\s/g, ''),

  vapiApiKey: process.env.VAPI_API_KEY,
  vapiAssistantId: process.env.VAPI_ASSISTANT_ID,
  vapiPhoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
  vapiServerUrlSecret: process.env.VAPI_SERVER_URL_SECRET,

  calendlyApiKey: process.env.CALENDLY_API_KEY,
  calendlyTimezone: process.env.CALENDLY_TIMEZONE || 'America/New_York',

  syncVapiAssistantOnStart:
    process.env.SYNC_VAPI_ASSISTANT_ON_START === 'true',
};

module.exports = env;
