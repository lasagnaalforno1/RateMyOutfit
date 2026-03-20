import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Dimensions,
  Modal,
  RefreshControl,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from 'react-native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import ChatScreen from './ChatScreen';

const { width } = Dimensions.get('window');
const GRID_SIZE = (width - 36) / 3;

export default function UserProfileScreen({ visible, userId, onClose }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds, blockUser, unblockUser } = useBlock();
  const styles = makeStyles(colors);

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  // friendship: null | { id, status: 'pending'|'accepted', isSender: bool }
  const [friendship, setFriendship] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chatConv, setChatConv] = useState(null); // { id, otherUser }
  const [menuVisible, setMenuVisible] = useState(false);
  const [theyLikedMe, setTheyLikedMe] = useState(false);
  const [alreadyFiredBack, setAlreadyFiredBack] = useState(false);
  const [firingBack, setFiringBack] = useState(false);
  const fireBackScale = useRef(new Animated.Value(1)).current;

  const isOwn = userId === session?.user?.id;
  const isBlocked = blockedIds.has(userId);

  const handleBlock = () => {
    if (isBlocked) {
      Alert.alert(t('unblockUser'), t('unblockConfirmMsg'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('unblock'), onPress: () => unblockUser(userId) },
      ]);
    } else {
      Alert.alert(t('blockUser'), t('blockConfirmMsg'), [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('block'),
          style: 'destructive',
          onPress: () => blockUser(userId),
        },
      ]);
    }
  };

  const fetchData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const myId = session.user.id;
    const [profileRes, postsRes, followersRes, myFollowRes, friendshipRes, theyLikedRes, iLikedRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase
        .from('posts')
        .select('id, image_url, fire_count, ok_count, trash_count')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', userId),
      supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', userId)
        .eq('follower_id', myId),
      supabase
        .from('friendships')
        .select('id, requester_id, addressee_id, status')
        .or(`and(requester_id.eq.${myId},addressee_id.eq.${userId}),and(requester_id.eq.${userId},addressee_id.eq.${myId})`)
        .limit(1),
      supabase
        .from('outfit_swipe_likes')
        .select('id', { count: 'exact', head: true })
        .eq('liker_id', userId)
        .eq('liked_user_id', myId),
      supabase
        .from('outfit_swipe_likes')
        .select('id', { count: 'exact', head: true })
        .eq('liker_id', myId)
        .eq('liked_user_id', userId),
    ]);
    if (profileRes.data) setProfile(profileRes.data);
    setPosts(postsRes.data || []);
    setFollowerCount(followersRes.count || 0);
    setIsFollowing((myFollowRes.count || 0) > 0);
    const f = friendshipRes.data?.[0] ?? null;
    setFriendship(f ? { id: f.id, status: f.status, isSender: f.requester_id === myId } : null);
    const theyLikedMeVal = (theyLikedRes.count || 0) > 0;
    const iLikedVal = (iLikedRes.count || 0) > 0;
    setTheyLikedMe(theyLikedMeVal);

    // If they liked me but no swipe-like row from me exists (e.g. targetPost was null
    // during fire-back), fall back to checking if a shared conversation was created,
    // which handleFireBack always creates on success.
    let firedBack = iLikedVal;
    if (theyLikedMeVal && !iLikedVal) {
      const { data: myConvs } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', myId);
      const myConvIds = (myConvs || []).map((p) => p.conversation_id);
      if (myConvIds.length > 0) {
        const { count: sharedCount } = await supabase
          .from('conversation_participants')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', userId)
          .in('conversation_id', myConvIds);
        firedBack = (sharedCount || 0) > 0;
      }
    }
    setAlreadyFiredBack(firedBack);
    setLoading(false);
  }, [userId, session]);

  useEffect(() => {
    if (visible && userId) fetchData();
    if (!visible) { setChatConv(null); setFiringBack(false); }
  }, [visible, userId, fetchData]);

  const handleOpenMessage = async () => {
    const { data: convId } = await supabase.rpc('get_or_create_conversation', {
      other_user_id: userId,
    });
    if (convId) {
      setChatConv({
        id: convId,
        otherUser: {
          id: userId,
          username: profile?.username ?? 'unknown',
          avatar_url: profile?.avatar_url ?? '',
        },
      });
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const handleFollowToggle = async () => {
    if (isOwn) return;
    if (isFollowing) {
      setIsFollowing(false);
      setFollowerCount((c) => c - 1);
      await supabase
        .from('follows')
        .delete()
        .eq('follower_id', session.user.id)
        .eq('following_id', userId);
    } else {
      setIsFollowing(true);
      setFollowerCount((c) => c + 1);
      await supabase
        .from('follows')
        .insert({ follower_id: session.user.id, following_id: userId });
    }
  };

  const handleSendRequest = async () => {
    setFriendship({ id: 'tmp', status: 'pending', isSender: true });
    const { data } = await supabase
      .from('friendships')
      .insert({ requester_id: session.user.id, addressee_id: userId })
      .select('id, requester_id, addressee_id, status')
      .single();
    if (data) {
      setFriendship({ id: data.id, status: data.status, isSender: true });
    } else {
      setFriendship(null);
    }
  };

  const handleCancelOrUnfriend = async () => {
    const id = friendship?.id;
    setFriendship(null);
    if (id && id !== 'tmp') await supabase.from('friendships').delete().eq('id', id);
  };

  const handleAcceptRequest = async () => {
    const id = friendship?.id;
    setFriendship((f) => f ? { ...f, status: 'accepted' } : null);
    if (id) await supabase.from('friendships').update({ status: 'accepted' }).eq('id', id);
  };

  const handleDeclineRequest = async () => {
    const id = friendship?.id;
    setFriendship(null);
    if (id) await supabase.from('friendships').delete().eq('id', id);
  };

  const handleFireBack = async () => {
    if (firingBack || alreadyFiredBack) return; // guard double-taps
    setFiringBack(true);

    // Best-effort: find a post to tie the like record to.
    // theyLikedMe is already DB-confirmed true, so if no post is available
    // we still proceed — the mutual match already exists.
    let targetPost = posts[0];
    if (!targetPost) {
      const { data: directPosts } = await supabase
        .from('posts')
        .select('id')
        .eq('user_id', userId)
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(1);
      targetPost = directPosts?.[0];
    }

    if (targetPost) {
      // Insert the like record. No swipe_like notification here — this action
      // completes a mutual match, so only the match notification below is correct.
      await supabase.from('outfit_swipe_likes').insert({
        liker_id: session.user.id,
        post_id: targetPost.id,
        liked_user_id: userId,
      });
    }

    // Match is guaranteed (theyLikedMe confirmed from DB) — always update UI
    setAlreadyFiredBack(true);
    setFiringBack(false);

    // Get or create the conversation (idempotent RPC)
    const { data: convId } = await supabase.rpc('get_or_create_conversation', {
      other_user_id: userId,
    });
    if (convId) {
      supabase.from('notifications').insert({
        user_id: userId,
        actor_id: session.user.id,
        type: 'match',
        post_id: targetPost?.id ?? null,
        conversation_id: convId,
      }).then(() => {});
      setChatConv({
        id: convId,
        otherUser: {
          id: userId,
          username: profile?.username ?? 'unknown',
          avatar_url: profile?.avatar_url ?? '',
        },
      });
    }
  };

  const initial = (profile?.username ?? '?')[0].toUpperCase();
  const totalFire = posts.reduce((sum, p) => sum + p.fire_count, 0);

  const ListHeader = () => (
    <View style={styles.profileSection}>
      {profile?.avatar_url ? (
        <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
      ) : (
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarInitial}>{initial}</Text>
        </View>
      )}
      <Text style={styles.handle}>@{profile?.username ?? '...'}</Text>
      {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{posts.length}</Text>
          <Text style={styles.statLabel}>{t('fits')}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{totalFire}</Text>
          <Text style={styles.statLabel}>{t('fires')}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{followerCount}</Text>
          <Text style={styles.statLabel}>{t('followers')}</Text>
        </View>
      </View>

      {!isOwn && (
        <TouchableOpacity
          onPress={handleFollowToggle}
          style={[styles.followBtn, isFollowing && styles.followBtnActive]}
          activeOpacity={0.7}
        >
          <Text style={[styles.followBtnText, isFollowing && styles.followBtnTextActive]}>
            {isFollowing ? t('following') : t('follow')}
          </Text>
        </TouchableOpacity>
      )}
      {!isOwn && (() => {
        if (!friendship) {
          return (
            <TouchableOpacity onPress={handleSendRequest} style={styles.friendBtn} activeOpacity={0.7}>
              <Ionicons name="person-add-outline" size={15} color={colors.text} />
              <Text style={styles.friendBtnText}>{t('addFriend')}</Text>
            </TouchableOpacity>
          );
        }
        if (friendship.status === 'accepted') {
          return (
            <View style={styles.friendActionRow}>
              <TouchableOpacity onPress={handleCancelOrUnfriend} style={[styles.friendBtn, styles.friendBtnActive]} activeOpacity={0.7}>
                <Ionicons name="people" size={15} color={colors.accent} />
                <Text style={[styles.friendBtnText, styles.friendBtnTextActive]}>{t('friends')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleOpenMessage} style={styles.messageBtn} activeOpacity={0.7}>
                <Ionicons name="chatbubble-outline" size={15} color="#fff" />
                <Text style={styles.messageBtnText}>{t('message')}</Text>
              </TouchableOpacity>
            </View>
          );
        }
        if (friendship.isSender) {
          return (
            <TouchableOpacity onPress={handleCancelOrUnfriend} style={styles.friendBtn} activeOpacity={0.7}>
              <Ionicons name="time-outline" size={15} color={colors.muted} />
              <Text style={[styles.friendBtnText, { color: colors.muted }]}>{t('requested')}</Text>
            </TouchableOpacity>
          );
        }
        return (
          <View style={styles.respondRow}>
            <TouchableOpacity onPress={handleAcceptRequest} style={styles.acceptBtn} activeOpacity={0.7}>
              <Text style={styles.acceptBtnText}>{t('accept')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDeclineRequest} style={styles.declineBtn} activeOpacity={0.7}>
              <Text style={styles.declineBtnText}>{t('decline')}</Text>
            </TouchableOpacity>
          </View>
        );
      })()}

      {profile?.style_tags?.length > 0 && (
        <View style={styles.tagsRow}>
          {profile.style_tags.map((tag) => (
            <View key={tag} style={styles.tagPill}>
              <Text style={styles.tagPillText}>{tag}</Text>
            </View>
          ))}
        </View>
      )}

      {!isOwn && theyLikedMe && (
        alreadyFiredBack ? (
          <View style={styles.swipeMatchCard}>
            <Ionicons name="flame" size={38} color={colors.accent} />
            <Text style={styles.swipeMatchTitle}>{t('profileMatchTitle')}</Text>
            <Text style={styles.swipeMatchSub}>{t('matchSubtitle')}</Text>
            <TouchableOpacity
              onPress={handleOpenMessage}
              style={styles.openChatBtn}
              activeOpacity={0.85}
            >
              <Ionicons name="chatbubble" size={16} color="#fff" />
              <Text style={styles.openChatBtnText}>{t('openChat')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.fireBackCard}>
            <View style={styles.fireBackLabelRow}>
              <Ionicons name="flame" size={13} color={colors.accent} />
              <Text style={styles.fireBackLabel}>{t('swipeFitsLabel')}</Text>
            </View>
            <Text style={styles.fireBackMainText}>
              @{profile?.username} {t('swipeLikedYouShort')}
            </Text>
            <Text style={styles.fireBackSubText}>{t('fireBackSubtext')}</Text>
            <Animated.View style={{ transform: [{ scale: fireBackScale }], marginTop: 4 }}>
              <TouchableOpacity
                onPressIn={() =>
                  Animated.spring(fireBackScale, { toValue: 0.94, useNativeDriver: true }).start()
                }
                onPressOut={() =>
                  Animated.spring(fireBackScale, { toValue: 1, useNativeDriver: true }).start()
                }
                onPress={handleFireBack}
                style={[styles.fireBackBtn, firingBack && { opacity: 0.6 }]}
                activeOpacity={1}
                disabled={firingBack}
              >
                {firingBack ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="flame" size={18} color="#fff" />
                    <Text style={styles.fireBackBtnText}>{t('fireBackBtn')}</Text>
                  </>
                )}
              </TouchableOpacity>
            </Animated.View>
          </View>
        )
      )}

    </View>
  );

  return (
    <>
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {profile ? `@${profile.username}` : ''}
          </Text>
          {!isOwn ? (
            <TouchableOpacity onPress={() => setMenuVisible(true)} style={styles.headerBtn} activeOpacity={0.7}>
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
            </TouchableOpacity>
          ) : (
            <View style={styles.headerBtn} />
          )}
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <FlatList
            data={posts}
            keyExtractor={(item) => item.id}
            numColumns={3}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={{ paddingBottom: 24 }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
            }
            ListHeaderComponent={ListHeader}
            renderItem={({ item }) => (
              <View style={styles.gridItem}>
                <Image source={{ uri: item.image_url }} style={styles.gridImage} />
                <View style={styles.gridOverlay}>
                  <Ionicons name="flame" size={11} color="#ff6b35" />
                  <Text style={styles.gridStat}>{item.fire_count}</Text>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.centered}>
                <Ionicons name="shirt-outline" size={40} color={colors.border} />
                <Text style={styles.emptyText}>{t('noFitsProfile')}</Text>
              </View>
            }
          />
        )}
      </SafeAreaView>
    </Modal>

    <ChatScreen
      visible={chatConv !== null}
      conversationId={chatConv?.id}
      otherUser={chatConv?.otherUser}
      onClose={() => setChatConv(null)}
    />

    <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
      <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setMenuVisible(false)}>
        <View style={styles.menuSheet}>
          <TouchableOpacity
            style={styles.menuItem}
            activeOpacity={0.7}
            onPress={() => { setMenuVisible(false); handleBlock(); }}
          >
            <Ionicons
              name={isBlocked ? 'lock-open-outline' : 'ban-outline'}
              size={18}
              color={isBlocked ? colors.text : colors.trash}
            />
            <Text style={[styles.menuItemText, !isBlocked && styles.menuItemDanger]}>
              {isBlocked ? t('unblockUser') : t('blockUser')}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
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
    paddingVertical: 12,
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
    gap: 12,
    paddingVertical: 40,
  },
  emptyText: {
    color: C.muted,
    fontSize: 15,
  },
  profileSection: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 10,
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: C.accent,
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#fff',
    fontSize: 34,
    fontWeight: '800',
  },
  handle: {
    color: C.text,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  bio: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 280,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 16,
    paddingHorizontal: 32,
    gap: 28,
  },
  statBox: {
    alignItems: 'center',
    gap: 2,
  },
  statNum: {
    color: C.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  statLabel: {
    color: C.muted,
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: C.border,
  },
  followBtn: {
    paddingHorizontal: 36,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.accent,
    backgroundColor: C.accent,
    marginTop: 2,
  },
  followBtnActive: {
    backgroundColor: 'transparent',
  },
  followBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  followBtnTextActive: {
    color: C.accent,
  },
  friendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    marginTop: 2,
  },
  friendBtnActive: {
    borderColor: C.accent,
    backgroundColor: C.accent + '18',
  },
  friendActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  messageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: C.accent,
  },
  messageBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  friendBtnText: {
    color: C.text,
    fontWeight: '700',
    fontSize: 14,
  },
  friendBtnTextActive: {
    color: C.accent,
  },
  respondRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  acceptBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: C.accent,
  },
  acceptBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  declineBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  declineBtnText: {
    color: C.muted,
    fontWeight: '600',
    fontSize: 14,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: C.accent + '18',
    borderWidth: 1,
    borderColor: C.accent + '44',
  },
  tagPillText: {
    color: C.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  fireBackCard: {
    width: '100%',
    backgroundColor: C.bg,
    borderWidth: 1.5,
    borderColor: C.accent + '55',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    shadowColor: C.accent,
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  fireBackLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  fireBackLabel: {
    color: C.accent,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  fireBackMainText: {
    color: C.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  fireBackSubText: {
    color: C.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 2,
  },
  fireBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 100,
    backgroundColor: C.accent,
    shadowColor: C.accent,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  fireBackBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.2,
  },
  swipeMatchCard: {
    width: '100%',
    backgroundColor: C.bg,
    borderWidth: 1.5,
    borderColor: C.accent + '55',
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    shadowColor: C.accent,
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  swipeMatchTitle: {
    color: C.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginTop: 4,
  },
  swipeMatchSub: {
    color: C.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 4,
  },
  openChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 36,
    paddingVertical: 13,
    borderRadius: 100,
    backgroundColor: C.accent,
    shadowColor: C.accent,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  openChatBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  menuSheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingVertical: 8,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  menuItemText: {
    color: C.text,
    fontSize: 16,
    fontWeight: '600',
  },
  menuItemDanger: {
    color: C.trash,
  },
  gridRow: {
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 6,
  },
  gridItem: {
    width: GRID_SIZE,
    height: GRID_SIZE * 1.25,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
  },
  gridImage: {
    width: '100%',
    height: '100%',
  },
  gridOverlay: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  gridStat: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
});
