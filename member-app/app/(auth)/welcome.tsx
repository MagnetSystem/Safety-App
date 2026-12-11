import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { ShieldCheck, Building2, UserRound, Ticket, ChevronRight } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass } from '../../src/components/ui-kit';
import { Frost } from '../../src/components/GlassSurface';
import { colors, glassSurface, radius, spacing, typography } from '../../src/constants/theme';

/** First screen for anyone signed out: pick how you'll use the app, so nobody gets stuck on a join code. */
export default function WelcomeScreen() {
  const router = useRouter();

  const paths = [
    {
      icon: Ticket,
      title: 'My organization invited me',
      body: 'Join your school, college or workplace with the code they gave you.',
      go: () => router.push({ pathname: '/(auth)/register', params: { mode: 'join' } } as any),
    },
    {
      icon: UserRound,
      title: 'Just for me',
      body: 'Emergency SOS and helplines, no code needed. You can join an organization later.',
      go: () => router.push({ pathname: '/(auth)/register', params: { mode: 'personal' } } as any),
    },
    {
      icon: Building2,
      title: 'I run an organization',
      body: 'Set up your organization, invite members and handle reports from your phone.',
      go: () => router.push('/(auth)/create-organization' as any),
    },
  ];

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Glass style={styles.hero}>
          <View style={styles.brand}><ShieldCheck size={22} color={colors.primaryInk} /><Text style={styles.brandText}>SAYAA</Text></View>
          <View pointerEvents="none" style={styles.orbit} />
          <Text style={styles.title}>Safety that{'\n'}stays close.</Text>
          <Text style={styles.subtitle}>Speak up, get help fast, and know someone is looking out for you.</Text>
        </Glass>

        <Text style={styles.question}>How will you use Sayaa?</Text>

        <View style={{ gap: spacing.md }}>
          {paths.map(({ icon: Icon, title, body, go }) => (
            <Pressable key={title} accessibilityRole="button" accessibilityHint={body} onPress={go} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
              <Frost />
              <View style={styles.optionIcon}><Icon size={22} color={colors.primaryInk} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.optionTitle}>{title}</Text>
                <Text style={styles.optionBody}>{body}</Text>
              </View>
              <ChevronRight size={20} color={colors.primaryInk} />
            </Pressable>
          ))}
        </View>

        <Pressable accessibilityRole="button" onPress={() => router.push('/(auth)/login')} style={styles.login}>
          <Text style={styles.loginText}>Already have an account? <Text style={styles.loginLink}>Sign in</Text></Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxl },
  hero: { borderRadius: 32, padding: 26, overflow: 'hidden', gap: 14 },
  brand: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  brandText: { ...typography.label, fontSize: 12, color: colors.primaryInk, letterSpacing: 2 },
  orbit: { position: 'absolute', right: -85, top: 30, width: 210, height: 210, borderRadius: 105, borderWidth: 1, borderColor: colors.border },
  title: { ...typography.h1, fontSize: 34, lineHeight: 40, color: colors.ink },
  subtitle: { ...typography.body, fontSize: 15, color: colors.subink, maxWidth: 270 },
  question: { ...typography.h2, color: colors.ink, marginTop: 28, marginBottom: spacing.lg },
  option: { ...glassSurface, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, minHeight: 88 },
  optionIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { ...typography.h3, fontSize: 16, color: colors.ink },
  optionBody: { ...typography.caption, color: colors.subink, marginTop: 2 },
  login: { minHeight: 56, justifyContent: 'center', marginTop: spacing.xl },
  loginText: { ...typography.body, fontSize: 15, color: colors.subink, textAlign: 'center' },
  loginLink: { color: colors.primary, fontFamily: 'Inter_500Medium' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
});
