import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  PanResponder,
  Animated,
  Dimensions,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import ChatScreen from './ChatScreen';

const { width } = Dimensions.get('window');
const SWIPE_THRESHOLD = 80;
const DAILY_LIMIT = 5;

export default function SwipeScreen({ onClose }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds } = useBlock();
  const styles = makeStyles(colors);

  const [posts, setPosts] = useState([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [likesLeft, setLikesLeft] = useState(DAILY_LIMIT);
  const [loading, setLoading] = useState(true);
  const [matchData, setMatchData] = useState(null); // { convId, otherUser, postImageUrl }
  const [chatConv, setChatConv] = useState(null);   // { id, otherUser }
  const [paywallVisible, setPaywallVisible] = useState(false);

  // Animated card position (PanResponder uses useNativeDriver: false throughout)
  const pos = useRef(new Animated.ValueXY()).current;

  // Stable refs so PanResponder callbacks always see latest state
  const postsRef = useRef([]);
  const currentIdxRef = useRef(0);
  const likesLeftRef = useRef(DAILY_LIMIT);
  const sessionRef = useRef(session);

  useEffect(() => { postsRef.current = posts; }, [posts]);
  useEffect(() => { currentIdxRef.current = currentIdx; }, [currentIdx]);
  useEffect(() => { likesLeftRef.current = likesLeft; }, [likesLeft]);
  useEffect(() => { sessionRef.current = session; }, [session]);

  const fetchPosts = useCallback(async () => {
    setLoading(true);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    // Load already-liked post IDs + today's like count for daily limit
    const { data: liked } = await supabase
      .from('outfit_swipe_likes')
      .select('post_id, created_at')
      .eq('liker_id', session.user.id);

    const likedPostIds = new Set((liked || []).map((l) => l.post_id));
    const todayCount = (liked || []).filter((l) => new Date(l.created_at) >= todayStart).length;
    const remaining = Math.max(0, DAILY_LIMIT - todayCount);
    setLikesLeft(remaining);
    likesLeftRef.current = remaining;

    // Fetch recent public posts (not own, not already liked)
    const { data: postData } = await supabase
      .from('posts')
      .select('id, image_url, caption, user_id, is_public, profiles!user_id(username, avatar_url)')
      .eq('is_public', true)
      .neq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    const filtered = (postData || [])
      .filter((p) => !likedPostIds.has(p.id) && !blockedIds.has(p.user_id))
      .map((p) => ({
        ...p,
        username: p.profiles?.username ?? 'unknown',
        avatar_url: p.profiles?.avatar_url ?? '',
      }));

    setPosts(filtered);
    postsRef.current = filtered;
    setCurrentIdx(0);
    currentIdxRef.current = 0;
    pos.setValue({ x: 0, y: 0 });
    setLoading(false);
  }, [session, blockedIds]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  // Derived animation values
  const rotate = pos.x.interpolate({
    inputRange: [-width / 2, 0, width / 2],
    outputRange: ['-12deg', '0deg', '12deg'],
  });
  const likeOverlayOpacity = pos.x.interpolate({
    inputRange: [10, SWIPE_THRESHOLD],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const skipOverlayOpacity = pos.x.interpolate({
    inputRange: [-SWIPE_THRESHOLD, -10],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const advanceCard = () => {
    pos.setValue({ x: 0, y: 0 });
    setCurrentIdx((prev) => prev + 1);
    currentIdxRef.current += 1;
  };

  const doLike = () => {
    const post = postsRef.current[currentIdxRef.current];
    if (!post) return;

    if (likesLeftRef.current <= 0) {
      Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
      setPaywallVisible(true);
      return;
    }

    const newLeft = likesLeftRef.current - 1;
    setLikesLeft(newLeft);
    likesLeftRef.current = newLeft;

    Animated.timing(pos, {
      toValue: { x: width * 1.5, y: 0 },
      duration: 280,
      useNativeDriver: false,
    }).start(() => advanceCard());

    // DB: insert like, then check for mutual match
    const userId = sessionRef.current.user.id;
    const postId = post.id;
    const likedUserId = post.user_id;
    const postUsername = post.username;
    const postAvatarUrl = post.avatar_url;
    const postImageUrl = post.image_url;

    (async () => {
      const { error } = await supabase.from('outfit_swipe_likes').insert({
        liker_id: userId,
        post_id: postId,
        liked_user_id: likedUserId,
      });
      if (error) return; // duplicate or constraint — silently skip

      // Check for mutual match BEFORE deciding which notification to send.
      // Sending swipe_like + match together is confusing; only one should arrive.
      const { data: mutual } = await supabase
        .from('outfit_swipe_likes')
        .select('id')
        .eq('liker_id', likedUserId)
        .eq('liked_user_id', userId)
        .limit(1);

      if (mutual?.length > 0) {
        // Mutual match — get/create conversation, show match modal, send only match notification
        const { data: convId } = await supabase.rpc('get_or_create_conversation', {
          other_user_id: likedUserId,
        });
        if (convId) {
          setMatchData({
            convId,
            otherUser: { id: likedUserId, username: postUsername, avatar_url: postAvatarUrl },
            postImageUrl,
          });
          // The other user swiped first and didn't see the modal — notify them of the match
          supabase.from('notifications').insert({
            user_id: likedUserId,
            actor_id: userId,
            type: 'match',
            post_id: postId,
            conversation_id: convId,
          }).then(() => {});
        }
      } else {
        // No mutual match yet — just notify the other user of the swipe like
        supabase.from('notifications').insert({
          user_id: likedUserId,
          actor_id: userId,
          type: 'swipe_like',
          post_id: postId,
        }).then(() => {});
      }
    })();
  };

  const doSkip = () => {
    if (!postsRef.current[currentIdxRef.current]) return;
    Animated.timing(pos, {
      toValue: { x: -width * 1.5, y: 0 },
      duration: 250,
      useNativeDriver: false,
    }).start(() => advanceCard());
  };

  // Keep PanResponder callbacks current on every render via refs
  const doLikeRef = useRef(doLike);
  const doSkipRef = useRef(doSkip);
  doLikeRef.current = doLike;
  doSkipRef.current = doSkip;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: Animated.event(
        [null, { dx: pos.x, dy: pos.y }],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx > SWIPE_THRESHOLD) {
          doLikeRef.current();
        } else if (gesture.dx < -SWIPE_THRESHOLD) {
          doSkipRef.current();
        } else {
          Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  const current = posts[currentIdx];
  const next = posts[currentIdx + 1];

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        {onClose && (
          <TouchableOpacity onPress={onClose} style={styles.headerCloseBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
        )}
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        {onClose ? (
          <TouchableOpacity onPress={onClose} style={styles.headerCloseBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
        ) : <View style={styles.headerCloseBtn} />}
        <Text style={styles.headerTitle}>{t('swipeTitle')}</Text>
        <View style={[styles.likesChip, likesLeft === 0 && styles.likesChipEmpty]}>
          <Text style={styles.likesChipEmoji}>🔥</Text>
          <Text style={[styles.likesChipText, likesLeft === 0 && styles.likesChipTextEmpty]}>
            {likesLeft}/{DAILY_LIMIT}
          </Text>
        </View>
      </View>

      {/* Card area or empty state */}
      {!current ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="flame-outline" size={48} color={colors.accent} />
          </View>
          <Text style={styles.emptyTitle}>{t('noMoreOutfits')}</Text>
          <Text style={styles.emptySub}>{t('noMoreOutfitsSub')}</Text>
          <TouchableOpacity style={styles.refreshBtn} onPress={fetchPosts} activeOpacity={0.7}>
            <Ionicons name="refresh-outline" size={16} color={colors.accent} />
            <Text style={styles.refreshBtnText}>{t('refreshOutfits')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cardArea}>
          {/* Next card peeking behind current */}
          {next && (
            <View style={styles.nextCard}>
              <Image source={{ uri: next.image_url }} style={styles.cardImage} resizeMode="cover" />
            </View>
          )}

          {/* Current swipeable card */}
          <Animated.View
            style={[
              styles.card,
              {
                transform: [
                  { translateX: pos.x },
                  { translateY: pos.y },
                  { rotate },
                ],
              },
            ]}
            {...panResponder.panHandlers}
          >
            <Image source={{ uri: current.image_url }} style={styles.cardImage} resizeMode="cover" />

            {/* 🔥 overlay (swipe right) */}
            <Animated.View style={[styles.likeOverlay, { opacity: likeOverlayOpacity }]}>
              <Text style={styles.overlayEmoji}>🔥</Text>
              <Text style={styles.overlayLabel}>FIRE</Text>
            </Animated.View>

            {/* Skip overlay (swipe left) */}
            <Animated.View style={[styles.skipOverlay, { opacity: skipOverlayOpacity }]}>
              <Ionicons name="close-circle" size={56} color="#fff" />
              <Text style={styles.overlayLabelSkip}>SKIP</Text>
            </Animated.View>

            {/* User info bar at bottom */}
            <View style={styles.cardInfo}>
              {current.avatar_url ? (
                <Image source={{ uri: current.avatar_url }} style={styles.cardAvatar} />
              ) : (
                <View style={styles.cardAvatarFallback}>
                  <Text style={styles.cardAvatarText}>
                    {(current.username || '?')[0].toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.cardUsername}>@{current.username}</Text>
                {current.caption ? (
                  <Text style={styles.cardCaption} numberOfLines={1}>{current.caption}</Text>
                ) : null}
              </View>
            </View>
          </Animated.View>

          {/* Skip / Like action buttons */}
          <View style={styles.actions}>
            <TouchableOpacity style={styles.skipBtn} onPress={doSkip} activeOpacity={0.7}>
              <Ionicons name="close" size={28} color={colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.likeBtn, likesLeft === 0 && styles.likeBtnDisabled]}
              onPress={doLike}
              activeOpacity={0.7}
              disabled={likesLeft === 0}
            >
              <Text style={styles.likeBtnEmoji}>🔥</Text>
            </TouchableOpacity>
          </View>
        </View>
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

            {matchData?.postImageUrl && (
              <Image
                source={{ uri: matchData.postImageUrl }}
                style={styles.matchImage}
                resizeMode="cover"
              />
            )}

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

      {/* Chat screen opened after a match */}
      <ChatScreen
        visible={chatConv !== null}
        conversationId={chatConv?.id}
        otherUser={chatConv?.otherUser}
        onClose={() => setChatConv(null)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (C) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerCloseBtn: {
    padding: 4,
    width: 32,
  },
  headerTitle: {
    color: C.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  likesChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.accent + '18',
    borderWidth: 1,
    borderColor: C.accent + '40',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  likesChipEmpty: {
    backgroundColor: C.surface,
    borderColor: C.border,
  },
  likesChipEmoji: {
    fontSize: 14,
  },
  likesChipText: {
    color: C.accent,
    fontWeight: '800',
    fontSize: 14,
  },
  likesChipTextEmpty: {
    color: C.muted,
  },
  // ── Card area ──
  cardArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 20,
  },
  nextCard: {
    position: 'absolute',
    width: width - 32,
    borderRadius: 20,
    overflow: 'hidden',
    transform: [{ scale: 0.95 }],
    opacity: 0.6,
  },
  card: {
    width: width - 32,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cardImage: {
    width: '100%',
    height: width * 1.15,
  },
  likeOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 60, 95, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  skipOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  overlayEmoji: {
    fontSize: 72,
  },
  overlayLabel: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
  },
  overlayLabelSkip: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
  },
  cardInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: C.surface,
  },
  cardAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  cardAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardAvatarText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  cardUsername: {
    color: C.text,
    fontWeight: '700',
    fontSize: 14,
  },
  cardCaption: {
    color: C.muted,
    fontSize: 12,
    marginTop: 1,
  },
  // ── Action buttons ──
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 32,
  },
  skipBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  likeBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: C.accent,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  likeBtnDisabled: {
    backgroundColor: C.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  likeBtnEmoji: {
    fontSize: 30,
  },
  // ── Empty state ──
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
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  refreshBtn: {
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
  refreshBtnText: {
    color: C.accent,
    fontWeight: '700',
    fontSize: 14,
  },
  // ── Match modal ──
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
  matchTitle: {
    color: C.text,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  matchSub: {
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  matchImage: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    marginVertical: 4,
  },
  matchBadge: {
    backgroundColor: C.accent + '18',
    borderWidth: 1,
    borderColor: C.accent + '40',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  matchBadgeText: {
    color: C.accent,
    fontWeight: '700',
    fontSize: 15,
  },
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
  matchChatBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
  },
  matchDismissBtn: {
    paddingVertical: 10,
  },
  matchDismissBtnText: {
    color: C.muted,
    fontSize: 14,
    fontWeight: '600',
  },
  // ── Paywall modal ──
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
  paywallEmoji: {
    fontSize: 48,
  },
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
  paywallCTAText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
  },
  paywallDismissBtn: {
    paddingVertical: 10,
  },
  paywallDismissText: {
    color: C.muted,
    fontSize: 14,
    fontWeight: '600',
  },
});
