import { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DARK = {
  bg: '#0a0a0a',
  surface: '#141414',
  accent: '#ff3c5f',
  text: '#ffffff',
  muted: '#888',
  border: '#222',
  fire: '#ff6b35',
  ok: '#4ecdc4',
  trash: '#666',
  gold: '#ffd700',
  silver: '#c0c0c0',
  bronze: '#cd7f32',
  cardBg: '#1a1a1a',
  tagBg: '#1e1e1e',
};

const LIGHT = {
  bg: '#f2f2f7',
  surface: '#ffffff',
  accent: '#ff3c5f',
  text: '#111111',
  muted: '#777',
  border: '#e0e0e0',
  fire: '#ff6b35',
  ok: '#4ecdc4',
  trash: '#aaa',
  gold: '#e6a800',
  silver: '#909090',
  bronze: '#a06020',
  cardBg: '#f0f0f0',
  tagBg: '#f0f0f0',
};

const ThemeContext = createContext({ colors: DARK, isDark: true, toggleTheme: () => {} });

export function ThemeProvider({ children }) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem('theme').then((val) => {
      if (val === 'light') setIsDark(false);
    });
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      AsyncStorage.setItem('theme', next ? 'dark' : 'light');
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={{ colors: isDark ? DARK : LIGHT, isDark, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
