-- Ensure pgcrypto is enabled
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

INSERT INTO users (name, email, phone, password_hash, role)
VALUES (
  'System Admin',
  'admin@example.com',
  '+91 9879327462',
  crypt('Admin@123', gen_salt('bf', 12)),
  'admin'
)
ON CONFLICT (email) 
DO UPDATE SET role = 'admin'
RETURNING id, name, email, role, created_at;