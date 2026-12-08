/**
 * src/server/speech/sarvam.ts — Sarvam voice integration
 *
 * Uses Sarvam for:
 * - Speech-to-text (ASR): audio → transcript
 * - Text-to-speech (TTS): text → audio
 *
 * API References:
 * - ASR: https://docs.sarvam.ai/api-reference/speech-to-text/transcribe
 * - TTS: https://docs.sarvam.ai/api-reference/text-to-speech/convert
 */

const SARVAM_API_KEY = process.env.SARVAM_API_KEY || '';

// Sarvam API endpoints (CORRECT endpoints from official docs)
const ASR_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
const TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';

// Sarvam models
const ASR_MODEL = 'saaras:v4';
const TTS_MODEL = 'bulbul:v3';

export interface SarvamASROptions {
  audioBase64: string;
  mimeType?: string;
  languageCode: string; // e.g., 'ta', 'hi', 'te'
}

export interface SarvamASROutput {
  transcript: string;
  confidence?: number;
}

export interface SarvamTTSPayload {
  text: string;
  languageCode: string; // e.g., 'ta-IN', 'hi-IN', 'te-IN'
  speaker?: string; // voice name
  pace?: number;
}

export interface SarvamTTSOutput {
  audioBase64: string;
  mimeType: string; // typically 'audio/mp3' or 'audio/wav'
}

/**
 * Speech-to-text: Convert audio to transcript
 * Uses multipart/form-data with file upload (Sarvam API requirement)
 */
export async function speechToText(options: SarvamASROptions): Promise<SarvamASROutput> {
  if (!SARVAM_API_KEY) {
    throw new Error('SARVAM_API_KEY environment variable is required');
  }

  const sarvamLanguage = sarvamLanguageMap[options.languageCode] || 'ta-IN';

  const mimeType = options.mimeType?.split(';')[0] || 'audio/webm';
  const extension = ({
    'audio/webm': 'webm', 'audio/mp4': 'm4a', 'video/mp4': 'mp4',
    'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
    'audio/ogg': 'ogg', 'audio/aac': 'aac', 'audio/flac': 'flac',
  } as Record<string, string>)[mimeType];
  const bytes = Buffer.from(options.audioBase64, 'base64');
  const audioBlob = new Blob([bytes], { type: extension ? mimeType : 'application/octet-stream' });

  const formData = new FormData();
  formData.append('file', audioBlob, extension ? `audio.${extension}` : 'audio');
  formData.append('model', ASR_MODEL);
  formData.append('language_code', sarvamLanguage);

  try {
    const response = await fetch(ASR_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      headers: {
        'api-subscription-key': SARVAM_API_KEY, // Correct header for Sarvam
      },
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Sarvam ASR error:', errorText);
      throw new Error(`Sarvam ASR failed: ${response.status}`);
    }

    const data = await response.json();
    
    // Parse response - adjust based on actual Sarvam API response format
    const transcript = data.transcript || data.text || '';

    return {
      transcript,
      confidence: data.confidence || 0.9,
    };
  } catch (error) {
    console.error('Sarvam ASR error:', error);
    throw error;
  }
}

/**
 * Text-to-speech: Convert text to audio
 */
export async function textToSpeech(payload: SarvamTTSPayload): Promise<SarvamTTSOutput> {
  if (!SARVAM_API_KEY) {
    throw new Error('SARVAM_API_KEY environment variable is required');
  }

  const sarvamLanguage = sarvamLanguageMap[payload.languageCode] || 'ta-IN';

  try {
    const response = await fetch(TTS_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      headers: {
        'api-subscription-key': SARVAM_API_KEY, // Correct header for Sarvam
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: payload.text,
        model: TTS_MODEL,
        language_code: sarvamLanguage,
        speaker: payload.speaker || 'priya',
        output_audio_codec: 'wav',
        pace: payload.pace ?? 1,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Sarvam TTS error:', errorText);
      throw new Error(`Sarvam TTS failed: ${response.status}`);
    }

    const data = await response.json();
    
    // Parse response - adjust based on actual Sarvam API response format
    const audioBase64 = data.audios?.[0] || data.audio_base64 || data.audio || '';

    return {
      audioBase64,
      mimeType: 'audio/wav',
    };
  } catch (error) {
    console.error('Sarvam TTS error:', error);
    throw error;
  }
}

/**
 * Get supported languages for Sarvam
 */
export function getSupportedLanguages(): string[] {
  return Object.keys(sarvamLanguageMap);
}

// Export the language map for use
export const sarvamLanguageMap: Record<string, string> = {
  'ta': 'ta-IN',
  'hi': 'hi-IN',
  'te': 'te-IN',
  'en': 'en-IN',
  'kn': 'kn-IN',
  'ml': 'ml-IN',
  'bn': 'bn-IN',
  'mr': 'mr-IN',
  'gu': 'gu-IN',
  'pa': 'pa-IN',
  'or': 'or-IN',
};
