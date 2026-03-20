import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Linking,
  ScrollView,
  Modal,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import UserProfileScreen from './UserProfileScreen';
import SwipeScreen from './SwipeScreen';
import { useBadge } from '../lib/BadgeContext';

export default function SearchScreen() {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds } = useBlock();
  const { triggerBadgeRefresh } = useBadge();
  const styles = makeStyles(colors);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profileUserId, setProfileUserId] = useState(null);
  const [suggested, setSuggested] = useState([]);
  const [trendingItems, setTrendingItems] = useState([]);
  const [savedItemIds, setSavedItemIds] = useState(new Set());
  const [swipeVisible, setSwipeVisible] = useState(false);

  const fetchTrendingItems = useCallback(async () => {
    // Fetch outfit_items with a save count by joining saved_items
    const { data: items } = await supabase
      .from('outfit_items')
      .select('id, name, brand, link, price, post_id');
    if (!items || items.length === 0) return;

    // Count saves per item
    const allIds = items.map((i) => i.id);
    const { data: saves } = await supabase
      .from('saved_items')
      .select('outfit_item_id')
      .in('outfit_item_id', allIds);

    const saveCount = {};
    (saves || []).forEach((s) => {
      saveCount[s.outfit_item_id] = (saveCount[s.outfit_item_id] || 0) + 1;
    });

    // Rank by save count desc, only show items with a name
    const ranked = items
      .filter((i) => i.name?.trim())
      .map((i) => ({ ...i, saveCount: saveCount[i.id] || 0 }))
      .sort((a, b) => b.saveCount - a.saveCount)
      .slice(0, 10);

    setTrendingItems(ranked);

    // Fetch which ones the current user has saved
    if (ranked.length > 0) {
      const { data: mySaves } = await supabase
        .from('saved_items')
        .select('outfit_item_id')
        .eq('user_id', session.user.id)
        .in('outfit_item_id', ranked.map((i) => i.id));
      const ids = new Set((mySaves || []).map((s) => s.outfit_item_id));
      setSavedItemIds(ids);
    }
  }, [session]);

  useEffect(() => {
    fetchTrendingItems();
  }, [fetchTrendingItems]);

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

  const fetchSuggested = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('id, username, avatar_url')
      .neq('id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(8);
    setSuggested((data || []).filter((u) => !blockedIds.has(u.id)));
  }, [session, blockedIds]);

  useEffect(() => {
    fetchSuggested();
  }, [fetchSuggested]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchTrendingItems(), fetchSuggested()]);
    triggerBadgeRefresh();
    setRefreshing(false);
  };

  // Re-trigger badge sync when Search tab gains focus
  useFocusEffect(
    useCallback(() => {
      triggerBadgeRefresh();
    }, [triggerBadgeRefresh])
  );

  const MIN_CHARS = 3;

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_CHARS) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, avatar_url')
        .ilike('username', `%${q}%`)
        .neq('id', session.user.id)
        .limit(30);

      // Sort: exact match first, then prefix, then contains
      const ql = q.toLowerCase();
      const sorted = (data || []).sort((a, b) => {
        const au = a.username.toLowerCase();
        const bu = b.username.toLowerCase();
        const rank = (u) => (u === ql ? 0 : u.startsWith(ql) ? 1 : 2);
        return rank(au) - rank(bu);
      });

      setResults(sorted.filter((u) => !blockedIds.has(u.id)).slice(0, 20));
      setLoading(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [query, session]);

  const q = query.trim();
  const showPreSearch = q.length === 0;
  const showMinHint = q.length > 0 && q.length < MIN_CHARS;
  const showNoResults = q.length >= MIN_CHARS && !loading && results.length === 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('search')}</Text>
      </View>

      {/* Search input */}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('searchPlaceholder')}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')} activeOpacity={0.7}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Pre-search state */}
      {showPreSearch && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />}
        >
          {/* Style Radar entry */}
          <TouchableOpacity
            style={styles.radarCard}
            onPress={() => setSwipeVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.radarEmoji}>🔥</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.radarTitle}>{t('swipeTitle')}</Text>
              <Text style={styles.radarSub}>{t('matchSubtitle')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.accent} />
          </TouchableOpacity>

          {/* Trending Items */}
          {trendingItems.length > 0 && (
            <View>
              <Text style={styles.suggestedLabel}>{t('trendingItems')}</Text>
              {trendingItems.map((item, index) => {
                const saved = savedItemIds.has(item.id);
                const openLink = () => {
                  if (!item.link) return;
                  const url = item.link.startsWith('http') ? item.link : `https://${item.link}`;
                  Linking.openURL(url).catch(() => {});
                };
                return (
                  <View key={item.id} style={styles.trendingRow}>
                    <Text style={styles.trendingRank}>#{index + 1}</Text>
                    <View style={styles.trendingInfo}>
                      <Text style={styles.trendingName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.trendingMeta} numberOfLines={1}>
                        {[item.brand, item.price].filter(Boolean).join(' · ')}
                        {item.saveCount > 0 ? `  ·  ${item.saveCount} ${t('savedCount')}` : ''}
                      </Text>
                    </View>
                    <View style={styles.trendingActions}>
                      {item.link ? (
                        <TouchableOpacity onPress={openLink} style={styles.trendingBtn} activeOpacity={0.7}>
                          <Ionicons name="link-outline" size={18} color={colors.muted} />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity onPress={() => handleSaveItem(item.id)} style={styles.trendingBtn} activeOpacity={0.7}>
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
            </View>
          )}

          {/* Suggested people */}
          {suggested.length > 0 && (
            <View>
              <Text style={styles.suggestedLabel}>{t('suggestedPeople')}</Text>
              {suggested.map((item) => {
                const initial = (item.username ?? '?')[0].toUpperCase();
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.row}
                    onPress={() => setProfileUserId(item.id)}
                    activeOpacity={0.7}
                  >
                    {item.avatar_url ? (
                      <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarText}>{initial}</Text>
                      </View>
                    )}
                    <View style={styles.rowInfo}>
                      <Text style={styles.username} numberOfLines={1}>@{item.username}</Text>
                    </View>
                    <View style={styles.rowChevron}>
                      <Ionicons name="chevron-forward" size={16} color={colors.border} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Empty state — no suggested users */}
          {suggested.length === 0 && trendingItems.length === 0 && (
            <View style={styles.preSearch}>
              <View style={styles.preSearchIcon}>
                <Ionicons name="people-outline" size={36} color={colors.accent} />
              </View>
              <Text style={styles.preSearchTitle}>{t('discoverPeople')}</Text>
              <Text style={styles.preSearchSubtitle}>
                {t('searchPlaceholder').replace('...', '.')}{'\n'}{t('searchMinChars')}
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* "Keep typing" hint */}
      {showMinHint && (
        <View style={styles.centered}>
          <Ionicons name="search-outline" size={28} color={colors.border} />
          <Text style={styles.hintText}>{t('searchMinChars')}</Text>
        </View>
      )}

      {/* Loading */}
      {loading && (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      )}

      {/* No results */}
      {showNoResults && (
        <View style={styles.centered}>
          <Ionicons name="person-outline" size={40} color={colors.border} />
          <Text style={styles.emptyText}>{t('noUsersFound')}</Text>
        </View>
      )}

      {/* Results list */}
      {!loading && results.length > 0 && (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const initial = (item.username ?? '?')[0].toUpperCase();
            return (
              <TouchableOpacity
                style={styles.row}
                onPress={() => setProfileUserId(item.id)}
                activeOpacity={0.7}
              >
                {item.avatar_url ? (
                  <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarText}>{initial}</Text>
                  </View>
                )}
                <View style={styles.rowInfo}>
                  <Text style={styles.username} numberOfLines={1}>@{item.username}</Text>
                </View>
                <View style={styles.rowChevron}>
                  <Ionicons name="chevron-forward" size={16} color={colors.border} />
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      <UserProfileScreen
        visible={profileUserId !== null}
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />

      <Modal
        visible={swipeVisible}
        animationType="slide"
        onRequestClose={() => setSwipeVisible(false)}
      >
        <SwipeScreen onClose={() => setSwipeVisible(false)} />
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTitle: {
    color: C.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  searchInput: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    paddingVertical: 0,
  },
  radarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 12,
    marginTop: 12,
    marginBottom: 4,
    padding: 16,
    backgroundColor: C.accent + '12',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.accent + '40',
  },
  radarEmoji: {
    fontSize: 28,
  },
  radarTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  radarSub: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },
  suggestedLabel: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  // Pre-search
  preSearch: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 40,
    paddingBottom: 80,
  },
  preSearchIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: C.accent + '14',
    borderWidth: 1,
    borderColor: C.accent + '30',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  preSearchTitle: {
    color: C.text,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  preSearchSubtitle: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
  // Hints / empty
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingTop: 60,
  },
  hintText: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
  },
  emptyText: {
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
  },
  // Results
  listContent: {
    paddingTop: 4,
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
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 17,
  },
  rowInfo: {
    flex: 1,
  },
  username: {
    color: C.text,
    fontWeight: '700',
    fontSize: 15,
  },
  rowChevron: {
    paddingLeft: 4,
  },
  // Trending Items
  trendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  trendingRank: {
    color: C.accent,
    fontWeight: '800',
    fontSize: 13,
    width: 26,
    textAlign: 'center',
  },
  trendingInfo: {
    flex: 1,
    gap: 2,
  },
  trendingName: {
    color: C.text,
    fontSize: 14,
    fontWeight: '700',
  },
  trendingMeta: {
    color: C.muted,
    fontSize: 12,
  },
  trendingActions: {
    flexDirection: 'row',
    gap: 2,
  },
  trendingBtn: {
    padding: 7,
  },
});
