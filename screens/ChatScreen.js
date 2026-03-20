import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';

export default function ChatScreen({ visible, conversationId, otherUser, onClose }) {
  const session = useAuth();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const flatListRef = useRef(null);

  const fetchMessages = useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('messages')
        .select('id, content, sender_id, created_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });
      setMessages(data || []);
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    if (visible && conversationId) {
      fetchMessages();
      // Mark message notifications from this person as read (fire and forget)
      // Uses actor_id (sender) rather than conversation_id to handle NULL values in
      // older notifications and cases where the conversation_id column is not yet migrated
      if (otherUser?.id) {
        supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', session.user.id)
          .eq('type', 'message')
          .eq('actor_id', otherUser.id)
          .eq('is_read', false)
          .then(() => {});
      }
    } else if (visible && !conversationId) {
      // No valid conversationId — stop loading to avoid infinite spinner
      setLoading(false);
    }
    if (!visible) {
      setMessages([]);
      setText('');
      setLoading(true);
    }
  }, [visible, conversationId, fetchMessages, session, otherUser]);

  const handleSend = async () => {
    const content = text.trim();
    if (!content) return;
    setText('');

    const tmpId = 'tmp-' + Date.now();
    const optimistic = {
      id: tmpId,
      content,
      sender_id: session.user.id,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: session.user.id, content })
      .select('id, content, sender_id, created_at')
      .single();

    if (data) {
      setMessages((prev) => prev.map((m) => (m.id === tmpId ? data : m)));
    } else if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tmpId));
    }
  };

  const formatTime = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const otherInitial = (otherUser?.username ?? '?')[0].toUpperCase();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            {otherUser?.avatar_url ? (
              <Image source={{ uri: otherUser.avatar_url }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatar, styles.headerAvatarFallback]}>
                <Text style={styles.headerAvatarText}>{otherInitial}</Text>
              </View>
            )}
            <Text style={styles.headerTitle} numberOfLines={1}>
              @{otherUser?.username ?? '...'}
            </Text>
          </View>
          <View style={styles.headerBtn} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
          >
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messageList}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
              ListEmptyComponent={
                <View style={styles.emptyMsg}>
                  <Text style={styles.emptyMsgText}>Say hello! 👋</Text>
                </View>
              }
              renderItem={({ item }) => {
                const isMine = item.sender_id === session.user.id;
                return (
                  <View style={[styles.bubbleRow, isMine && styles.bubbleRowMine]}>
                    <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                      <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>
                        {item.content}
                      </Text>
                      <Text style={[styles.bubbleTime, isMine && styles.bubbleTimeMine]}>
                        {formatTime(item.created_at)}
                      </Text>
                    </View>
                  </View>
                );
              }}
            />

            {/* Input row */}
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                placeholder={t('typeMessage')}
                placeholderTextColor={colors.muted}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={500}
                returnKeyType="default"
              />
              <TouchableOpacity
                style={[styles.sendBtn, !text.trim() && styles.sendBtnDisabled]}
                onPress={handleSend}
                activeOpacity={0.7}
                disabled={!text.trim()}
              >
                <Ionicons name="send" size={18} color={text.trim() ? '#fff' : colors.muted} />
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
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
  headerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  headerAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  headerAvatarFallback: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  headerTitle: {
    color: C.text,
    fontSize: 16,
    fontWeight: '700',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageList: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    gap: 6,
    flexGrow: 1,
  },
  emptyMsg: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
  emptyMsgText: {
    color: C.muted,
    fontSize: 15,
  },
  bubbleRow: {
    flexDirection: 'row',
    marginVertical: 3,
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '75%',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    gap: 3,
  },
  bubbleMine: {
    backgroundColor: C.accent,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    color: C.text,
    fontSize: 15,
    lineHeight: 21,
  },
  bubbleTextMine: {
    color: '#fff',
  },
  bubbleTime: {
    color: C.muted,
    fontSize: 10,
    alignSelf: 'flex-end',
  },
  bubbleTimeMine: {
    color: 'rgba(255,255,255,0.65)',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.bg,
  },
  input: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    backgroundColor: C.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.border,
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
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
});
