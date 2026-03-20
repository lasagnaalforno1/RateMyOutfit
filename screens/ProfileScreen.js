import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Dimensions,
  Animated,
  RefreshControl,
  Alert,
  Linking,
  Modal,
  TextInput,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import EditProfileScreen from './EditProfileScreen';
import SettingsScreen from './SettingsScreen';
import FriendRequestsScreen from './FriendRequestsScreen';
import FollowersScreen from './FollowersScreen';

const { width } = Dimensions.get('window');
const GRID_SIZE = (width - 36) / 3;

// Set this to the creator's username to show the Creator badge on their profile.
const CREATOR_USERNAME = '';

function GridItem({ item, onDelete }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const handleLongPress = () => {
    Alert.alert(t('deletePost'), t('deletePostConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => onDelete(item.id) },
    ]);
  };

  return (
    <TouchableOpacity
      style={styles.gridItem}
      onLongPress={handleLongPress}
      delayLongPress={400}
      activeOpacity={0.85}
    >
      <Image source={{ uri: item.image_url }} style={styles.gridImage} />
      <View style={styles.gridOverlay}>
        <Text style={styles.gridStat}>🔥 {item.fire_count}</Text>
      </View>
      {item.is_public === false && (
        <View style={styles.friendsBadge}>
          <Ionicons name="people" size={10} color="#fff" />
        </View>
      )}
    </TouchableOpacity>
  );
}

function ListItem({ item, onDelete }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const total = item.fire_count + item.ok_count + item.trash_count;
  const firePct = total > 0 ? Math.round((item.fire_count / total) * 100) : 0;

  const handleDelete = () => {
    Alert.alert(t('deletePost'), t('deletePostConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => onDelete(item.id) },
    ]);
  };

  return (
    <View style={styles.listItem}>
      <Image source={{ uri: item.image_url }} style={styles.listImage} />
      <View style={styles.listInfo}>
        <View style={styles.listStat}>
          <Text style={styles.listStatEmoji}>🔥</Text>
          <Text style={styles.listStatCount}>{item.fire_count}</Text>
        </View>
        <View style={styles.listStat}>
          <Text style={styles.listStatEmoji}>😐</Text>
          <Text style={styles.listStatCount}>{item.ok_count}</Text>
        </View>
        <View style={styles.listStat}>
          <Text style={styles.listStatEmoji}>💀</Text>
          <Text style={styles.listStatCount}>{item.trash_count}</Text>
        </View>
        <View style={styles.scoreChip}>
          <Text style={styles.scoreText}>{firePct}% {t('fire')}</Text>
        </View>
        {item.is_public === false && (
          <View style={[styles.scoreChip, styles.friendsChip]}>
            <Ionicons name="people-outline" size={11} color="#fff" />
          </View>
        )}
      </View>
      <TouchableOpacity onPress={handleDelete} style={styles.listDeleteBtn} activeOpacity={0.7}>
        <Ionicons name="trash-outline" size={17} color={colors.muted} />
      </TouchableOpacity>
    </View>
  );
}

function SavedItemRow({ item, onUnsave }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const oi = item.outfit_items;

  const openLink = () => {
    if (!oi?.link) return;
    const url = oi.link.startsWith('http') ? oi.link : `https://${oi.link}`;
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.savedRow}>
      {oi?.posts?.image_url ? (
        <Image source={{ uri: oi.posts.image_url }} style={styles.savedThumb} />
      ) : (
        <View style={[styles.savedThumb, { backgroundColor: colors.border }]} />
      )}
      <View style={styles.savedInfo}>
        <Text style={styles.savedName} numberOfLines={1}>{oi?.name ?? ''}</Text>
        {(oi?.brand || oi?.price) ? (
          <Text style={styles.savedMeta} numberOfLines={1}>
            {[oi?.brand, oi?.price].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {oi?.link ? (
          <TouchableOpacity onPress={openLink} activeOpacity={0.7} style={styles.savedLinkBtn}>
            <Ionicons name="link-outline" size={12} color={colors.accent} />
            <Text style={styles.savedLinkText}>{t('openLink')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity onPress={() => onUnsave(item.id)} style={styles.savedUnsaveBtn} activeOpacity={0.7}>
        <Ionicons name="bookmark" size={18} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );
}

function CollectionCard({ item, onPress }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity style={styles.collectionCard} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name="folder-open-outline" size={30} color={colors.accent} />
      <Text style={styles.collectionCardName} numberOfLines={2}>{item.name}</Text>
    </TouchableOpacity>
  );
}

function CollectionDetailModal({ collection, visible, onClose, onDelete }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const [posts, setPosts] = useState([]);
  const [items, setItems] = useState([]);
  const GRID = (width - 36) / 3;

  useEffect(() => {
    if (!visible || !collection) { setPosts([]); setItems([]); return; }
    Promise.all([
      supabase.from('collection_posts')
        .select('id, posts(id, image_url, fire_count)')
        .eq('collection_id', collection.id)
        .order('created_at', { ascending: false }),
      supabase.from('collection_items')
        .select('id, outfit_items(id, name, brand, price, link)')
        .eq('collection_id', collection.id)
        .order('created_at', { ascending: false }),
    ]).then(([pr, ir]) => {
      setPosts((pr.data || []).filter((r) => r.posts));
      setItems((ir.data || []).filter((r) => r.outfit_items));
    });
  }, [visible, collection]);

  const removePost = async (rowId) => {
    setPosts((prev) => prev.filter((p) => p.id !== rowId));
    await supabase.from('collection_posts').delete().eq('id', rowId);
  };

  const removeItem = async (rowId) => {
    setItems((prev) => prev.filter((i) => i.id !== rowId));
    await supabase.from('collection_items').delete().eq('id', rowId);
  };

  if (!collection) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerAction}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>{collection.name}</Text>
          <TouchableOpacity onPress={() => onDelete(collection)} style={styles.headerAction} activeOpacity={0.7}>
            <Ionicons name="trash-outline" size={20} color={colors.muted} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {posts.length > 0 && (
            <View>
              <Text style={styles.collSectionTitle}>{t('outfits')}</Text>
              <View style={styles.collDetailGrid}>
                {posts.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    style={{ width: GRID, height: GRID * 1.25, borderRadius: 8, overflow: 'hidden', margin: 2 }}
                    activeOpacity={0.8}
                    onLongPress={() =>
                      Alert.alert(t('removeOutfit'), '', [
                        { text: t('cancel'), style: 'cancel' },
                        { text: t('remove'), style: 'destructive', onPress: () => removePost(r.id) },
                      ])
                    }
                  >
                    <Image source={{ uri: r.posts.image_url }} style={{ width: '100%', height: '100%' }} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          {items.length > 0 && (
            <View>
              <Text style={styles.collSectionTitle}>{t('items')}</Text>
              {items.map((r) => (
                <View key={r.id} style={styles.collDetailItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.collDetailItemName} numberOfLines={1}>{r.outfit_items.name}</Text>
                    {(r.outfit_items.brand || r.outfit_items.price) ? (
                      <Text style={styles.collDetailItemMeta} numberOfLines={1}>
                        {[r.outfit_items.brand, r.outfit_items.price].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <TouchableOpacity onPress={() => removeItem(r.id)} style={{ padding: 8 }} activeOpacity={0.7}>
                    <Ionicons name="close-circle-outline" size={20} color={colors.muted} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {posts.length === 0 && items.length === 0 && (
            <View style={styles.centered}>
              <Ionicons name="folder-open-outline" size={40} color={colors.border} />
              <Text style={styles.emptyText}>{t('collectionEmpty')}</Text>
              <Text style={styles.collEmptyHint}>{t('collectionEmptyHint')}</Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function SkeletonGrid() {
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
    <Animated.View style={{ opacity: anim, paddingTop: 16 }}>
      <View style={styles.skeletonProfileHeader}>
        <View style={[styles.skeletonAvatar, { backgroundColor: bg }]} />
        <View style={{ flex: 1, gap: 10 }}>
          <View style={[styles.skeletonLine, { width: '50%', backgroundColor: bg }]} />
          <View style={[styles.skeletonLine, { width: '70%', backgroundColor: bg }]} />
        </View>
      </View>
      <View style={styles.skeletonGridRow}>
        {[0, 1, 2].map((i) => <View key={i} style={[styles.skeletonGridCell, { backgroundColor: bg }]} />)}
      </View>
      <View style={styles.skeletonGridRow}>
        {[0, 1, 2].map((i) => <View key={i} style={[styles.skeletonGridCell, { backgroundColor: bg }]} />)}
      </View>
    </Animated.View>
  );
}

export default function ProfileScreen() {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [view, setView] = useState('Grid');
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [collections, setCollections] = useState([]);
  const [openCollection, setOpenCollection] = useState(null);
  const [createColVisible, setCreateColVisible] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [followerCount, setFollowerCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [friendRequestsVisible, setFriendRequestsVisible] = useState(false);
  const [followersVisible, setFollowersVisible] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const fetchProfile = useCallback(async () => {
    const userId = session.user.id;
    const [profileRes, postsRes, followersRes, pendingRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).single(),
      supabase
        .from('posts')
        .select('id, image_url, caption, fire_count, ok_count, trash_count, created_at, is_public')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', userId),
      supabase
        .from('friendships')
        .select('*', { count: 'exact', head: true })
        .eq('addressee_id', userId)
        .eq('status', 'pending'),
    ]);

    if (profileRes.data) setProfile(profileRes.data);
    setPosts(postsRes.data || []);
    setFollowerCount(followersRes.count || 0);
    setPendingCount(pendingRes.count || 0);
  }, [session]);

  const fetchSavedItems = useCallback(async () => {
    const { data } = await supabase
      .from('saved_items')
      .select('id, outfit_item_id, created_at, outfit_items(id, name, brand, link, price, post_id, posts(image_url))')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    setSavedItems(data || []);
  }, [session]);

  useEffect(() => {
    fetchProfile().finally(() => setLoading(false));
  }, [fetchProfile]);

  const fetchCollections = useCallback(async () => {
    const { data } = await supabase
      .from('collections')
      .select('id, name, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    setCollections(data || []);
  }, [session]);

  // Load saved items / collections when switching tabs
  useEffect(() => {
    if (view === 'Saved') fetchSavedItems();
    if (view === 'Collections') fetchCollections();
  }, [view, fetchSavedItems, fetchCollections]);

  const handleCreateCollection = async () => {
    const name = newColName.trim();
    if (!name) return;
    const { data } = await supabase
      .from('collections')
      .insert({ user_id: session.user.id, name })
      .select('id, name')
      .single();
    if (data) setCollections((prev) => [data, ...prev]);
    setNewColName('');
    setCreateColVisible(false);
  };

  const handleDeleteCollection = (collection) => {
    Alert.alert(t('deleteCollection'), t('deleteCollectionConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'), style: 'destructive',
        onPress: async () => {
          setCollections((prev) => prev.filter((c) => c.id !== collection.id));
          setOpenCollection(null);
          await supabase.from('collections').delete().eq('id', collection.id);
        },
      },
    ]);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchProfile();
    if (view === 'Saved') await fetchSavedItems();
    if (view === 'Collections') await fetchCollections();
    setRefreshing(false);
  };

  const handleDeletePost = async (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    await supabase.from('posts').delete().eq('id', postId);
  };

  const handleUnsave = async (savedItemId) => {
    setSavedItems((prev) => prev.filter((s) => s.id !== savedItemId));
    await supabase.from('saved_items').delete().eq('id', savedItemId);
  };

  const totalFire = posts.reduce((sum, p) => sum + p.fire_count, 0);
  const initial = (profile?.username ?? session.user.email ?? '?')[0].toUpperCase();

  const ListHeader = () => (
    <View>
      <View style={styles.profileSection}>
        <TouchableOpacity onPress={() => setEditVisible(true)} style={styles.avatarWrapper} activeOpacity={0.85}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitial}>{initial}</Text>
            </View>
          )}
          <View style={styles.avatarBadge}>
            <Ionicons name="camera" size={11} color="#fff" />
          </View>
        </TouchableOpacity>

        <Text style={styles.handle}>@{profile?.username ?? '...'}</Text>
        {CREATOR_USERNAME && profile?.username === CREATOR_USERNAME && (
          <View style={styles.creatorBadge}>
            <Ionicons name="star-sharp" size={10} color="#fff" />
            <Text style={styles.creatorBadgeText}>Creator</Text>
          </View>
        )}
        {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        {profile?.style_tags?.length > 0 && (
          <View style={styles.tagsRow}>
            {profile.style_tags.map((tag) => (
              <View key={tag} style={styles.tagPill}>
                <Text style={styles.tagPillText}>{tag}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.statsRow}>
          <TouchableOpacity style={styles.statBox} onPress={() => setView('Grid')} activeOpacity={0.7}>
            <Text style={styles.statNum}>{posts.length}</Text>
            <Text style={styles.statLabel}>{t('fits')}</Text>
          </TouchableOpacity>
          <View style={styles.statDivider} />
          <TouchableOpacity style={styles.statBox} activeOpacity={0.7}>
            <Text style={styles.statNum}>{totalFire}</Text>
            <Text style={styles.statLabel}>{t('fires')}</Text>
          </TouchableOpacity>
          <View style={styles.statDivider} />
          <TouchableOpacity style={styles.statBox} onPress={() => setFollowersVisible(true)} activeOpacity={0.7}>
            <Text style={styles.statNum}>{followerCount}</Text>
            <Text style={styles.statLabel}>{t('followers')}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.editBtn} onPress={() => setEditVisible(true)} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={15} color={colors.text} />
          <Text style={styles.editBtnText}>{t('editProfile')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.viewTabs}>
        <TouchableOpacity
          onPress={() => setView('Grid')}
          style={[styles.viewTab, view === 'Grid' && styles.viewTabActive]}
          activeOpacity={0.7}
        >
          <Ionicons name={view === 'Grid' ? 'grid' : 'grid-outline'} size={14} color={view === 'Grid' ? '#fff' : colors.muted} />
          <Text style={[styles.viewTabText, view === 'Grid' && styles.viewTabTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('grid')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setView('List')}
          style={[styles.viewTab, view === 'List' && styles.viewTabActive]}
          activeOpacity={0.7}
        >
          <Ionicons name={view === 'List' ? 'list' : 'list-outline'} size={14} color={view === 'List' ? '#fff' : colors.muted} />
          <Text style={[styles.viewTabText, view === 'List' && styles.viewTabTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('list')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setView('Saved')}
          style={[styles.viewTab, view === 'Saved' && styles.viewTabActive]}
          activeOpacity={0.7}
        >
          <Ionicons name={view === 'Saved' ? 'bookmark' : 'bookmark-outline'} size={14} color={view === 'Saved' ? '#fff' : colors.muted} />
          <Text style={[styles.viewTabText, view === 'Saved' && styles.viewTabTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('saved')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setView('Collections')}
          style={[styles.viewTab, view === 'Collections' && styles.viewTabActive]}
          activeOpacity={0.7}
        >
          <Ionicons name={view === 'Collections' ? 'folder' : 'folder-outline'} size={14} color={view === 'Collections' ? '#fff' : colors.muted} />
          <Text style={[styles.viewTabText, view === 'Collections' && styles.viewTabTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('collectionsShort')}</Text>
        </TouchableOpacity>
      </View>
      {view === 'Collections' && (
        <TouchableOpacity
          style={styles.newCollectionBtn}
          onPress={() => setCreateColVisible(true)}
          activeOpacity={0.7}
        >
          <Ionicons name="add" size={16} color={colors.accent} />
          <Text style={styles.newCollectionBtnText}>{t('newCollection')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t('profile')}</Text>
        </View>
        <SkeletonGrid />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('profile')}</Text>
        <TouchableOpacity onPress={() => setFriendRequestsVisible(true)} style={styles.headerAction} activeOpacity={0.7}>
          <View>
            <Ionicons name="people-outline" size={22} color={colors.text} />
            {pendingCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{pendingCount > 9 ? '9+' : String(pendingCount)}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setSettingsVisible(true)} style={styles.headerAction} activeOpacity={0.7}>
          <Ionicons name="settings-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      <FlatList
        key={view}
        data={view === 'Saved' ? savedItems : view === 'Collections' ? collections : posts}
        keyExtractor={(item) => item.id}
        numColumns={view === 'Grid' ? 3 : view === 'Collections' ? 2 : 1}
        ListHeaderComponent={ListHeader}
        renderItem={({ item }) => {
          if (view === 'Grid') return <GridItem item={item} onDelete={handleDeletePost} />;
          if (view === 'Saved') return <SavedItemRow item={item} onUnsave={handleUnsave} />;
          if (view === 'Collections') return <CollectionCard item={item} onPress={() => setOpenCollection(item)} />;
          return <ListItem item={item} onDelete={handleDeletePost} />;
        }}
        columnWrapperStyle={view === 'Grid' ? styles.gridRow : view === 'Collections' ? styles.collectionRow : undefined}
        contentContainerStyle={{ paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
        }
        ListEmptyComponent={
          view === 'Collections' ? (
            <View style={styles.centered}>
              <Ionicons name="folder-outline" size={40} color={colors.border} />
              <Text style={styles.emptyText}>{t('noCollectionsYet')}</Text>
            </View>
          ) : view === 'Saved' ? (
            <View style={styles.centered}>
              <Ionicons name="bookmark-outline" size={40} color={colors.border} />
              <Text style={styles.emptyText}>{t('noSavedItems')}</Text>
            </View>
          ) : (
            <View style={styles.centered}>
              <Ionicons name="shirt-outline" size={40} color={colors.border} />
              <Text style={styles.emptyText}>{t('noFitsProfile')}</Text>
            </View>
          )
        }
      />

      <EditProfileScreen
        visible={editVisible}
        onClose={() => setEditVisible(false)}
        profile={profile}
        session={session}
        onSaved={(updated) => setProfile((p) => ({ ...p, ...updated }))}
      />

      <SettingsScreen
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        session={session}
        onEditProfile={() => setEditVisible(true)}
      />

      <FriendRequestsScreen
        visible={friendRequestsVisible}
        onClose={() => setFriendRequestsVisible(false)}
        onBadgeChange={(delta) => setPendingCount((c) => Math.max(0, c + delta))}
      />

      <FollowersScreen
        visible={followersVisible}
        onClose={() => setFollowersVisible(false)}
      />

      {/* Create collection bottom sheet */}
      <Modal
        visible={createColVisible}
        transparent
        animationType="slide"
        onRequestClose={() => { setCreateColVisible(false); setNewColName(''); }}
      >
        <View style={{ flex: 1 }}>
          <TouchableOpacity
            style={styles.collSheetOverlay}
            activeOpacity={1}
            onPress={() => { setCreateColVisible(false); setNewColName(''); }}
          />
        </View>
        <View style={styles.collSheet}>
          <View style={styles.collSheetHandle} />
          <Text style={styles.collSheetTitle}>{t('newCollection')}</Text>
          <TextInput
            style={styles.collSheetInput}
            placeholder={t('collectionName')}
            placeholderTextColor={colors.muted}
            value={newColName}
            onChangeText={setNewColName}
            autoFocus
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={handleCreateCollection}
          />
          <TouchableOpacity
            style={[styles.collSheetBtn, !newColName.trim() && styles.collSheetBtnDisabled]}
            onPress={handleCreateCollection}
            activeOpacity={0.7}
            disabled={!newColName.trim()}
          >
            <Text style={styles.collSheetBtnText}>{t('createCollection')}</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* Collection detail */}
      <CollectionDetailModal
        collection={openCollection}
        visible={openCollection !== null}
        onClose={() => setOpenCollection(null)}
        onDelete={handleDeleteCollection}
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
  headerAction: {
    padding: 4,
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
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
  avatarWrapper: {
    position: 'relative',
    marginBottom: 4,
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
  avatarBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#333',
    borderWidth: 2,
    borderColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    color: C.text,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  creatorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.accent,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  creatorBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  bio: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 280,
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
    height: 32,
    backgroundColor: C.border,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 28,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    marginTop: 2,
  },
  editBtnText: {
    color: C.text,
    fontWeight: '600',
    fontSize: 14,
  },
  viewTabs: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginBottom: 8,
    backgroundColor: C.surface,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: C.border,
  },
  viewTab: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 7,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    gap: 4,
    overflow: 'hidden',
  },
  viewTabActive: {
    backgroundColor: C.accent,
  },
  viewTabText: {
    color: C.muted,
    fontWeight: '600',
    fontSize: 12,
    flexShrink: 1,
  },
  viewTabTextActive: {
    color: '#fff',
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
  friendsBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    padding: 4,
  },
  friendsChip: {
    backgroundColor: C.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  gridStat: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  listItem: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginVertical: 4,
    backgroundColor: C.surface,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.border,
  },
  listImage: {
    width: 90,
    height: 112,
    backgroundColor: C.cardBg,
  },
  listInfo: {
    flex: 1,
    padding: 14,
    justifyContent: 'center',
    gap: 8,
  },
  listDeleteBtn: {
    padding: 14,
    alignSelf: 'center',
  },
  listStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listStatEmoji: {
    fontSize: 15,
  },
  listStatCount: {
    color: C.text,
    fontWeight: '700',
    fontSize: 15,
  },
  scoreChip: {
    alignSelf: 'flex-start',
    backgroundColor: C.accent + '18',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 2,
  },
  scoreText: {
    color: C.accent,
    fontWeight: '700',
    fontSize: 12,
  },
  // ── Saved Items ──
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginVertical: 4,
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
    padding: 12,
    gap: 12,
  },
  savedThumb: {
    width: 56,
    height: 70,
    borderRadius: 8,
  },
  savedInfo: {
    flex: 1,
    gap: 3,
  },
  savedName: {
    color: C.text,
    fontSize: 14,
    fontWeight: '700',
  },
  savedMeta: {
    color: C.muted,
    fontSize: 12,
  },
  savedLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  savedLinkText: {
    color: C.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  savedUnsaveBtn: {
    padding: 8,
  },
  skeletonProfileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 16,
  },
  skeletonAvatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  skeletonLine: {
    height: 11,
    borderRadius: 6,
  },
  skeletonGridRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 6,
  },
  skeletonGridCell: {
    width: GRID_SIZE,
    height: GRID_SIZE * 1.25,
    borderRadius: 10,
  },
  // ── Collections ──
  collectionRow: {
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 6,
  },
  collectionCard: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    padding: 18,
    alignItems: 'center',
    gap: 10,
    minHeight: 110,
  },
  collectionCardName: {
    color: C.text,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  newCollectionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-end',
    marginHorizontal: 14,
    marginBottom: 6,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.accent + '55',
    backgroundColor: C.accent + '12',
  },
  newCollectionBtnText: {
    color: C.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  // Create collection sheet
  collSheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  collSheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingBottom: 36,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  collSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.border,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 18,
  },
  collSheetTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 14,
  },
  collSheetInput: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: C.text,
    fontSize: 15,
    backgroundColor: C.bg,
    marginBottom: 14,
  },
  collSheetBtn: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  collSheetBtnDisabled: {
    backgroundColor: C.border,
  },
  collSheetBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  // Collection detail modal
  collSectionTitle: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 8,
  },
  collDetailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 10,
  },
  collDetailItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  collDetailItemName: {
    color: C.text,
    fontSize: 14,
    fontWeight: '600',
  },
  collDetailItemMeta: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },
  collEmptyHint: {
    color: C.muted,
    fontSize: 13,
    textAlign: 'center',
  },
});
