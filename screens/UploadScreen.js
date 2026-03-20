import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  TextInput,
  StyleSheet,
  SafeAreaView,
  Alert,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';

export default function UploadScreen() {
  const session = useAuth();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  const [image, setImage] = useState(null);
  const [caption, setCaption] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t('permissionNeeded'), t('photoLibraryPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 5],
      quality: 0.8,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t('permissionNeeded'), t('cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 5],
      quality: 0.8,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const addItem = () => {
    if (items.length >= 5) return;
    setItems((prev) => [...prev, { id: String(Date.now()), name: '', brand: '', link: '', price: '' }]);
  };

  const removeItem = (id) => setItems((prev) => prev.filter((i) => i.id !== id));

  const updateItem = (id, field, value) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, [field]: value } : i)));

  const handlePost = async () => {
    if (!image) {
      Alert.alert(t('permissionNeeded'), t('noImageAlert'));
      return;
    }
    setLoading(true);
    try {
      const MAX_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

      // Resize to max 1080px wide + compress to JPEG 0.78 before upload
      const imageRef = await ImageManipulator.manipulate(image)
        .resize({ width: 1080 })
        .renderAsync();
      const compressed = await imageRef.saveAsync({ compress: 0.78, format: SaveFormat.JPEG });
      const uploadUri = compressed.uri;
      const ext = 'jpg';
      const contentType = 'image/jpeg';

      const path = `${session.user.id}/${Date.now()}.${ext}`;

      const base64 = await FileSystem.readAsStringAsync(uploadUri, { encoding: 'base64' });
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      if (bytes.length > MAX_BYTES) {
        Alert.alert(t('uploadFailed'), t('fileTooLarge'));
        setLoading(false);
        return;
      }

      const { error: uploadError } = await supabase.storage
        .from('outfit-images')
        .upload(path, bytes, { contentType, upsert: false });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('outfit-images').getPublicUrl(path);

      const { data: newPost, error: insertError } = await supabase
        .from('posts')
        .insert({
          user_id: session.user.id,
          image_url: publicUrl,
          caption: caption.trim(),
          is_public: isPublic,
        })
        .select('id')
        .single();

      if (insertError) throw insertError;

      // Insert outfit items (skip items without a name)
      const validItems = items.filter((i) => i.name.trim());
      if (validItems.length > 0 && newPost?.id) {
        await supabase.from('outfit_items').insert(
          validItems.map((item, idx) => ({
            post_id: newPost.id,
            name: item.name.trim(),
            brand: item.brand.trim(),
            link: item.link.trim(),
            price: item.price.trim(),
            sort_order: idx,
          }))
        );
      }

      setImage(null);
      setCaption('');
      setIsPublic(true);
      setItems([]);
      Alert.alert(t('posted'), t('postedMsg'));
      navigation.navigate('Home');
    } catch (err) {
      Alert.alert(t('uploadFailed'), err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('postFit')}</Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.imagePicker}>
          {image ? (
            <>
              <TouchableOpacity style={{ flex: 1 }} onPress={pickImage} activeOpacity={0.85}>
                <Image source={{ uri: image }} style={styles.previewImage} />
                <View style={styles.changeOverlay}>
                  <Ionicons name="swap-horizontal" size={20} color="#fff" />
                  <Text style={styles.changeOverlayText}>{t('change')}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={styles.removeBtn} onPress={() => setImage(null)} activeOpacity={0.8}>
                <Ionicons name="close" size={15} color="#fff" />
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={{ flex: 1 }} onPress={pickImage} activeOpacity={0.85}>
              <View style={styles.placeholder}>
                <View style={styles.placeholderIcon}>
                  <Ionicons name="shirt-outline" size={54} color={colors.accent} />
                </View>
                <Text style={styles.placeholderText}>{t('tapToAddPhoto')}</Text>
                <Text style={styles.placeholderSub}>{t('ratioHint')}</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.pickerActions}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={pickImage} activeOpacity={0.7}>
            <Ionicons name="images-outline" size={20} color={colors.text} />
            <Text style={styles.secondaryBtnText}>{t('gallery')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={takePhoto} activeOpacity={0.7}>
            <Ionicons name="camera-outline" size={20} color={colors.text} />
            <Text style={styles.secondaryBtnText}>{t('camera')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder={t('describeOutfit')}
            placeholderTextColor={colors.muted}
            value={caption}
            onChangeText={setCaption}
            maxLength={120}
            multiline
          />
          <View style={styles.inputMeta}>
            {caption.length === 0 && (
              <Text style={styles.captionHint}>{t('captionExamples')}</Text>
            )}
            <Text style={styles.charCount}>{caption.length}/120</Text>
          </View>
        </View>

        <View style={styles.visibilityRow}>
          <TouchableOpacity
            style={[styles.visibilityBtn, isPublic && styles.visibilityBtnActive]}
            onPress={() => setIsPublic(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="earth-outline" size={16} color={isPublic ? colors.accent : colors.muted} />
            <Text style={[styles.visibilityBtnText, isPublic && styles.visibilityBtnTextActive]}>{t('visibilityPublic')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.visibilityBtn, !isPublic && styles.visibilityBtnActive]}
            onPress={() => setIsPublic(false)}
            activeOpacity={0.7}
          >
            <Ionicons name="people-outline" size={16} color={!isPublic ? colors.accent : colors.muted} />
            <Text style={[styles.visibilityBtnText, !isPublic && styles.visibilityBtnTextActive]}>{t('visibilityFriends')}</Text>
          </TouchableOpacity>
        </View>

        {/* ── Outfit Items ── */}
        <View style={styles.itemsSection}>
          <View style={styles.itemsSectionHeader}>
            <Text style={styles.itemsSectionTitle}>{t('outfitItems')}</Text>
            <Text style={styles.itemsSectionCount}>{items.length}/5</Text>
          </View>

          {items.map((item, idx) => (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemCardHeader}>
                <Text style={styles.itemCardNum}>{t('itemLabel')} {idx + 1}</Text>
                <TouchableOpacity onPress={() => removeItem(item.id)} activeOpacity={0.7}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.itemInput}
                placeholder={t('itemName')}
                placeholderTextColor={colors.muted}
                value={item.name}
                onChangeText={(v) => updateItem(item.id, 'name', v)}
                maxLength={60}
              />
              <View style={styles.itemInputRow}>
                <TextInput
                  style={[styles.itemInput, styles.itemInputHalf]}
                  placeholder={t('itemBrand')}
                  placeholderTextColor={colors.muted}
                  value={item.brand}
                  onChangeText={(v) => updateItem(item.id, 'brand', v)}
                  maxLength={40}
                />
                <TextInput
                  style={[styles.itemInput, styles.itemInputHalf]}
                  placeholder={t('itemPrice')}
                  placeholderTextColor={colors.muted}
                  value={item.price}
                  onChangeText={(v) => updateItem(item.id, 'price', v)}
                  maxLength={20}
                />
              </View>
              <TextInput
                style={styles.itemInput}
                placeholder={t('itemLink')}
                placeholderTextColor={colors.muted}
                value={item.link}
                onChangeText={(v) => updateItem(item.id, 'link', v)}
                autoCapitalize="none"
                keyboardType="url"
                maxLength={200}
              />
            </View>
          ))}

          {items.length < 5 && (
            <TouchableOpacity style={styles.addItemBtn} onPress={addItem} activeOpacity={0.7}>
              <Ionicons name="add" size={16} color={colors.accent} />
              <Text style={styles.addItemBtnText}>{t('addItem')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={[styles.postBtn, (!image || loading) && styles.postBtnDisabled]}
          onPress={handlePost}
          disabled={!image || loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="rocket-outline" size={18} color="#fff" />
              <Text style={styles.postBtnText}>{t('dropFit')}</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>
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
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  imagePicker: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: C.accent + '55',
    borderStyle: 'dashed',
    backgroundColor: C.surface,
    shadowColor: C.accent,
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  placeholderIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: C.accent + '1A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    shadowColor: C.accent,
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  placeholderText: {
    color: C.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  placeholderSub: {
    color: C.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  removeBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeOverlay: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.70)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  changeOverlayText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 13,
  },
  pickerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  secondaryBtnText: {
    color: C.text,
    fontWeight: '700',
    fontSize: 14,
    textAlign: 'center',
  },
  inputContainer: {
    gap: 6,
  },
  inputMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  captionHint: {
    color: C.muted,
    fontSize: 12,
  },
  input: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    color: C.text,
    fontSize: 15,
    minHeight: 92,
    textAlignVertical: 'top',
    lineHeight: 22,
  },
  charCount: {
    color: C.muted,
    fontSize: 12,
    textAlign: 'right',
    marginLeft: 'auto',
  },
  visibilityRow: {
    flexDirection: 'row',
    gap: 10,
  },
  visibilityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  visibilityBtnActive: {
    borderColor: C.accent,
    borderWidth: 2,
    backgroundColor: C.accent + '18',
  },
  visibilityBtnText: {
    color: C.muted,
    fontWeight: '600',
    fontSize: 13,
    textAlign: 'center',
    flexShrink: 1,
  },
  visibilityBtnTextActive: {
    color: C.accent,
    fontWeight: '700',
  },
  // ── Outfit Items ──
  itemsSection: {
    gap: 10,
  },
  itemsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemsSectionTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: '700',
  },
  itemsSectionCount: {
    color: C.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  itemCard: {
    backgroundColor: C.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
    gap: 8,
  },
  itemCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemCardNum: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  itemInput: {
    backgroundColor: C.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: C.text,
    fontSize: 14,
  },
  itemInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  itemInputHalf: {
    flex: 1,
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.accent + '55',
    borderStyle: 'dashed',
  },
  addItemBtnText: {
    color: C.accent,
    fontWeight: '700',
    fontSize: 14,
  },
  // ── Post button ──
  postBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: C.accent,
    borderRadius: 100,
    paddingVertical: 17,
    marginTop: 4,
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.50,
    shadowRadius: 14,
    elevation: 8,
  },
  postBtnDisabled: {
    backgroundColor: C.muted,
    opacity: 0.45,
    shadowOpacity: 0,
    elevation: 0,
  },
  postBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.3,
  },
});
