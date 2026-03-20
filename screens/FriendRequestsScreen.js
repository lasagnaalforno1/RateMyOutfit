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
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';

export default function FriendRequestsScreen({ visible, onClose, onBadgeChange }) {
  const session = useAuth();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchRequests = useCallback(async () => {
    const { data: friendshipData } = await supabase
      .from('friendships')
      .select('id, requester_id, created_at')
      .eq('addressee_id', session.user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (!friendshipData || friendshipData.length === 0) {
      setRequests([]);
      setLoading(false);
      return;
    }

    const requesterIds = friendshipData.map((r) => r.requester_id);
    const { data: profileData } = await supabase
      .from('profiles')
      .select('id, username, avatar_url')
      .in('id', requesterIds);

    const profileMap = Object.fromEntries((profileData || []).map((p) => [p.id, p]));
    const mapped = friendshipData.map((r) => ({
      ...r,
      username: profileMap[r.requester_id]?.username ?? 'unknown',
      avatar_url: profileMap[r.requester_id]?.avatar_url ?? '',
    }));
    setRequests(mapped);
    setLoading(false);
  }, [session]);

  useEffect(() => {
    if (visible) {
      setLoading(true);
      fetchRequests();
    }
  }, [visible, fetchRequests]);

  const handleAccept = async (id) => {
    setRequests((prev) => prev.filter((r) => r.id !== id));
    onBadgeChange?.(-1);
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', id);
  };

  const handleDecline = async (id) => {
    setRequests((prev) => prev.filter((r) => r.id !== id));
    onBadgeChange?.(-1);
    await supabase.from('friendships').delete().eq('id', id);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('friendRequests')}</Text>
          <View style={styles.headerBtn} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <FlatList
            data={requests}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true);
                  await fetchRequests();
                  setRefreshing(false);
                }}
                tintColor={colors.accent}
              />
            }
            renderItem={({ item }) => {
              const initial = (item.username ?? '?')[0].toUpperCase();
              return (
                <View style={styles.row}>
                  {item.avatar_url ? (
                    <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarText}>{initial}</Text>
                    </View>
                  )}
                  <Text style={styles.username} numberOfLines={1}>@{item.username}</Text>
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => handleAccept(item.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.acceptBtnText}>{t('accept')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.declineBtn}
                      onPress={() => handleDecline(item.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.declineBtnText}>{t('decline')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                  <Ionicons name="people-outline" size={40} color={colors.accent} />
                </View>
                <Text style={styles.emptyTitle}>{t('noFriendRequests')}</Text>
                <Text style={styles.emptySubtitle}>{t('noFriendRequestsHint')}</Text>
                <TouchableOpacity
                  style={styles.discoverBtn}
                  onPress={() => { onClose(); navigation.navigate('Search'); }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="search-outline" size={15} color="#fff" />
                  <Text style={styles.discoverBtnText}>{t('discoverPeople')}</Text>
                </TouchableOpacity>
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
  emptyState: {
    alignItems: 'center',
    paddingTop: 64,
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyIconWrap: {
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
  emptyTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    color: C.muted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  discoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
    backgroundColor: C.accent,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  discoverBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  listContent: {
    paddingTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  username: {
    flex: 1,
    color: C.text,
    fontWeight: '700',
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  acceptBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: C.accent,
  },
  acceptBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  declineBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  declineBtnText: {
    color: C.muted,
    fontWeight: '600',
    fontSize: 13,
  },
});
