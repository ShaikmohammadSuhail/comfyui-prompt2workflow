/**
 * POST /api/community/review
 * Admin endpoint to approve or reject community workflow submissions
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
    if (!adminUserId || user.id !== adminUserId) {
      return res.status(403).json({ error: 'Access denied. Admin privileges required.' });
    }

    // 3. Validate request body
    const { submission_id, action, admin_notes } = req.body;

    if (!submission_id || typeof submission_id !== 'string') {
      return res.status(400).json({ error: 'submission_id is required' });
    }

    if (!action || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }

    // 4. Fetch submission
    const { data: submission, error: fetchError } = await supabase
      .from('community_workflows')
      .select('*')
      .eq('id', submission_id)
      .single();

    if (fetchError || !submission) {
      console.error('Submission fetch error:', fetchError?.message);
      return res.status(404).json({ error: 'Submission not found' });
    }

    // 5. Process action
    if (action === 'approve') {
      // Create template from submission
      const { data: template, error: templateError } = await supabase
        .from('workflow_templates')
        .insert({
          name: submission.name,
          model_type: submission.model_type,
          description: submission.description,
          template_json: submission.workflow_json,
          is_active: true,
          source: 'community',
          submitted_by: submission.user_id
        })
        .select('id')
        .single();

      if (templateError) {
        console.error('Template creation error:', templateError.message);
        return res.status(500).json({ error: 'Failed to create template' });
      }

      // Update submission status
      const { error: updateError } = await supabase
        .from('community_workflows')
        .update({
          status: 'approved',
          admin_notes: admin_notes || null,
          reviewed_at: new Date().toISOString(),
          reviewed_by: user.id
        })
        .eq('id', submission_id);

      if (updateError) {
        console.error('Submission update error:', updateError.message);
      }

      return res.status(200).json({
        message: 'Submission approved and template created',
        template_id: template.id
      });

    } else {
      // Reject submission
      const { error: updateError } = await supabase
        .from('community_workflows')
        .update({
          status: 'rejected',
          admin_notes: admin_notes || null,
          reviewed_at: new Date().toISOString(),
          reviewed_by: user.id
        })
        .eq('id', submission_id);

      if (updateError) {
        console.error('Submission update error:', updateError.message);
        return res.status(500).json({ error: 'Failed to reject submission' });
      }

      return res.status(200).json({ message: 'Submission rejected' });
    }

  } catch (error) {
    console.error('Unexpected error:', error);
    return res.status(500).json({ error: 'An unexpected error occurred' });
  }
};
