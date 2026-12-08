'use client';

import { useState } from 'react';
import { useConversation } from '../hooks/useConversation';

const opening = 'வணக்கம்! இந்தத் திட்டத்தில், தகுதியுள்ள குடும்பத் தலைவிகளுக்கு மாதம் ஆயிரம் ரூபாய் கிடைக்கும். இரண்டு கேள்விகள் கேட்பேன். பேசும் பொத்தானை அழுத்திப் பேசுங்கள். பேசி முடித்ததும் நிறுத்தும் பொத்தானை அழுத்துங்கள். நீங்கள் தமிழ்நாட்டில் வசிக்கிறீர்களா? ஆம் என்றால் பச்சை பொத்தானை அழுத்துங்கள். வேறு மாநிலம் என்றால் அதன் பெயரைச் சொல்லுங்கள்.';

export default function Home() {
  const { state, history, currentStep, voice, language, sendInput, startListening, stopListening, speak, stopSpeaking, error } = useConversation();
  const [started, setStarted] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const busy = voice.isThinking || voice.isListening;
  const latest = history.at(-1)?.text ?? opening;
  const next = currentStep === 'eligibility_result'
    ? { label: '📄 என்ன எடுத்துச் செல்ல வேண்டும்?', message: 'ஆவணங்கள்' }
    : currentStep === 'documents'
      ? { label: '📍 எங்கே போக வேண்டும்?', message: 'விண்ணப்பிப்பது எப்படி' }
      : null;
  const askingAge = currentStep === 'collecting_facts' && state?.missingFields?.includes('age') && Boolean(state.facts?.state);
  const askingState = !state?.facts?.state && ['language_selection', 'intent_discovery', 'collecting_facts'].includes(currentStep);

  function answer(text: string) {
    if (!text.trim()) return;
    const message = next && /^(?:அடுத்து|அடுத்தது|அடுத்து என்ன)[.!?]?$/.test(text.trim())
      ? next.message
      : askingState && /^(?:ஆம்|ஆமாம்|ஆமா)[.!?]?$/.test(text.trim()) ? 'தமிழ்நாடு' : text;
    stopSpeaking();
    void sendInput({ mode: 'voice', text: message });
  }

  return (
    <main className="guided-app">
      <header className="app-header">
        <h1>மகளிர் உரிமைத்தொகை உதவி</h1>
      </header>

      <section className="guided-card" aria-label="திட்ட உதவி">
        <div className="guided-prompt" aria-live="polite" aria-atomic="true">
          {voice.isThinking ? 'ஒரு நிமிடம்…' : latest}
        </div>
        {error && <p role="alert">{error.message}</p>}

        {!started ? (
          <button className="guided-primary" onClick={() => {
            setStarted(true);
            void speak(opening, language);
          }}>
            🔊 கேட்கத் தொடங்கு
          </button>
        ) : (
          <div className="guided-actions">
            {askingState && <button className="guided-primary" disabled={busy} onClick={() => answer('தமிழ்நாடு')}>✓ ஆம், தமிழ்நாடு</button>}

            {next && <button className="guided-primary" disabled={busy} onClick={() => answer(next.message)}>{next.label}</button>}

            {currentStep === 'application_guidance' && state?.scheme?.officialApplicationUrl && (
              <a className="guided-primary" href={state.scheme.officialApplicationUrl} target="_blank" rel="noreferrer">
                ↗ அரசு இ-சேவை பட்டியல்
              </a>
            )}

            <button className={!next && !askingState && currentStep !== 'application_guidance' ? 'guided-primary' : ''} disabled={voice.isThinking} onClick={() => {
              if (voice.isListening) {
                stopListening();
              } else {
                stopSpeaking();
                void startListening(answer);
              }
            }}>
              {voice.isListening ? '⏹ பேசி முடித்தேன்' : '🎤 பேசிப் பதில் சொல்லுங்கள்'}
            </button>

            {askingAge && <button disabled={busy} onClick={() => answer('தெரியவில்லை')}>என் வயது தெரியவில்லை</button>}

            <div className="guided-secondary">
              <button disabled={busy} onClick={() => {
                if (voice.isSpeaking) stopSpeaking();
                else void speak(latest, language);
              }}>
                {voice.isSpeaking ? '⏹ ஒலியை நிறுத்து' : '🔊 மீண்டும் கேள்'}
              </button>
              <button disabled={busy} onClick={() => setShowKeyboard(!showKeyboard)} aria-expanded={showKeyboard}>
                ⌨ தட்டச்சு
              </button>
            </div>

            {showKeyboard && (
              <form className="text-input-container" onSubmit={event => {
                event.preventDefault();
                const form = event.currentTarget;
                const text = String(new FormData(form).get('answer') ?? '').trim();
                if (text && !busy) {
                  answer(text);
                  form.reset();
                }
              }}>
                <input name="answer" aria-label="உங்கள் பதில்" placeholder="உங்கள் பதில்" disabled={busy} />
                <button disabled={busy}>அனுப்பு</button>
              </form>
            )}

            {currentStep === 'application_guidance' && (
              <button disabled={busy} onClick={() => answer('மீண்டும் தொடங்கு')}>↻ மீண்டும் தொடங்கு</button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
