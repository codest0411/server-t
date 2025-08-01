const supabase = require('../utils/supabaseClient');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@deepgram/sdk');
require('dotenv').config();

exports.uploadAudio = async (req, res) => {
  try {
    console.log('uploadAudio called', req.body, req.file);
    const userid = req.body.userId || req.query.userId; // keep frontend as userId, but backend uses userid
    if (!userid) return res.status(400).json({ message: 'No userId provided' });
  if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    console.log('Inserting into Supabase...');
    const { data, error } = await supabase
      .from('transcriptions')
      .insert([
        {
          userid, // <-- use lowercase to match your table
    fileName: req.file.originalname,
    audioUrl: `/uploads/${req.file.filename}`,
    transcriptionText: '',
          createdAt: new Date().toISOString(),
        },
      ])
      .select()
      .single();
    console.log('Insert result:', data, error);

    if (error) {
      console.error('Supabase insert error:', error);
      return res.status(500).json({ message: 'Upload failed', error: error.message });
    }
    res.status(201).json(data);
  } catch (err) {
    console.error('Unexpected error in uploadAudio:', err);
    res.status(500).json({ message: 'Unexpected error', error: err.message });
  }
};

exports.transcribeAudio = async (req, res) => {
  try {
    const { transcriptionId, userId } = req.body;
    if (!userId) return res.status(400).json({ message: 'No userId provided' });

    // 1. Get the audio file path from the transcription record
    const { data, error } = await supabase
      .from('transcriptions')
      .select('*')
      .eq('id', transcriptionId)
      .eq('userId', userId)
      .single();
    if (error || !data) return res.status(404).json({ message: 'Not found' });

    // 2. Read the audio file
    const audioPath = path.join(__dirname, '..', data.audioUrl);
    const audioBuffer = fs.readFileSync(audioPath);

    // 3. Transcribe with Deepgram
    const deepgram = createClient(process.env.DEEPGRAM_API_KEY);
    const { result, error: deepgramError } = await deepgram.listen.prerecorded.transcribeFile(
      audioBuffer,
      {
        model: "nova-3",
        smart_format: true,
      }
    );
    if (deepgramError) throw deepgramError;
    const transcriptText = result.results.channels[0].alternatives[0].transcript;

    // 4. Save the transcription text to Supabase
    const { error: updateError } = await supabase
      .from('transcriptions')
      .update({ transcriptionText: transcriptText })
      .eq('id', transcriptionId)
      .eq('userId', userId);

    if (updateError) return res.status(500).json({ message: 'Update failed', error: updateError.message });

    // 5. Return updated record
    const { data: updated } = await supabase
      .from('transcriptions')
      .select('*')
      .eq('id', transcriptionId)
      .eq('userId', userId)
      .single();

    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: 'Transcription error', error: err.message });
  }
};

let transcript = '';

const transcribeFile = async (filePath) => {
  const deepgram = createClient(process.env.DEEPGRAM_API_KEY);
  const { result, error: deepgramError } = await deepgram.listen.prerecorded.transcribeFile(
    fs.readFileSync(filePath),
    {
      model: "nova-3",
      smart_format: true,
    }
  );
  if (deepgramError) throw deepgramError;
  // if (!deepgramError) console.dir(result, { depth: null });
  const finalTranscription = result.results.channels[0].alternatives[0].transcript;
  transcript = finalTranscription;
  return finalTranscription;
};

exports.transcribeWithWhisper = async (req, res) => {
  try {
    console.log('transcribeWithWhisper called', req.file);
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    console.log('File uploaded:', req.file.originalname, 'Size:', req.file.size);
    console.log('File path:', req.file.path);

    // Transcribe with Deepgram
    console.log('Calling Deepgram transcription...');
    const transcriptionText = await transcribeFile(req.file.path);
    
    console.log('Transcription successful:', transcriptionText);
    res.json({ transcription: transcriptionText });

  } catch (err) {
    console.error('Deepgram transcription error:', err.message);
    res.status(500).json({ message: 'Deepgram transcription error', error: err.message });
  }
};

exports.saveDictation = async (req, res) => {
  const { userId, transcriptionText } = req.body;
  if (!userId) return res.status(400).json({ message: 'No userId provided' });
  if (!transcriptionText) return res.status(400).json({ message: 'No transcriptionText provided' });
  const { data, error } = await supabase
    .from('transcriptions')
    .insert([
      {
        userId,
        fileName: '',
        audioUrl: '',
        transcriptionText,
        createdAt: new Date().toISOString(),
      },
    ])
    .select()
    .single();
  if (error) return res.status(500).json({ message: 'Save failed', error: error.message });
  res.status(201).json(data);
};

exports.getHistory = async (req, res) => {
  try {
    const userId = req.query.userId;
    if (!userId) return res.status(400).json({ message: 'No userId provided' });
    const { data, error } = await supabase
      .from('transcriptions')
      .select('*')
      .eq('userId', userId)
      .order('createdAt', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch history', error: err.message });
  }
};

exports.getAllTranscriptions = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('transcriptions')
      .select('*')
      .order('createdAt', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch all transcriptions', error: err.message });
  }
};

exports.deleteTranscription = async (req, res) => {
  try {
    const { id } = req.params;
    // Get the transcription to check for audioUrl
    const { data: transcription, error: fetchError } = await supabase
      .from('transcriptions')
      .select('*')
      .eq('id', id)
      .single();
    if (fetchError || !transcription) return res.status(404).json({ message: 'Not found' });
    // Delete audio file if exists
    if (transcription.audioUrl) {
      const filePath = path.join(__dirname, '..', transcription.audioUrl);
      fs.unlink(filePath, () => {}); // ignore errors
    }
    const { error } = await supabase
      .from('transcriptions')
      .delete()
      .eq('id', id);
    if (error) throw error;
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Delete failed', error: err.message });
  }
};

exports.updateTranscription = async (req, res) => {
  try {
    const { id } = req.params;
    const { transcriptionText } = req.body;
    const { error } = await supabase
      .from('transcriptions')
      .update({ transcriptionText })
      .eq('id', id);
    if (error) throw error;
    // Return updated record
    const { data: updated } = await supabase
      .from('transcriptions')
      .select('*')
      .eq('id', id)
      .single();
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: 'Update failed', error: err.message });
  }
}; 