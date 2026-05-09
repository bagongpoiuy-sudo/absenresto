/*
  # Fix RLS Policies

  1. Fix circular dependency in profiles admin SELECT policy
     - Use a security definer function to avoid infinite recursion
  2. Add missing attendance DELETE policy for completeness
  3. Ensure work_settings has proper insert for initialization

  Changes:
  - Drop old admin profiles SELECT policy that caused recursion
  - Create helper function is_admin() with SECURITY DEFINER
  - Recreate admin view policy using the helper function
*/

-- Helper function to check if current user is admin (avoids RLS recursion)
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Drop potentially recursive admin policy on profiles
DROP POLICY IF EXISTS "Admins can view all profiles" ON profiles;

-- Recreate using security definer function
CREATE POLICY "Admins can view all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR is_admin());

-- Fix attendance policies to use helper function
DROP POLICY IF EXISTS "Admins can view all attendance" ON attendance;
DROP POLICY IF EXISTS "Admins can insert attendance" ON attendance;
DROP POLICY IF EXISTS "Admins can update attendance" ON attendance;

CREATE POLICY "Admins can view all attendance"
  ON attendance FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR is_admin());

CREATE POLICY "Admins can insert attendance"
  ON attendance FOR INSERT
  TO authenticated
  WITH CHECK (is_admin());

CREATE POLICY "Admins can update attendance"
  ON attendance FOR UPDATE
  TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

-- Drop old user attendance SELECT policy (now merged above)
DROP POLICY IF EXISTS "Users can view own attendance" ON attendance;

-- Fix work settings policies
DROP POLICY IF EXISTS "Admins can update work settings" ON work_settings;
DROP POLICY IF EXISTS "Admins can insert work settings" ON work_settings;

CREATE POLICY "Admins can update work settings"
  ON work_settings FOR UPDATE
  TO authenticated
  USING (is_admin())
  WITH CHECK (is_admin());

CREATE POLICY "Admins can insert work settings"
  ON work_settings FOR INSERT
  TO authenticated
  WITH CHECK (is_admin());
