const axios = require('axios');
const env = require('../config/env');
const logger = require('../utils/logger');
const calendlyCache = require('../utils/calendlyCache');

const CALENDLY_BASE = 'https://api.calendly.com';

let resolvedEventType = null;
let initializationPromise = null;

function getClient() {
  return axios.create({
    baseURL: CALENDLY_BASE,
    headers: {
      Authorization: `Bearer ${env.calendlyApiKey}`,
      'Content-Type': 'application/json',
    },
    timeout: 30000,
  });
}

/**
 * Fetch all event types for the authenticated Calendly user (paginated).
 */
async function getEventTypes() {
  const client = getClient();

  logger.info('Fetching Calendly event types...');

  const { data: meData } = await client.get('/users/me');
  const userUri = meData.resource?.uri;

  if (!userUri) {
    throw new Error('Could not resolve Calendly user URI from /users/me');
  }

  const eventTypes = [];
  let nextPage = '/event_types';
  let query = { user: userUri, count: 100, active: true };

  while (nextPage) {
    const { data } = await client.get(nextPage, {
      params: nextPage === '/event_types' ? query : undefined,
    });

    const collection = data.collection || [];
    eventTypes.push(...collection);

    const next = data.pagination?.next;
    if (next) {
      const nextUrl = new URL(next);
      nextPage = `${nextUrl.pathname}${nextUrl.search}`;
      query = undefined;
    } else {
      nextPage = null;
    }
  }

  return eventTypes;
}

/**
 * Pick the best 30-minute (or fallback) active event type.
 */
function selectPrimary30MinEventType(eventTypes) {
  const active = eventTypes.filter((et) => et.active === true);

  if (active.length === 0) {
    throw new Error('No active Calendly event types found for this account');
  }

  const matches30 = active.filter((et) => {
    const name = (et.name || '').toLowerCase();
    return (
      name.includes('30') ||
      name.includes('30 min') ||
      name.includes('30-minute')
    );
  });

  const selected = matches30[0] || active[0];

  return {
    uri: selected.uri,
    name: selected.name,
    duration: selected.duration ?? null,
  };
}

/**
 * Resolve primary 30-min event type (cache → API).
 * @param {{ forceRefresh?: boolean }} options
 */
async function getPrimary30MinEventType(options = {}) {
  const { forceRefresh = false } = options;

  if (forceRefresh) {
    resolvedEventType = null;
  }

  if (!forceRefresh && resolvedEventType) {
    return resolvedEventType;
  }

  if (!forceRefresh) {
    const cached = calendlyCache.readCache();
    if (calendlyCache.isCacheValid(cached)) {
      logger.info('Using cached Calendly configuration');
      logger.info(`Selected event type: ${cached.eventTypeName}`);
      logger.info(`URI: ${cached.eventTypeUri}`);

      resolvedEventType = {
        uri: cached.eventTypeUri,
        name: cached.eventTypeName,
        duration: cached.duration,
      };
      return resolvedEventType;
    }
  }

  const eventTypes = await getEventTypes();
  const selected = selectPrimary30MinEventType(eventTypes);

  logger.info(`Selected event type: ${selected.name}`);
  logger.info(`URI: ${selected.uri}`);

  calendlyCache.writeCache(selected);
  resolvedEventType = selected;
  return selected;
}

/**
 * Ensure event type is loaded before scheduling operations.
 */
async function ensureEventType() {
  if (resolvedEventType) {
    return resolvedEventType;
  }
  return getPrimary30MinEventType();
}

/**
 * Initialize Calendly on server startup (cache or API).
 */
async function initializeCalendly() {
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    const eventType = await getPrimary30MinEventType();
    logger.info('Calendly initialization complete', {
      eventTypeName: eventType.name,
      eventTypeUri: eventType.uri,
      duration: eventType.duration,
    });
    return eventType;
  })();

  return initializationPromise;
}

/**
 * Parse a date string (YYYY-MM-DD) into UTC start/end for Calendly's 7-day max window.
 */
function getDayRangeUtc(dateStr, timezone) {
  const dateOnly = dateStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    const err = new Error(`Invalid date: ${dateStr}. Use YYYY-MM-DD.`);
    err.statusCode = 400;
    throw err;
  }

  const startUtc = `${dateOnly}T00:00:00.000000Z`;
  const endUtc = `${dateOnly}T23:59:59.999999Z`;

  const endDate = new Date(endUtc);
  if (Number.isNaN(endDate.getTime())) {
    const err = new Error(`Invalid date: ${dateStr}`);
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  if (endDate < now) {
    const err = new Error('Cannot check availability for dates in the past');
    err.statusCode = 400;
    throw err;
  }

  return { startUtc, endUtc, timezone: timezone || env.calendlyTimezone };
}

/**
 * Check available slots for Matt's Calendly event type on a given date.
 * @param {{ date: string }} params - date in YYYY-MM-DD
 */
async function checkAvailability({ date }) {
  const eventType = await ensureEventType();
  const { startUtc, endUtc } = getDayRangeUtc(date, env.calendlyTimezone);

  logger.appointmentRequest({
    date,
    startUtc,
    endUtc,
    eventTypeUri: eventType.uri,
    eventTypeName: eventType.name,
  });

  try {
    const client = getClient();
    const { data } = await client.get('/event_type_available_times', {
      params: {
        event_type: eventType.uri,
        start_time: startUtc,
        end_time: endUtc,
      },
    });

    const collection = data.collection || [];
    const slots = collection.map((slot) => ({
      startTime: slot.start_time,
      schedulingUrl: slot.scheduling_url || null,
      status: slot.status || 'available',
    }));

    return {
      date: date.slice(0, 10),
      timezone: env.calendlyTimezone,
      eventType: eventType.name,
      availableCount: slots.length,
      slots,
      message:
        slots.length > 0
          ? `Found ${slots.length} available slot(s) on ${date.slice(0, 10)}.`
          : `No available slots on ${date.slice(0, 10)}. Ask the caller for another date.`,
    };
  } catch (error) {
    const message =
      error.response?.data?.message ||
      error.response?.data?.title ||
      error.message;
    logger.bookingFailure({ action: 'checkAvailability', date, error: message });
    const err = new Error(`Calendly availability check failed: ${message}`);
    err.statusCode = error.response?.status || 502;
    err.cause = error;
    throw err;
  }
}

/**
 * Book a meeting via Calendly Scheduling API (Create Event Invitee).
 * @param {{ name: string, email: string, time: string }} params
 */
async function bookMeeting({ name, email, time }) {
  const eventType = await ensureEventType();

  const startTime = new Date(time);
  if (Number.isNaN(startTime.getTime())) {
    const err = new Error(`Invalid time: ${time}`);
    err.statusCode = 400;
    throw err;
  }

  if (startTime < new Date()) {
    const err = new Error('Cannot book a time in the past');
    err.statusCode = 400;
    throw err;
  }

  const [firstName, ...rest] = name.trim().split(/\s+/);
  const lastName = rest.join(' ') || firstName;

  const payload = {
    event_type: eventType.uri,
    start_time: startTime.toISOString(),
    invitee: {
      name: name.trim(),
      first_name: firstName,
      last_name: lastName,
      email: email.trim().toLowerCase(),
      timezone: env.calendlyTimezone,
    },
  };

  try {
    const client = getClient();
    const { data } = await client.post('/invitees', payload);
    const resource = data.resource || data;

    logger.bookingSuccess({
      name,
      email,
      time: startTime.toISOString(),
      eventTypeName: eventType.name,
      eventTypeUri: eventType.uri,
      eventUri: resource.event,
      cancelUrl: resource.cancel_url,
      rescheduleUrl: resource.reschedule_url,
    });

    return {
      success: true,
      name,
      email,
      startTime: startTime.toISOString(),
      timezone: env.calendlyTimezone,
      eventType: eventType.name,
      eventUri: resource.event,
      inviteeUri: resource.uri,
      cancelUrl: resource.cancel_url,
      rescheduleUrl: resource.reschedule_url,
      message: `Booked ${name} for ${startTime.toISOString()} (${env.calendlyTimezone}). Confirmation email will be sent.`,
    };
  } catch (error) {
    const details = error.response?.data;
    const message =
      details?.message ||
      details?.title ||
      (Array.isArray(details?.details)
        ? details.details.map((d) => d.message).join('; ')
        : error.message);

    logger.bookingFailure({
      action: 'bookMeeting',
      name,
      email,
      time,
      error: message,
      details,
    });

    const err = new Error(`Calendly booking failed: ${message}`);
    err.statusCode = error.response?.status || 502;
    err.cause = error;
    throw err;
  }
}

module.exports = {
  getEventTypes,
  getPrimary30MinEventType,
  initializeCalendly,
  ensureEventType,
  checkAvailability,
  bookMeeting,
};
