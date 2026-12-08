import type { NextRequest } from 'next/server';
import { processMessage } from '@/src/server/conversation/service';
import { isLanguageCode } from '@/src/types/language';

export async function POST(request: NextRequest): Promise<Response> {
  const body = await request.json().catch(() => null);
  const { sessionId, message, language = 'ta', answers } = body ?? {};
  if (
    typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 120 ||
    typeof message !== 'string' || !message.trim() || message.length > 2000 ||
    !isLanguageCode(language) ||
    (answers !== undefined && (!answers || typeof answers !== 'object' || Array.isArray(answers)))
  ) {
    return Response.json({ error: 'Invalid chat input' }, { status: 400 });
  }

  try {
    return Response.json(await processMessage(sessionId, message, language, answers));
  } catch (error) {
    console.error('Chat API error:', error);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}
