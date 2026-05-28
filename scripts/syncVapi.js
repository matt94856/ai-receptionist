#!/usr/bin/env node
require('dotenv').config();
const vapiService = require('../services/vapiService');

vapiService
  .syncAssistant()
  .then(() => {
    console.log('Vapi assistant synced successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Vapi sync failed:', error.message);
    if (error.response?.data) {
      console.error(JSON.stringify(error.response.data, null, 2));
    }
    process.exit(1);
  });
