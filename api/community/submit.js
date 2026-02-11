/**
 * POST /api/community/submit
 * Allows users to submit workflows to the community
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

    // 2. Validate request body
    const { name, description, model_type, workflow_json } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ error: 'name is required' });
    }

    if (!description || typeof description !== 'string') {
      return res.status(400).json({ error: 'description is required' });
    }

    if (!model_type || !['sdxl', 'flux_dev'].includes(model_type)) {
      return res.status(400).json({ error: 'model_type must be sdxl or flux_dev' });
    }

    if (!workflow_json || typeof workflow_json !== 'object') {
      return res.status(400).json({ error: 'workflow_json is required and must be an object' });
    }

    // 3. Insert submission
    const { data: submission, error } = await supabase
      .from('community_workflows')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description.trim(),
        model_type,
        workflow_json,
        status: 'pending'
      })
      .select('id')
      .single();

    if (error || !submission) {
      console.error('Database error:', error?.message);
      return res.status(500).json({ error: 'Failed to submit workflow' });
    }

    // 4. Return success
    return res.status(201).json({
      id: submission.id,
      message: 'Workflow submitted for review'
    });

  } catch (error) {
    console.error('Unexpected error:', error);
    return res.status(500).json({ error: 'An unexpected error occurred' });
  }
};
