-- #546: the recovery passphrase backup of the mesh keys is gone (the key file of #516 stays). The owner chose to
-- delete what was stored with it, so the sealed backups go with their columns.
ALTER TABLE hw_mesh_networks DROP COLUMN key_backup;
ALTER TABLE hw_mesh_networks DROP COLUMN key_backup_at;
