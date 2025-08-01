const express = require('express');
const router = express.Router();

// router.use('/auth', require('./auth'));
router.use('/transcriptions', require('./transcriptions'));

module.exports = router; 