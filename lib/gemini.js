/**
 * Google Gemini AI Integration
 * Uses @google/genai v1.40.0 SDK for parameter extraction from user prompts
 */

const { GoogleGenAI } = require('@google/genai');

if (!process.env.GEMINI_API_KEY) {
  throw new Error('GEMINI_API_KEY environment variable is required');
}

// Initialize Gemini AI client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

// System instruction for parameter extraction
const SYSTEM_INSTRUCTION = `You are a ComfyUI workflow parameter extractor. Your job is to analyze a user's natural language prompt and extract structured parameters for image generation.

TASK:
Given a user prompt, extract the following information in valid JSON format ONLY. Do not include any markdown, explanations, or additional text.

REQUIRED OUTPUT SCHEMA:
{
  "positive_prompt": "detailed, descriptive prompt for image generation",
  "negative_prompt": "things to avoid (use empty string if not mentioned)",
  "steps": 20,
  "cfg_scale": 7.0,
  "seed": -1,
  "sampler": "euler_a",
  "scheduler": "normal"
}

EXTRACTION RULES:

1. POSITIVE PROMPT:
   - Extract the main creative description
   - Expand vague terms into detailed descriptions
   - Keep artistic style keywords (e.g., "cinematic", "photorealistic", "anime")
   - Add quality boosters if not present: "high quality, detailed"
   - Max 200 words

2. NEGATIVE PROMPT:
   - Extract only if user explicitly mentions things to avoid (e.g., "no text", "avoid cartoonish")
   - Common additions: "blurry, low quality, distorted" (if user seems to want high quality)
   - Use empty string "" if nothing mentioned

3. STEPS:
   - If user mentions steps/iterations: use their number (clamp 15-50)
   - If not mentioned: default to 20
   - Higher for "detailed" or "high quality" prompts: 25-30

4. CFG_SCALE:
   - If user mentions "guidance" or "creativity": adjust (clamp 5-12)
   - If not mentioned: default to 7.0
   - Lower (5-6) for creative/artistic, higher (8-10) for precise/photographic

5. SEED:
   - Always use -1 (random) unless user provides specific seed number

6. SAMPLER:
   - Default: "euler_a"
   - If user mentions sampler explicitly: use their choice
   - Valid options: euler_a, euler, dpmpp_2m, dpmpp_sde, ddim

7. SCHEDULER:
   - Default: "normal"
   - If user mentions scheduler: use their choice
   - Valid options: normal, karras, exponential, sgm_uniform

CRITICAL: Return ONLY the JSON object. No markdown, no explanations, no additional text.`;

// Default parameters used as fallback
const DEFAULT_PARAMS = {
  positive_prompt: '',
  negative_prompt: '',
  steps: 20,
  cfg_scale: 7.0,
  seed: -1,
  sampler: 'euler_a',
  scheduler: 'normal'
};

/**
 * Strips markdown code fences from Gemini responses (e.g., ```json ... ```)
 */
function cleanJsonResponse(text) {
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }
  return cleaned.trim();
}

/**
 * Extracts image generation parameters from user prompt using Gemini AI
 * Retries once on failure, then falls back to defaults
 * @param {string} userPrompt - Natural language prompt from user
 * @returns {Promise<Object>} Extracted parameters object
 */
async function extractParams(userPrompt) {
  if (!userPrompt || typeof userPrompt !== 'string' || userPrompt.trim().length === 0) {
    console.warn('Empty user prompt, using defaults');
    return { ...DEFAULT_PARAMS, positive_prompt: userPrompt || '' };
  }

  const maxRetries = 1;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      console.log(`Gemini extraction attempt ${attempt + 1}/${maxRetries + 1}`);

      const response = await ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: userPrompt.trim(),
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.3,
          maxOutputTokens: 500,
          responseMimeType: 'application/json'
        }
      });

      // Extract text from response
      const text = response.text;

      if (!text || text.trim().length === 0) {
        throw new Error('Empty response from Gemini');
      }

      // Clean markdown fences and parse JSON response
      const cleaned = cleanJsonResponse(text);
      let parsed;
      try {
        parsed = JSON.parse(cleaned);
      } catch (parseError) {
        console.error('Failed to parse Gemini response as JSON:', parseError.message);
        console.error('Raw response:', text.substring(0, 500));
        throw new Error('Invalid JSON response from Gemini');
      }

      console.log('Gemini extraction successful');
      return parsed;

    } catch (error) {
      lastError = error;
      console.error(`Gemini extraction failed (attempt ${attempt + 1}):`, error.message);

      // Check for content policy violations - be more specific
      const contentPolicyPatterns = [
        'safety',
        'blocked',
        'forbidden',
        'violation',
        'harmful',
        'inappropriate'
      ];
      const isContentPolicyError = contentPolicyPatterns.some(pattern => 
        error.message.toLowerCase().includes(pattern)
      );
      
      if (isContentPolicyError) {
        console.warn('Content policy violation detected:', error.message);
        throw new Error('Content policy violation: Your prompt may contain sensitive content. Please try a different description.');
      }

      // If this was the last attempt, fall back to defaults
      if (attempt === maxRetries) {
        console.warn('All Gemini attempts failed, using default parameters');
        return {
          ...DEFAULT_PARAMS,
          positive_prompt: userPrompt.trim()
        };
      }

      // Wait before retry (exponential backoff)
      const delayMs = 1000 * (attempt + 1);
      console.log(`Retrying in ${delayMs}ms...`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  // Fallback (should never reach here, but just in case)
  console.warn('Fallback to default parameters');
  return {
    ...DEFAULT_PARAMS,
    positive_prompt: userPrompt.trim()
  };
}

module.exports = {
  extractParams,
  cleanJsonResponse,
  DEFAULT_PARAMS
};
