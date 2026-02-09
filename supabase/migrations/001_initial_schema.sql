-- ComfyUI Workflow Generator - Initial Schema
-- Creates workflow_templates and generated_workflows tables with RLS policies

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Table: workflow_templates
-- Stores ComfyUI workflow templates with placeholders for parameter injection
CREATE TABLE workflow_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  model_type TEXT NOT NULL CHECK (model_type IN ('sdxl', 'flux_dev')),
  description TEXT NOT NULL,
  template_json JSONB NOT NULL,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Index for active template queries
CREATE INDEX idx_workflow_templates_active ON workflow_templates(is_active) WHERE is_active = true;
CREATE INDEX idx_workflow_templates_model_type ON workflow_templates(model_type);

-- Table: generated_workflows
-- Stores user-generated workflows with extracted parameters and final JSON
CREATE TABLE generated_workflows (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES workflow_templates(id) ON DELETE CASCADE,
  user_prompt TEXT NOT NULL,
  extracted_params JSONB NOT NULL,
  workflow_json JSONB NOT NULL,
  template_name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Indexes for efficient queries
CREATE INDEX idx_generated_workflows_user_id ON generated_workflows(user_id);
CREATE INDEX idx_generated_workflows_template_id ON generated_workflows(template_id);
CREATE INDEX idx_generated_workflows_created_at ON generated_workflows(created_at DESC);

-- Enable Row Level Security
ALTER TABLE workflow_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_workflows ENABLE ROW LEVEL SECURITY;

-- RLS Policy: workflow_templates
-- All authenticated users can read active templates
CREATE POLICY "workflow_templates_read_active"
  ON workflow_templates
  FOR SELECT
  TO authenticated
  USING (is_active = true);

-- RLS Policy: generated_workflows
-- Users can only read their own workflows
CREATE POLICY "generated_workflows_read_own"
  ON generated_workflows
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Users can insert their own workflows (backend uses service_role, bypasses this)
CREATE POLICY "generated_workflows_insert_own"
  ON generated_workflows
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Users can delete their own workflows
CREATE POLICY "generated_workflows_delete_own"
  ON generated_workflows
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Comments for documentation
COMMENT ON TABLE workflow_templates IS 'Stores ComfyUI workflow templates with {{placeholder}} parameters';
COMMENT ON TABLE generated_workflows IS 'Stores user-generated workflows with extracted parameters';
COMMENT ON COLUMN workflow_templates.template_json IS 'ComfyUI workflow JSON with placeholders like {{positive_prompt}}, {{steps}}, etc.';
COMMENT ON COLUMN generated_workflows.extracted_params IS 'Parameters extracted from user prompt by Gemini AI';
COMMENT ON COLUMN generated_workflows.workflow_json IS 'Final workflow after parameter injection';
