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

export default function AboutScreen({ visible, onClose }) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = makeStyles(colors);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="chevron-down" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('about')}</Text>
          <View style={styles.headerBtn} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.logoSection}>
            <View style={styles.logoCircle}>
              <Ionicons name="flame" size={40} color="#fff" />
            </View>
            <Text style={styles.appName}>Rate My Outfit</Text>
            <Text style={styles.version}>{t('version')} 1.0.0</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.description}>{t('aboutDescription')}</Text>
          </View>

          <Text style={styles.madeWith}>{t('madeWith')}</Text>
          <Text style={styles.contact}>support@ratemyoutfit.app</Text>
        </ScrollView>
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
  content: {
    alignItems: 'center',
    paddingTop: 48,
    paddingHorizontal: 24,
    paddingBottom: 40,
    gap: 16,
  },
  logoSection: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  logoCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    color: C.text,
    fontSize: 26,
    fontWeight: '800',
  },
  version: {
    color: C.muted,
    fontSize: 14,
  },
  card: {
    width: '100%',
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
  },
  description: {
    color: C.text,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
  },
  madeWith: {
    color: C.muted,
    fontSize: 15,
    marginTop: 8,
  },
  contact: {
    color: C.accent,
    fontSize: 14,
  },
});
