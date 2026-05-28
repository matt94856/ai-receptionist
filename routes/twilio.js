const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const callController = require('../controllers/callController');

const router = express.Router();

router.post(
  '/incoming-call',
  asyncHandler(callController.handleIncomingCall)
);

module.exports = router;
