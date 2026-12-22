import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, List, User, Inbox, Users, Settings2 } from 'lucide-react-native';
import { colors, radius, spacing, typography, fonts } from '../constants/theme';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';

const icons = {
  home: Home,
  reports: List,
  profile: User,
  cases: Inbox,
  people: Users,
  more: Settings2,
};

const labels = {
  home: 'Home',
  reports: 'My reports',
  profile: 'Profile',
  cases: 'Cases',
  people: 'People',
  more: 'More',
};

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const content = (
    <View style={styles.content}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === index;
        const Icon = icons[route.name as keyof typeof icons];
        const label = labels[route.name as keyof typeof labels] || route.name;

        // Skip unmapped routes and tabs hidden for this role (expo-router turns `href: null` into display: none).
        const hidden = (StyleSheet.flatten(options.tabBarItemStyle) as { display?: string } | undefined)?.display === 'none';
        if (!Icon || hidden) return null;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={({ pressed }) => [styles.tabItem, pressed && { opacity: 0.65 }]}
            accessibilityState={isFocused ? { selected: true } : {}}
          >
            <View style={[styles.tabIcon, isFocused && styles.tabIconActive]}>
              <Icon size={22} strokeWidth={1.9} color={isFocused ? '#FFFFFF' : colors.subink} />
            </View>
            <Text style={[styles.tabLabel, isFocused && styles.tabLabelActive]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.tabBar,
    borderTopRightRadius: radius.tabBar,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: colors.edge,
    paddingTop: spacing.sm,
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  tabItem: {
    flex: 1,
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  tabIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    // Always painted: Android drops the rounding when a background first appears on focus.
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconActive: {
    backgroundColor: colors.action,
  },
  tabLabel: {
    ...typography.caption,
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.subink,
  },
  tabLabelActive: {
    fontFamily: fonts.bold,
    color: colors.ink,
  },
});
