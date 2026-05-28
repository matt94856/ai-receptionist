const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const calendlyController = require('../controllers/calendlyController');

const router = express.Router();

router.get(
  '/availability',
  asyncHandler(calendlyController.getAvailability)
);

router.post('/book', asyncHandler(calendlyController.createBooking));

router.post('/chat', asyncHandler(calendlyController.chatWithScheduling));

module.exports = router;
