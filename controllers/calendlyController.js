const { z } = require('zod');
const calendlyService = require('../services/calendlyService');
const openaiService = require('../services/openaiService');

const availabilitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
});

const bookingSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email(),
  time: z.string().min(1),
});

async function getAvailability(req, res) {
  const parsed = availabilitySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(', '),
    });
  }

  const result = await calendlyService.checkAvailability(parsed.data);
  res.json({ success: true, data: result });
}

async function createBooking(req, res) {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(', '),
    });
  }

  const result = await calendlyService.bookMeeting(parsed.data);
  res.status(201).json({ success: true, data: result });
}

const chatSchema = z.object({
  message: z.string().min(1).max(4000),
});

async function chatWithScheduling(req, res) {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: 'message is required',
    });
  }

  const messages = openaiService.getDefaultChatMessages(parsed.data.message);
  const result = await openaiService.chatWithTools(messages);
  res.json({ success: true, data: result });
}

module.exports = {
  getAvailability,
  createBooking,
  chatWithScheduling,
};
