#!/usr/bin/env node
/**
 * Discover and cache Matt's primary 30-minute Calendly event type.
 * Run: npm run init:calendly
 */
require('dotenv').config();

const calendlyService = require('../services/calendlyService');
const logger = require('../utils/logger');

async function main() {
  if (!process.env.CALENDLY_API_KEY) {
    console.error('CALENDLY_API_KEY is required in .env');
    process.exit(1);
  }

  try {
    const eventType = await calendlyService.getPrimary30MinEventType({
      forceRefresh: true,
    });

    console.log('\nCalendly initialization successful\n');
    console.log(`Selected event type: ${eventType.name}`);
    console.log(`URI: ${eventType.uri}`);
    if (eventType.duration) {
      console.log(`Duration: ${eventType.duration} minutes`);
    }
    console.log('\nCached to cache/calendlyCache.json\n');
  } catch (error) {
    logger.error('Calendly initialization failed', { error: error.message });
    console.error('\nFailed:', error.message);
    process.exit(1);
  }
}

main();
