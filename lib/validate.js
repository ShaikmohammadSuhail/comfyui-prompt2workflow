/**
 * Validation and Parameter Injection
 * Validates Gemini output and injects parameters into workflow templates
 */

/**
 * Escapes special characters in strings for safe JSON injection
 * Prevents JSON injection attacks
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
function escapeJsonString(str) {
  if (typeof str !== 'string') {
    return '';
  }

  return str
    .replace(/\\/g, '\\\\')   // Backslash
    .replace(/"/g, '\\"')      // Double quote
    .replace(/\n/g, '\\n')     // Newline
    .replace(/\r/g, '\\r')     // Carriage return
    .replace(/\t/g, '\\t')     // Tab
    .replace(/\f/g, '\\f')     // Form feed
    .replace(/[\b]/g, '\\b');  // Backspace (using character class)
}

/**
 * Validates and sanitizes parameters extracted by Gemini
 * @param {Object} output - Raw output from Gemini
 * @returns {Object} Validated and sanitized parameters
 * @throws {Error} If critical fields are missing
 */
function validateExtractedParams(output) {
  if (!output || typeof output !== 'object') {
    throw new Error('Invalid output: expected object');
  }

  const required = ['positive_prompt', 'negative_prompt', 'steps', 'cfg_scale', 'seed', 'sampler', 'scheduler'];

  for (const field of required) {
    if (!(field in output)) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  // Validate and sanitize positive_prompt
  if (typeof output.positive_prompt !== 'string' || output.positive_prompt.trim().length === 0) {
    throw new Error('positive_prompt must be a non-empty string');
  }
  output.positive_prompt = output.positive_prompt.trim();

  // Validate and sanitize negative_prompt
  if (typeof output.negative_prompt !== 'string') {
    output.negative_prompt = '';
  }
  output.negative_prompt = output.negative_prompt.trim();

  // Validate and clamp steps
  if (typeof output.steps !== 'number' || isNaN(output.steps)) {
    console.warn('Invalid steps value, using default: 20');
    output.steps = 20;
  }
  output.steps = Math.max(15, Math.min(50, Math.round(output.steps)));

  // Validate and clamp cfg_scale
  if (typeof output.cfg_scale !== 'number' || isNaN(output.cfg_scale)) {
    console.warn('Invalid cfg_scale value, using default: 7.0');
    output.cfg_scale = 7.0;
  }
  output.cfg_scale = Math.max(1, Math.min(20, output.cfg_scale));

  // Validate seed
  if (typeof output.seed !== 'number' || isNaN(output.seed)) {
    console.warn('Invalid seed value, using default: -1');
    output.seed = -1;
  }
  output.seed = Math.round(output.seed);

  // Validate sampler
  const validSamplers = ['euler_a', 'euler', 'dpmpp_2m', 'dpmpp_sde', 'ddim'];
  if (!validSamplers.includes(output.sampler)) {
    console.warn(`Invalid sampler "${output.sampler}", using default: euler_a`);
    output.sampler = 'euler_a';
  }

  // Validate scheduler
  const validSchedulers = ['normal', 'karras', 'exponential', 'sgm_uniform'];
  if (!validSchedulers.includes(output.scheduler)) {
    console.warn(`Invalid scheduler "${output.scheduler}", using default: normal`);
    output.scheduler = 'normal';
  }

  return output;
}

/**
 * Injects extracted parameters into workflow template
 * Replaces {{placeholder}} strings with actual values
 * @param {Object} templateJson - Workflow template with placeholders
 * @param {Object} params - Validated parameters
 * @returns {Object} Workflow with injected parameters
 * @throws {Error} If JSON parsing fails after injection
 */
function injectParams(templateJson, params) {
  // Convert JSONB to string for replacement
  let jsonString = JSON.stringify(templateJson);

  // Replace string placeholders (must escape for JSON)
  jsonString = jsonString.replace(/\{\{positive_prompt\}\}/g, escapeJsonString(params.positive_prompt));
  jsonString = jsonString.replace(/\{\{negative_prompt\}\}/g, escapeJsonString(params.negative_prompt));
  jsonString = jsonString.replace(/\{\{sampler\}\}/g, escapeJsonString(params.sampler));
  jsonString = jsonString.replace(/\{\{scheduler\}\}/g, escapeJsonString(params.scheduler));

  // Replace numeric placeholders - handle both quoted and unquoted
  // Some templates may have "{{steps}}" (as JSON string) or {{steps}} (bare value)
  jsonString = jsonString.replace(/"?\{\{steps\}\}"?/g, String(params.steps));
  jsonString = jsonString.replace(/"?\{\{cfg_scale\}\}"?/g, String(params.cfg_scale));
  jsonString = jsonString.replace(/"?\{\{seed\}\}"?/g, String(params.seed));

  // Parse back to object to verify valid JSON
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    console.error('Failed to parse JSON after injection:', error.message);
    throw new Error('Template injection resulted in invalid JSON');
  }
}

module.exports = {
  escapeJsonString,
  validateExtractedParams,
  injectParams
};
