import { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Dimensions,
  RefreshControl,
  Alert,
  AppState,
  Animated,
  Linking,
  Modal,
  ScrollView,
  Share,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import { useBadge } from '../lib/BadgeContext';
import SwipeScreen from './SwipeScreen';
import LikesYouScreen from './LikesYouScreen';
import UserProfileScreen from './UserProfileScreen';
import CommentsScreen from './CommentsScreen';
import MessagesScreen from './MessagesScreen';
import NotificationsScreen from './NotificationsScreen';
import FriendRequestsScreen from './FriendRequestsScreen';

const { width } = Dimensions.get('window');

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
  const secs = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (secs < 60) return 'just now';
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

function FloatingEmoji({ emoji, offsetX }) {
  const translateY = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 50, bounciness: 8 }),
      Animated.timing(translateY, { toValue: -150, duration: 850, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(380),
        Animated.timing(opacity, { toValue: 0, duration: 470, useNativeDriver: true }),
      ]),
    ]).start();
  }, []);

  return (
    <Animated.Text
      style={{
        position: 'absolute',
        fontSize: 26,
        transform: [{ translateX: offsetX }, { translateY }, { scale }],
        opacity,
      }}
    >
      {emoji}
    </Animated.Text>
  );
}

function RatingButton({ count, type, active, onPress }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const scale = useRef(new Animated.Value(1)).current;
  const config = {
    fire:  { color: colors.fire,  emoji: '🔥' },
    ok:    { color: colors.ok,    emoji: '😐' },
    trash: { color: colors.trash, emoji: '💀' },
  };
  const { color, emoji } = config[type];

  const handlePress = () => {
    Animated.sequence([
      Animated.spring(scale, { toValue: 1.2, useNativeDriver: true, speed: 80, bounciness: 12 }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 25, bounciness: 4 }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View style={[styles.ratingBtnWrap, { transform: [{ scale }] }]}>
      <TouchableOpacity
        onPress={handlePress}
        style={[
          styles.ratingBtn,
          { borderColor: active ? color : colors.border },
          active && { backgroundColor: color + '20' },
        ]}
        activeOpacity={0.7}
      >
        <Text style={styles.ratingEmoji}>{emoji}</Text>
        <Text style={[styles.ratingCount, { color: active ? color : colors.muted }]}>{count}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

function SkeletonCard() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const anim = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.85, duration: 750, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 750, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  const bg = colors.border;
  return (
    <Animated.View style={[styles.cardOuter, { opacity: anim }]}>
      <View style={styles.card}>
        <View style={styles.skeletonHeader}>
          <View style={[styles.skeletonCircle, { backgroundColor: bg }]} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={[styles.skeletonLine, { width: '42%', backgroundColor: bg }]} />
            <View style={[styles.skeletonLine, { width: '26%', backgroundColor: bg }]} />
          </View>
        </View>
        <View style={[styles.skeletonImage, { backgroundColor: bg }]} />
        <View style={styles.skeletonBody}>
          <View style={styles.skeletonBtnRow}>
            <View style={[styles.skeletonBtn, { backgroundColor: bg }]} />
            <View style={[styles.skeletonBtn, { backgroundColor: bg }]} />
            <View style={[styles.skeletonBtn, { backgroundColor: bg }]} />
          </View>
          <View style={[styles.skeletonLine, { width: '35%', backgroundColor: bg }]} />
        </View>
      </View>
    </Animated.View>
  );
}

function OutfitCard({ item, onRate, onViewProfile, onViewComments, onDelete, savedItemIds, onSaveItem, onReport, onSavePostToCollection, onSaveItemToCollection }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const initial = (item.username || '?')[0].toUpperCase();
  const [particles, setParticles] = useState([]);
  const [outfitSheetVisible, setOutfitSheetVisible] = useState(false);
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);
  const lastTapRef = useRef(0);
  const fireFlashAnim = useRef(new Animated.Value(0)).current;
  const moreSlideAnim = useRef(new Animated.Value(200)).current;

  const openMoreMenu = () => {
    setMoreMenuVisible(true);
    Animated.spring(moreSlideAnim, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
  };

  const closeMoreMenu = (callback) => {
    Animated.timing(moreSlideAnim, { toValue: 200, duration: 200, useNativeDriver: true }).start(() => {
      setMoreMenuVisible(false);
      moreSlideAnim.setValue(200);
      callback?.();
    });
  };

  const spawnParticles = (type) => {
    const emojiMap = { fire: '🔥', ok: '😐', trash: '💀' };
    const emoji = emojiMap[type];
    if (!emoji) return;
    const newPs = Array.from({ length: 5 }, (_, i) => ({
      id: `${Date.now()}-${i}`,
      emoji,
      offsetX: (Math.random() - 0.5) * 110,
    }));
    setParticles((prev) => [...prev, ...newPs]);
    const ids = newPs.map((p) => p.id);
    setTimeout(() => {
      setParticles((prev) => prev.filter((p) => !ids.includes(p.id)));
    }, 1100);
  };

  const handleRate = (id, type) => {
    // Only animate when adding a reaction, not when toggling it off
    if (item.userRating !== type) spawnParticles(type);
    onRate(id, type);
  };

  const handleDeletePress = () => {
    Alert.alert(t('deletePost'), t('deletePostConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => onDelete(item.id) },
    ]);
  };

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      if (item.userRating !== 'fire') handleRate(item.id, 'fire');
      Animated.sequence([
        Animated.timing(fireFlashAnim, { toValue: 1, duration: 150, useNativeDriver: true }),
        Animated.timing(fireFlashAnim, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]).start();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  const handleSharePost = async () => {
    const url = `https://ratemyoutfit.app/post/${item.id}`;
    await Share.share({
      message: `${t('shopOutfit')} — Rate My Outfit:\n${url}`,
      url,
    });
  };

  const handleMorePress = () => openMoreMenu();

  return (
    <View style={styles.cardOuter}>
      <View style={styles.card}>
        {/* Card header: avatar + username + action */}
        <TouchableOpacity
          style={styles.cardHeader}
          onPress={() => onViewProfile(item.user_id)}
          activeOpacity={0.7}
        >
          {item.avatar_url ? (
            <Image source={{ uri: item.avatar_url }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          )}
          <View style={styles.cardHeaderInfo}>
            <Text style={styles.username}>@{item.username}</Text>
            <Text style={styles.postTime}>{formatTimeAgo(item.created_at)}</Text>
            {item.is_public === false && (
              <View style={styles.friendsTag}>
                <Ionicons name="people-outline" size={10} color={colors.accent} />
                <Text style={styles.friendsTagText}>{t('friendsOnly')}</Text>
              </View>
            )}
          </View>
          {onDelete ? (
            <TouchableOpacity onPress={handleDeletePress} activeOpacity={0.7} style={styles.cardAction}>
              <Ionicons name="trash-outline" size={17} color={colors.muted} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={handleMorePress} activeOpacity={0.7} style={styles.cardAction}>
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
            </TouchableOpacity>
          )}
        </TouchableOpacity>

        {/* Outfit image — double-tap for 🔥 */}
        <TouchableOpacity activeOpacity={1} onPress={handleImageTap}>
          <Image source={{ uri: item.image_url }} style={styles.cardImage} resizeMode="cover" />
          <Animated.View style={[styles.fireFlashOverlay, { opacity: fireFlashAnim }]} pointerEvents="none">
            <Text style={styles.fireFlashEmoji}>🔥</Text>
          </Animated.View>
        </TouchableOpacity>

        {/* Card body */}
        <View style={styles.cardBody}>
          {item.caption ? (
            <Text style={styles.caption}>{item.caption}</Text>
          ) : null}

          <View style={styles.ratingsRow}>
            <RatingButton count={item.fire_count} type="fire" active={item.userRating === 'fire'} onPress={() => handleRate(item.id, 'fire')} />
            <RatingButton count={item.ok_count}   type="ok"    active={item.userRating === 'ok'}    onPress={() => handleRate(item.id, 'ok')} />
            <RatingButton count={item.trash_count} type="trash" active={item.userRating === 'trash'} onPress={() => handleRate(item.id, 'trash')} />
          </View>

          <View style={styles.cardActions}>
            <TouchableOpacity
              style={styles.commentsBtn}
              onPress={() => onViewComments(item.id)}
              activeOpacity={0.7}
            >
              <Ionicons name="chatbubble-outline" size={13} color={colors.muted} />
              <Text style={styles.commentsBtnText}>{t('viewComments')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.commentsBtn}
              onPress={handleSharePost}
              activeOpacity={0.7}
            >
              <Ionicons name="share-outline" size={13} color={colors.muted} />
              <Text style={styles.commentsBtnText}>{t('share')}</Text>
            </TouchableOpacity>
          </View>

          {item.items?.length > 0 && (
            <TouchableOpacity
              style={styles.shopOutfitBtn}
              onPress={() => setOutfitSheetVisible(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="bag-outline" size={14} color={colors.accent} />
              <Text style={styles.shopOutfitBtnText}>
                {t('shopOutfit')} ({item.items.length})
              </Text>
              <Ionicons name="chevron-forward" size={13} color={colors.accent} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Outfit items bottom sheet */}
      {item.items?.length > 0 && (
        <Modal
          visible={outfitSheetVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setOutfitSheetVisible(false)}
        >
          <View style={{ flex: 1 }}>
            <TouchableOpacity
              style={styles.sheetOverlay}
              activeOpacity={1}
              onPress={() => setOutfitSheetVisible(false)}
            />
          </View>
          <View style={styles.sheetContainer}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('outfitItems')} ({item.items.length})</Text>
              <TouchableOpacity onPress={() => setOutfitSheetVisible(false)} activeOpacity={0.7}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.sheetScroll}>
              {item.items.map((oi) => {
                const saved = savedItemIds?.has(oi.id) ?? false;
                const openLink = () => {
                  if (!oi.link) return;
                  const url = oi.link.startsWith('http') ? oi.link : `https://${oi.link}`;
                  Linking.openURL(url).catch(() => {});
                };
                return (
                  <View key={oi.id} style={styles.sheetItem}>
                    <View style={styles.outfitItemInfo}>
                      <Text style={styles.outfitItemName} numberOfLines={1}>{oi.name}</Text>
                      {(oi.brand || oi.price) ? (
                        <Text style={styles.outfitItemSub} numberOfLines={1}>
                          {[oi.brand, oi.price].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.outfitItemActions}>
                      {oi.link ? (
                        <TouchableOpacity onPress={openLink} style={styles.outfitItemBtn} activeOpacity={0.7}>
                          <Ionicons name="link-outline" size={18} color={colors.muted} />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity onPress={() => onSaveItemToCollection?.(oi.id)} style={styles.outfitItemBtn} activeOpacity={0.7}>
                        <Ionicons name="folder-outline" size={18} color={colors.muted} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => onSaveItem?.(oi.id)} style={styles.outfitItemBtn} activeOpacity={0.7}>
                        <Ionicons
                          name={saved ? 'bookmark' : 'bookmark-outline'}
                          size={18}
                          color={saved ? colors.accent : colors.muted}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </Modal>
      )}

      {/* Post options bottom sheet */}
      <Modal
        visible={moreMenuVisible}
        transparent
        animationType="none"
        onRequestClose={() => closeMoreMenu()}
      >
        <TouchableOpacity
          style={styles.moreOverlay}
          activeOpacity={1}
          onPress={() => closeMoreMenu()}
        />
        <Animated.View
          style={[styles.moreSheet, { transform: [{ translateY: moreSlideAnim }] }]}
        >
          <View style={styles.moreHandle} />
          <TouchableOpacity
            style={styles.moreItem}
            activeOpacity={0.7}
            onPress={() => closeMoreMenu(onSavePostToCollection)}
          >
            <Ionicons name="folder-outline" size={20} color={colors.text} />
            <Text style={styles.moreItemText}>{t('saveToCollection')}</Text>
          </TouchableOpacity>
          <View style={styles.moreDivider} />
          <TouchableOpacity
            style={styles.moreItem}
            activeOpacity={0.7}
            onPress={() => closeMoreMenu(onReport)}
          >
            <Ionicons name="flag-outline" size={20} color="#ff4444" />
            <Text style={[styles.moreItemText, { color: '#ff4444' }]}>{t('reportPost')}</Text>
          </TouchableOpacity>
          <View style={styles.moreSeparator} />
          <TouchableOpacity
            style={styles.moreItem}
            activeOpacity={0.7}
            onPress={() => closeMoreMenu()}
          >
            <Text style={[styles.moreItemText, { color: colors.muted }]}>{t('cancel')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </Modal>

      {/* Floating emoji particles — outside overflow:hidden so they aren't clipped */}
      <View style={styles.particlesLayer} pointerEvents="none">
        {particles.map((p) => (
          <FloatingEmoji key={p.id} emoji={p.emoji} offsetX={p.offsetX} />
        ))}
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds, isAdmin } = useBlock();
  const { registerBadgeRefresh, swipePendingCount, setSwipePendingCount } = useBadge();
  const styles = makeStyles(colors);

  const [feedType, setFeedType] = useState('discover');
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profileUserId, setProfileUserId] = useState(null);
  const [commentsPostId, setCommentsPostId] = useState(null);
  const [messagesVisible, setMessagesVisible] = useState(false);
  const [notifVisible, setNotifVisible] = useState(false);
  const [notifUnread, setNotifUnread] = useState(0);
  const [msgUnread, setMsgUnread] = useState(0);
  const [friendReqVisible, setFriendReqVisible] = useState(false);
  const [pendingConversation, setPendingConversation] = useState(null);
  const [savedItemIds, setSavedItemIds] = useState(new Set());
  const [swipeScreenVisible, setSwipeScreenVisible] = useState(false);
  const [likesYouVisible, setLikesYouVisible] = useState(false);
  const [collectionPickerTarget, setCollectionPickerTarget] = useState(null); // { type: 'post'|'item', id }
  const [userCollections, setUserCollections] = useState([]);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollName, setNewCollName] = useState('');

  // Bell badge: all non-message notifications
  const fetchUnreadCount = useCallback(async () => {
    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', session.user.id)
      .eq('is_read', false)
      .neq('type', 'message');
    setNotifUnread(count ?? 0);
  }, [session]);

  // Chat badge: message notifications only
  const fetchMsgUnreadCount = useCallback(async () => {
    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', session.user.id)
      .eq('type', 'message')
      .eq('is_read', false);
    setMsgUnread(count ?? 0);
  }, [session]);

  // Swipe Fits pending likes: users who liked me but I haven't matched with yet
  const fetchSwipePendingCount = useCallback(async () => {
    const [likedMeRes, iLikedRes] = await Promise.all([
      supabase.from('outfit_swipe_likes').select('liker_id').eq('liked_user_id', session.user.id),
      supabase.from('outfit_swipe_likes').select('liked_user_id').eq('liker_id', session.user.id),
    ]);
    const iLikedSet = new Set((iLikedRes.data || []).map((r) => r.liked_user_id));
    const pending = (likedMeRes.data || []).filter((r) => !iLikedSet.has(r.liker_id));
    const count = new Set(pending.map((r) => r.liker_id)).size;
    setSwipePendingCount(count);
  }, [session, setSwipePendingCount]);

  useEffect(() => {
    fetchUnreadCount();
    fetchMsgUnreadCount();
    fetchSwipePendingCount();
  }, [fetchUnreadCount, fetchMsgUnreadCount, fetchSwipePendingCount]);

  // Register badge refresh so other screens (e.g. Search) can trigger it
  useEffect(() => {
    registerBadgeRefresh(() => {
      fetchUnreadCount();
      fetchMsgUnreadCount();
      fetchSwipePendingCount();
    });
  }, [registerBadgeRefresh, fetchUnreadCount, fetchMsgUnreadCount, fetchSwipePendingCount]);

  // Re-sync badge counts when app comes back to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        fetchUnreadCount();
        fetchMsgUnreadCount();
        fetchSwipePendingCount();
      }
    });
    return () => sub.remove();
  }, [fetchUnreadCount, fetchMsgUnreadCount, fetchSwipePendingCount]);

  // Re-sync badge counts when the Home tab gains focus (e.g. switching back from another tab)
  useFocusEffect(
    useCallback(() => {
      fetchUnreadCount();
      fetchMsgUnreadCount();
      fetchSwipePendingCount();
    }, [fetchUnreadCount, fetchMsgUnreadCount, fetchSwipePendingCount])
  );

  // Real-time: update badge counters on notification INSERT and UPDATE events
  useEffect(() => {
    const channel = supabase
      .channel('notif-badge')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` },
        (payload) => {
          if (payload.new?.type === 'message') {
            setMsgUnread((prev) => prev + 1);
          } else {
            setNotifUnread((prev) => prev + 1);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` },
        (payload) => {
          if (payload.new?.is_read === true) {
            if (payload.new?.type === 'message') {
              fetchMsgUnreadCount();
            } else {
              fetchUnreadCount();
            }
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session, fetchUnreadCount, fetchMsgUnreadCount]);

  const handleNotifNavigate = (type, item) => {
    setNotifVisible(false);
    setNotifUnread(0);
    switch (type) {
      case 'friend_requests':
        setFriendReqVisible(true);
        break;
      case 'profile':
        setProfileUserId(item.actor_id);
        break;
      case 'comments':
        setCommentsPostId(item.post_id);
        break;
      case 'chat':
        setPendingConversation(item.conversation_id ? {
          id: item.conversation_id,
          otherUser: {
            id: item.actor_id,
            username: item.actor?.username ?? 'unknown',
            avatar_url: item.actor?.avatar_url ?? '',
          },
        } : null);
        setMessagesVisible(true);
        break;
      default:
        break;
    }
  };

  const fetchPosts = useCallback(async () => {
    let postData;

    if (feedType === 'friends') {
      const { data: friendships } = await supabase
        .from('friendships')
        .select('requester_id, addressee_id')
        .eq('status', 'accepted')
        .or(`requester_id.eq.${session.user.id},addressee_id.eq.${session.user.id}`);

      const friendIds = (friendships || []).map((f) =>
        f.requester_id === session.user.id ? f.addressee_id : f.requester_id
      );
      const ids = [...new Set([session.user.id, ...friendIds])];

      const { data } = await supabase
        .from('posts')
        .select('*, profiles!user_id(username, avatar_url)')
        .in('user_id', ids)
        .order('created_at', { ascending: false })
        .limit(30);
      postData = data;
    } else {
      const { data } = await supabase
        .from('posts')
        .select('*, profiles!user_id(username, avatar_url)')
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(30);
      postData = data;
    }

    if (!postData || postData.length === 0) {
      setPosts([]);
      setSavedItemIds(new Set());
      return;
    }

    // Filter out posts from blocked users (in either direction)
    const filtered = postData.filter((p) => !blockedIds.has(p.user_id));

    if (filtered.length === 0) {
      setPosts([]);
      setSavedItemIds(new Set());
      return;
    }

    const postIds = filtered.map((p) => p.id);
    const { data: myRatings } = await supabase
      .from('ratings')
      .select('post_id, rating_type')
      .in('post_id', postIds)
      .eq('user_id', session.user.id);

    const ratingMap = {};
    myRatings?.forEach((r) => { ratingMap[r.post_id] = r.rating_type; });

    // Fetch outfit items for these posts
    const { data: itemsData } = await supabase
      .from('outfit_items')
      .select('id, name, brand, link, price, sort_order, post_id')
      .in('post_id', postIds)
      .order('sort_order', { ascending: true });

    const itemsByPost = {};
    (itemsData || []).forEach((oi) => {
      if (!itemsByPost[oi.post_id]) itemsByPost[oi.post_id] = [];
      itemsByPost[oi.post_id].push(oi);
    });

    // Fetch which items the current user has saved
    const allItemIds = (itemsData || []).map((oi) => oi.id);
    const newSavedIds = new Set();
    if (allItemIds.length > 0) {
      const { data: savedData } = await supabase
        .from('saved_items')
        .select('outfit_item_id')
        .eq('user_id', session.user.id)
        .in('outfit_item_id', allItemIds);
      (savedData || []).forEach((s) => newSavedIds.add(s.outfit_item_id));
    }
    setSavedItemIds(newSavedIds);

    setPosts(
      filtered.map((p) => ({
        ...p,
        username: p.profiles?.username ?? 'unknown',
        avatar_url: p.profiles?.avatar_url ?? '',
        userRating: ratingMap[p.id] ?? null,
        items: itemsByPost[p.id] || [],
      }))
    );
  }, [session, feedType]);

  useEffect(() => {
    setLoading(true);
    fetchPosts().finally(() => setLoading(false));
  }, [fetchPosts]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchPosts(), fetchUnreadCount(), fetchMsgUnreadCount(), fetchSwipePendingCount()]);
    setRefreshing(false);
  };

  const handleDeletePost = async (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    const { error } = await supabase.from('posts').delete().eq('id', postId);
    if (error) {
      fetchPosts();
      Alert.alert(t('deleteFailed'), error.message);
    }
  };

  const handleRate = async (postId, ratingType) => {
    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const prevRating = post.userRating;
        const updated = { ...post };
        if (prevRating) updated[`${prevRating}_count`] -= 1;
        if (prevRating !== ratingType) {
          updated[`${ratingType}_count`] += 1;
          updated.userRating = ratingType;
        } else {
          updated.userRating = null;
        }
        return updated;
      })
    );

    await supabase.rpc('rate_post', { p_post_id: postId, p_rating_type: ratingType });
  };

  const submitReport = async (postId, reason) => {
    const { error } = await supabase.from('reports').insert({ post_id: postId, user_id: session.user.id, reason });
    if (!error) Alert.alert(t('reported'), t('reportedMsg'));
  };

  const handleReport = (postId) => {
    Alert.alert(t('reportPost'), t('whyReporting'), [
      { text: t('reportReasonSpam'), onPress: () => submitReport(postId, 'spam') },
      { text: t('reportReasonInappropriate'), onPress: () => submitReport(postId, 'inappropriate') },
      { text: t('reportReasonHarassment'), onPress: () => submitReport(postId, 'harassment') },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };

  const handleSaveItem = async (itemId) => {
    const isSaved = savedItemIds.has(itemId);
    setSavedItemIds((prev) => {
      const next = new Set(prev);
      isSaved ? next.delete(itemId) : next.add(itemId);
      return next;
    });
    if (isSaved) {
      await supabase.from('saved_items').delete()
        .eq('user_id', session.user.id).eq('outfit_item_id', itemId);
    } else {
      await supabase.from('saved_items').insert({
        user_id: session.user.id,
        outfit_item_id: itemId,
      });
    }
  };

  const fetchUserCollections = async () => {
    const { data } = await supabase
      .from('collections')
      .select('id, name')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    setUserCollections(data || []);
  };

  const openCollectionPicker = (target) => {
    setCollectionPickerTarget(target);
    fetchUserCollections();
  };

  const closeCollectionPicker = () => {
    setCollectionPickerTarget(null);
    setCreatingCollection(false);
    setNewCollName('');
  };

  const handleSaveToCollection = async (collectionId) => {
    if (!collectionPickerTarget) return;
    const { type, id } = collectionPickerTarget;
    const table = type === 'post' ? 'collection_posts' : 'collection_items';
    const payload = type === 'post'
      ? { collection_id: collectionId, post_id: id }
      : { collection_id: collectionId, outfit_item_id: id };
    const { error } = await supabase.from(table).insert(payload);
    if (error) {
      if (error.code === '23505') Alert.alert(t('alreadySaved'), t('alreadySavedMsg'));
      else Alert.alert(t('error'), error.message);
      return;
    }
    closeCollectionPicker();
  };

  const handleCreateAndSave = async () => {
    const name = newCollName.trim();
    if (!name || !collectionPickerTarget) return;
    const { data, error } = await supabase
      .from('collections')
      .insert({ user_id: session.user.id, name })
      .select('id')
      .single();
    if (error) { Alert.alert(t('error'), error.message); return; }
    await handleSaveToCollection(data.id);
    setUserCollections((prev) => [{ id: data.id, name }, ...prev]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>{t('rateMyOutfit')}</Text>
          </View>
          <View style={styles.headerBtn} />
          <View style={styles.headerBtn} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 20, paddingTop: 6 }} scrollEnabled={false}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>{t('rateMyOutfit')}</Text>
        </View>
        <TouchableOpacity
          onPress={() => setNotifVisible(true)}
          activeOpacity={0.7}
          style={styles.headerBtn}
        >
          <View>
            <Ionicons name="notifications-outline" size={22} color={colors.text} />
            {notifUnread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{notifUnread > 9 ? '9+' : String(notifUnread)}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setMessagesVisible(true)}
          activeOpacity={0.7}
          style={styles.headerBtn}
        >
          <View>
            <Ionicons name="chatbubble-outline" size={22} color={colors.accent} />
            {msgUnread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{msgUnread > 9 ? '9+' : String(msgUnread)}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {/* Feed tabs */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, feedType === 'discover' && styles.tabActive]}
          onPress={() => setFeedType('discover')}
          activeOpacity={0.7}
        >
          <Text style={[styles.tabText, feedType === 'discover' && styles.tabTextActive]}>{t('discover')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, feedType === 'friends' && styles.tabActive]}
          onPress={() => setFeedType('friends')}
          activeOpacity={0.7}
        >
          <Text style={[styles.tabText, feedType === 'friends' && styles.tabTextActive]}>{t('friendsFeed')}</Text>
        </TouchableOpacity>
      </View>

      {swipePendingCount > 0 && (
        <TouchableOpacity
          style={styles.swipeBanner}
          onPress={() => setLikesYouVisible(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.swipeBannerEmoji}>🔥</Text>
          <Text style={styles.swipeBannerText}>
            {swipePendingCount} {t('peopleLikedYourStyle')}
          </Text>
          <Ionicons name="chevron-forward" size={15} color={colors.accent} />
        </TouchableOpacity>
      )}

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <OutfitCard
            item={item}
            onRate={handleRate}
            onViewProfile={(userId) => setProfileUserId(userId)}
            onViewComments={(postId) => setCommentsPostId(postId)}
            onDelete={(item.user_id === session.user.id || isAdmin) ? handleDeletePost : null}
            savedItemIds={savedItemIds}
            onSaveItem={handleSaveItem}
            onReport={() => handleReport(item.id)}
            onSavePostToCollection={() => openCollectionPicker({ type: 'post', id: item.id })}
            onSaveItemToCollection={(itemId) => openCollectionPicker({ type: 'item', id: itemId })}
          />
        )}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 20, paddingTop: 6 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="shirt-outline" size={38} color={colors.accent} />
            </View>
            <Text style={styles.emptyTitle}>
              {feedType === 'friends' ? t('noFriendPosts') : t('noFitsYet')}
            </Text>
            {feedType === 'discover' && (
              <Text style={styles.emptySubtitle}>{t('noFitsYetSub')}</Text>
            )}
          </View>
        }
      />

      <UserProfileScreen
        visible={profileUserId !== null}
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />
      <CommentsScreen
        visible={commentsPostId !== null}
        postId={commentsPostId}
        onClose={() => setCommentsPostId(null)}
      />
      <MessagesScreen
        visible={messagesVisible}
        pendingConversation={pendingConversation}
        onRefreshBadge={(count) => setMsgUnread(count)}
        onClose={() => {
          setMessagesVisible(false);
          setPendingConversation(null);
          fetchMsgUnreadCount();
        }}
      />
      <NotificationsScreen
        visible={notifVisible}
        onClose={() => {
          setNotifVisible(false);
          fetchUnreadCount();
        }}
        onNavigate={handleNotifNavigate}
      />
      <FriendRequestsScreen
        visible={friendReqVisible}
        onClose={() => setFriendReqVisible(false)}
        onBadgeChange={() => {}}
      />
      <LikesYouScreen
        visible={likesYouVisible}
        onClose={() => setLikesYouVisible(false)}
        onOpenSwipeFeed={() => {
          setLikesYouVisible(false);
          setSwipeScreenVisible(true);
        }}
      />
      <Modal
        visible={swipeScreenVisible}
        animationType="slide"
        onRequestClose={() => setSwipeScreenVisible(false)}
      >
        <SwipeScreen onClose={() => setSwipeScreenVisible(false)} />
      </Modal>

      {/* Collection picker bottom sheet */}
      <Modal
        visible={collectionPickerTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={closeCollectionPicker}
      >
        <View style={{ flex: 1 }}>
          <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closeCollectionPicker} />
        </View>
        <View style={styles.sheetContainer}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>
              {creatingCollection ? t('newCollection') : t('saveToCollection')}
            </Text>
            <TouchableOpacity onPress={closeCollectionPicker} activeOpacity={0.7}>
              <Ionicons name="close" size={20} color={colors.muted} />
            </TouchableOpacity>
          </View>
          {creatingCollection ? (
            <View style={styles.collCreateRow}>
              <TextInput
                style={styles.collCreateInput}
                placeholder={t('collectionName')}
                placeholderTextColor={colors.muted}
                value={newCollName}
                onChangeText={setNewCollName}
                autoFocus
                maxLength={50}
                returnKeyType="done"
                onSubmitEditing={handleCreateAndSave}
              />
              <TouchableOpacity
                style={[styles.collCreateBtn, !newCollName.trim() && { opacity: 0.4 }]}
                onPress={handleCreateAndSave}
                activeOpacity={0.7}
                disabled={!newCollName.trim()}
              >
                <Text style={styles.collCreateBtnText}>{t('createCollection')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={styles.collPickerRow}
                onPress={() => setCreatingCollection(true)}
                activeOpacity={0.7}
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.accent} />
                <Text style={[styles.collPickerRowText, { color: colors.accent }]}>{t('newCollection')}</Text>
              </TouchableOpacity>
              {userCollections.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.collPickerRow}
                  onPress={() => handleSaveToCollection(c.id)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="folder-outline" size={20} color={colors.text} />
                  <Text style={styles.collPickerRowText}>{c.name}</Text>
                </TouchableOpacity>
              ))}
              {userCollections.length === 0 && (
                <Text style={styles.collPickerEmpty}>{t('noCollectionsYet')}</Text>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>
    </SafeAreaView>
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
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerLeft: {
    flex: 1,
  },
  headerBtn: {
    padding: 2,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  headerTitle: {
    color: C.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    padding: 56,
    alignItems: 'center',
    gap: 12,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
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
  emptySubtitle: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 10,
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: C.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 9,
  },
  tabActive: {
    backgroundColor: C.accent,
  },
  tabText: {
    color: C.muted,
    fontWeight: '600',
    fontSize: 13,
  },
  tabTextActive: {
    color: '#fff',
  },
  friendsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  friendsTagText: {
    color: C.accent,
    fontSize: 10,
    fontWeight: '700',
  },
  // Swipe pending banner
  swipeBanner: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 2,
    borderRadius: 14,
    backgroundColor: C.accent + '12',
    borderWidth: 1,
    borderColor: C.accent + '40',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  swipeBannerEmoji: {
    fontSize: 16,
  },
  swipeBannerText: {
    flex: 1,
    color: C.accent,
    fontWeight: '700',
    fontSize: 14,
  },
  // Post card
  cardOuter: {
    marginHorizontal: 12,
    marginTop: 12,
    position: 'relative',
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.border,
  },
  particlesLayer: {
    position: 'absolute',
    bottom: 52,
    left: 0,
    right: 0,
    height: 200,
    alignItems: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  cardHeaderInfo: {
    flex: 1,
  },
  username: {
    color: C.text,
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: -0.2,
  },
  postTime: {
    color: C.muted,
    fontSize: 12,
    marginTop: 1,
  },
  cardAction: {
    padding: 4,
  },
  // ── Post options bottom sheet ──
  moreOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  moreSheet: {
    backgroundColor: '#0f0f0f',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 32,
    paddingTop: 8,
  },
  moreHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#444',
    alignSelf: 'center',
    marginBottom: 12,
  },
  moreItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  moreItemText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  moreDivider: {
    height: 1,
    backgroundColor: '#222',
    marginHorizontal: 22,
  },
  moreSeparator: {
    height: 8,
    backgroundColor: '#1a1a1a',
    marginVertical: 8,
  },
  cardImage: {
    width: '100%',
    height: width * 1.05,
    backgroundColor: C.cardBg,
  },
  cardBody: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  caption: {
    color: C.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  ratingsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ratingBtnWrap: {
    flex: 1,
  },
  ratingBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  ratingEmoji: {
    fontSize: 15,
    lineHeight: 18,
  },
  ratingCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  commentsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: C.tagBg,
    borderWidth: 1,
    borderColor: C.border,
  },
  commentsBtnText: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  shopOutfitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.accent + '55',
    backgroundColor: C.accent + '12',
  },
  shopOutfitBtnText: {
    color: C.accent,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheetContainer: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 32,
    maxHeight: '70%',
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.border,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  sheetTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sheetScroll: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  outfitItemInfo: {
    flex: 1,
    gap: 2,
  },
  outfitItemName: {
    color: C.text,
    fontSize: 14,
    fontWeight: '600',
  },
  outfitItemSub: {
    color: C.muted,
    fontSize: 12,
  },
  outfitItemActions: {
    flexDirection: 'row',
    gap: 2,
  },
  outfitItemBtn: {
    padding: 6,
  },
  // Double-tap fire flash
  fireFlashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fireFlashEmoji: {
    fontSize: 80,
  },
  // Card action row (comments + share)
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  // Skeleton loading
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  skeletonCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  skeletonLine: {
    height: 11,
    borderRadius: 6,
  },
  skeletonImage: {
    width: '100%',
    height: width * 1.05,
  },
  skeletonBody: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  skeletonBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  skeletonBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
  },
  // ── Collection picker ──
  collPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  collPickerRowText: {
    color: C.text,
    fontSize: 15,
    fontWeight: '600',
  },
  collPickerEmpty: {
    color: C.muted,
    fontSize: 13,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  collCreateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  collCreateInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: C.text,
    fontSize: 15,
    backgroundColor: C.bg,
  },
  collCreateBtn: {
    backgroundColor: C.accent,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  collCreateBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
});
