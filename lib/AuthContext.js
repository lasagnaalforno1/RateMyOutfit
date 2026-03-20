import { createContext, useContext } from 'react';

// Provides the Supabase session object to all screens.
export const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
