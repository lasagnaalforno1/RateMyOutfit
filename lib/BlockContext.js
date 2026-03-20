import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase';
import { useAuth } from './AuthContext';

const BlockContext = createContext({
  blockedIds: new Set(),
  isAdmin: false,
  blockUser: () => {},
  unblockUser: () => {},
});

export const useBlock = () => useContext(BlockContext);

export function BlockProvider({ children }) {
  const session = useAuth();
  const [blockedIds, setBlockedIds] = useState(new Set());
  const [isAdmin, setIsAdmin] = useState(false);

  const fetchBlocked = useCallback(async () => {
    if (!session?.user?.id) return;

    // Fetch is_admin from profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', session.user.id)
      .single();
    setIsAdmin(profile?.is_admin ?? false);

    // Fetch blocks in both directions (I blocked them OR they blocked me)
    const { data: blocks } = await supabase
      .from('blocked_users')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${session.user.id},blocked_id.eq.${session.user.id}`);

    const ids = new Set();
    (blocks || []).forEach((b) => {
      if (b.blocker_id === session.user.id) ids.add(b.blocked_id);
      else ids.add(b.blocker_id);
    });
    setBlockedIds(ids);
  }, [session]);

  useEffect(() => {
    fetchBlocked();
  }, [fetchBlocked]);

  const blockUser = async (userId) => {
    setBlockedIds((prev) => new Set([...prev, userId]));
    await supabase.from('blocked_users').insert({
      blocker_id: session.user.id,
      blocked_id: userId,
    });
  };

  const unblockUser = async (userId) => {
    setBlockedIds((prev) => {
      const next = new Set(prev);
      next.delete(userId);
      return next;
    });
    await supabase.from('blocked_users').delete()
      .eq('blocker_id', session.user.id)
      .eq('blocked_id', userId);
  };

  return (
    <BlockContext.Provider value={{ blockedIds, isAdmin, blockUser, unblockUser }}>
      {children}
    </BlockContext.Provider>
  );
}
