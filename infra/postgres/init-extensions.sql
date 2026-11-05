-- Initialize required PostgreSQL extensions for Clinic Appointment Management System
-- btree_gist allows using standard equality operators (=) alongside range overlaps (&&) in EXCLUDE constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Log completion
DO $$
BEGIN
  RAISE NOTICE 'Clinic DB extensions (btree_gist, uuid-ossp) initialized successfully.';
END $$;
