import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Modal,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';

const DOCS = {
  terms: {
    titleKey: 'termsOfService',
    content: `Last updated: March 2025

By using Rate My Outfit ("the App"), you agree to these Terms of Service. Please read them carefully.

1. Use of the App
You must be at least 13 years old to use the App. You agree to use the App only for lawful purposes and in a way that does not infringe the rights of others.

2. User Content
You retain ownership of content you post. By posting, you grant us a licence to display and distribute it within the App. You are responsible for what you post.

3. Prohibited Content
You must not post content that is illegal, hateful, sexually explicit, or that violates another person's rights.

4. Account Termination
We reserve the right to suspend or terminate accounts that violate these Terms.

5. Disclaimer
The App is provided "as is" without warranties of any kind. We are not liable for any damages arising from your use of the App.

6. Changes
We may update these Terms at any time. Continued use of the App constitutes acceptance of the updated Terms.`,
  },
  privacy: {
    titleKey: 'privacyPolicy',
    content: `Last updated: March 2025

Rate My Outfit ("we", "us") is committed to protecting your privacy.

1. Information We Collect
We collect information you provide directly, such as your email address, username, bio, and photos you upload.

2. How We Use Your Information
We use your information to operate the App, provide features, and improve our services. We do not sell your personal data.

3. Data Storage
Your data is stored securely using Supabase infrastructure. We retain your data for as long as your account is active.

4. Third Parties
We do not share your personal data with third parties except as required by law.

5. Your Rights
You may request deletion of your account and associated data at any time by contacting us.

6. Contact
For privacy concerns, contact us at privacy@ratemyoutfit.app`,
  },
  community: {
    titleKey: 'communityGuidelines',
    content: `Rate My Outfit is a positive space for fashion enthusiasts. To keep it that way, please follow these guidelines.

Do:
- Share your genuine outfits and personal style
- Give constructive, honest ratings
- Respect others' creativity and expression
- Support and celebrate diverse styles

Don't:
- Post offensive, hateful, or discriminatory content
- Harass, bully, or threaten other users
- Share inappropriate or explicit content
- Spam or post misleading content
- Impersonate other users

Violations may result in content removal or account suspension. Help us keep Rate My Outfit a fun and respectful community for everyone.`,
  },
};

const MENU_ITEMS = [
  { key: 'terms', icon: 'document-text-outline' },
  { key: 'privacy', icon: 'shield-checkmark-outline' },
  { key: 'community', icon: 'people-outline' },
];

export default function LegalScreen({ visible, onClose }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const [page, setPage] = useState(null);

  const handleClose = () => {
    setPage(null);
    onClose();
  };

  const doc = page ? DOCS[page] : null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={page ? () => setPage(null) : handleClose}
            style={styles.headerBtn}
          >
            <Ionicons
              name={page ? 'chevron-back' : 'chevron-down'}
              size={24}
              color={colors.text}
            />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {doc ? t(doc.titleKey) : t('legal')}
          </Text>
          <View style={styles.headerBtn} />
        </View>

        {doc ? (
          <ScrollView
            contentContainerStyle={styles.docContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.docText}>{doc.content}</Text>
          </ScrollView>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.menuContent}>
            <View style={styles.section}>
              {MENU_ITEMS.map((item, i) => (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.menuRow, i < MENU_ITEMS.length - 1 && styles.menuRowBorder]}
                  onPress={() => setPage(item.key)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.rowIcon, { backgroundColor: colors.tagBg }]}>
                    <Ionicons name={item.icon} size={17} color={colors.muted} />
                  </View>
                  <Text style={styles.menuRowLabel}>{t(DOCS[item.key].titleKey)}</Text>
                  <Ionicons name="chevron-forward" size={15} color={colors.border} />
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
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
  menuContent: {
    paddingTop: 28,
  },
  section: {
    backgroundColor: C.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: C.border,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  menuRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRowLabel: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    fontWeight: '500',
  },
  docContent: {
    padding: 20,
    paddingBottom: 48,
  },
  docText: {
    color: C.text,
    fontSize: 14,
    lineHeight: 22,
  },
});
