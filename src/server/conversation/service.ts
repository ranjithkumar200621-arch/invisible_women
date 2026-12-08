/**
 * src/server/conversation/service.ts — Conversation state manager
 *
 * Manages conversation state, calls Bedrock for extraction,
 * and coordinates with the deterministic eligibility engine.
 */

import { coerceFactValue } from '@/src/server/engine/facts';
import { evaluateEligibility } from '@/src/server/engine/engine';
import type {
  ConversationState,
  ChatResponse,
} from './types';
import type { Scheme } from '@/src/types/scheme';
import type { EligibilityResult } from '@/src/types/eligibility';
import type { LanguageCode } from '@/src/types/language';
import { extractIntentAndFacts } from './bedrock';

// Load scheme from data file
import schemeData from '@/data/example-scheme.json';

// In-memory session storage (for MVP only - replace with database in production)
const sessions = new Map<string, ConversationState>();

/**
 * Load or create conversation state for a session.
 */
export function loadSession(sessionId: string): ConversationState {
  return sessions.get(sessionId) ?? newSession(sessionId);
}

function newSession(sessionId: string): ConversationState {
  return {
    sessionId,
    language: 'ta',
    schemeId: schemeData.schemeId,
    currentStep: 'intent_discovery',
    facts: {},
    missingFields: [],
    lastEligibility: null,
    askedCount: {},
    unanswerableFields: [],
    scheme: schemeData as unknown as Scheme,
    schemeVersion: schemeData.version,
  };
}

/**
 * Save conversation state.
 */

export function saveSession(sessionId: string, state: ConversationState): void {
  sessions.set(sessionId, state);
}


/**
 * Process a user message and return the response.
 *
 * Browser requests carry the answers in each turn so serverless instances
 * can evaluate the same conversation independently.
 */
export async function processMessage(
  sessionId: string,
  message: string,
  language: LanguageCode = 'ta',
  answers?: { state?: string; age?: number },
): Promise<ChatResponse> {
  let state = answers ? mergeFacts(newSession(sessionId), answers) : loadSession(sessionId);
  const persist = () => {
    if (!answers) saveSession(sessionId, state);
  };
  
  state.language = language;

  const normalized = message.replace(/[௦-௯]/g, digit => String(digit.charCodeAt(0) - 0x0BE6));
  const msgLower = normalized.toLowerCase().trim();

  // Check for restart
  if (['restart', 'start over', 'மீண்டும் தொடங்கு'].includes(msgLower)) {
    state = {
      ...state,
      facts: {},
      currentStep: 'intent_discovery',
      missingFields: [],
      lastEligibility: null,
    };
    persist();
    return {
      response: getQuestionForField('state', language),
      state: { ...state },
      status: 'needs_information',
      nextField: 'state',
    };
  }

  if (/^(தெரியவில்லை|தெரியல|i don['’]t know|not sure)[.!]?$/.test(msgLower)) {
    state.currentStep = 'eligibility_result';
    state.lastEligibility = null;
    persist();
    return {
      response: language === 'ta'
        ? 'பரவாயில்லை. இந்தத் தகவல் இல்லாமல் தகுதியைச் சொல்ல முடியாது. அடுத்து என்று சொல்லுங்கள். என்ன எடுத்துச் செல்ல வேண்டும் என்று சொல்கிறேன்.'
        : 'That is okay. I cannot check without that answer. You can still see what to take and where to ask.',
      state,
      status: 'undetermined',
    };
  }

  const supportedInput = extractWithKeywords(normalized, state.schemeId, language);
  if (supportedInput.intent === 'ask_documents') return showDocuments(state, language);
  if (supportedInput.intent === 'ask_how_to_apply') return showApplicationGuidance(state, language);

  const isAgeAnswer = state.facts.state !== undefined;
  const extracted = supportedInput.extractedFacts;
  if (isAgeAnswer && /^\d{1,3}[.!]?$/.test(msgLower)) {
    extracted.age = parseInt(msgLower, 10);
  }

  if (!Object.keys(extracted).length && process.env.AWS_BEARER_TOKEN_BEDROCK) {
    try {
      const result = await extractIntentAndFacts(message, language, state.schemeId || undefined);
      if (result.intent === 'ask_documents') return showDocuments(state, language);
      if (result.intent === 'ask_how_to_apply') return showApplicationGuidance(state, language);
      extracted.state = result.extractedFacts.state;
      extracted.age = result.extractedFacts.age;
    } catch {
      // Continue with the current question if the provider is unavailable.
    }
  }

  state = mergeFacts(state, extracted);
  const result = evaluateEligibility(state.facts, schemeData as unknown as Scheme);
  const nextField = result.missingFields[0];
  state.currentStep = nextField ? 'collecting_facts' : 'eligibility_result';
  state.missingFields = [...new Set(result.missingFields)];
  state.lastEligibility = nextField ? null : { ...result, status: 'undetermined' };
  persist();

  return nextField
    ? { response: getQuestionForField(nextField, language), state, status: 'needs_information', nextField }
    : showEligibilityResult(state, result, language);
}

/**
 * Generate a question for a specific field in the user's language.
 */
function getQuestionForField(field: string, language: LanguageCode): string {
  const questions: Record<string, Partial<Record<LanguageCode, string>>> = {
    state: {
      ta: 'நீங்கள் எந்த மாநிலத்தில் இருக்கிறீர்கள்? மாநிலத்தின் பெயரைச் சொல்லுங்கள்.',
      en: 'Which state do you live in?',
      hi: 'आप किस राज्य में रहते हैं?',
      te: 'మీరు ఏ రాష్ట్రంలో నివసిస్తున్నారు?',
    },
    age: {
      ta: 'உங்களுக்கு எத்தனை வயது? வயதை மட்டும் சொல்லுங்கள்.',
      en: 'How old are you?',
      hi: 'आपकी आयु क्या है?',
      te: 'మీ వయస్సు ఎంత?',
    },
  };

  const question = questions[field]?.[language] ?? questions[field]?.en;
  if (question) return question;

  // Fallback generic question
  return language === 'ta'
    ? `உங்கள் ${field} என்ன?`
    : `What is your ${field}?`;
}

/**
 * Show eligibility result with scheme information.
 */
function showEligibilityResult(
  state: ConversationState,
  result: EligibilityResult,
  language: LanguageCode
): ChatResponse {
  const meetsBasics = result.status === 'eligible';
  const response = language === 'ta'
    ? meetsBasics
      ? 'உங்கள் வயதும் நீங்கள் வசிக்கும் இடமும் இந்தத் திட்டத்துக்குப் பொருந்துகின்றன. உங்கள் குடும்பத்துக்கு பணம் கிடைக்குமா என்பதை அரசு பார்த்துச் சொல்லும். அடுத்து என்று சொல்லுங்கள். என்ன எடுத்துச் செல்ல வேண்டும் என்று சொல்கிறேன்.'
      : 'இந்தத் திட்டத்துக்கு உங்கள் வயதோ, நீங்கள் வசிக்கும் இடமோ பொருந்தவில்லை. உங்களுக்கு என்ன உதவி கிடைக்கும் என்று அருகிலுள்ள இ-சேவை மையத்தில் கேட்கலாம்.'
    : meetsBasics
      ? 'You meet the basic age and residence checks. The government verifies the full household criteria.'
      : 'Your answers did not pass the basic age or residence check. Confirm the current rules with a government service centre.';

  return { response, state, status: 'undetermined', eligibilityResult: state.lastEligibility ?? undefined };
}

function showDocuments(state: ConversationState, language: LanguageCode): ChatResponse {
  const tamil = language === 'ta';
  const intro = tamil
    ? 'போன முறை விண்ணப்பம் வாங்கியபோது இந்த நான்கு ஆவணங்களைக் கேட்டார்கள். இப்போது என்ன வேண்டும் என்று இ-சேவை மையத்தில் கேட்டுத் தெரிந்துகொள்ளுங்கள்.'
    : 'Documents requested at previous enrollment camps. Confirm the current requirements with a government service centre.';
  const documents = schemeData.requiredDocuments.map(doc => tamil ? doc.localizedNames.ta : doc.name);
  return {
    response: [intro, ...documents, ...(tamil ? ['எங்கே போக வேண்டும் என்று கேட்க, அடுத்து என்று சொல்லுங்கள்.'] : [])].join('\n'),
    state: { ...state, currentStep: 'documents' },
    status: 'needs_information',
  };
}

function showApplicationGuidance(state: ConversationState, language: LanguageCode): ChatResponse {
  return {
    response: language === 'ta'
      ? 'உங்கள் ஊருக்கு அருகில் உள்ள அரசு இ-சேவை மையத்துக்குப் போங்கள். அங்கே “மகளிர் உரிமைத்தொகைக்கு இப்போது விண்ணப்பிக்கலாமா?” என்று கேளுங்கள். எங்கே போக வேண்டும், என்ன எடுத்துச் செல்ல வேண்டும் என்று அவர்கள் சொல்வார்கள். ஏற்கெனவே விண்ணப்பித்திருந்தால், உங்கள் விண்ணப்பம் என்ன ஆனது என்றும் கேட்கலாம்.'
      : 'Ask your nearest e-Sevai centre whether applications are open and where to submit one. You can check application status through e-Sevai.',
    state: { ...state, currentStep: 'application_guidance' },
    status: 'needs_information',
  };
}

function mergeFacts(state: ConversationState, answers: Record<string, unknown>): ConversationState {
  const facts = { ...state.facts };
  const region = coerceFactValue('state', answers.state);
  if (typeof region === 'string') facts.state = region as NonNullable<ConversationState['facts']['state']>;
  if (typeof answers.age === 'number' && Number.isInteger(answers.age) && answers.age >= 0 && answers.age <= 150) {
    facts.age = answers.age;
  }
  return { ...state, facts };
}

// Exported for testing
export function extractWithKeywords(message: string, currentSchemeId: string | null, language: LanguageCode) {
  const msgLower = message.toLowerCase();
  const facts: { state?: string; age?: number } = {};

  // age
  const ageMatch = message.match(/\b(\d{1,3})\s*(வயது|வயசு|-?years?\b)/i);
  if (ageMatch && ageMatch[1]) {
    facts.age = parseInt(ageMatch[1], 10);
  }

  // state - Tamil Nadu
  if (/தமிழ்\s*நா(?:டு|ட்டில்)|\btamil\s*nadu\b/.test(msgLower) || msgLower.trim() === 'tn') {
    facts.state = 'TN';
  }
  // Other states
  const stateNames: Record<string, string> = {
    'கேரளா': 'KL', 'கர்நாடகா': 'KA', 'ஆந்திரா': 'AP',
    'andhra': 'AP', 'telangana': 'TS', 'karnataka': 'KA', 'kerala': 'KL',
    'maharashtra': 'MH', 'gujarat': 'GJ', 'delhi': 'DL', 'uttar': 'UP',
    'west bengal': 'WB', 'bihar': 'BR', 'odisha': 'OD', 'chhattisgarh': 'CG',
    'haryana': 'HR', 'himachal': 'HP', 'punjab': 'PB', 'rajasthan': 'RJ',
  };
  for (const [key, val] of Object.entries(stateNames)) {
    if (msgLower.includes(key)) {
      facts.state = val;
      break;
    }
  }

  // Determine intent
  let intent: string = 'eligibility';

  // Check for women's assistance request
  if (msgLower.includes('பெண்குக்கான') || msgLower.includes('பெண்களுக்கான') || msgLower.includes('பெண் திட்ட') || msgLower.includes('women') || msgLower.includes('பெண் உதவி')) {
    if (currentSchemeId) {
      intent = 'eligibility';
    } else {
      intent = 'find_scheme';
    }
  }

  // Check for documents or application help
  if (msgLower.includes('ஆவண') || msgLower.includes('documents') || msgLower.includes('தாக்கல்')) {
    intent = 'ask_documents';
  }
  if (msgLower.includes('விண்ணப்பிப்பது') || msgLower.includes('how to apply') || msgLower.includes('application')) {
    intent = 'ask_how_to_apply';
  }

  return { extractedFacts: facts, nextQuestion: '', intent };
}
