import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Find these in: Supabase Dashboard → Project Settings → API
const SUPABASE_URL = 'https://qbeqimozizvevzuloiid.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFiZXFpbW96aXp2ZXZ6dWxvaWlkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3OTUzOTcsImV4cCI6MjA4ODM3MTM5N30.6f-fh7U9ziVfj7TicG1uEi3e2wE86i7irFdV2cXl1QE';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
