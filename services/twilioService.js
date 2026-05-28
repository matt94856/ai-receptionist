const twilio = require('twilio');
const env = require('../config/env');
const vapiService = require('./vapiService');
const logger = require('../utils/logger');

let twilioClient = null;

function getClient() {
  if (!twilioClient) {
    twilioClient = twilio(env.twilioAccountSid, env.twilioAuthToken);
  }
  return twilioClient;
}

/**
 * Validate Twilio webhook signature (recommended in production).
 */
function validateRequest(req) {
  if (env.nodeEnv === 'development' && process.env.SKIP_TWILIO_SIGNATURE === 'true') {
    return true;
  }

  const signature = req.headers['x-twilio-signature'];
  if (!signature) {
    return false;
  }

  const url = `${env.baseUrl}${req.originalUrl}`;
  return twilio.validateRequest(
    env.twilioAuthToken,
    signature,
    url,
    req.body
  );
}

/**
 * Generate TwiML for inbound calls — connects caller to Vapi AI assistant.
 */
function generateInboundTwiml() {
  return vapiService.buildInboundTwiml();
}

/**
 * Optional: announce and dial — fallback if stream URL is unavailable.
 */
function generateFallbackTwiml(message) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  response.say(
    { voice: 'Polly.Joanna' },
    message ||
      'Thank you for calling Matt Fuller recruiting. Please hold while we connect you.'
  );
  response.pause({ length: 1 });
  return response.toString();
}

/**
 * Send SMS confirmation after booking (optional utility).
 */
async function sendBookingSms({ to, body }) {
  const client = getClient();
  const message = await client.messages.create({
    body,
    from: env.twilioPhoneNumber,
    to,
  });

  logger.info('Booking SMS sent', { sid: message.sid, to });
  return message;
}

module.exports = {
  getClient,
  validateRequest,
  generateInboundTwiml,
  generateFallbackTwiml,
  sendBookingSms,
};
