const express = require('express');
const router = express.Router();
const transcriptionController = require('../controllers/transcriptionController');
const multer = require('multer');
const path = require('path');

// Test route to verify router is working
router.get('/test', (req, res) => {
  res.json({ message: 'Transcriptions router is working!' });
});

// Set up multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '../uploads'));
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});
const upload = multer({ storage });

// All routes are now public (no authentication)
router.post('/upload', (req, res, next) => {
  upload.single('audio')(req, res, function (err) {
    if (err) {
      console.error('Multer error:', err);
      return res.status(500).json({ message: 'Multer error', error: err.message });
    }
    require('../controllers/transcriptionController').uploadAudio(req, res, next);
  });
});
router.post('/transcribe', transcriptionController.transcribeAudio);
router.post('/dictation', transcriptionController.saveDictation);

// Add Whisper transcription route BEFORE parameterized routes
router.post('/whisper', (req, res, next) => {
  console.log('Whisper route hit!');
  upload.single('audio')(req, res, function (err) {
    if (err) {
      console.error('Multer error:', err);
      return res.status(500).json({ message: 'Multer error', error: err.message });
    }
    console.log('File uploaded successfully, calling transcribeWithWhisper');
    require('../controllers/transcriptionController').transcribeWithWhisper(req, res, next);
  });
});

router.get('/history', transcriptionController.getHistory);
router.get('/all', transcriptionController.getAllTranscriptions);
router.delete('/:id', transcriptionController.deleteTranscription);
router.patch('/:id', transcriptionController.updateTranscription);

module.exports = router; 