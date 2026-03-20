import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Animated,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import UserProfileScreen from './UserProfileScreen';

const PERIOD_KEYS = ['today', 'week', 'allTime'];
const PERIOD_LIMIT = { today: 10, week: 10, allTime: 100 };

function SkeletonRow() {
  const { colors } = useTheme();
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
  const styles = makeStyles(colors);
  return (
    <Animated.View style={[styles.card, { opacity: anim, borderColor: bg }]}>
      <View style={[styles.skeletonRank, { backgroundColor: bg }]} />
      <View style={[styles.skeletonThumb, { backgroundColor: bg }]} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={[styles.skeletonLine, { width: '55%', backgroundColor: bg }]} />
        <View style={[styles.skeletonLine, { width: '35%', backgroundColor: bg }]} />
      </View>
      <View style={[styles.skeletonScore, { backgroundColor: bg }]} />
    </Animated.View>
  );
}

function LeaderboardCard({ item, onViewProfile }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const rankColor = (rank) => {
    if (rank === 1) return colors.gold;
    if (rank === 2) return colors.silver;
    if (rank === 3) return colors.bronze;
    return colors.border;
  };

  const rankBg = (rank) => {
    if (rank === 1) return colors.gold + '18';
    if (rank === 2) return colors.silver + '12';
    if (rank === 3) return colors.bronze + '14';
    return 'transparent';
  };

  const medalIcon = (rank) => {
    if (rank <= 3) return 'medal';
    return null;
  };

  const initial = (item.username ?? '?')[0].toUpperCase();
  const medal = medalIcon(item.rank);
  const bc = rankColor(item.rank);
  const bg = rankBg(item.rank);

  return (
    <View style={[styles.card, { borderColor: bc, backgroundColor: item.rank <= 3 ? bg : colors.surface }]}>
      {/* Rank */}
      <View style={styles.rankCol}>
        {medal && <Ionicons name={medal} size={16} color={bc} />}
        <View style={[styles.rankBadge, { backgroundColor: bc + '20', borderColor: bc }]}>
          <Text style={[styles.rankText, { color: bc }]}>#{item.rank}</Text>
        </View>
      </View>

      {/* Outfit thumbnail */}
      <Image source={{ uri: item.image_url }} style={styles.thumbnail} />

      {/* Info — tappable to open profile */}
      <TouchableOpacity
        style={styles.info}
        onPress={() => item.user_id && onViewProfile(item.user_id)}
        activeOpacity={0.7}
      >
        {/* Avatar + username row */}
        <View style={styles.authorRow}>
          {item.avatar_url ? (
            <Image source={{ uri: item.avatar_url }} style={styles.miniAvatar} />
          ) : (
            <View style={[styles.miniAvatar, styles.miniAvatarFallback]}>
              <Text style={styles.miniAvatarText}>{initial}</Text>
            </View>
          )}
          <Text style={styles.username} numberOfLines={1}>@{item.username}</Text>
        </View>

        {item.caption ? (
          <Text style={styles.caption} numberOfLines={1}>{item.caption}</Text>
        ) : null}

        {/* Stats */}
        <View style={styles.stats}>
          <View style={styles.statPill}>
            <Ionicons name="flame" size={12} color={colors.fire} />
            <Text style={styles.statPillText}>{item.fire_count}</Text>
          </View>
          <View style={[styles.statPill, { borderColor: colors.gold + '44' }]}>
            <Ionicons name="star" size={12} color={colors.gold} />
            <Text style={[styles.statPillText, { color: colors.gold }]}>{item.score} pts</Text>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
}

export default function LeaderboardScreen() {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [activePeriod, setActivePeriod] = useState('week');
  const [topFits, setTopFits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profileUserId, setProfileUserId] = useState(null);

  const fetchLeaderboard = useCallback(async (period) => {
    setLoading(true);

    let query = supabase
      .from('posts')
      .select('id, user_id, image_url, caption, fire_count, ok_count, trash_count, score, created_at, profiles!user_id(username, avatar_url)')
      .eq('is_public', true)
      .limit(500);

    if (period === 'today') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      query = query.gte('created_at', start.toISOString());
    } else if (period === 'week') {
      const start = new Date();
      const day = start.getDay();
      start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day));
      start.setHours(0, 0, 0, 0);
      query = query.gte('created_at', start.toISOString());
    }

    const { data } = await query;

    const MIN_RATINGS = 3;
    const limit = PERIOD_LIMIT[period] ?? 10;
    const ranked = (data || [])
      .filter((p) => p.fire_count + p.ok_count + p.trash_count >= MIN_RATINGS)
      .sort((a, b) => {
        const totalA = a.fire_count + a.ok_count + a.trash_count;
        const totalB = b.fire_count + b.ok_count + b.trash_count;
        const avgA = (a.fire_count * 3 + a.ok_count - a.trash_count * 2) / totalA;
        const avgB = (b.fire_count * 3 + b.ok_count - b.trash_count * 2) / totalB;
        if (avgB !== avgA) return avgB - avgA;
        if (totalB !== totalA) return totalB - totalA;
        return new Date(b.created_at) - new Date(a.created_at);
      })
      .slice(0, limit)
      .map((p, i) => ({
        ...p,
        rank: i + 1,
        username: p.profiles?.username ?? 'unknown',
        avatar_url: p.profiles?.avatar_url ?? '',
      }));

    setTopFits(ranked);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchLeaderboard(activePeriod);
  }, [activePeriod, fetchLeaderboard]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchLeaderboard(activePeriod);
    setRefreshing(false);
  };

  const PERIOD_LABELS = { today: t('today'), week: t('week'), allTime: t('allTime') };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('topFits')}</Text>
        <Ionicons name="trophy" size={22} color={colors.gold} />
      </View>

      {/* Period tabs */}
      <View style={styles.tabs}>
        {PERIOD_KEYS.map((key) => (
          <TouchableOpacity
            key={key}
            onPress={() => setActivePeriod(key)}
            style={[styles.tab, activePeriod === key && styles.tabActive]}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activePeriod === key && styles.tabTextActive]}>
              {PERIOD_LABELS[key]}
            </Text>
            {activePeriod === key && key !== 'allTime' && (
              <View style={styles.tabDot} />
            )}
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={{ paddingTop: 4 }}>
          {[1, 2, 3, 4, 5].map((i) => <SkeletonRow key={i} />)}
        </View>
      ) : (
        <FlatList
          data={topFits}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <LeaderboardCard item={item} onViewProfile={setProfileUserId} />
          )}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingVertical: 8, paddingBottom: 16 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
          }
          ListEmptyComponent={
            <View style={styles.centered}>
              <Ionicons name="trophy-outline" size={48} color={colors.border} />
              <Text style={styles.emptyText}>{t('noFitsPeriod')}</Text>
            </View>
          }
        />
      )}

      <UserProfileScreen
        visible={profileUserId !== null}
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />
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
  headerTitle: {
    flex: 1,
    color: C.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 12,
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
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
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
  tabDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.7)',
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
  // Cards
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  rankCol: {
    width: 40,
    alignItems: 'center',
    gap: 4,
  },
  rankBadge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 3,
    alignItems: 'center',
    minWidth: 34,
  },
  rankText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  thumbnail: {
    width: 64,
    height: 82,
    borderRadius: 10,
    backgroundColor: C.cardBg,
  },
  info: {
    flex: 1,
    gap: 5,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  miniAvatarFallback: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
  username: {
    color: C.text,
    fontWeight: '700',
    fontSize: 14,
    flex: 1,
  },
  caption: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  stats: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.tagBg,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: C.border,
  },
  statPillText: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  skeletonRank: {
    width: 40,
    height: 40,
    borderRadius: 10,
  },
  skeletonThumb: {
    width: 64,
    height: 82,
    borderRadius: 10,
  },
  skeletonLine: {
    height: 11,
    borderRadius: 6,
  },
  skeletonScore: {
    width: 48,
    height: 28,
    borderRadius: 8,
  },
});
