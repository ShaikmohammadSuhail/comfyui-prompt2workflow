/**
 * POST /api/enhance-prompt
 * Endpoint that takes a user prompt and returns AI-enhanced versions
 * Uses shared enhance module for Gemini-powered prompt refinement.
 */

const { verifyAuth } = require('../lib/auth');
const { enhancePromptText } = require('../lib/enhance');

module.exports = async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // 1. Verify authentication
    let user;
    try {
      user = await verifyAuth(req);
    } catch (authError) {
      console.error('Auth error:', authError.message);
      return res.status(401).json({ error: authError.message });
    }

    // 2. Validate request body
    const { user_prompt, model_type } = req.body;

    if (!user_prompt || typeof user_prompt !== 'string' || user_prompt.trim().length === 0) {
      return res.status(400).json({ error: 'user_prompt is required and must be a non-empty string' });
    }

    const effectiveModelType = model_type || 'sdxl';

    // 3. Enhance via shared module
    console.log('Enhancing prompt:', user_prompt.trim());
    const result = await enhancePromptText(user_prompt.trim(), effectiveModelType);
    console.log('Prompt enhancement successful');

    // 4. Return the enhancement result
    return res.status(200).json({
      success: true,
      original_prompt: result.original_prompt,
      enhanced_prompt: result.enhanced_prompt,
      technical_details: result.technical_details || {},
      enhancements_added: result.enhancements_added || [],
      model_type: effectiveModelType,
    });

  } catch (error) {
    console.error('Unexpected error in enhance-prompt:', error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
};
