import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Modal,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import ChatScreen from './ChatScreen';

export default function MessagesScreen({ visible, onClose, pendingConversation, onRefreshBadge }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds } = useBlock();
  const styles = makeStyles(colors);

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeChat, setActiveChat] = useState(null); // { id, otherUser }
  // DB-backed: Set of actor_ids (other user's id) who have unread message notifications
  const [unreadActorIds, setUnreadActorIds] = useState(new Set());

  const fetchConversations = useCallback(async () => {
    // Step 1: Get my conversation IDs
    const { data: myParts } = await supabase
      .from('conversation_participants')
      .select('conversation_id')
      .eq('user_id', session.user.id);

    const convIds = (myParts || []).map((p) => p.conversation_id);
    if (convIds.length === 0) {
      setConversations([]);
      return;
    }

    // Step 2: Get other participants' user IDs
    const { data: others } = await supabase
      .from('conversation_participants')
      .select('conversation_id, user_id')
      .in('conversation_id', convIds)
      .neq('user_id', session.user.id);

    const otherUserIds = [...new Set((others || []).map((p) => p.user_id))];

    // Step 3: Get profiles for those users
    const { data: profiles } = otherUserIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, username, avatar_url')
          .in('id', otherUserIds)
      : { data: [] };

    const profileMap = {};
    (profiles || []).forEach((p) => { profileMap[p.id] = p; });

    // Step 4: Get last message per conversation (ordered newest first)
    const { data: msgs } = await supabase
      .from('messages')
      .select('conversation_id, content, created_at, sender_id')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(300);

    const lastMsgMap = {};
    (msgs || []).forEach((m) => {
      if (!lastMsgMap[m.conversation_id]) lastMsgMap[m.conversation_id] = m;
    });

    // Step 5: Build conversation list
    const list = (others || [])
      .filter((p) => !blockedIds.has(p.user_id))
      .map((p) => ({
      id: p.conversation_id,
      otherUser: {
        id: p.user_id,
        username: profileMap[p.user_id]?.username ?? 'unknown',
        avatar_url: profileMap[p.user_id]?.avatar_url ?? '',
      },
      lastMessage: lastMsgMap[p.conversation_id] ?? null,
    })).sort((a, b) => {
      const aT = a.lastMessage?.created_at ?? '';
      const bT = b.lastMessage?.created_at ?? '';
      return bT.localeCompare(aT);
    });

    // Step 6: Fetch which senders have unread message notifications (DB-backed read state)
    const { data: unreadNotifs } = await supabase
      .from('notifications')
      .select('actor_id')
      .eq('user_id', session.user.id)
      .eq('type', 'message')
      .eq('is_read', false);
    const newUnreadActorIds = new Set((unreadNotifs || []).map((n) => n.actor_id).filter(Boolean));
    setUnreadActorIds(newUnreadActorIds);

    if (onRefreshBadge) onRefreshBadge(newUnreadActorIds.size);

    setConversations(list);
  }, [session, onRefreshBadge]);

  useEffect(() => {
    if (visible) {
      setLoading(true);
      fetchConversations().then(() => {
        // Auto-open a specific conversation (e.g. from a notification tap)
        if (pendingConversation) {
          setActiveChat(pendingConversation);
        }
      }).finally(() => setLoading(false));
    }
    if (!visible) {
      setActiveChat(null);
      setUnreadActorIds(new Set());
    }
  }, [visible, fetchConversations, pendingConversation]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchConversations();
    setRefreshing(false);
  };

  const formatTime = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <>
      <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.headerBtn} activeOpacity={0.7}>
              <Ionicons name="chevron-down" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('messages')}</Text>
            <View style={styles.headerBtn} />
          </View>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <FlatList
              data={conversations}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={conversations.length === 0 ? styles.emptyContainer : null}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
              }
              renderItem={({ item }) => {
                const initial = (item.otherUser.username ?? '?')[0].toUpperCase();
                const isMine = item.lastMessage?.sender_id === session.user.id;
                const isUnread = item.lastMessage !== null && !isMine && unreadActorIds.has(item.otherUser.id);
                return (
                  <TouchableOpacity
                    style={styles.row}
                    onPress={() => setActiveChat(item)}
                    activeOpacity={0.7}
                  >
                    {item.otherUser.avatar_url ? (
                      <Image source={{ uri: item.otherUser.avatar_url }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarText}>{initial}</Text>
                      </View>
                    )}
                    <View style={styles.rowInfo}>
                      <Text style={[styles.rowName, isUnread && styles.rowNameUnread]}>
                        @{item.otherUser.username}
                      </Text>
                      {item.lastMessage ? (
                        <Text style={[styles.rowPreview, isUnread && styles.rowPreviewUnread]} numberOfLines={1}>
                          {isMine ? 'You: ' : ''}{item.lastMessage.content}
                        </Text>
                      ) : (
                        <Text style={styles.rowPreview}>Start a conversation</Text>
                      )}
                    </View>
                    {item.lastMessage ? (
                      <Text style={styles.rowTime}>{formatTime(item.lastMessage.created_at)}</Text>
                    ) : null}
                    {isUnread && <View style={styles.unreadDot} />}
                    <Ionicons name="chevron-forward" size={16} color={colors.border} />
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyBody}>
                  <View style={styles.iconRing}>
                    <Ionicons name="chatbubbles-outline" size={38} color={colors.accent} />
                  </View>
                  <Text style={styles.emptyTitle}>{t('messages')}</Text>
                  <Text style={styles.emptySubtitle}>{t('noConversations')}</Text>
                </View>
              }
            />
          )}
        </SafeAreaView>
      </Modal>

      <ChatScreen
        visible={activeChat !== null}
        conversationId={activeChat?.id}
        otherUser={activeChat?.otherUser}
        onClose={() => {
          setActiveChat(null);
          fetchConversations(); // refresh preview after chatting
        }}
      />
    </>
  );
}

const makeStyles = (C) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerBtn: {
    width: 40,
  },
  headerTitle: {
    flex: 1,
    color: C.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Conversation rows
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 18,
  },
  rowInfo: {
    flex: 1,
    gap: 3,
  },
  rowName: {
    color: C.text,
    fontWeight: '700',
    fontSize: 15,
  },
  rowPreview: {
    color: C.muted,
    fontSize: 13,
  },
  rowNameUnread: {
    fontWeight: '800',
  },
  rowPreviewUnread: {
    color: C.text,
    fontWeight: '600',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: C.accent,
  },
  rowTime: {
    color: C.muted,
    fontSize: 11,
    marginRight: 4,
  },
  // Empty state
  emptyContainer: {
    flex: 1,
  },
  emptyBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 40,
    paddingBottom: 60,
  },
  iconRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: C.accent + '18',
    borderWidth: 1,
    borderColor: C.accent + '44',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: C.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  emptySubtitle: {
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
});
