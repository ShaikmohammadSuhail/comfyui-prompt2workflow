/**
 * POST /api/generate-workflow
 * Main endpoint: extracts parameters from user prompt via Gemini,
 * enhances prompt with technical details, injects into template, saves to database, returns result.
 */

const { verifyAuth } = require('../lib/auth');
const { supabase } = require('../lib/supabase');
const { extractParams } = require('../lib/gemini');
const { validateExtractedParams, injectParams } = require('../lib/validate');
const { enhancePromptText } = require('../lib/enhance');
const { generateRecommendation } = require('../lib/recommendations');

module.exports = async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const startTime = Date.now();
  try {
    // 1. Verify authentication
    let user;
    try {
      user = await verifyAuth(req);
    } catch (authError) {
      console.error('Auth error:', authError.message);
      return res.status(401).json({ error: authError.message });
    }
    console.log(`[generate-workflow] Auth verified in ${Date.now() - startTime}ms`);

    // 2. Validate request body
    const { template_id, user_prompt, hardware_profile } = req.body;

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
      console.error('Template fetch error:', fetchError?.message || 'Not found', 'template_id:', template_id);
      return res.status(404).json({ error: 'Workflow template not found or inactive' });
    }
    console.log(`[generate-workflow] Template fetched: ${template.name} (${template.model_type}) in ${Date.now() - startTime}ms`);

    // 4. Extract parameters AND enhance prompt in parallel
    const trimmedPrompt = user_prompt.trim();

    const [extractionResult, enhancementResult] = await Promise.allSettled([
      (async () => {
        const rawParams = await extractParams(trimmedPrompt);
        return validateExtractedParams(rawParams);
      })(),
      enhancePromptText(trimmedPrompt, template.model_type),
    ]);

    // Extraction is critical — fail if it fails
    if (extractionResult.status === 'rejected') {
      const geminiError = extractionResult.reason;
      console.error('Gemini extraction error:', geminiError.message);

      if (geminiError.message.includes('Content policy violation')) {
        return res.status(400).json({ error: geminiError.message });
      }

      return res.status(500).json({ error: 'Failed to process prompt. Please try again.' });
    }

    const extractedParams = extractionResult.value;
    console.log(`[generate-workflow] Params extracted in ${Date.now() - startTime}ms:`, {
      positiveLength: extractedParams.positive_prompt.length,
      steps: extractedParams.steps,
      cfg: extractedParams.cfg_scale,
    });

    // Enhancement is non-critical — fall back to extractedParams.positive_prompt
    let enhancedPrompt = extractedParams.positive_prompt;
    let technicalDetails = {};
    let enhancementsAdded = [];

    if (enhancementResult.status === 'fulfilled') {
      const enh = enhancementResult.value;
      enhancedPrompt = enh.enhanced_prompt || enhancedPrompt;
      technicalDetails = enh.technical_details || {};
      enhancementsAdded = enh.enhancements_added || [];
      console.log('Prompt enhancement successful');
    } else {
      console.warn('Prompt enhancement failed, using extraction result:', enhancementResult.reason?.message);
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
        user_prompt: trimmedPrompt,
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

    // 7. Generate hardware-based recommendations
    const recommendation = generateRecommendation(hardware_profile, extractedParams, template.model_type);
    console.log('Recommendation generated:', recommendation ? 'Yes' : 'No');

    // 8. Return success response
    console.log(`[generate-workflow] Complete in ${Date.now() - startTime}ms, workflow_id: ${savedWorkflow.id}`);
    return res.status(200).json({
      workflow_id: savedWorkflow.id,
      original_prompt: trimmedPrompt,
      enhanced_prompt: enhancedPrompt,
      technical_details: technicalDetails,
      enhancements_added: enhancementsAdded,
      extracted_params: extractedParams,
      workflow_json: workflowJson,
      recommendation: recommendation
    });

  } catch (error) {
    console.error('Unexpected error in generate-workflow:', error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
};
