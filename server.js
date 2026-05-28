const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');

const env = require('./config/env');
const validateEnv = require('./middleware/validateEnv');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const logger = require('./utils/logger');
const vapiService = require('./services/vapiService');
const calendlyService = require('./services/calendlyService');

const healthRoutes = require('./routes/health');
const twilioRoutes = require('./routes/twilio');
const calendlyRoutes = require('./routes/calendly');
const webhookRoutes = require('./routes/webhook');

validateEnv();

const app = express();

app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: env.nodeEnv === 'production' ? env.baseUrl : true,
    methods: ['GET', 'POST'],
  })
);

app.use(
  morgan(env.nodeEnv === 'production' ? 'combined' : 'dev', {
    stream: {
      write: (message) => logger.info(message.trim()),
    },
  })
);

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'production' ? 300 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests' },
});

app.use(limiter);

app.use(
  express.urlencoded({
    extended: true,
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.json({ limit: '1mb' }));

app.use(express.static(path.join(__dirname, 'public')));

app.use('/health', healthRoutes);
app.use('/', twilioRoutes);
app.use('/api/calendly', calendlyRoutes);
app.use('/webhook', webhookRoutes);

app.get('/', (req, res) => {
  res.json({
    name: "Matt Fuller's AI Recruiting Receptionist",
    status: 'running',
    health: '/health',
    incomingCall: 'POST /incoming-call',
    vapiWebhook: 'POST /webhook/vapi',
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

async function startBackgroundServices() {
  try {
    await calendlyService.initializeCalendly();
  } catch (error) {
    logger.error('Calendly initialization failed (will retry on first booking)', {
      error: error.message,
    });
  }

  if (env.syncVapiAssistantOnStart) {
    try {
      await vapiService.syncAssistant();
      logger.info('Vapi assistant configuration synced on startup');
    } catch (error) {
      logger.warn('Failed to sync Vapi assistant on startup', {
        error: error.message,
      });
    }
  }
}

async function start() {
  const host = '0.0.0.0';

  await new Promise((resolve) => {
    app.listen(env.port, host, () => {
      logger.info(`Server listening on ${host}:${env.port}`, {
        baseUrl: env.baseUrl,
        nodeEnv: env.nodeEnv,
        railwayPort: process.env.PORT,
      });
      console.log(`
╔══════════════════════════════════════════════════════════════╗
║  Matt Fuller AI Recruiting Receptionist                      ║
║  Listening on port ${env.port} (Railway PORT=${process.env.PORT || 'n/a'})     ║
║  Health: ${env.baseUrl}/health                            ║
║  Twilio webhook: ${env.baseUrl}/incoming-call           ║
║  Vapi webhook: ${env.baseUrl}/webhook/vapi                ║
╚══════════════════════════════════════════════════════════════╝
`);
      resolve();
    });
  });

  startBackgroundServices();
}

start().catch((error) => {
  logger.error('Failed to start server', { error: error.message });
  process.exit(1);
});

module.exports = app;
