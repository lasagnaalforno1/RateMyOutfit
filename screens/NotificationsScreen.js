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
import { timeAgo } from '../lib/timeAgo';

const NOTIF_CONFIG = {
  friend_request:  { icon: 'person-add',              color: null },       // accent
  friend_accepted: { icon: 'people',                   color: null },       // accent
  comment:         { icon: 'chatbubble',               color: '#4ecdc4' },
  comment_reply:   { icon: 'return-down-forward',      color: '#4ecdc4' },
  comment_like:    { icon: 'heart',                    color: '#ff6b6b' },
  post_like:       { icon: 'flame',                    color: '#ff9f43' },
  swipe_like:      { icon: 'flame',                    color: '#ff6348' },
  match:           { icon: 'heart',                    color: '#ff4757' },
  message:         { icon: 'chatbubbles',              color: null },       // accent
};

const NOTIF_KEY = {
  friend_request:  'notifFriendRequest',
  friend_accepted: 'notifFriendAccepted',
  comment:         'notifComment',
  comment_reply:   'notifCommentReply',
  comment_like:    'notifCommentLike',
  post_like:       'notifPostLike',
  swipe_like:      'notifSwipeLike',
  match:           'notifMatch',
  message:         'notifMessage',
};

export default function NotificationsScreen({ visible, onClose, onNavigate }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchNotifications = useCallback(async () => {
    // 1. Fetch notifications (include post_id, comment_id, conversation_id for navigation)
    const { data: notifs } = await supabase
      .from('notifications')
      .select('id, type, actor_id, post_id, comment_id, conversation_id, is_read, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!notifs || notifs.length === 0) {
      setNotifications([]);
      return;
    }

    // 2. Batch fetch actor profiles
    const actorIds = [...new Set(notifs.map((n) => n.actor_id).filter(Boolean))];
    const { data: profiles } = actorIds.length > 0
      ? await supabase.from('profiles').select('id, username, avatar_url').in('id', actorIds)
      : { data: [] };

    const profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));

    setNotifications(
      notifs.map((n) => ({
        ...n,
        actor: profileMap[n.actor_id] ?? { username: 'someone', avatar_url: '' },
      }))
    );

    // 3. Mark all non-message unread notifications as read
    // Message notifications are only marked read when the specific ChatScreen is opened
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', session.user.id)
      .eq('is_read', false)
      .neq('type', 'message');
  }, [session]);

  useEffect(() => {
    if (visible) {
      setLoading(true);
      fetchNotifications().finally(() => setLoading(false));
    }
    if (!visible) setNotifications([]);
  }, [visible, fetchNotifications]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchNotifications();
    setRefreshing(false);
  };

  const handleTap = (item) => {
    // Optimistically mark as read locally
    if (!item.is_read) {
      setNotifications((prev) => prev.map((n) => n.id === item.id ? { ...n, is_read: true } : n));
      supabase.from('notifications').update({ is_read: true }).eq('id', item.id);
    }
    if (!onNavigate) return;
    switch (item.type) {
      case 'friend_request':
        onNavigate('friend_requests', item);
        break;
      case 'friend_accepted':
        onNavigate('profile', item);
        break;
      case 'swipe_like':
        onNavigate('profile', item);
        break;
      case 'post_like':
      case 'comment':
      case 'comment_reply':
      case 'comment_like':
        if (item.post_id) onNavigate('comments', item);
        break;
      case 'match':
      case 'message':
        onNavigate('chat', item);
        break;
      default:
        break;
    }
  };

  const renderItem = ({ item }) => {
    const cfg = NOTIF_CONFIG[item.type] ?? { icon: 'notifications-outline', color: colors.muted };
    const iconColor = cfg.color ?? colors.accent;
    const textKey = NOTIF_KEY[item.type];
    const actor = item.actor;
    const initial = (actor?.username ?? '?')[0].toUpperCase();

    return (
      <TouchableOpacity
        style={[styles.row, !item.is_read && styles.rowUnread]}
        onPress={() => handleTap(item)}
        activeOpacity={0.75}
      >
        {/* Actor avatar */}
        <View style={styles.avatarWrap}>
          {actor?.avatar_url ? (
            <Image source={{ uri: actor.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          )}
          <View style={[styles.iconBadge, { backgroundColor: iconColor + '22', borderColor: iconColor + '55' }]}>
            <Ionicons name={cfg.icon} size={10} color={iconColor} />
          </View>
        </View>

        {/* Content */}
        <View style={styles.content}>
          <Text style={styles.notifText} numberOfLines={2}>
            <Text style={styles.actorName}>@{actor?.username ?? 'someone'}</Text>
            {' '}{textKey ? t(textKey) : item.type}
          </Text>
          <Text style={styles.notifTime}>{timeAgo(item.created_at)}</Text>
        </View>

        {/* Unread dot */}
        {!item.is_read && <View style={styles.unreadDot} />}
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('notifications')}</Text>
          <View style={styles.headerBtn} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <FlatList
            data={notifications}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={notifications.length === 0 ? styles.emptyContainer : null}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
            }
            renderItem={renderItem}
            ListEmptyComponent={
              <View style={styles.emptyBody}>
                <View style={styles.iconRing}>
                  <Ionicons name="notifications-outline" size={38} color={colors.accent} />
                </View>
                <Text style={styles.emptyTitle}>{t('notifications')}</Text>
                <Text style={styles.emptySubtitle}>{t('noNotifications')}</Text>
              </View>
            }
          />
        )}
      </SafeAreaView>
    </Modal>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  rowUnread: {
    backgroundColor: C.accent + '08',
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarFallback: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 17,
  },
  iconBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: 3,
  },
  notifText: {
    color: C.text,
    fontSize: 14,
    lineHeight: 20,
  },
  actorName: {
    fontWeight: '700',
  },
  notifTime: {
    color: C.muted,
    fontSize: 12,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.accent,
  },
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
