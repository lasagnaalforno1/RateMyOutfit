import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
  Modal,
  RefreshControl,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import { useBlock } from '../lib/BlockContext';
import { timeAgo } from '../lib/timeAgo';
import UserProfileScreen from './UserProfileScreen';

export default function CommentsScreen({ visible, postId, onClose }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const { blockedIds, isAdmin } = useBlock();
  const styles = makeStyles(colors);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [likedIds, setLikedIds] = useState(new Set());
  const [likeCounts, setLikeCounts] = useState({});
  const [profileUserId, setProfileUserId] = useState(null);
  const [replyTo, setReplyTo] = useState(null); // { id, username, userId }

  // Build threaded display list: top-level comment → its replies → next top-level…
  const displayList = useMemo(() => {
    const topLevel = comments.filter((c) => !c.parent_comment_id);
    const replyMap = {};
    comments
      .filter((c) => c.parent_comment_id)
      .forEach((r) => {
        if (!replyMap[r.parent_comment_id]) replyMap[r.parent_comment_id] = [];
        replyMap[r.parent_comment_id].push(r);
      });
    const result = [];
    topLevel.forEach((c) => {
      result.push(c);
      (replyMap[c.id] || []).forEach((r) => result.push({ ...r, isReply: true }));
    });
    return result;
  }, [comments]);

  const fetchComments = useCallback(async () => {
    if (!postId) return;

    const { data } = await supabase
      .from('comments')
      .select('id, content, post_id, user_id, parent_comment_id, created_at, profiles(username, avatar_url)')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });

    const mapped = (data || [])
      .filter((c) => !blockedIds.has(c.user_id))
      .map((c) => ({
        ...c,
        username: c.profiles?.username ?? 'unknown',
        avatar_url: c.profiles?.avatar_url ?? '',
      }));
    setComments(mapped);

    const commentIds = mapped.map((c) => c.id);
    if (commentIds.length > 0) {
      const { data: likesData } = await supabase
        .from('comment_likes')
        .select('comment_id, user_id')
        .in('comment_id', commentIds);

      const myLiked = new Set(
        (likesData || [])
          .filter((l) => l.user_id === session.user.id)
          .map((l) => l.comment_id)
      );
      const counts = {};
      (likesData || []).forEach((l) => {
        counts[l.comment_id] = (counts[l.comment_id] || 0) + 1;
      });
      setLikedIds(myLiked);
      setLikeCounts(counts);
    } else {
      setLikedIds(new Set());
      setLikeCounts({});
    }

    setLoading(false);
  }, [postId, session]);

  useEffect(() => {
    if (visible && postId) {
      setLoading(true);
      setText('');
      setReplyTo(null);
      fetchComments();
    }
  }, [visible, postId, fetchComments]);

  const handleDeleteComment = (commentId) => {
    Alert.alert(t('deleteComment'), t('deleteCommentConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          // Remove the comment and any replies to it from state (DB cascades)
          setComments((prev) =>
            prev.filter((c) => c.id !== commentId && c.parent_comment_id !== commentId)
          );
          const { error } = await supabase.from('comments').delete().eq('id', commentId);
          if (error) {
            fetchComments();
            Alert.alert(t('deleteFailed'), error.message);
          }
        },
      },
    ]);
  };

  const handleLikeComment = async (commentId) => {
    const isLiked = likedIds.has(commentId);
    setLikedIds((prev) => {
      const next = new Set(prev);
      isLiked ? next.delete(commentId) : next.add(commentId);
      return next;
    });
    setLikeCounts((prev) => ({
      ...prev,
      [commentId]: Math.max(0, (prev[commentId] || 0) + (isLiked ? -1 : 1)),
    }));

    if (isLiked) {
      await supabase
        .from('comment_likes')
        .delete()
        .eq('comment_id', commentId)
        .eq('user_id', session.user.id);
    } else {
      await supabase
        .from('comment_likes')
        .insert({ comment_id: commentId, user_id: session.user.id });
    }
  };

  const handleReportComment = (commentId) => {
    Alert.alert(t('reportComment'), t('reportCommentConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('report'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase
            .from('comment_reports')
            .insert({ comment_id: commentId, reporter_id: session.user.id });
          if (error?.code === '23505') {
            Alert.alert('', t('alreadyReported'));
          } else {
            Alert.alert('', t('commentReported'));
          }
        },
      },
    ]);
  };

  const handleReply = (comment) => {
    setReplyTo({ id: comment.id, username: comment.username, userId: comment.user_id });
    inputRef.current?.focus();
  };

  const cancelReply = () => setReplyTo(null);

  const handlePost = async () => {
    const content = text.trim();
    if (!content || posting) return;
    setPosting(true);
    setText('');
    const parentId = replyTo?.id ?? null;
    const parentUserId = replyTo?.userId ?? null;
    setReplyTo(null);

    const tmpId = `tmp-${Date.now()}`;
    const optimistic = {
      id: tmpId,
      content,
      parent_comment_id: parentId,
      user_id: session.user.id,
      username: session.user.email?.split('@')[0] ?? 'you',
      avatar_url: '',
      created_at: new Date().toISOString(),
    };
    setComments((prev) => [...prev, optimistic]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);

    const { data, error } = await supabase
      .from('comments')
      .insert({ post_id: postId, user_id: session.user.id, content, parent_comment_id: parentId })
      .select('id, content, post_id, user_id, parent_comment_id, created_at, profiles(username, avatar_url)')
      .single();

    if (error) {
      // Roll back optimistic comment and restore the text
      setComments((prev) => prev.filter((c) => c.id !== tmpId));
      setText(content);
      Alert.alert(t('error'), error.message);
      setPosting(false);
      return;
    }

    if (data) {
      setComments((prev) =>
        prev.map((c) =>
          c.id === tmpId
            ? { ...data, username: data.profiles?.username ?? 'unknown', avatar_url: data.profiles?.avatar_url ?? '' }
            : c
        )
      );
      // Notify the original commenter when someone replies (skip self-replies)
      if (parentId && parentUserId && parentUserId !== session.user.id) {
        supabase.from('notifications').insert({
          user_id: parentUserId,
          actor_id: session.user.id,
          type: 'comment_reply',
          post_id: postId,
        }).then(() => {});
      }
    }
    setPosting(false);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('comments')}</Text>
          <View style={styles.headerBtn} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={displayList}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => { setRefreshing(true); await fetchComments(); setRefreshing(false); }}
                tintColor={colors.accent}
              />
            }
            renderItem={({ item }) => {
              const isReply = !!item.isReply;
              const avatarSize = isReply ? 26 : 34;
              const avatarRadius = avatarSize / 2;
              const initial = (item.username ?? '?')[0].toUpperCase();
              const isOwn = item.user_id === session.user.id;
              const isLiked = likedIds.has(item.id);
              const likeCount = likeCounts[item.id] || 0;
              const isTmp = item.id?.startsWith?.('tmp-');

              return (
                <View style={[styles.commentRow, isReply && styles.replyRow]}>
                  {/* Avatar */}
                  <TouchableOpacity
                    onPress={() => !isTmp && item.user_id && setProfileUserId(item.user_id)}
                    activeOpacity={isTmp ? 1 : 0.7}
                    disabled={isTmp || !item.user_id}
                  >
                    {item.avatar_url ? (
                      <Image
                        source={{ uri: item.avatar_url }}
                        style={{ width: avatarSize, height: avatarSize, borderRadius: avatarRadius }}
                      />
                    ) : (
                      <View style={[
                        styles.avatarFallback,
                        { width: avatarSize, height: avatarSize, borderRadius: avatarRadius },
                      ]}>
                        <Text style={[styles.avatarText, isReply && { fontSize: 10 }]}>{initial}</Text>
                      </View>
                    )}
                  </TouchableOpacity>

                  <View style={styles.commentBody}>
                    <View style={styles.commentMeta}>
                      <TouchableOpacity
                        onPress={() => !isTmp && item.user_id && setProfileUserId(item.user_id)}
                        activeOpacity={isTmp ? 1 : 0.7}
                        disabled={isTmp || !item.user_id}
                      >
                        <Text style={[styles.commentUsername, isReply && styles.replyUsername]}>
                          @{item.username}
                        </Text>
                      </TouchableOpacity>
                      <Text style={styles.commentTime}>{timeAgo(item.created_at)}</Text>
                    </View>
                    <Text style={[styles.commentContent, isReply && styles.replyContent]}>
                      {item.content}
                    </Text>
                    {/* Reply button — only on top-level, non-optimistic comments */}
                    {!isReply && !isTmp && (
                      <TouchableOpacity
                        onPress={() => handleReply(item)}
                        style={styles.replyBtn}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.replyBtnText}>{t('reply')}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Actions: like + delete/report */}
                  <View style={styles.commentActions}>
                    {!isTmp && (
                      <TouchableOpacity
                        onPress={() => handleLikeComment(item.id)}
                        style={styles.actionBtn}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={isLiked ? 'heart' : 'heart-outline'}
                          size={15}
                          color={isLiked ? colors.accent : colors.muted}
                        />
                        {likeCount > 0 && (
                          <Text style={[styles.actionCount, isLiked && { color: colors.accent }]}>
                            {likeCount}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}

                    {(isOwn || isAdmin) ? (
                      <TouchableOpacity
                        onPress={() => handleDeleteComment(item.id)}
                        style={styles.actionBtn}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="trash-outline" size={15} color={colors.muted} />
                      </TouchableOpacity>
                    ) : !isTmp ? (
                      <TouchableOpacity
                        onPress={() => handleReportComment(item.id)}
                        style={styles.actionBtn}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="flag-outline" size={15} color={colors.muted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.centered}>
                <Ionicons name="chatbubble-outline" size={40} color={colors.border} />
                <Text style={styles.emptyText}>{t('noComments')}</Text>
              </View>
            }
          />
        )}

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          {replyTo && (
            <View style={styles.replyBanner}>
              <Text style={styles.replyBannerText}>
                {t('replyingTo')}{' '}
                <Text style={{ color: colors.accent, fontWeight: '700' }}>@{replyTo.username}</Text>
              </Text>
              <TouchableOpacity onPress={cancelReply} activeOpacity={0.7}>
                <Ionicons name="close" size={16} color={colors.muted} />
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder={t('addComment')}
              placeholderTextColor={colors.muted}
              multiline
              maxLength={300}
            />
            <TouchableOpacity
              onPress={handlePost}
              disabled={!text.trim() || posting}
              style={[styles.sendBtn, (!text.trim() || posting) && styles.sendBtnDisabled]}
              activeOpacity={0.7}
            >
              {posting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="send" size={18} color="#fff" />
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <UserProfileScreen
        visible={profileUserId !== null}
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />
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
  emptyText: {
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
  },
  listContent: {
    paddingVertical: 8,
    paddingBottom: 16,
  },
  // Top-level comment row
  commentRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    alignItems: 'flex-start',
  },
  // Reply row: indented with a left border as the thread line
  replyRow: {
    marginLeft: 44,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: C.border,
  },
  avatarFallback: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  commentBody: {
    flex: 1,
    gap: 3,
  },
  commentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commentUsername: {
    color: C.text,
    fontWeight: '700',
    fontSize: 13,
  },
  replyUsername: {
    fontSize: 12,
  },
  commentTime: {
    color: C.muted,
    fontSize: 12,
  },
  commentContent: {
    color: C.text,
    fontSize: 14,
    lineHeight: 20,
  },
  replyContent: {
    fontSize: 13,
    lineHeight: 18,
  },
  replyBtn: {
    alignSelf: 'flex-start',
    paddingTop: 2,
  },
  replyBtnText: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  commentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 5,
  },
  actionCount: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  // Reply-mode banner above input
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: C.surface,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  replyBannerText: {
    color: C.muted,
    fontSize: 13,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
    gap: 8,
    backgroundColor: C.bg,
  },
  input: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: C.text,
    fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: C.border,
  },
});
