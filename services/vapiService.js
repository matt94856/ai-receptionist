const axios = require('axios');
const env = require('../config/env');
const { getSystemPrompt, FIRST_MESSAGE, ASSISTANT_NAME } = require('../utils/prompts');
const openaiService = require('./openaiService');
const logger = require('../utils/logger');

const VAPI_BASE = 'https://api.vapi.ai';

function getVapiClient() {
  return axios.create({
    baseURL: VAPI_BASE,
    headers: {
      Authorization: `Bearer ${env.vapiApiKey}`,
      'Content-Type': 'application/json',
    },
    timeout: 30000,
  });
}

function getToolServerConfig() {
  const serverUrl = `${env.baseUrl}/webhook/vapi/tools`;
  return env.vapiServerUrlSecret
    ? { url: serverUrl, secret: env.vapiServerUrlSecret }
    : { url: serverUrl };
}

/**
 * Build Vapi custom tool payloads for the /tool API.
 */
function buildVapiToolPayloads() {
  const serverConfig = getToolServerConfig();
  const toolDefs = openaiService.getToolDefinitions();

  return toolDefs.map((tool) => ({
    type: 'function',
    function: tool.function,
    async: false,
    server: serverConfig,
  }));
}

/**
 * List tools from Vapi (paginated).
 */
async function listTools(client) {
  const { data } = await client.get('/tool');
  if (Array.isArray(data)) {
    return data;
  }
  return data.results || data.data || data.tools || [];
}

/**
 * Create or update Calendly tools on Vapi; return their IDs for model.toolIds.
 */
async function ensureSchedulingTools(client) {
  const payloads = buildVapiToolPayloads();
  const existing = await listTools(client);
  const toolIds = [];

  for (const payload of payloads) {
    const name = payload.function.name;
    const match = existing.find(
      (t) => t.function?.name === name || t.name === name
    );

    if (match?.id) {
      const { type, async, ...updatePayload } = payload;
      const { data } = await client.patch(`/tool/${match.id}`, updatePayload);
      toolIds.push(data.id || match.id);
      logger.info('Vapi tool updated', { name, toolId: data.id || match.id });
    } else {
      const { data } = await client.post('/tool', payload);
      toolIds.push(data.id);
      logger.info('Vapi tool created', { name, toolId: data.id });
    }
  }

  return toolIds;
}

/**
 * Assistant payload for create/update — OpenAI LLM, professional voice, interruptions.
 */
function buildAssistantPayload(toolIds = []) {
  const serverUrl = `${env.baseUrl}/webhook/vapi`;
  const serverConfig = env.vapiServerUrlSecret
    ? { url: serverUrl, secret: env.vapiServerUrlSecret }
    : { url: serverUrl };

  return {
    name: ASSISTANT_NAME,
    firstMessage: FIRST_MESSAGE,
    model: {
      provider: 'openai',
      model: 'gpt-4o',
      temperature: 0.5,
      toolIds,
      messages: [
        {
          role: 'system',
          content: getSystemPrompt(),
        },
      ],
    },
    voice: {
      provider: '11labs',
      voiceId: 'pNInz6obpgDQGcFmaJgB',
      stability: 0.5,
      similarityBoost: 0.75,
    },
    transcriber: {
      provider: 'deepgram',
      model: 'nova-2',
      language: 'en',
    },
    startSpeakingPlan: {
      waitSeconds: 0.4,
    },
    stopSpeakingPlan: {
      numWords: 2,
      voiceSeconds: 0.3,
    },
    backgroundSound: 'off',
    server: serverConfig,
    serverMessages: [
      'tool-calls',
      'status-update',
      'end-of-call-report',
      'transcript',
      'hang',
    ],
    endCallMessage:
      'Thank you for calling Matt Fuller\'s recruiting line. Have a great day.',
    recordingEnabled: false,
  };
}

/**
 * PATCH the configured Vapi assistant with latest prompt and tools.
 */
async function syncAssistant() {
  if (!env.vapiApiKey || !env.vapiAssistantId) {
    throw new Error('VAPI_API_KEY and VAPI_ASSISTANT_ID are required to sync assistant');
  }

  const client = getVapiClient();
  const toolIds = await ensureSchedulingTools(client);
  const payload = buildAssistantPayload(toolIds);

  const { data } = await client.patch(
    `/assistant/${env.vapiAssistantId}`,
    payload
  );

  logger.info('Vapi assistant synced', {
    assistantId: env.vapiAssistantId,
    serverUrl: payload.server?.url,
    toolIds,
  });

  return data;
}

/**
 * TwiML to bridge an inbound Twilio call to Vapi's media stream with the configured assistant.
 */
function buildInboundTwiml() {
  const assistantId = env.vapiAssistantId;

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="wss://api.vapi.ai/twilio/inbound_call">
      <Parameter name="assistantId" value="${assistantId}" />
    </Stream>
  </Connect>
</Response>`;
}

/**
 * Alternative: register inbound call via Vapi API (when using Vapi phone number import).
 */
async function registerInboundCall({ from, callSid }) {
  if (!env.vapiPhoneNumberId) {
    return null;
  }

  const client = getVapiClient();

  try {
    const { data } = await client.post('/call/phone', {
      phoneNumberId: env.vapiPhoneNumberId,
      assistantId: env.vapiAssistantId,
      customer: {
        number: from,
      },
      metadata: {
        twilioCallSid: callSid,
      },
    });

    logger.info('Vapi phone call registered', {
      callId: data.id,
      callSid,
      from,
    });

    return data;
  } catch (error) {
    logger.warn('Vapi call registration skipped or failed', {
      error: error.response?.data || error.message,
      callSid,
    });
    return null;
  }
}

/**
 * Fetch assistant details from Vapi.
 */
async function getAssistant() {
  const client = getVapiClient();
  const { data } = await client.get(`/assistant/${env.vapiAssistantId}`);
  return data;
}

module.exports = {
  buildAssistantPayload,
  buildVapiToolPayloads,
  ensureSchedulingTools,
  buildInboundTwiml,
  syncAssistant,
  registerInboundCall,
  getAssistant,
};
