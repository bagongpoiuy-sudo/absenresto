import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Profile = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  nip: string;
  division: string;
  username: string;
  role: 'user' | 'admin';
  created_at: string;
};

export type WorkSettings = {
  id: number;
  work_start: string;
  work_end: string;
  late_threshold: string;
  updated_at: string;
};

export type Attendance = {
  id: string;
  user_id: string;
  date: string;
  check_in_time: string | null;
  status: 'hadir' | 'telat' | 'izin';
  reason: string | null;
  scanned_by: string | null;
  created_at: string;
  profiles?: Profile;
};
