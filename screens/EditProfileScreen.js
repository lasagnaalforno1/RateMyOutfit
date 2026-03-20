import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';

const STYLE_TAGS = ['Streetwear', 'Minimal', 'Vintage', 'Luxury', 'Sport', 'Casual', 'Techwear'];

export default function EditProfileScreen({ visible, onClose, profile, session, onSaved }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUri, setAvatarUri] = useState(null);
  const [styleTags, setStyleTags] = useState([]);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleOpen = () => {
    setUsername(profile?.username ?? '');
    setBio(profile?.bio ?? '');
    setAvatarUri(null);
    setStyleTags(profile?.style_tags ?? []);
  };

  const toggleTag = (tag) => {
    setStyleTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 5) return prev;
      return [...prev, tag];
    });
  };

  const pickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t('permissionNeeded'), t('photoLibraryPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled) setAvatarUri(result.assets[0].uri);
  };

  const uploadAvatar = async (uri) => {
    const MIME_MAP = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
    const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

    const ext = uri.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = MIME_MAP[ext];
    if (!contentType) throw new Error(t('invalidImageType'));

    const path = `${session.user.id}/avatar.${ext}`;
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    if (bytes.length > MAX_BYTES) throw new Error(t('fileTooLarge'));

    const { error: uploadError } = await supabase.storage
      .from('outfit-images')
      .upload(path, bytes, { contentType, upsert: true });
    if (uploadError) throw uploadError;
    const { data: { publicUrl } } = supabase.storage.from('outfit-images').getPublicUrl(path);
    return `${publicUrl}?t=${Date.now()}`;
  };

  const handleSave = async () => {
    if (!username.trim()) {
      Alert.alert(t('usernameRequired'));
      return;
    }
    setSaving(true);
    try {
      let avatarUrl = profile?.avatar_url ?? null;
      if (avatarUri) {
        setUploadingAvatar(true);
        avatarUrl = await uploadAvatar(avatarUri);
        setUploadingAvatar(false);
      }
      const { error } = await supabase
        .from('profiles')
        .update({
          username: username.trim(),
          bio: bio.trim(),
          avatar_url: avatarUrl,
          style_tags: Array.isArray(styleTags) ? styleTags : [],
        })
        .eq('id', session.user.id);

      if (error) throw error;

      onSaved({ username: username.trim(), bio: bio.trim(), avatar_url: avatarUrl, style_tags: styleTags });
      onClose();
    } catch (err) {
      Alert.alert(t('saveFailed'), err.message);
      setUploadingAvatar(false);
    } finally {
      setSaving(false);
    }
  };

  const avatarSource = avatarUri || profile?.avatar_url;
  const initial = (username || profile?.username || session?.user?.email || '?')[0].toUpperCase();

  return (
    <Modal visible={visible} animationType="slide" onShow={handleOpen}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerSide}>
            <Ionicons name="close" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('editProfile')}</Text>
          <TouchableOpacity onPress={handleSave} disabled={saving} style={[styles.headerSide, styles.headerRight]}>
            {saving ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Text style={styles.saveText}>{t('save')}</Text>
            )}
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

            <TouchableOpacity style={styles.avatarWrapper} onPress={pickAvatar} activeOpacity={0.8}>
              {avatarSource ? (
                <Image source={{ uri: avatarSource }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarInitial}>{initial}</Text>
                </View>
              )}
              <View style={styles.cameraOverlay}>
                {uploadingAvatar ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="camera" size={14} color="#fff" />
                )}
              </View>
            </TouchableOpacity>
            <Text style={styles.changePhotoText}>{t('changePhoto')}</Text>

            <View style={styles.fields}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('username')}</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="username"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('bio')}</Text>
                <TextInput
                  style={[styles.input, styles.bioInput]}
                  value={bio}
                  onChangeText={setBio}
                  placeholder="Tell people about your style..."
                  placeholderTextColor={colors.muted}
                  multiline
                  maxLength={150}
                  textAlignVertical="top"
                />
                <Text style={styles.charCount}>{bio.length}/150</Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('fashionStyle')}</Text>
                <Text style={styles.tagHint}>{t('styleTagsHint')}</Text>
                <View style={styles.tagsGrid}>
                  {STYLE_TAGS.map((tag) => {
                    const active = styleTags.includes(tag);
                    return (
                      <TouchableOpacity
                        key={tag}
                        onPress={() => toggleTag(tag)}
                        style={[styles.tagChip, active && styles.tagChipActive]}
                        activeOpacity={0.7}
                      >
                        {active && <Ionicons name="checkmark" size={13} color={colors.accent} />}
                        <Text style={[styles.tagChipText, active && styles.tagChipTextActive]}>
                          {tag}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

          </ScrollView>
        </KeyboardAvoidingView>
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
  headerSide: {
    width: 64,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerTitle: {
    flex: 1,
    color: C.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  saveText: {
    color: C.accent,
    fontWeight: '700',
    fontSize: 15,
  },
  content: {
    alignItems: 'center',
    paddingTop: 32,
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 8,
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: C.accent,
  },
  avatarPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#fff',
    fontSize: 36,
    fontWeight: '800',
  },
  cameraOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#333',
    borderWidth: 2,
    borderColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePhotoText: {
    color: C.accent,
    fontWeight: '600',
    fontSize: 14,
    marginBottom: 8,
  },
  fields: {
    width: '100%',
    gap: 20,
    marginTop: 8,
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  tagHint: {
    color: C.muted,
    fontSize: 12,
    marginTop: -4,
  },
  input: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    color: C.text,
    fontSize: 15,
  },
  bioInput: {
    minHeight: 90,
  },
  charCount: {
    color: C.muted,
    fontSize: 12,
    textAlign: 'right',
  },
  tagsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: C.tagBg,
    borderWidth: 1,
    borderColor: C.border,
  },
  tagChipActive: {
    backgroundColor: C.accent + '30',
    borderColor: C.accent,
    borderWidth: 2,
  },
  tagChipText: {
    color: C.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  tagChipTextActive: {
    color: C.accent,
    fontWeight: '700',
  },
});
