const openaiService = require('../services/openaiService');
const logger = require('../utils/logger');
const env = require('../config/env');

/**
 * Verify Vapi server URL secret when configured.
 */
function verifyVapiSecret(req) {
  if (!env.vapiServerUrlSecret) {
    return true;
  }
  const header =
    req.headers['x-vapi-secret'] ||
    req.headers['authorization']?.replace(/^Bearer\s+/i, '');
  return header === env.vapiServerUrlSecret;
}

/**
 * Parse tool calls from various Vapi webhook payload shapes.
 */
function extractToolCalls(body) {
  const message = body.message || body;

  if (message.toolCallList && Array.isArray(message.toolCallList)) {
    return message.toolCallList.map((tc) => ({
      id: tc.id,
      name: tc.name || tc.function?.name,
      arguments:
        typeof tc.arguments === 'object'
          ? tc.arguments
          : typeof tc.function?.arguments === 'string'
            ? JSON.parse(tc.function.arguments || '{}')
            : tc.function?.arguments || {},
    }));
  }

  if (message.toolCalls && Array.isArray(message.toolCalls)) {
    return message.toolCalls.map((tc) => ({
      id: tc.id,
      name: tc.function?.name,
      arguments:
        typeof tc.function?.arguments === 'string'
          ? JSON.parse(tc.function.arguments || '{}')
          : tc.function?.arguments || {},
    }));
  }

  if (body.toolCallList) {
    return extractToolCalls({ message: body });
  }

  return [];
}

/**
 * Main Vapi server URL webhook — tool-calls, transcripts, end-of-call reports.
 */
async function handleVapiWebhook(req, res) {
  if (!verifyVapiSecret(req)) {
    const err = new Error('Invalid Vapi webhook secret');
    err.statusCode = 401;
    throw err;
  }

  const body = req.body || {};
  const message = body.message || body;
  const type = message.type || body.type;

  logger.debug('Vapi webhook received', { type });

  switch (type) {
    case 'tool-calls':
    case 'function-call': {
      const toolCalls = extractToolCalls(body);
      const results = [];

      for (const toolCall of toolCalls) {
        try {
          const result = await openaiService.executeToolCall(
            toolCall.name,
            toolCall.arguments
          );
          results.push({
            toolCallId: toolCall.id,
            result,
          });
        } catch (error) {
          logger.error('Vapi tool execution failed', {
            tool: toolCall.name,
            error: error.message,
          });
          results.push({
            toolCallId: toolCall.id,
            result: JSON.stringify({
              success: false,
              error: error.message,
            }),
          });
        }
      }

      return res.json({ results });
    }

    case 'status-update':
      logger.info('Vapi call status', {
        status: message.status,
        call: message.call?.id,
      });
      return res.json({ received: true });

    case 'end-of-call-report':
      logger.info('Call ended', {
        type: 'end_of_call',
        endedReason: message.endedReason,
        summary: message.summary,
        duration: message.duration,
        callId: message.call?.id,
      });
      return res.json({ received: true });

    case 'transcript':
      if (message.transcript) {
        logger.debug('Call transcript', {
          role: message.role,
          transcript: message.transcript,
        });
      }
      return res.json({ received: true });

    case 'hang':
      logger.warn('Vapi hang notification', { message });
      return res.json({ received: true });

    case 'assistant-request':
      return res.json({
        assistantId: env.vapiAssistantId,
      });

    default:
      return res.json({ received: true });
  }
}

/**
 * Dedicated tool endpoint (when tools use per-function server URLs).
 */
async function handleVapiToolWebhook(req, res) {
  return handleVapiWebhook(req, res);
}

module.exports = {
  handleVapiWebhook,
  handleVapiToolWebhook,
};
