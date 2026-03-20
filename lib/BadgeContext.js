import { createContext, useContext, useRef, useState } from 'react';

const BadgeContext = createContext(null);

export const useBadge = () => useContext(BadgeContext);

export function BadgeProvider({ children }) {
  const refreshRef = useRef(() => {});
  const [swipePendingCount, setSwipePendingCount] = useState(0);

  // HomeScreen calls this to register its badge-refresh function
  const registerBadgeRefresh = (fn) => {
    refreshRef.current = fn;
  };

  // Any screen calls this to trigger a badge re-fetch in HomeScreen
  const triggerBadgeRefresh = () => {
    refreshRef.current();
  };

  return (
    <BadgeContext.Provider value={{ registerBadgeRefresh, triggerBadgeRefresh, swipePendingCount, setSwipePendingCount }}>
      {children}
    </BadgeContext.Provider>
  );
}
