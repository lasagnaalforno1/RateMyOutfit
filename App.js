import { StatusBar } from 'expo-status-bar';
import { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, ActivityIndicator } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { supabase } from './lib/supabase';
import { AuthContext } from './lib/AuthContext';
import { ThemeProvider, useTheme } from './lib/ThemeContext';
import { LangProvider, useLang } from './lib/LangContext';
import { BlockProvider } from './lib/BlockContext';
import { BadgeProvider, useBadge } from './lib/BadgeContext';

import SplashScreenView from './screens/SplashScreenView';
import HomeScreen from './screens/HomeScreen';
import UploadScreen from './screens/UploadScreen';
import LeaderboardScreen from './screens/LeaderboardScreen';
import ProfileScreen from './screens/ProfileScreen';
import SearchScreen from './screens/SearchScreen';
import AuthScreen from './screens/AuthScreen';

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Home: ['home', 'home-outline'],
  Post: ['add-circle', 'add-circle-outline'],
  Search: ['search', 'search-outline'],
  TopFits: ['trophy', 'trophy-outline'],
  Profile: ['person', 'person-outline'],
};

function TabNavigator() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);
  const { colors } = useTheme();
  const { t } = useLang();
  const { swipePendingCount } = useBadge();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 56 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 8,
        },
        tabBarItemStyle: {
          minHeight: 48,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarIcon: ({ color, focused }) => {
          if (route.name === 'Post') {
            return (
              <View style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: colors.accent,
                shadowOpacity: 0.45,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                elevation: 4,
              }}>
                <Ionicons name="add" size={24} color="#fff" />
              </View>
            );
          }
          const [filled, outline] = TAB_ICONS[route.name];
          if (route.name === 'Search' && swipePendingCount > 0) {
            return (
              <View>
                <Ionicons name={focused ? filled : outline} size={22} color={color} />
                <View style={{
                  position: 'absolute',
                  top: -1,
                  right: -3,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: colors.accent,
                  borderWidth: 1.5,
                  borderColor: colors.surface,
                }} />
              </View>
            );
          }
          return <Ionicons name={focused ? filled : outline} size={22} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: t('home') }} />
      <Tab.Screen name="Search" component={SearchScreen} options={{ tabBarLabel: t('search') }} />
      <Tab.Screen name="Post" component={UploadScreen} options={{ tabBarLabel: () => null }} />
      <Tab.Screen name="TopFits" component={LeaderboardScreen} options={{ tabBarLabel: t('topFits') }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: t('profile') }} />
    </Tab.Navigator>
  );
}

function AppContent({ session }) {
  const { colors, isDark } = useTheme();

  if (session === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <AuthContext.Provider value={session}>
      <BlockProvider>
        <BadgeProvider>
        <SafeAreaProvider>
          <NavigationContainer>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            {session ? <TabNavigator /> : <AuthScreen />}
          </NavigationContainer>
        </SafeAreaProvider>
        </BadgeProvider>
      </BlockProvider>
    </AuthContext.Provider>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <ThemeProvider>
      <LangProvider>
        <AppContent session={session} />
        {!splashDone && (
          <SplashScreenView onFinish={() => setSplashDone(true)} />
        )}
      </LangProvider>
    </ThemeProvider>
  );
}
