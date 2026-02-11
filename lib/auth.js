/**
 * Authentication Middleware
 * Verifies Supabase JWT tokens from Authorization header
 */

const { createClient } = require('@supabase/supabase-js');

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Missing required Supabase environment variables');
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Verifies JWT token and returns user object
 * @param {Object} req - HTTP request object
 * @returns {Promise<Object>} User object from Supabase auth
 * @throws {Error} If token is missing, invalid, or expired
 */
async function verifyAuth(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader) {
    throw new Error('Missing authorization header');
  }

  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Invalid authorization header format. Expected: Bearer <token>');
  }

  const token = authHeader.replace('Bearer ', '');

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error) {
      console.error('Auth verification error:', error.message);
      throw new Error('Invalid or expired token');
    }

    if (!user) {
      throw new Error('User not found');
    }

    return user;
  } catch (error) {
    // Re-throw known auth errors with their specific messages
    if (error.message === 'Invalid or expired token' || error.message === 'User not found') {
      throw error;
    }
    console.error('verifyAuth exception:', error.message);
    throw new Error('Authentication failed');
  }
}

module.exports = { verifyAuth };
