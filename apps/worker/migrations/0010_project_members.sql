-- #748: access per project beneath the workspace. A row says what one account is in one project: for a member of the
-- project's workspace another role than theirs there, or none at all ('none'); for anybody else the only thing that lets
-- them in, into this project alone. Without a row the workspace decides. Admins and the owner of a workspace are not
-- narrowed: a row about one of them does nothing (apps/worker/src/tenancy.ts has the rule, in one function).
CREATE TABLE project_members (
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer', 'none')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX project_members_user_idx ON project_members (user_id);

-- "New members reach every project" of a workspace, and what it was when a member came: 0, and they reach only the
-- projects they are added to. Everybody who is a member today keeps reaching all of them.
ALTER TABLE workspaces ADD COLUMN new_members_all INTEGER NOT NULL DEFAULT 1 CHECK (new_members_all IN (0, 1));
ALTER TABLE workspace_members ADD COLUMN all_projects INTEGER NOT NULL DEFAULT 1 CHECK (all_projects IN (0, 1));
