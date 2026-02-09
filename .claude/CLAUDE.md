# CLAUDE.md — ComfyUI Workflow Generator Backend

## Plan & Review

### Before starting work
- Always start in plan mode to make a plan.
- After forming the plan, write it to `.claude/tasks/TASK_NAME.md`.
- The plan should be a detailed implementation plan with reasoning behind each decision, broken down into atomic tasks.
- If the task requires external knowledge or a specific package, research to get latest knowledge first (use Task tool for research).
- Don't over-plan. Always think MVP.
- Once you write the plan, ask me to review it first. Do NOT continue until I explicitly approve the plan.

### While implementing
- Update the plan file as you work. Check off completed tasks.
- After completing tasks in the plan, append detailed descriptions of the changes you made, so following tasks can be easily handed over to other engineers.
- If you hit a blocker or need to deviate from the plan, stop and ask before proceeding.

---

## Project Overview

This is the backend for a ComfyUI Workflow Generator. It receives a user prompt and template ID from the frontend, calls Gemini API to extract image generation parameters, injects them into a stored ComfyUI workflow template, saves the result, and returns it.

The backend runs as **Vercel Serverless Functions** (Node.js 18+). The frontend is a separate React app that calls these API endpoints.

## Tech Stack

- **Runtime**: Node.js 18+ on Vercel Serverless Functions
- **Database + Auth**: Supabase (Postgres + Row Level Security + Google OAuth)
- **LLM**: Google Gemini API (gemini-2.0-flash) via @google/generative-ai SDK
- **Deployment**: Vercel

## Project Structure

```
/
├── api/
│   ├── generate-workflow.js      # POST /api/generate-workflow
│   ├── get-templates.js          # GET /api/get-templates (optional, frontend reads Supabase directly)
│   ├── get-user-workflows.js     # GET /api/get-user-workflows (optional, frontend reads Supabase directly)
│   └── admin/
│       └── upload-template.js    # POST /api/admin/upload-template
├── lib/
│   ├── supabase.js               # Supabase admin client (service_role key)
│   ├── gemini.js                 # Gemini API client and extraction function
│   ├── auth.js                   # Auth middleware (verify Supabase JWT)
│   └── validate.js               # Validation helpers
├── package.json
├── vercel.json
├── .env.local                    # Local env vars (never commit)
├── .gitignore
├── CLAUDE.md                     # This file
└── README.md
```

## Environment Variables

```
SUPABASE_URL=https://xxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJhbGci...
GEMINI_API_KEY=AIzaSy...
ADMIN_USER_ID=uuid-of-admin-user
```

SUPABASE_SERVICE_ROLE_KEY bypasses RLS — used only on backend for admin operations (inserting templates, saving generated workflows).

## Database Schema

### Table: workflow_templates
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK, auto-generated |
| name | TEXT | e.g., "SDXL Base Text-to-Image" |
| model_type | TEXT | "sdxl" or "flux_dev" |
| description | TEXT | Brief description |
| template_json | JSONB | Full ComfyUI workflow with {{placeholders}} |
| is_active | BOOLEAN | Default true |
| created_at | TIMESTAMPTZ | Auto |

### Table: generated_workflows
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK, auto-generated |
| user_id | UUID | FK to auth.users |
| template_id | UUID | FK to workflow_templates |
| user_prompt | TEXT | Raw user input |
| extracted_params | JSONB | What Gemini returned |
| workflow_json | JSONB | Final workflow after injection |
| template_name | TEXT | Denormalized for display |
| created_at | TIMESTAMPTZ | Auto |

## API Endpoints

---

### POST /api/generate-workflow

The core endpoint. Takes user prompt + template ID, calls Gemini, injects params, saves, returns.

**Request:**
```
Headers: { Authorization: Bearer <supabase_access_token> }
Body: {
  "template_id": "uuid",
  "user_prompt": "fantasy castle on floating island, sunset, magical atmosphere"
}
```

**Logic (step by step):**
1. Verify auth token (extract user_id from JWT)
2. Validate request body (template_id required, user_prompt required and non-empty)
3. Fetch template from Supabase: `workflow_templates` where `id = template_id` and `is_active = true`
4. If template not found: return 404
5. Call Gemini API to extract parameters from user_prompt (see Gemini section below)
6. Validate Gemini output against schema (see validation section)
7. If Gemini fails: retry once. If still fails: use default parameters
8. Take template_json and replace all placeholders:
   - `{{positive_prompt}}` → extracted positive_prompt
   - `{{negative_prompt}}` → extracted negative_prompt
   - `{{steps}}` → extracted steps (as number)
   - `{{cfg_scale}}` → extracted cfg_scale (as number)
   - `{{seed}}` → extracted seed (as number)
   - `{{sampler}}` → extracted sampler
   - `{{scheduler}}` → extracted scheduler
9. IMPORTANT: The template_json is JSONB in the database. Convert to string, do replacements, parse back to verify valid JSON.
10. Save to generated_workflows table with service_role client:
    ```
    { user_id, template_id, user_prompt, extracted_params, workflow_json, template_name: template.name }
    ```
11. Return: `{ workflow_id: inserted.id, workflow_json: finalJson }`

**Response (success — 200):**
```json
{
  "workflow_id": "uuid",
  "workflow_json": { ... }
}
```

**Response (error — 4xx/5xx):**
```json
{
  "error": "Human-readable error message"
}
```

**Placeholder Replacement Logic:**
```javascript
function injectParams(templateJson, params) {
  // Convert JSONB to string for replacement
  let jsonString = JSON.stringify(templateJson);

  // Replace string placeholders
  jsonString = jsonString.replace(/\{\{positive_prompt\}\}/g, escapeJsonString(params.positive_prompt));
  jsonString = jsonString.replace(/\{\{negative_prompt\}\}/g, escapeJsonString(params.negative_prompt));
  jsonString = jsonString.replace(/\{\{sampler\}\}/g, escapeJsonString(params.sampler));
  jsonString = jsonString.replace(/\{\{scheduler\}\}/g, escapeJsonString(params.scheduler));

  // Replace numeric placeholders — these might be stored as "{{steps}}" (string in JSON) or {{steps}} (bare)
  // Handle both: as quoted string value and as bare value
  jsonString = jsonString.replace(/"?\{\{steps\}\}"?/g, String(params.steps));
  jsonString = jsonString.replace(/"?\{\{cfg_scale\}\}"?/g, String(params.cfg_scale));
  jsonString = jsonString.replace(/"?\{\{seed\}\}"?/g, String(params.seed));

  // Parse back to verify valid JSON
  return JSON.parse(jsonString);
}

function escapeJsonString(str) {
  // Escape characters that break JSON strings
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
}
```

---

### POST /api/admin/upload-template

Admin-only endpoint to add new workflow templates.

**Request:**
```
Headers: { Authorization: Bearer <supabase_access_token> }
Body: {
  "name": "SDXL Base Text-to-Image",
  "model_type": "sdxl",
  "description": "Basic text-to-image workflow using SDXL 1.0",
  "template_json": { ... }  // parsed JSON object
}
```

**Logic:**
1. Verify auth token (extract user_id)
2. Check user_id === ADMIN_USER_ID env var. If not: return 403 "Access denied"
3. Validate name (non-empty string)
4. Validate model_type is one of: "sdxl", "flux_dev"
5. Validate template_json is a valid object (not null, not array)
6. Check that JSON.stringify(template_json) contains "{{positive_prompt}}" — warn if missing but still allow upload
7. Insert into workflow_templates using service_role client
8. Return: { id: inserted.id, message: "Template uploaded successfully" }

**Response (success — 201):**
```json
{
  "id": "uuid",
  "message": "Template uploaded successfully"
}
```

---

## Auth Middleware

Create a reusable auth verification function:

```javascript
// lib/auth.js
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function verifyAuth(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing authorization token');
  }
  const token = authHeader.replace('Bearer ', '');
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    throw new Error('Invalid or expired token');
  }
  return user;
}

module.exports = { verifyAuth };
```

---

## Gemini Integration

### Client Setup

```javascript
// lib/gemini.js
const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const model = genAI.getGenerativeModel({
  model: 'gemini-2.0-flash',
  generationConfig: {
    temperature: 0.3,
    maxOutputTokens: 500,
    responseMimeType: 'application/json',
  },
});
```

### System Prompt

```
You are a ComfyUI workflow parameter extractor. Your job is to analyze a user's natural language prompt and extract structured parameters for image generation.

TASK:
Given a user prompt, extract the following information in valid JSON format ONLY. Do not include any markdown, explanations, or additional text.

REQUIRED OUTPUT SCHEMA:
{
  "positive_prompt": "detailed, descriptive prompt for image generation",
  "negative_prompt": "things to avoid (use empty string if not mentioned)",
  "steps": 20,
  "cfg_scale": 7.0,
  "seed": -1,
  "sampler": "euler_a",
  "scheduler": "normal"
}

EXTRACTION RULES:

1. POSITIVE PROMPT:
   - Extract the main creative description
   - Expand vague terms into detailed descriptions
   - Keep artistic style keywords (e.g., "cinematic", "photorealistic", "anime")
   - Add quality boosters if not present: "high quality, detailed"
   - Max 200 words

2. NEGATIVE PROMPT:
   - Extract only if user explicitly mentions things to avoid (e.g., "no text", "avoid cartoonish")
   - Common additions: "blurry, low quality, distorted" (if user seems to want high quality)
   - Use empty string "" if nothing mentioned

3. STEPS:
   - If user mentions steps/iterations: use their number (clamp 15-50)
   - If not mentioned: default to 20
   - Higher for "detailed" or "high quality" prompts: 25-30

4. CFG_SCALE:
   - If user mentions "guidance" or "creativity": adjust (clamp 5-12)
   - If not mentioned: default to 7.0
   - Lower (5-6) for creative/artistic, higher (8-10) for precise/photographic

5. SEED:
   - Always use -1 (random) unless user provides specific seed number

6. SAMPLER:
   - Default: "euler_a"
   - If user mentions sampler explicitly: use their choice
   - Valid options: euler_a, euler, dpmpp_2m, dpmpp_sde, ddim

7. SCHEDULER:
   - Default: "normal"
   - If user mentions scheduler: use their choice
   - Valid options: normal, karras, exponential, sgm_uniform

CRITICAL: Return ONLY the JSON object. No markdown, no explanations, no additional text.
```

### Extraction Function

```javascript
async function extractParams(userPrompt) {
  const systemPrompt = `<the system prompt above>`;

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  });

  const text = result.response.text();
  return JSON.parse(text);
}
```

### Fallback / Default Parameters

If Gemini fails after 1 retry, use these defaults:

```javascript
const DEFAULT_PARAMS = {
  positive_prompt: userPrompt, // just pass through the raw user prompt
  negative_prompt: "",
  steps: 20,
  cfg_scale: 7.0,
  seed: -1,
  sampler: "euler_a",
  scheduler: "normal"
};
```

---

## Validation

### Gemini Output Validation

```javascript
// lib/validate.js
function validateExtractedParams(output) {
  const required = ['positive_prompt', 'negative_prompt', 'steps', 'cfg_scale', 'seed', 'sampler', 'scheduler'];

  for (const field of required) {
    if (!(field in output)) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  if (typeof output.positive_prompt !== 'string' || output.positive_prompt.length === 0) {
    throw new Error('positive_prompt must be non-empty string');
  }

  if (typeof output.negative_prompt !== 'string') {
    output.negative_prompt = '';
  }

  if (typeof output.steps !== 'number' || output.steps < 15 || output.steps > 50) {
    output.steps = 20;
  }

  if (typeof output.cfg_scale !== 'number' || output.cfg_scale < 1 || output.cfg_scale > 20) {
    output.cfg_scale = 7.0;
  }

  if (typeof output.seed !== 'number') {
    output.seed = -1;
  }

  const validSamplers = ['euler_a', 'euler', 'dpmpp_2m', 'dpmpp_sde', 'ddim'];
  if (!validSamplers.includes(output.sampler)) {
    output.sampler = 'euler_a';
  }

  const validSchedulers = ['normal', 'karras', 'exponential', 'sgm_uniform'];
  if (!validSchedulers.includes(output.scheduler)) {
    output.scheduler = 'normal';
  }

  return output;
}

module.exports = { validateExtractedParams };
```

---

## Vercel Configuration

```json
// vercel.json
{
  "version": 2,
  "functions": {
    "api/**/*.js": {
      "maxDuration": 15
    }
  },
  "headers": [
    {
      "source": "/api/(.*)",
      "headers": [
        { "key": "Access-Control-Allow-Origin", "value": "*" },
        { "key": "Access-Control-Allow-Methods", "value": "GET,POST,DELETE,OPTIONS" },
        { "key": "Access-Control-Allow-Headers", "value": "Authorization,Content-Type" }
      ]
    }
  ]
}
```

IMPORTANT: Each API route file must also handle OPTIONS requests for CORS preflight:

```javascript
if (req.method === 'OPTIONS') {
  return res.status(200).end();
}
```

---

## CORS Note

The frontend and backend are on different Vercel deployments (different URLs). Every API endpoint MUST:
1. Set CORS headers (handled by vercel.json)
2. Handle OPTIONS preflight requests
3. Return proper Content-Type: application/json

---

## Error Handling Rules

1. Never expose stack traces to the client
2. Always return { "error": "human-readable message" } on failure
3. Log full errors to console (Vercel captures these in function logs)
4. If Gemini returns content policy error: return 400 with "Your prompt contains content we can't process. Please try a different description."
5. If Gemini times out: retry once. If still fails: use default params and continue (don't fail the request)
6. If Supabase insert fails: return 500 with "Failed to save workflow. Please try again."

---

## Package Dependencies

```json
{
  "dependencies": {
    "@google/generative-ai": "^0.21.0",
    "@supabase/supabase-js": "^2.49.0"
  }
}
```

No other dependencies needed. Keep it minimal.

---

## Commands

- `npm install` — install dependencies
- `vercel dev` — run locally (requires Vercel CLI: npm i -g vercel)
- `vercel --prod` — deploy to production
- Test locally: `curl -X POST http://localhost:3000/api/generate-workflow -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"template_id":"uuid","user_prompt":"sunset beach"}'`

---

## What NOT To Build

- No user registration (Supabase handles this)
- No frontend code
- No cron jobs
- No websockets
- No file storage (templates stored as JSONB in Supabase)
- No rate limiting middleware (rely on Vercel's built-in limits for MVP)
- No analytics table (future)
- No caching layer (future)
- Do NOT over-engineer. Each API file should be self-contained and under 150 lines.