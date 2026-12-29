import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Building2, UserRound, Ticket, ChevronRight } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { MascotHero } from '../../src/components/Scenery';
import { hasSeenIntro } from '../../src/lib/intro';
import { colors, glassSurface, radius, spacing, typography, fonts } from '../../src/constants/theme';

/** First screen for anyone signed out: pick how you'll use the app, so nobody gets stuck on a join code. */
export default function WelcomeScreen() {
  const router = useRouter();
  // Every signed-out path lands here, so this is where a brand new install is sent to the intro.
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  useEffect(() => { void hasSeenIntro().then(setIntroSeen); }, []);

  const paths = [
    {
      icon: Ticket, tint: colors.primaryTint, ink: colors.primaryInk,
      title: 'My organization invited me',
      body: 'Join your school, college or workplace with the code they gave you.',
      go: () => router.push({ pathname: '/(auth)/register', params: { mode: 'join' } } as any),
    },
    {
      icon: UserRound, tint: colors.warningTint, ink: colors.warning,
      title: 'Just for me',
      body: 'Emergency SOS and helplines, no code needed. You can join an organization later.',
      go: () => router.push({ pathname: '/(auth)/register', params: { mode: 'personal' } } as any),
    },
    {
      icon: Building2, tint: colors.successTint, ink: colors.success,
      title: 'I run an organization',
      body: 'Set up your organization, invite members and handle reports from your phone.',
      go: () => router.push('/(auth)/create-organization' as any),
    },
  ];

  if (introSeen === null) return <Screen scene="dawn">{null}</Screen>;
  if (!introSeen) return <Redirect href={'/(auth)/intro' as any} />;

  return (
    <Screen padded scene="dawn">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <Text style={styles.brandText}>Sayaa</Text>
          <MascotHero width={300} mood="calm" playful />
          <Text accessibilityRole="header" style={styles.title}>Safety that stays close</Text>
          <Text style={styles.subtitle}>Speak up, get help fast, and know someone is looking out for you.</Text>
        </View>

        <Text style={styles.question}>How will you use Sayaa?</Text>

        <View style={{ gap: spacing.md }}>
          {paths.map(({ icon: Icon, title, body, go, tint, ink }) => (
            <Pressable key={title} accessibilityRole="button" accessibilityHint={body} onPress={go} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
              <View style={[styles.optionIcon, { backgroundColor: tint }]}><Icon size={22} color={ink} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.optionTitle}>{title}</Text>
                <Text style={styles.optionBody}>{body}</Text>
              </View>
              <ChevronRight size={20} color={colors.ink} />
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
  hero: { alignItems: 'center', gap: 6 },
  brandText: { ...typography.h3, fontFamily: fonts.bold, fontSize: 20, color: colors.primaryInk },
  title: { ...typography.h1, lineHeight: 38, color: colors.ink, textAlign: 'center', marginTop: 6 },
  subtitle: { ...typography.body, color: colors.subink, textAlign: 'center', maxWidth: 300 },
  question: { ...typography.h2, color: colors.ink, marginTop: 28, marginBottom: spacing.lg },
  option: { ...glassSurface, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, minHeight: 88 },
  optionIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { ...typography.h3, color: colors.ink },
  optionBody: { ...typography.caption, color: colors.subink, marginTop: 2 },
  login: { minHeight: 56, justifyContent: 'center', marginTop: spacing.xl },
  loginText: { ...typography.body, fontSize: 15, color: colors.subink, textAlign: 'center' },
  loginLink: { color: colors.primary, fontFamily: fonts.medium },
  pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
});
