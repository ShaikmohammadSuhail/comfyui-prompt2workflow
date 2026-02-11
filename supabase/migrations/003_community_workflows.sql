-- Community Workflows Table
-- Stores user-submitted workflows pending admin review

CREATE TABLE IF NOT EXISTS community_workflows (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  model_type TEXT NOT NULL CHECK (model_type IN ('sdxl', 'flux_dev')),
  workflow_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_community_workflows_status ON community_workflows(status);
CREATE INDEX IF NOT EXISTS idx_community_workflows_user_id ON community_workflows(user_id);
CREATE INDEX IF NOT EXISTS idx_community_workflows_created_at ON community_workflows(created_at DESC);

-- Enable Row Level Security
ALTER TABLE community_workflows ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Users can view their own submissions
CREATE POLICY "community_workflows_select_own"
  ON community_workflows
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Users can insert their own submissions
CREATE POLICY "community_workflows_insert_own"
  ON community_workflows
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Admin can view all pending submissions (handled in application logic with service role)

-- Comments for documentation
COMMENT ON TABLE community_workflows IS 'Stores community-submitted workflows pending admin review';
COMMENT ON COLUMN community_workflows.workflow_json IS 'The ComfyUI workflow JSON';
COMMENT ON COLUMN community_workflows.status IS 'pending, approved, or rejected';
