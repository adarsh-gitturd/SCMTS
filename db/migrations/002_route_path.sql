-- Migration 002: optional road-snapped polyline ([[lat, lng], ...]) on routes.
-- Run ONCE on an existing database created before this migration:
--   mysql -u <user> -p scmts < db/migrations/002_route_path.sql
--
-- Rollback:
--   ALTER TABLE routes DROP COLUMN path_json;

ALTER TABLE routes
    ADD COLUMN path_json MEDIUMTEXT NULL AFTER name;
