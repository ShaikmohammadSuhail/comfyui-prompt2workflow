/**
 * GET /api/community/pending
 * Returns pending community workflow submissions for admin review
 */

const { verifyAuth } = require('../../lib/auth');
const { supabase } = require('../../lib/supabase');

module.exports = async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow GET
  if (req.method !== 'GET') {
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

    // 3. Fetch pending submissions
    const { data: submissions, error } = await supabase
      .from('community_workflows')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Database error:', error.message);
      return res.status(500).json({ error: 'Failed to fetch submissions' });
    }

    // 4. Return submissions
    return res.status(200).json({ submissions: submissions || [] });

  } catch (error) {
    console.error('Unexpected error:', error);
    return res.status(500).json({ error: 'An unexpected error occurred' });
  }
};
