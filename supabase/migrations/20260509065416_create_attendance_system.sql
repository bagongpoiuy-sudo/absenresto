/*
  # Attendance System Schema

  1. New Tables
    - `profiles` - Employee profiles linked to auth.users
      - id (uuid, FK to auth.users)
      - first_name, last_name (text)
      - email (text)
      - phone (text)
      - nip (text, unique employee number)
      - division (text)
      - username (text, unique)
      - role (text: 'user' | 'admin')
      - created_at (timestamptz)

    - `work_settings` - Global work schedule settings
      - id (int, primary key)
      - work_start (time) - Start of work hours
      - work_end (time) - End of work hours
      - late_threshold (time) - Time after which attendance is marked late
      - updated_at (timestamptz)

    - `attendance` - Daily attendance records
      - id (uuid, primary key)
      - user_id (uuid, FK to profiles)
      - date (date)
      - check_in_time (timestamptz)
      - status (text: 'hadir' | 'telat' | 'izin')
      - reason (text, nullable) - reason for izin/telat
      - scanned_by (uuid, FK to profiles, nullable) - admin who scanned
      - created_at (timestamptz)

  2. Security
    - RLS enabled on all tables
    - Users can read/update their own profile
    - Users can read their own attendance
    - Admins can read all profiles and attendance
    - Admins can insert/update attendance records
    - Work settings readable by all authenticated users, writable by admins only
*/

-- Profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  nip text UNIQUE NOT NULL DEFAULT '',
  division text NOT NULL DEFAULT '',
  username text UNIQUE NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Admins can view all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- Work settings table
CREATE TABLE IF NOT EXISTS work_settings (
  id int PRIMARY KEY DEFAULT 1,
  work_start time NOT NULL DEFAULT '08:00:00',
  work_end time NOT NULL DEFAULT '17:00:00',
  late_threshold time NOT NULL DEFAULT '08:15:00',
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE work_settings ENABLE ROW LEVEL SECURITY;

-- Seed default work settings
INSERT INTO work_settings (id, work_start, work_end, late_threshold)
VALUES (1, '08:00:00', '17:00:00', '08:15:00')
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can view work settings"
  ON work_settings FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins can update work settings"
  ON work_settings FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE POLICY "Admins can insert work settings"
  ON work_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Attendance table
CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE,
  check_in_time timestamptz,
  status text NOT NULL DEFAULT 'hadir' CHECK (status IN ('hadir', 'telat', 'izin')),
  reason text,
  scanned_by uuid REFERENCES profiles(id),
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, date)
);

ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own attendance"
  ON attendance FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Admins can view all attendance"
  ON attendance FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE POLICY "Admins can insert attendance"
  ON attendance FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

CREATE POLICY "Admins can update attendance"
  ON attendance FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_attendance_user_id ON attendance(user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_nip ON profiles(nip);
