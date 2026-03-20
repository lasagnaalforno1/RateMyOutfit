import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import UserProfileScreen from './UserProfileScreen';
import ChatScreen from './ChatScreen';

const FIRE_DAILY_LIMIT = 5;

export default function LikesYouScreen({ visible, onClose, onOpenSwipeFeed }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [likers, setLikers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [firedBackIds, setFiredBackIds] = useState(new Set());
  const [matchData, setMatchData] = useState(null);
  const [chatConv, setChatConv] = useState(null);
  const [profileUserId, setProfileUserId] = useState(null);
  const [paywallVisible, setPaywallVisible] = useState(false);

  const fetchLikers = useCallback(async () => {
    setLoading(true);
    const myId = session.user.id;

    const [{ data: likedMeRows }, { data: iLikedRows }] = await Promise.all([
      supabase
        .from('outfit_swipe_likes')
        .select('liker_id')
        .eq('liked_user_id', myId),
      supabase
        .from('outfit_swipe_likes')
        .select('liked_user_id')
        .eq('liker_id', myId),
    ]);

    const iLikedSet = new Set((iLikedRows || []).map((r) => r.liked_user_id));
    const pendingLikerIds = [
      ...new Set(
        (likedMeRows || [])
          .filter((r) => !iLikedSet.has(r.liker_id))
          .map((r) => r.liker_id)
      ),
    ];

    if (pendingLikerIds.length === 0) {
      setLikers([]);
      setLoading(false);
      return;
    }

    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, username, avatar_url')
      .in('id', pendingLikerIds);

    const profileMap = {};
    (profiles || []).forEach((p) => { profileMap[p.id] = p; });

    setLikers(
      pendingLikerIds.map((uid) => ({
        userId: uid,
        username: profileMap[uid]?.username ?? 'unknown',
        avatar_url: profileMap[uid]?.avatar_url ?? '',
      }))
    );
    setLoading(false);
  }, [session]);

  useEffect(() => {
    if (visible) {
      setFiredBackIds(new Set());
      fetchLikers();
    }
  }, [visible, fetchLikers]);

  const handleFireBack = async (liker) => {
    const myId = session.user.id;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [{ data: theirPosts }, { data: iAlreadyLiked }, { count: todayCount }] = await Promise.all([
      supabase
        .from('posts')
        .select('id, image_url')
        .eq('user_id', liker.userId)
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('outfit_swipe_likes')
        .select('post_id')
        .eq('liker_id', myId)
        .eq('liked_user_id', liker.userId),
      supabase
        .from('outfit_swipe_likes')
        .select('*', { count: 'exact', head: true })
        .eq('liker_id', myId)
        .gte('created_at', todayStart.toISOString()),
    ]);

    if ((todayCount || 0) >= FIRE_DAILY_LIMIT) {
      setPaywallVisible(true);
      return;
    }

    const alreadyLikedIds = new Set((iAlreadyLiked || []).map((r) => r.post_id));
    const availablePost = (theirPosts || []).find((p) => !alreadyLikedIds.has(p.id));

    if (!availablePost) {
      Alert.alert(t('fireBackNoPost'));
      return;
    }

    const { error } = await supabase.from('outfit_swipe_likes').insert({
      liker_id: myId,
      post_id: availablePost.id,
      liked_user_id: liker.userId,
    });

    if (error && error.code !== '23505') return;

    // Optimistically mark as fired back
    setFiredBackIds((prev) => new Set([...prev, liker.userId]));

    // Since they already liked us, this is always mutual — create/get conversation
    const { data: convId } = await supabase.rpc('get_or_create_conversation', {
      other_user_id: liker.userId,
    });

    if (convId) {
      supabase.from('notifications').insert({
        user_id: liker.userId,
        actor_id: myId,
        type: 'match',
        post_id: availablePost.id,
        conversation_id: convId,
      }).then(() => {});

      setMatchData({
        convId,
        otherUser: { id: liker.userId, username: liker.username, avatar_url: liker.avatar_url },
        postImageUrl: availablePost.image_url,
      });
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('likesYouTitle')}</Text>
          <View style={styles.headerBtn} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} size="large" />
          </View>
        ) : likers.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="flame-outline" size={48} color={colors.accent} />
            </View>
            <Text style={styles.emptyTitle}>{t('likesYouEmpty')}</Text>
            <TouchableOpacity style={styles.goSwipeBtn} onPress={onOpenSwipeFeed} activeOpacity={0.7}>
              <Ionicons name="flame-outline" size={16} color={colors.accent} />
              <Text style={styles.goSwipeBtnText}>{t('goToSwipeFeed')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <FlatList
              data={likers}
              keyExtractor={(item) => item.userId}
              renderItem={({ item }) => {
                const fired = firedBackIds.has(item.userId);
                const initial = (item.username || '?')[0].toUpperCase();
                return (
                  <TouchableOpacity
                    style={styles.row}
                    onPress={() => setProfileUserId(item.userId)}
                    activeOpacity={0.7}
                  >
                    {item.avatar_url ? (
                      <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarText}>{initial}</Text>
                      </View>
                    )}
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowUsername}>@{item.username}</Text>
                      <Text style={styles.rowSub}>{t('swipeLikedYouShort')}</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.fireBtn, fired && styles.fireBtnDone]}
                      onPress={() => !fired && handleFireBack(item)}
                      activeOpacity={fired ? 1 : 0.7}
                      disabled={fired}
                    >
                      <Text style={[styles.fireBtnText, fired && styles.fireBtnDoneText]}>
                        {fired ? '✓' : t('fireBackBtn')}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              }}
              contentContainerStyle={{ paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
            />
            <TouchableOpacity style={styles.goSwipeBtnBottom} onPress={onOpenSwipeFeed} activeOpacity={0.7}>
              <Ionicons name="flame-outline" size={16} color={colors.accent} />
              <Text style={styles.goSwipeBtnText}>{t('goToSwipeFeed')}</Text>
            </TouchableOpacity>
          </>
        )}

        {/* Paywall modal */}
        <Modal
          visible={paywallVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPaywallVisible(false)}
        >
          <View style={styles.paywallOverlay}>
            <View style={styles.paywallCard}>
              <Text style={styles.paywallEmoji}>🔥</Text>
              <Text style={styles.paywallTitle}>{t('swipeLimitReached')}</Text>
              <Text style={styles.paywallBody}>{t('swipeLimitMsg')}</Text>
              <TouchableOpacity
                style={styles.paywallCTABtn}
                onPress={() => setPaywallVisible(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.paywallCTAText}>{t('getMoreFires')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.paywallDismissBtn}
                onPress={() => setPaywallVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.paywallDismissText}>{t('maybeLater')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Match modal */}
        <Modal
          visible={matchData !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setMatchData(null)}
        >
          <View style={styles.matchOverlay}>
            <View style={styles.matchCard}>
              <Text style={styles.matchTitle}>{t('itsAMatch')}</Text>
              <Text style={styles.matchSub}>{t('matchSubtitle')}</Text>
              {matchData?.postImageUrl ? (
                <Image
                  source={{ uri: matchData.postImageUrl }}
                  style={styles.matchImage}
                  resizeMode="cover"
                />
              ) : null}
              <View style={styles.matchBadge}>
                <Text style={styles.matchBadgeText}>@{matchData?.otherUser?.username}</Text>
              </View>
              <TouchableOpacity
                style={styles.matchChatBtn}
                onPress={() => {
                  const data = matchData;
                  setMatchData(null);
                  setChatConv({ id: data.convId, otherUser: data.otherUser });
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="chatbubble-outline" size={18} color="#fff" />
                <Text style={styles.matchChatBtnText}>{t('startChatting')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.matchDismissBtn}
                onPress={() => setMatchData(null)}
                activeOpacity={0.7}
              >
                <Text style={styles.matchDismissBtnText}>{t('keepSwiping')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <ChatScreen
          visible={chatConv !== null}
          conversationId={chatConv?.id}
          otherUser={chatConv?.otherUser}
          onClose={() => setChatConv(null)}
        />

        <UserProfileScreen
          visible={profileUserId !== null}
          userId={profileUserId}
          onClose={() => setProfileUserId(null)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (C) => StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerBtn: { padding: 4, width: 32 },
  headerTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyIconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: C.accent + '14',
    borderWidth: 1,
    borderColor: C.accent + '30',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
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
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  rowInfo: { flex: 1, gap: 3 },
  rowUsername: { color: C.text, fontWeight: '700', fontSize: 15 },
  rowSub: { color: C.muted, fontSize: 12 },
  fireBtn: {
    backgroundColor: C.accent,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    shadowColor: C.accent,
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  fireBtnDone: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  fireBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  fireBtnDoneText: { color: C.muted },
  goSwipeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.accent + '50',
    backgroundColor: C.accent + '10',
  },
  goSwipeBtnBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    margin: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.accent + '50',
    backgroundColor: C.accent + '10',
  },
  goSwipeBtnText: { color: C.accent, fontWeight: '700', fontSize: 14 },
  // Match modal
  matchOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  matchCard: {
    width: '100%',
    backgroundColor: C.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  matchTitle: { color: C.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, textAlign: 'center' },
  matchSub: { color: C.muted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  matchImage: { width: '100%', height: 200, borderRadius: 16, marginVertical: 4 },
  matchBadge: {
    backgroundColor: C.accent + '18',
    borderWidth: 1,
    borderColor: C.accent + '40',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  matchBadgeText: { color: C.accent, fontWeight: '700', fontSize: 15 },
  matchChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: C.accent,
    borderRadius: 14,
    paddingVertical: 15,
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: C.accent,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  matchChatBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  matchDismissBtn: { paddingVertical: 10 },
  matchDismissBtnText: { color: C.muted, fontSize: 14, fontWeight: '600' },
  // Paywall modal
  paywallOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  paywallCard: {
    width: '100%',
    backgroundColor: C.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  paywallEmoji: { fontSize: 48 },
  paywallTitle: {
    color: C.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  paywallBody: {
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  paywallCTABtn: {
    width: '100%',
    backgroundColor: C.accent,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
    shadowColor: C.accent,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  paywallCTAText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  paywallDismissBtn: { paddingVertical: 10 },
  paywallDismissText: { color: C.muted, fontSize: 14, fontWeight: '600' },
});
