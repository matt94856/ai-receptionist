const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const webhookController = require('../controllers/webhookController');
const vapiService = require('../services/vapiService');
const logger = require('../utils/logger');

const router = express.Router();

router.post(
  '/vapi/sync-assistant',
  asyncHandler(async (req, res) => {
    const data = await vapiService.syncAssistant();
    logger.info('Manual Vapi assistant sync completed');
    res.json({ success: true, data });
  })
);

router.post('/vapi', asyncHandler(webhookController.handleVapiWebhook));

router.post(
  '/vapi/tools',
  asyncHandler(webhookController.handleVapiToolWebhook)
);

module.exports = router;
