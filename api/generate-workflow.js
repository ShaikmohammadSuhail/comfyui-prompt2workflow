/**
 * POST /api/generate-workflow
 * Main endpoint: extracts parameters from user prompt via Gemini,
 * injects into workflow template, saves to database, returns result
 */

const { verifyAuth } = require('../lib/auth');
const { supabase } = require('../lib/supabase');
const { extractParams } = require('../lib/gemini');
const { validateExtractedParams, injectParams } = require('../lib/validate');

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
    const { template_id, user_prompt } = req.body;

    if (!template_id || typeof template_id !== 'string') {
      return res.status(400).json({ error: 'template_id is required and must be a string' });
    }

    if (!user_prompt || typeof user_prompt !== 'string' || user_prompt.trim().length === 0) {
      return res.status(400).json({ error: 'user_prompt is required and must be a non-empty string' });
    }

    // 3. Fetch template from database
    const { data: template, error: fetchError } = await supabase
      .from('workflow_templates')
      .select('*')
      .eq('id', template_id)
      .eq('is_active', true)
      .single();

    if (fetchError || !template) {
      console.error('Template fetch error:', fetchError?.message || 'Not found');
      return res.status(404).json({ error: 'Workflow template not found or inactive' });
    }

    // 4. Extract parameters using Gemini (with retry and fallback)
    let extractedParams;
    try {
      const rawParams = await extractParams(user_prompt.trim());
      extractedParams = validateExtractedParams(rawParams);
      console.log('Parameters extracted and validated:', extractedParams);
    } catch (geminiError) {
      console.error('Gemini extraction error:', geminiError.message);

      // Check for content policy violation
      if (geminiError.message.includes('content we can\'t process')) {
        return res.status(400).json({ error: geminiError.message });
      }

      // For other errors, this shouldn't happen as extractParams has built-in fallback
      return res.status(500).json({ error: 'Failed to process prompt. Please try again.' });
    }

    // 5. Inject parameters into template
    let workflowJson;
    try {
      workflowJson = injectParams(template.template_json, extractedParams);
      console.log('Parameters injected into template');
    } catch (injectionError) {
      console.error('Parameter injection error:', injectionError.message);
      return res.status(500).json({ error: 'Failed to generate workflow. Template may be invalid.' });
    }

    // 6. Save to database
    const { data: savedWorkflow, error: saveError } = await supabase
      .from('generated_workflows')
      .insert({
        user_id: user.id,
        template_id: template.id,
        user_prompt: user_prompt.trim(),
        extracted_params: extractedParams,
        workflow_json: workflowJson,
        template_name: template.name
      })
      .select('id')
      .single();

    if (saveError || !savedWorkflow) {
      console.error('Database save error:', saveError?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to save workflow. Please try again.' });
    }

    // 7. Return success response
    console.log(`Workflow generated successfully: ${savedWorkflow.id}`);
    return res.status(200).json({
      workflow_id: savedWorkflow.id,
      workflow_json: workflowJson
    });

  } catch (error) {
    // Catch-all error handler
    console.error('Unexpected error in generate-workflow:', error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
};
