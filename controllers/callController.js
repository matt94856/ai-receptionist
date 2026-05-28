const twilioService = require('../services/twilioService');
const vapiService = require('../services/vapiService');
const logger = require('../utils/logger');

/**
 * Handle inbound Twilio voice webhook — connect to Vapi AI assistant.
 */
async function handleIncomingCall(req, res) {
  const { CallSid, From, To, CallStatus } = req.body;

  logger.incomingCall({
    callSid: CallSid,
    from: From,
    to: To,
    status: CallStatus,
  });

  if (process.env.NODE_ENV === 'production') {
    const valid = twilioService.validateRequest(req);
    if (!valid) {
      const err = new Error('Invalid Twilio signature');
      err.statusCode = 403;
      throw err;
    }
  }

  // Non-blocking: optional Vapi call registration for analytics
  vapiService.registerInboundCall({ from: From, callSid: CallSid }).catch(() => {});

  const twiml = twilioService.generateInboundTwiml();

  res.type('text/xml');
  res.status(200).send(twiml);
}

module.exports = {
  handleIncomingCall,
};
