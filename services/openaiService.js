const axios = require('axios');
const env = require('../config/env');
const calendlyService = require('./calendlyService');
const { getSystemPrompt } = require('../utils/prompts');
const logger = require('../utils/logger');

const OPENAI_BASE = 'https://api.openai.com/v1';

/**
 * Tool definitions for OpenAI function calling (also mirrored on Vapi assistant tools).
 */
function getToolDefinitions() {
  return [
    {
      type: 'function',
      function: {
        name: 'checkAvailability',
        description:
          'Check Matt Fuller\'s real Calendly availability for a specific calendar date. Always call this before offering times. Never guess availability.',
        parameters: {
          type: 'object',
          properties: {
            date: {
              type: 'string',
              description: 'Date to check in YYYY-MM-DD format (e.g. 2026-05-30)',
            },
          },
          required: ['date'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'bookMeeting',
        description:
          'Book a confirmed 30-minute call with Matt Fuller on Calendly. Only call after the caller verbally confirms name, email, and an exact available start time from checkAvailability.',
        parameters: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'Full name of the caller',
            },
            email: {
              type: 'string',
              description: 'Email address for the calendar invite',
            },
            time: {
              type: 'string',
              description:
                'Exact slot start time in ISO 8601 (must match a slot from checkAvailability)',
            },
          },
          required: ['name', 'email', 'time'],
        },
      },
    },
  ];
}

/**
 * Execute a tool by name — used by Vapi webhooks and optional OpenAI chat flows.
 */
async function executeToolCall(toolName, args = {}) {
  switch (toolName) {
    case 'checkAvailability': {
      const date = args.date;
      if (!date) {
        return JSON.stringify({ error: 'date is required (YYYY-MM-DD)' });
      }
      const result = await calendlyService.checkAvailability({ date });
      return JSON.stringify(result);
    }
    case 'bookMeeting': {
      const { name, email, time } = args;
      if (!name || !email || !time) {
        return JSON.stringify({
          error: 'name, email, and time are required',
        });
      }
      const result = await calendlyService.bookMeeting({ name, email, time });
      return JSON.stringify(result);
    }
    default:
      return JSON.stringify({ error: `Unknown tool: ${toolName}` });
  }
}

/**
 * Run a chat completion with tool calling (useful for local API testing).
 */
async function chatWithTools(messages, options = {}) {
  if (!env.openaiApiKey) {
    throw new Error('OPENAI_API_KEY is not configured');
  }

  const tools = getToolDefinitions();
  let conversation = [...messages];

  const maxRounds = options.maxToolRounds || 5;

  for (let round = 0; round < maxRounds; round += 1) {
    const { data } = await axios.post(
      `${OPENAI_BASE}/chat/completions`,
      {
        model: options.model || 'gpt-4o',
        messages: conversation,
        tools,
        tool_choice: 'auto',
        temperature: options.temperature ?? 0.4,
      },
      {
        headers: {
          Authorization: `Bearer ${env.openaiApiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60000,
      }
    );

    const choice = data.choices[0];
    const message = choice.message;
    conversation.push(message);

    const toolCalls = message.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return {
        message: message.content,
        messages: conversation,
        usage: data.usage,
      };
    }

    for (const toolCall of toolCalls) {
      const fn = toolCall.function;
      let parsedArgs = {};
      try {
        parsedArgs = JSON.parse(fn.arguments || '{}');
      } catch {
        parsedArgs = {};
      }

      logger.info('OpenAI tool call', {
        name: fn.name,
        args: parsedArgs,
      });

      const result = await executeToolCall(fn.name, parsedArgs);

      conversation.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: result,
      });
    }
  }

  return {
    message: 'Maximum tool rounds reached',
    messages: conversation,
  };
}

function getDefaultChatMessages(userMessage) {
  return [
    { role: 'system', content: getSystemPrompt() },
    { role: 'user', content: userMessage },
  ];
}

module.exports = {
  getToolDefinitions,
  executeToolCall,
  chatWithTools,
  getDefaultChatMessages,
};
