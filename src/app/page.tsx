'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useConversation } from '../hooks/useConversation';

export default function Home() {
  const { state, history, currentStep, voice, language, sendInput, startListening, stopListening, speak, stopSpeaking, transcribe, error } = useConversation();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom of messages
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [history, scrollToBottom]);

  const handleSpeechToggle = async () => {
    if (voice.isListening) {
      stopListening();
    } else if (!voice.isThinking) {
      stopSpeaking();
      await startListening(text => { void sendInput({ mode: 'voice', text }); });
    }
  };

  // Handle text submit
  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const input = form.querySelector('input') as HTMLInputElement;
    const text = input.value.trim();
    
    if (text && !voice.isThinking && !voice.isListening) {
      sendInput({ mode: 'text', text });
      input.value = '';
    }
  };

  const playTTS = async (text: string) => {
    stopSpeaking();
    await speak(text, language);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="app-header">
        <div className="icon-bot">👩</div>
        <h1>கலைஞர் மகளிர் உரிமைத்தொகை</h1>
        <p>Kalaignar Magalir Urimai Thogai</p>
      </header>

      {/* Status Bar */}
      {(voice.isListening || voice.isSpeaking || voice.isThinking) && (
        <div className={`status-bar ${voice.isListening ? 'recording' : voice.isThinking ? 'thinking' : ''}`}>
          {voice.isListening && '🎤 Listening...'}
          {voice.isThinking && '🤔 Processing...'}
          {voice.isSpeaking && '🔊 Speaking...'}
        </div>
      )}

      {/* Main Content */}
      <main className="main-content flex-1">
        {/* Conversation History */}
        <div className="conversation-container">
          <div className="message-list">
            {history.length === 0 ? (
              <div className="empty-state">
                <div className="icon">👩</div>
                <h2>Welcome to The Invisible Woman</h2>
                <p>கலைஞர் மகளிர் உரிமைத் திட்டம் பற்றிய தகவலும் அடிப்படைத் தகுதிச் சரிபார்ப்பும்.</p>
                <p style={{ marginTop: '16px', fontSize: '0.9rem', color: '#666' }}>
                 நீங்கள் எந்த மாநிலத்தில் வாழ்கிறீர்கள்? பேசுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.
                </p>
              </div>
            ) : (
              history.map((msg, idx) => (
                <div key={idx} className={`message ${msg.role}`}>
                  <div className="message-avatar">{msg.role === 'user' ? '👤' : '👩'}</div>
                  <div className="message-content" style={{ whiteSpace: 'pre-line' }}>{msg.text}</div>
                </div>
              ))
            )}
            {voice.isThinking && (
              <div className="message assistant">
                <div className="message-avatar">👩</div>
                <div className="message-content">
                  <div className="loading-container">
                    <div className="spinner"></div>
                    <p>Thinking...</p>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {currentStep === 'application_guidance' && state?.scheme?.officialApplicationUrl && (
          <a href={state.scheme.officialApplicationUrl} target="_blank" rel="noreferrer">
            அரசு இ-சேவை பட்டியல் · Official e-Sevai services
          </a>
        )}
      </main>

      <footer className="input-container">
        {error && <p role="alert">{error.message}</p>}
        {history.length > 0 && (
          <div className="input-actions">
            <button type="button" disabled={voice.isThinking || voice.isListening}
              onClick={() => sendInput({ mode: 'voice', text: 'ஆவணங்கள்' })}>
              ஆவணங்கள் · Documents
            </button>
            <button type="button" disabled={voice.isThinking || voice.isListening}
              onClick={() => sendInput({ mode: 'voice', text: 'விண்ணப்பிப்பது எப்படி' })}>
              விண்ணப்பிப்பது எப்படி · How to apply
            </button>
          </div>
        )}

        {/* Action Buttons */}
        <div className="input-actions">
          <button
            className={voice.isListening ? 'listening' : 'primary'}
            onClick={handleSpeechToggle}
            disabled={voice.isThinking}
            aria-label={voice.isListening ? 'Stop recording' : 'Start voice recording'}
          >
            {voice.isListening ? '⏹️ Stop' : '🎤 Speak'}
          </button>
          
          <label className="secondary" style={{ cursor: 'pointer' }}>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void transcribe(file, text => { void sendInput({ mode: 'voice', text }); });
              }}
              disabled={voice.isThinking || voice.isListening}
            />
            📁 Upload
          </label>

          <button
            className={voice.isThinking ? 'disabled' : 'secondary'}
            onClick={() => {
              if (history.length > 0) {
                const lastResponse = history[history.length - 1]?.text;
                if (lastResponse) playTTS(lastResponse);
              }
            }}
            disabled={voice.isThinking || voice.isListening || history.length === 0}
          >
            🔄 Repeat
          </button>
        </div>

        {/* Text Input Form */}
        <form onSubmit={handleTextSubmit} className="text-input-container">
          <input
            type="text"
            placeholder="Type your message..."
            disabled={voice.isThinking || voice.isListening}
            aria-label="Type your message"
            autoComplete="off"
          />
          <button 
            type="submit"
            disabled={voice.isThinking || voice.isListening}
          >
            Send
          </button>
        </form>

        <p className="hint-text">
          Speak or type in {language === 'ta' ? 'Tamil' : 'English'}
        </p>
      </footer>

      {/* Footer */}
      <footer className="app-footer">
        <p>Independent information tool · சுயாதீன தகவல் உதவிக்கருவி</p>
      </footer>
    </div>
  );
}
