-- #748: features the operator gives an account in the admin plane (packages/model, features.ts): a JSON list of their ids.
-- Nobody has one at first, also who used Flows or Hardware until now: everything of them is kept and shows again with it.
ALTER TABLE users ADD COLUMN features TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(features));
-- Who made a project: with the feature, they switch its extensions. So far it was only known from the folders made with it.
ALTER TABLE projects ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL;
UPDATE projects SET created_by = coalesce(
  (SELECT f.created_by FROM files f WHERE f.project_id = projects.id AND f.fixed = 'settings'),
  (SELECT w.owner_user_id FROM workspaces w WHERE w.id = projects.workspace_id));
