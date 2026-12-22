import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { env } from '../config/env.js';

const stats = {
  totalCalls: 0,
  geminiCalls: 0,
  groqCalls: 0,
  failures: 0,
  lastProvider: null,
};

let customProviders = null;

/**
 * Allows tests to inject mock Gemini/Groq handlers or reset to defaults.
 */
export function setAiProvidersForTest(providers = null) {
  customProviders = providers;
}

export function resetAiStats() {
  stats.totalCalls = 0;
  stats.geminiCalls = 0;
  stats.groqCalls = 0;
  stats.failures = 0;
  stats.lastProvider = null;
}

export function getAiStats() {
  return { ...stats };
}

function withTimeout(promise, timeoutMs, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
}

async function invokeGemini(prompt, { systemPrompt, model, timeoutMs }) {
  if (customProviders?.gemini) {
    return withTimeout(
      customProviders.gemini(prompt, { systemPrompt, model }),
      timeoutMs,
      'Gemini'
    );
  }

  const apiKey = env.geminiApiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const ai = new GoogleGenAI({ apiKey });
  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
  const response = await withTimeout(
    ai.models.generateContent({
      model: model || env.geminiModel,
      contents: fullPrompt,
    }),
    timeoutMs,
    'Gemini'
  );

  const text = (response?.text || '').trim();
  if (!text) throw new Error('Empty Gemini response');
  return text;
}

async function invokeGroq(prompt, { systemPrompt, model, timeoutMs }) {
  if (customProviders?.groq) {
    return withTimeout(
      customProviders.groq(prompt, { systemPrompt, model }),
      timeoutMs,
      'Groq'
    );
  }

  const apiKey = env.groqApiKey;
  if (!apiKey || apiKey === 'your_groq_api_key_here') {
    throw new Error('GROQ_API_KEY not configured');
  }

  const groq = new Groq({ apiKey });
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  const completion = await withTimeout(
    groq.chat.completions.create({
      model: model || env.groqModel,
      messages,
      temperature: 0.3,
    }),
    timeoutMs,
    'Groq'
  );

  const text = (completion?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Empty Groq response');
  return text;
}

/**
 * Centralized LLM gateway: tries Gemini (model from env), falls back to Groq,
 * enforces timeout, and tracks call counts.
 */
export async function callLLM(
  prompt,
  { systemPrompt = '', timeoutMs = 4000, geminiModel, groqModel } = {}
) {
  stats.totalCalls += 1;

  try {
    stats.geminiCalls += 1;
    const text = await invokeGemini(prompt, {
      systemPrompt,
      model: geminiModel || env.geminiModel,
      timeoutMs,
    });
    stats.lastProvider = 'gemini';
    return { text, provider: 'gemini' };
  } catch (geminiErr) {
    try {
      stats.groqCalls += 1;
      const text = await invokeGroq(prompt, {
        systemPrompt,
        model: groqModel || env.groqModel,
        timeoutMs,
      });
      stats.lastProvider = 'groq';
      return { text, provider: 'groq' };
    } catch (groqErr) {
      stats.failures += 1;
      stats.lastProvider = 'none';
      throw new Error(
        `All LLM providers failed (${geminiErr.message}; ${groqErr.message})`
      );
    }
  }
}
