/**
 * Shared prompt enhancement module.
 * Uses Gemini to transform simple user prompts into detailed,
 * professional prompts with camera angles, lighting, lens specs, etc.
 */

const { GoogleGenAI } = require('@google/genai');
const { cleanJsonResponse } = require('./gemini');

if (!process.env.GEMINI_API_KEY) {
  throw new Error('GEMINI_API_KEY environment variable is required');
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const ENHANCEMENT_INSTRUCTION = `You are an expert prompt engineer specializing in AI image generation. Your task is to enhance user prompts by adding technical details, artistic direction, and quality specifications.

TASK:
Take the user's simple prompt and transform it into a detailed, professional prompt optimized for AI image generation. Return your response in valid JSON format ONLY.

ENHANCEMENT GUIDELINES:

1. SCENE DESCRIPTION:
   - Expand vague descriptions into vivid, detailed imagery
   - Add context (time of day, location, atmosphere)
   - Specify subject details (clothing, expressions, poses)

2. LIGHTING SPECIFICATIONS:
   - Specify lighting direction (30 degrees, 45 degrees, etc.)
   - Add lighting types (softbox, natural light, golden hour, etc.)
   - Include atmospheric effects (volumetric fog, rays, etc.)

3. CAMERA TECHNICAL DETAILS:
   - Camera angle (eye-level, low angle, high angle, dutch angle)
   - Lens specifications (50mm, 85mm, wide angle, etc.)
   - Depth of field (shallow DOF, deep focus, bokeh)
   - Shot composition (close-up, medium shot, wide shot)

4. QUALITY SPECIFICATIONS:
   - Add resolution markers (4K, 8K, UHD)
   - Quality descriptors (masterpiece, best quality, highly detailed)
   - Rendering style (photorealistic, cinematic, hyper-realistic)

5. STYLE AND MOOD:
   - Artistic style references
   - Color grading (warm tones, cool tones, desaturated)
   - Overall mood and atmosphere

EXAMPLE TRANSFORMATIONS:

Input: "a boy in Indian outfit"
Enhanced: "A young boy wearing an elegant Indian kurta with matching pyjamas, standing confidently at a beautiful engagement ceremony. Golden afternoon light streaming from 30-degree angle creates soft shadows. Shot with 85mm lens at f/1.8 for beautiful bokeh. 8K resolution, photorealistic, highly detailed fabric textures, intricate embroidery visible, traditional Indian village background with decorative lights, warm color grading, cinematic composition, masterpiece quality"

Input: "sunset beach"
Enhanced: "Breathtaking tropical beach at golden hour sunset, vibrant orange and pink sky reflecting on calm turquoise waters. Shot with wide-angle lens at 24mm, low angle composition. Warm volumetric lighting from setting sun at 45-degree angle. 8K UHD resolution, photorealistic, cinematic color grading, detailed sand textures with footprints, palm trees silhouetted against colorful sky, serene atmosphere, professional photography, masterpiece quality"

REQUIRED OUTPUT FORMAT:
{
  "original_prompt": "the exact user input",
  "enhanced_prompt": "the detailed enhanced version",
  "technical_details": {
    "lighting_angle": "description of light direction",
    "camera_angle": "camera perspective",
    "lens": "lens specification",
    "resolution": "4K/8K/etc"
  },
  "enhancements_added": ["list", "of", "enhancements", "made"]
}

IMPORTANT:
- Return ONLY the JSON object, no markdown, no explanations
- Ensure the enhanced prompt is detailed but concise (max 200 words)
- Keep the core subject and intent from the original prompt
- Add technical photography terms naturally
- Maintain cultural and contextual accuracy`;

/**
 * Enhance a user prompt with technical photography details via Gemini.
 * @param {string} userPrompt - The raw user prompt
 * @param {string} [modelType='sdxl'] - The target model type
 * @returns {Promise<{enhanced_prompt: string, technical_details: object, enhancements_added: string[]}>}
 */
async function enhancePromptText(userPrompt, modelType) {
  const trimmed = userPrompt.trim();

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: trimmed,
      config: {
        systemInstruction: ENHANCEMENT_INSTRUCTION,
        temperature: 0.7,
        maxOutputTokens: 1000,
        responseMimeType: 'application/json',
      },
    });

    const text = response.text;
    if (!text || text.trim().length === 0) {
      throw new Error('Empty response from Gemini');
    }

    const cleaned = cleanJsonResponse(text);
    const result = JSON.parse(cleaned);

    if (!result.enhanced_prompt) {
      result.enhanced_prompt = `${trimmed}, highly detailed, 8K resolution, photorealistic, professional quality`;
    }
    if (!result.original_prompt) {
      result.original_prompt = trimmed;
    }

    return result;
  } catch (err) {
    console.error('enhancePromptText error:', err.message);

    return {
      original_prompt: trimmed,
      enhanced_prompt: `${trimmed}, highly detailed, 8K resolution, photorealistic, cinematic lighting, professional photography, masterpiece quality, sharp focus, intricate details`,
      technical_details: {
        lighting_angle: '45-degree natural lighting',
        camera_angle: 'eye-level composition',
        lens: '85mm portrait lens',
        resolution: '8K UHD',
      },
      enhancements_added: [
        'added quality descriptors',
        'added resolution markers',
        'added lighting details',
      ],
    };
  }
}

module.exports = { enhancePromptText, ENHANCEMENT_INSTRUCTION };
