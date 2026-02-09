# ComfyUI Workflow Generator - Backend

Serverless backend for the ComfyUI Workflow Generator. Extracts image generation parameters from natural language prompts using Google Gemini AI, injects them into ComfyUI workflow templates, and saves the results.

## Features

- **AI Parameter Extraction**: Uses Gemini 2.0 Flash to intelligently extract image generation parameters from natural language
- **Template System**: Store and manage multiple ComfyUI workflow templates
- **Serverless Architecture**: Runs on Vercel Edge Functions with automatic scaling
- **Secure Authentication**: Supabase JWT token verification with Row Level Security
- **Admin Controls**: Protected endpoint for template management

## Tech Stack

- **Runtime**: Node.js 18+ on Vercel Serverless Functions
- **Database**: Supabase (PostgreSQL with RLS)
- **AI**: Google Gemini API (gemini-2.0-flash)
- **Authentication**: Supabase Auth (Google OAuth)

## Prerequisites

- Node.js 18 or higher
- Vercel CLI (`npm install -g vercel`)
- Supabase account
- Google AI Studio API key

## Quick Start

### 1. Clone and Install

```bash
cd comfyui-workflow-generator
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Edit `.env.local` with your credentials:

```env
# Supabase (from https://supabase.com/dashboard/project/_/settings/api)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Google Gemini (from https://aistudio.google.com/apikey)
GEMINI_API_KEY=your-gemini-api-key

# Admin User ID (from Supabase Auth dashboard)
ADMIN_USER_ID=your-admin-user-uuid
```

### 3. Set Up Database

Run the migration in Supabase SQL Editor:

```bash
# Copy the contents of supabase/migrations/001_initial_schema.sql
# Paste into Supabase SQL Editor and run
```

This creates:
- `workflow_templates` table - Stores ComfyUI templates with placeholders
- `generated_workflows` table - Stores user-generated workflows
- Row Level Security policies

### 4. Run Locally

```bash
vercel dev
```

Server runs at `http://localhost:3000`

### 5. Deploy to Production

```bash
vercel --prod
```

Don't forget to set environment variables in Vercel dashboard (Settings → Environment Variables).

## API Endpoints

### POST /api/generate-workflow

Generates a ComfyUI workflow from a user prompt.

**Headers:**
```
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

**Request Body:**
```json
{
  "template_id": "uuid-of-template",
  "user_prompt": "fantasy castle on floating island, sunset, magical atmosphere"
}
```

**Success Response (200):**
```json
{
  "workflow_id": "uuid",
  "workflow_json": { ... }
}
```

**Error Response (4xx/5xx):**
```json
{
  "error": "Human-readable error message"
}
```

**Process Flow:**
1. Verifies JWT token
2. Validates request body
3. Fetches workflow template from database
4. Extracts parameters using Gemini AI (with retry + fallback)
5. Validates and injects parameters into template
6. Saves to database
7. Returns workflow JSON

---

### POST /api/admin/upload-template

Admin-only endpoint to upload new workflow templates.

**Headers:**
```
Authorization: Bearer <admin_supabase_access_token>
Content-Type: application/json
```

**Request Body:**
```json
{
  "name": "SDXL Base Text-to-Image",
  "model_type": "sdxl",
  "description": "Basic text-to-image workflow using SDXL 1.0",
  "template_json": {
    "nodes": [
      {
        "id": "1",
        "type": "CLIPTextEncode",
        "inputs": {
          "text": "{{positive_prompt}}"
        }
      }
    ]
  }
}
```

**Success Response (201):**
```json
{
  "id": "uuid",
  "message": "Template uploaded successfully"
}
```

**Authorization:**
- User must be authenticated
- User ID must match `ADMIN_USER_ID` environment variable
- Returns 403 for non-admin users

---

## Template Placeholders

Templates support the following placeholders:

| Placeholder | Type | Description |
|-------------|------|-------------|
| `{{positive_prompt}}` | string | Main image description |
| `{{negative_prompt}}` | string | Things to avoid |
| `{{steps}}` | number | Generation steps (15-50) |
| `{{cfg_scale}}` | number | Guidance scale (1-20) |
| `{{seed}}` | number | Random seed (-1 for random) |
| `{{sampler}}` | string | Sampling method |
| `{{scheduler}}` | string | Scheduler type |

**Example Template Node:**
```json
{
  "type": "KSampler",
  "inputs": {
    "positive": "{{positive_prompt}}",
    "negative": "{{negative_prompt}}",
    "steps": "{{steps}}",
    "cfg": "{{cfg_scale}}",
    "seed": "{{seed}}",
    "sampler_name": "{{sampler}}",
    "scheduler": "{{scheduler}}"
  }
}
```

## Parameter Extraction

Gemini extracts these parameters from natural language:

**Example Prompt:**
> "Create a photorealistic portrait of a wizard in a mystical forest, high detail, cinematic lighting"

**Extracted Parameters:**
```json
{
  "positive_prompt": "photorealistic portrait of a wizard in a mystical forest, high detail, cinematic lighting, high quality, detailed",
  "negative_prompt": "",
  "steps": 25,
  "cfg_scale": 7.0,
  "seed": -1,
  "sampler": "euler_a",
  "scheduler": "normal"
}
```

**Fallback Behavior:**
- If Gemini fails after 1 retry, uses default parameters
- Never fails the request due to AI errors
- Content policy violations return 400 error

## Database Schema

### workflow_templates

| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| name | TEXT | Template name |
| model_type | TEXT | "sdxl" or "flux_dev" |
| description | TEXT | Brief description |
| template_json | JSONB | Workflow with placeholders |
| is_active | BOOLEAN | Active status |
| created_at | TIMESTAMPTZ | Creation timestamp |

### generated_workflows

| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| user_id | UUID | Foreign key to auth.users |
| template_id | UUID | Foreign key to workflow_templates |
| user_prompt | TEXT | Original user input |
| extracted_params | JSONB | Gemini output |
| workflow_json | JSONB | Final workflow |
| template_name | TEXT | Template name (denormalized) |
| created_at | TIMESTAMPTZ | Creation timestamp |

**Row Level Security:**
- Users can only read their own generated workflows
- All authenticated users can read active templates
- Service role bypasses RLS for backend operations

## Security

- **JWT Verification**: Every request validates Supabase access token
- **RLS Policies**: Database-level access control
- **JSON Injection Protection**: All string values are escaped before template injection
- **Admin Authorization**: Template upload restricted to configured admin user
- **No Stack Traces**: Production errors return generic messages only

## Error Handling

| Scenario | Status | Response |
|----------|--------|----------|
| Missing/invalid auth token | 401 | "Invalid or expired token" |
| Template not found | 404 | "Workflow template not found or inactive" |
| Content policy violation | 400 | "Your prompt contains content we can't process..." |
| Gemini timeout/error | 200 | Uses default params, continues |
| Database save error | 500 | "Failed to save workflow. Please try again." |
| Non-admin upload attempt | 403 | "Access denied. Admin privileges required." |

## Testing

### Local Testing

```bash
# Start local server
vercel dev

# Generate workflow
curl -X POST http://localhost:3000/api/generate-workflow \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "template_id": "your-template-uuid",
    "user_prompt": "sunset beach scene with palm trees"
  }'

# Upload template (admin only)
curl -X POST http://localhost:3000/api/admin/upload-template \
  -H "Authorization: Bearer YOUR_ADMIN_JWT" \
  -H "Content-Type: application/json" \
  -d @template.json
```

### Get Supabase JWT Token

```javascript
// In frontend or Supabase dashboard
const { data, error } = await supabase.auth.getSession();
const token = data.session.access_token;
```

## Project Structure

```
/
├── api/
│   ├── generate-workflow.js      # Main workflow generation endpoint
│   └── admin/
│       └── upload-template.js    # Admin template upload
├── lib/
│   ├── supabase.js               # Supabase client (service_role)
│   ├── auth.js                   # JWT verification middleware
│   ├── gemini.js                 # Gemini AI integration
│   └── validate.js               # Parameter validation & injection
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql
├── package.json
├── vercel.json
├── .env.example
├── .gitignore
└── README.md
```

## Dependencies

```json
{
  "dependencies": {
    "@google/genai": "^1.40.0",
    "@supabase/supabase-js": "^2.95.0"
  },
  "devDependencies": {
    "vercel": "^37.0.0"
  }
}
```

## Environment Variables Reference

| Variable | Required | Description |
|----------|----------|-------------|
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Service role key (bypasses RLS) |
| `GEMINI_API_KEY` | Yes | Google AI Studio API key |
| `ADMIN_USER_ID` | Yes | UUID of admin user for template uploads |

## Troubleshooting

**"Module not found" errors:**
```bash
rm -rf node_modules package-lock.json
npm install
```

**CORS errors:**
- Check `vercel.json` CORS headers
- Verify OPTIONS handler in each endpoint

**Auth errors:**
- Verify token is fresh (expires after 1 hour)
- Check SUPABASE_URL matches frontend config

**Gemini errors:**
- Check API key is valid
- Monitor quota at https://aistudio.google.com

**Database errors:**
- Verify migration ran successfully
- Check RLS policies in Supabase dashboard

## Performance

- **Cold start**: ~2-3 seconds (Vercel serverless)
- **Warm response**: ~1-2 seconds (Gemini latency)
- **Max duration**: 15 seconds (configurable in vercel.json)
- **Timeout handling**: Automatic retry + fallback

## License

MIT

## Support

For issues and questions:
1. Check Vercel function logs
2. Check Supabase logs
3. Review error messages in API responses
4. Verify environment variables are set correctly
