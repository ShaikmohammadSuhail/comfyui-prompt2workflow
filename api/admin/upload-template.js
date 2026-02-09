/**
 * POST /api/admin/upload-template
 * Admin-only endpoint to upload new workflow templates
 */

const { verifyAuth } = require('../../lib/auth');
const { supabase } = require('../../lib/supabase');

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

    // 2. Check admin authorization
    const adminUserId = process.env.ADMIN_USER_ID;
    if (!adminUserId) {
      console.error('ADMIN_USER_ID environment variable not set');
      return res.status(500).json({ error: 'Server configuration error' });
    }

    if (user.id !== adminUserId) {
      console.warn(`Unauthorized admin access attempt by user: ${user.id}`);
      return res.status(403).json({ error: 'Access denied. Admin privileges required.' });
    }

    // 3. Validate request body
    const { name, model_type, description, template_json } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ error: 'name is required and must be a non-empty string' });
    }

    const validModelTypes = ['sdxl', 'flux_dev'];
    if (!model_type || !validModelTypes.includes(model_type)) {
      return res.status(400).json({
        error: `model_type must be one of: ${validModelTypes.join(', ')}`
      });
    }

    if (!description || typeof description !== 'string' || description.trim().length === 0) {
      return res.status(400).json({ error: 'description is required and must be a non-empty string' });
    }

    if (!template_json || typeof template_json !== 'object' || Array.isArray(template_json)) {
      return res.status(400).json({ error: 'template_json is required and must be a valid object' });
    }

    // 4. Check for placeholder presence (warn if missing, but allow upload)
    const templateString = JSON.stringify(template_json);
    if (!templateString.includes('{{positive_prompt}}')) {
      console.warn('Template does not contain {{positive_prompt}} placeholder');
    }

    // 5. Insert template into database
    const { data: insertedTemplate, error: insertError } = await supabase
      .from('workflow_templates')
      .insert({
        name: name.trim(),
        model_type,
        description: description.trim(),
        template_json,
        is_active: true
      })
      .select('id')
      .single();

    if (insertError || !insertedTemplate) {
      console.error('Database insert error:', insertError?.message || 'Unknown error');
      return res.status(500).json({ error: 'Failed to upload template. Please try again.' });
    }

    // 6. Return success response
    console.log(`Template uploaded successfully: ${insertedTemplate.id}`);
    return res.status(201).json({
      id: insertedTemplate.id,
      message: 'Template uploaded successfully'
    });

  } catch (error) {
    // Catch-all error handler
    console.error('Unexpected error in upload-template:', error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
};
