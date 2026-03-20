import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  Modal,
  ScrollView,
  Switch,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/ThemeContext';
import { useLang } from '../lib/LangContext';
import AboutScreen from './AboutScreen';
import LegalScreen from './LegalScreen';

function SettingsRow({ icon, iconBg, label, value, onPress, danger, rightElement }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={onPress ? 0.7 : 1}
    >
      <View style={[styles.rowIcon, { backgroundColor: iconBg ?? colors.tagBg }]}>
        <Ionicons name={icon} size={17} color={danger ? colors.accent : colors.muted} />
      </View>
      <Text style={[styles.rowLabel, danger && { color: colors.accent }]}>{label}</Text>
      {rightElement != null
        ? rightElement
        : value
          ? <Text style={styles.rowValue}>{value}</Text>
          : null}
      {rightElement == null && !value && onPress && !danger
        ? <Ionicons name="chevron-forward" size={15} color={colors.border} />
        : null}
    </TouchableOpacity>
  );
}

function LangToggle() {
  const { colors } = useTheme();
  const { lang, setLang } = useLang();
  const styles = makeStyles(colors);
  return (
    <View style={styles.langToggle}>
      {['en', 'it', 'es', 'de', 'fr'].map((code) => (
        <TouchableOpacity
          key={code}
          onPress={() => setLang(code)}
          style={[styles.langBtn, lang === code && { backgroundColor: colors.accent }]}
          activeOpacity={0.7}
        >
          <Text style={[styles.langBtnText, lang === code && { color: '#fff' }]}>
            {code.toUpperCase()}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function SettingsScreen({ visible, onClose, session, onEditProfile }) {
  const { colors, isDark, toggleTheme } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [legalVisible, setLegalVisible] = useState(false);

  const handleSignOut = () => {
    Alert.alert(t('signOut'), t('signOutConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('signOut'),
        style: 'destructive',
        onPress: async () => {
          onClose();
          await supabase.auth.signOut();
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide">
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('settings')}</Text>
          <View style={styles.headerBtn} />
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

          <Text style={styles.sectionLabel}>{t('account')}</Text>
          <View style={styles.section}>
            <SettingsRow
              icon="mail-outline"
              iconBg="#1a2030"
              label={t('email')}
              value={session?.user?.email}
            />
            <SettingsRow
              icon="create-outline"
              iconBg="#1a2010"
              label={t('editProfile')}
              onPress={() => { onClose(); onEditProfile?.(); }}
            />
            <SettingsRow
              icon="log-out-outline"
              iconBg="#2a0a10"
              label={t('signOut')}
              onPress={handleSignOut}
              danger
            />
          </View>

          <Text style={styles.sectionLabel}>{t('app')}</Text>
          <View style={styles.section}>
            <SettingsRow
              icon={isDark ? 'moon' : 'sunny'}
              iconBg={isDark ? '#1a1a30' : '#2a2010'}
              label={t('darkMode')}
              rightElement={
                <Switch
                  value={isDark}
                  onValueChange={toggleTheme}
                  trackColor={{ false: colors.border, true: colors.accent + '88' }}
                  thumbColor={isDark ? colors.accent : colors.muted}
                />
              }
            />
            <SettingsRow
              icon="language-outline"
              label={t('language')}
              rightElement={<LangToggle />}
            />
          </View>

          <Text style={styles.sectionLabel}>{t('support')}</Text>
          <View style={styles.section}>
            <SettingsRow
              icon="information-circle-outline"
              iconBg="#1a1a30"
              label={t('about')}
              onPress={() => setAboutVisible(true)}
            />
            <SettingsRow
              icon="document-text-outline"
              iconBg="#1a2030"
              label={t('legal')}
              onPress={() => setLegalVisible(true)}
            />
            <SettingsRow
              icon="chatbubble-ellipses-outline"
              iconBg="#0a2010"
              label={t('sendFeedback')}
              onPress={() => Linking.openURL('mailto:feedback@ratemyoutfit.app?subject=Feedback')}
            />
            <SettingsRow
              icon="bug-outline"
              iconBg="#2a1a00"
              label={t('reportBug')}
              onPress={() => Linking.openURL('mailto:bugs@ratemyoutfit.app?subject=Bug%20Report')}
            />
          </View>

        </ScrollView>
      </SafeAreaView>

      <AboutScreen visible={aboutVisible} onClose={() => setAboutVisible(false)} />
      <LegalScreen visible={legalVisible} onClose={() => setLegalVisible(false)} />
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
  scroll: {
    paddingBottom: 40,
    paddingHorizontal: 16,
  },
  sectionLabel: {
    color: C.muted,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 28,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  section: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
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
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    fontWeight: '500',
  },
  rowValue: {
    color: C.muted,
    fontSize: 13,
    maxWidth: 180,
    textAlign: 'right',
  },
  langToggle: {
    flexDirection: 'row',
    gap: 4,
  },
  langBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: C.tagBg,
    borderWidth: 1,
    borderColor: C.border,
  },
  langBtnText: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '700',
  },
});
