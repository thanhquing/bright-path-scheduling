-- Creates the integration-test database. Idempotent: `make test` re-runs this file against
-- an existing volume that was created before app_test existed.
SELECT 'CREATE DATABASE app_test' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'app_test')\gexec
