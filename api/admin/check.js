/**
 * GET /api/admin/check
 * Returns whether the authenticated user is an admin.
 * Returns { isAdmin: true/false } — never 403, so frontend handles gracefully.
 */

const { verifyAuth } = require('../../lib/auth');

// Admin UUID provided by user - MUST be set in environment variables
const ADMIN_USER_ID = process.env.ADMIN_USER_ID;

module.exports = async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const user = await verifyAuth(req);
    
    console.log('=== ADMIN CHECK DEBUG ===');
    console.log('User ID from token:', user.id);
    console.log('ADMIN_USER_ID env:', process.env.ADMIN_USER_ID);
    console.log('Match?', user.id === process.env.ADMIN_USER_ID);
    console.log('NODE_ENV:', process.env.NODE_ENV);
    console.log('=========================');
    
    // Check if ADMIN_USER_ID is configured
    if (!process.env.ADMIN_USER_ID) {
      console.error('ADMIN_USER_ID environment variable is not set');
      return res.status(200).json({ 
        isAdmin: false, 
        error: 'Admin not configured',
        debug: {
          userId: user.id,
          message: 'Please set ADMIN_USER_ID environment variable to your UUID'
        }
      });
    }
    
    const isAdmin = user.id === process.env.ADMIN_USER_ID;
    
    // Debug logging
    if (!isAdmin) {
      console.log(`Admin check failed: User ${user.id} != Admin ${process.env.ADMIN_USER_ID}`);
    } else {
      console.log(`Admin access granted to: ${user.id}`);
    }
    
    return res.status(200).json({
      isAdmin,
      userId: user.id
    });
  } catch (authError) {
    console.error('Auth error:', authError.message);
    return res.status(200).json({ isAdmin: false, error: 'Authentication failed' });
  }
};
