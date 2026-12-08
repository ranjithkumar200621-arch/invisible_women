'use client';

import { useState, useCallback, useRef } from 'react';
import type { ChatResponse, ConversationState } from '../server/conversation/types';
import type { TurnInput } from '../types/api';
import type { ApiError } from '../types/api';

interface UseConversationReturn {
  state: ChatResponse['state'] | null;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  currentStep: string;
  language: string;
  voice: {
    isListening: boolean;
    isSpeaking: boolean;
    isThinking: boolean;
  };
  error: ApiError | null;
  sendInput: (input: TurnInput) => Promise<void>;
  startListening: (onTranscript: (transcript: string) => void) => Promise<void>;
  stopListening: () => void;
  transcribe: (audio: Blob, onTranscript: (text: string) => void) => Promise<void>;
  speak: (text: string, language: string) => Promise<void>;
  stopSpeaking: () => void;
}

export function useConversation(): UseConversationReturn {
  const [state, setState] = useState<ChatResponse['state'] | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const speechRequest = useRef<AbortController | null>(null);
  const audioElement = useRef<HTMLAudioElement | null>(null);
  const sessionId = useRef<string | null>(null);
  const answers = useRef<ConversationState['facts']>({});
  const sending = useRef(false);
  const [history, setHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const language = 'ta';
  const [voice, setVoice] = useState({
    isListening: false,
    isSpeaking: false,
    isThinking: false,
  });
  const [error, setError] = useState<ApiError | null>(null);

  const setStatus = useCallback((status: 'listening' | 'speaking' | 'thinking' | 'idle') => {
    setVoice((prev) => ({
      ...prev,
      isListening: status === 'listening',
      isSpeaking: status === 'speaking',
      isThinking: status === 'thinking',
    }));
  }, []);

  const transcribe = useCallback(async (audio: Blob, onTranscript: (text: string) => void) => {
    setError(null);
    setStatus('thinking');
    try {
      if (!audio.size || audio.size > 3_000_000) throw new Error('Invalid recording size');
      const response = await fetch('/api/speech/asr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: await arrayBufferToBase64(await audio.arrayBuffer()),
          mimeType: audio.type,
          languageCode: language,
        }),
      });

      if (!response.ok) throw new Error('Transcription failed');
      const data = await response.json();
      if (!data.transcript?.trim()) throw new Error('Empty transcript');
      onTranscript(data.transcript);
    } catch {
      setError({ code: 'INVALID_INPUT', message: 'பேச்சைப் புரிந்துகொள்ள முடியவில்லை. மீண்டும் பேசுங்கள் அல்லது பதிலைத் தட்டச்சு செய்யுங்கள்.', retryable: true });
      setStatus('idle');
    }
  }, [language, setStatus]);

  const startRecording = useCallback(async (onTranscript: (transcript: string) => void) => {
    setError(null);
    setStatus('listening');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recording = new MediaRecorder(stream);
      recorder.current = recording;
      const chunks: Blob[] = [];
      recording.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recording.onstop = () => {
        recording.stream.getTracks().forEach(track => track.stop());
        recorder.current = null;
        void transcribe(new Blob(chunks, { type: recording.mimeType }), onTranscript);
      };
      recording.start();
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setError({ code: 'INVALID_INPUT', message: 'மைக்ரோஃபோனைப் பயன்படுத்த முடியவில்லை. அனுமதியைச் சரிபார்க்கவும் அல்லது தட்டச்சு செய்யுங்கள்.', retryable: true });
      setStatus('idle');
    }
  }, [setStatus, transcribe]);

  const startListening = startRecording;

  const stopListening = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  const stopSpeaking = useCallback(() => {
    speechRequest.current?.abort();
    speechRequest.current = null;
    audioElement.current?.pause();
    audioElement.current = null;
    window.speechSynthesis?.cancel();
    setVoice(previous => ({ ...previous, isSpeaking: false }));
  }, []);

  const speak = useCallback(async (text: string, lang: string) => {
    stopSpeaking();
    setError(null);
    const controller = new AbortController();
    speechRequest.current = controller;
    setStatus('speaking');

    const finish = () => {
      if (!controller.signal.aborted) {
        setVoice(previous => ({ ...previous, isSpeaking: false }));
      }
    };
    try {
      const synth = window.speechSynthesis;
      const voices = synth?.getVoices() ?? [];
      const preferredVoice = voices.find(v =>
        v.lang.toLowerCase().split('-')[0] === lang
      );

      if (synth && preferredVoice) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = preferredVoice;
        utterance.lang = lang === 'ta' ? 'ta-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
        utterance.onend = finish;
        utterance.onerror = finish;
        synth.speak(utterance);
        return;
      }

      const response = await fetch('/api/speech/tts', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          languageCode: lang,
        }),
      });

      if (!response.ok) {
        throw new Error('TTS failed');
      }

      const data = await response.json();
      if (controller.signal.aborted) return;
      const audio = new Audio(`data:${data.mimeType};base64,${data.audioBase64}`);
      audioElement.current = audio;
      audio.onended = finish;
      audio.onerror = finish;
      await audio.play();
    } catch {
      if (controller.signal.aborted) return;
      setError({ code: 'INVALID_INPUT', message: 'ஒலி வரவில்லை. மீண்டும் கேட்கும் பொத்தானை அழுத்துங்கள்.', retryable: true });
      finish();
    }
  }, [setStatus, stopSpeaking]);

  const sendInput = useCallback(async (input: TurnInput) => {
    const userText = (input.mode === 'tap' ? input.quickReply : input.text).trim();
    if (!userText || sending.current) return;

    sending.current = true;
    setError(null);
    setStatus('thinking');

    try {
      sessionId.current ??= crypto.randomUUID();
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionId.current,
          message: userText,
          answers: answers.current,
          language,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to send input');
      }

      const data: ChatResponse = await response.json();

      setState(data.state);
      answers.current = data.state.facts ?? {};
      setHistory((prev) => [
        ...prev,
        { role: 'user', text: userText },
        { role: 'assistant', text: data.response },
      ]);

      if (input.mode !== 'text') {
        void speak(data.response, language);
        return;
      }
      setStatus('idle');
    } catch {
      setError({
        code: 'NETWORK_TIMEOUT',
        message: 'பதிலை அனுப்ப முடியவில்லை. மீண்டும் முயற்சி செய்யுங்கள்.',
        retryable: true,
      });
      setStatus('idle');
    } finally {
      sending.current = false;
    }
  }, [language, speak, setStatus]);

  return {
    state,
    history,
    language,
    currentStep: state?.currentStep || 'language_selection',
    voice,
    error,
    sendInput,
    startListening,
    stopListening,
    transcribe,
    speak,
    stopSpeaking,
  };
}

async function arrayBufferToBase64(buffer: ArrayBuffer): Promise<string> {
  let binary = '';
  const bytes = [...new Uint8Array(buffer)];
  const len = bytes.length;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
