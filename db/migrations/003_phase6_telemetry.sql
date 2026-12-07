-- Migration 003: Phase 6 ground-truth telemetry (stop_arrivals + trip boarding confirmation).
-- Run ONCE on an existing database created before Phase 6:
--   mysql -u <user> -p scmts < db/migrations/003_phase6_telemetry.sql
--
-- Rollback:
--   DROP TABLE IF EXISTS stop_arrivals;
--   ALTER TABLE trips DROP FOREIGN KEY fk_trips_boarded_bus, DROP COLUMN boarded_bus_id, DROP COLUMN boarded_at;

ALTER TABLE trips
    ADD COLUMN boarded_at TIMESTAMP NULL AFTER started_at,
    ADD COLUMN boarded_bus_id INT UNSIGNED NULL AFTER boarded_at,
    ADD CONSTRAINT fk_trips_boarded_bus FOREIGN KEY (boarded_bus_id) REFERENCES buses (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS stop_arrivals (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bus_id      INT UNSIGNED NOT NULL,
    route_id    INT UNSIGNED NULL,
    stop_id     INT UNSIGNED NOT NULL,
    arrived_at  TIMESTAMP NOT NULL,
    departed_at TIMESTAMP NULL,
    dwell_sec   INT UNSIGNED NULL,
    run_sec     INT UNSIGNED NULL,
    KEY idx_stop_arrivals_bus_arrived (bus_id, arrived_at),
    KEY idx_stop_arrivals_route_stop (route_id, stop_id, arrived_at),
    CONSTRAINT fk_stop_arrivals_bus   FOREIGN KEY (bus_id)   REFERENCES buses (id)  ON DELETE CASCADE,
    CONSTRAINT fk_stop_arrivals_route FOREIGN KEY (route_id) REFERENCES routes (id) ON DELETE SET NULL,
    CONSTRAINT fk_stop_arrivals_stop  FOREIGN KEY (stop_id)  REFERENCES stops (id)  ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
