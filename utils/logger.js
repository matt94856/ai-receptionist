const env = require('../config/env');

const levels = ['debug', 'info', 'warn', 'error'];

function formatMessage(level, message, meta) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta && Object.keys(meta).length ? { meta } : {}),
  };
  return JSON.stringify(payload);
}

function log(level, message, meta) {
  if (!levels.includes(level)) {
    level = 'info';
  }
  const line = formatMessage(level, message, meta);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  debug: (message, meta) => {
    if (env.nodeEnv !== 'production') {
      log('debug', message, meta);
    }
  },
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta),

  incomingCall: (data) =>
    log('info', 'Incoming call received', { type: 'incoming_call', ...data }),

  appointmentRequest: (data) =>
    log('info', 'Appointment availability requested', {
      type: 'appointment_request',
      ...data,
    }),

  bookingSuccess: (data) =>
    log('info', 'Appointment booked successfully', {
      type: 'booking_success',
      ...data,
    }),

  bookingFailure: (data) =>
    log('error', 'Appointment booking failed', {
      type: 'booking_failure',
      ...data,
    }),
};
