import React, { useEffect, useState } from 'react';
import { Animated, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useSegments } from 'expo-router';
import { Building2, Check, HeartHandshake, Scale, Server } from 'lucide-react-native';
import { PRIVACY_URL, TERMS_URL } from '../constants/legal';
import { colors, fonts, glassSurface, radius, spacing, typography } from '../constants/theme';
import { agreeToPolicy, sendConsent, usePolicyAgreed } from '../lib/consent';
import { isOperator } from '../lib/roles';
import { useAuth } from '../store/AuthContext';
import { Button } from './admin-kit';
import { Screen } from './PhoneFrame';

const LOGO = require('../../assets/images/splash-icon.png');

/** Pages someone may need in an emergency. For people who are signed in, these never wait for the policy. */
const URGENT = ['sos', 'report', 'guardian', 'protecting', 'help'];

const SHARED = [
  { icon: Building2, tint: colors.primaryTint, ink: colors.primaryInk, title: 'Your safety team', body: "In an organization, they see your reports, SOS alerts with your location, profile and medical details." },
  { icon: HeartHandshake, tint: colors.warningTint, ink: colors.warning, title: 'People you choose', body: 'In an SOS, your trusted contacts see your name, phone number and live location.' },
  { icon: Server, tint: colors.neutralTint, ink: colors.neutralInk, title: 'Third-party companies', body: 'We may share data with them if required, such as for hosting, email and notifications. Some may be outside India.' },
  { icon: Scale, tint: colors.successTint, ink: colors.success, title: 'If the law requires it', body: 'We may share data with the police, a court or another authority.' },
];

const open = (url: string) => () => { Linking.openURL(url).catch(() => {}); };

/** Holds back the whole app until the person has agreed to the privacy policy and terms on this phone. */
export function ConsentGate({ children }: { children: React.ReactNode }) {
  const agreed = usePolicyAgreed();
  const { user, isLoading } = useAuth();
  const first = useSegments()[0] as string | undefined;
  const asking = !agreed && !(user && first && URGENT.includes(first));
  const [cover] = useState(() => new Animated.Value(1));
  /** Only fades out after the button. People who agreed before never see this at all. */
  const [leaving, setLeaving] = useState(false);

  useEffect(() => { if (agreed && user) void sendConsent(user.id); }, [agreed, user]);

  const agree = () => {
    setLeaving(true);
    agreeToPolicy();
    Animated.timing(cover, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => setLeaving(false));
  };

  useEffect(() => {
    if (!asking) return;
    // Back must leave the app, not move the pages hidden underneath.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { BackHandler.exitApp(); return true; });
    return () => sub.remove();
  }, [asking]);

  return (
    <View style={styles.fill}>
      <View style={styles.fill} importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={asking}>{children}</View>
      {(asking || leaving) && (
        <Animated.View pointerEvents={asking ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.cover, { opacity: cover }]}>
          {agreed !== null && !isLoading && <ConsentPage canSendSos={!!user && !isOperator(user.role)} onAgree={agree} />}
        </Animated.View>
      )}
    </View>
  );
}

function ConsentPage({ canSendSos, onAgree }: { canSendSos: boolean; onAgree: () => void }) {
  const router = useRouter();
  const [ticked, setTicked] = useState(false);
  return (
    <Screen padded scene="dawn">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Image source={LOGO} cachePolicy="memory" style={styles.logo} contentFit="contain" accessible={false} />
        <Text accessibilityRole="header" style={styles.title}>Your privacy matters</Text>
        <Text style={styles.lead}>To keep you safe, we may share your data. Here is who sees it.</Text>

        <View style={styles.card}>
          {SHARED.map(({ icon: Icon, tint, ink, title, body }) => (
            <View key={title} style={styles.row}>
              <View style={[styles.icon, { backgroundColor: tint }]}><Icon size={20} color={ink} /></View>
              <View style={styles.fill}>
                <Text style={styles.rowTitle}>{title}</Text>
                <Text style={styles.rowBody}>{body}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Outside the scrolling part, so the links and the tick box can always be seen. */}
      <View style={styles.foot}>
        <View style={styles.links}>
          <Pressable accessibilityRole="link" onPress={open(PRIVACY_URL)} style={styles.linkBox}><Text style={styles.link}>Read privacy policy</Text></Pressable>
          <Pressable accessibilityRole="link" onPress={open(TERMS_URL)} style={styles.linkBox}><Text style={styles.link}>Read terms of use</Text></Pressable>
        </View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ticked }} onPress={() => setTicked((was) => !was)} style={styles.agree}>
          <View style={[styles.box, ticked && styles.boxTicked]}>{ticked && <Check size={17} color="#FFFFFF" strokeWidth={3} />}</View>
          <Text style={styles.agreeText}>I have read and agree to the privacy policy and terms of use, including how my data is shared.</Text>
        </Pressable>
        <Button label="Agree and continue" onPress={onAgree} disabled={!ticked} />
        {/* Only for signed-in members who are asked to agree again: this page must not stand between them and SOS. */}
        {canSendSos && (
          <Pressable accessibilityRole="button" onPress={() => router.push('/sos' as any)} style={styles.linkBox}>
            <Text style={styles.urgent}>Emergency? Open SOS</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: { zIndex: 10, backgroundColor: colors.background },
  content: { paddingBottom: spacing.lg },
  logo: { width: 72, height: 72, alignSelf: 'center' },
  title: { ...typography.h1, lineHeight: 38, color: colors.ink, textAlign: 'center', marginTop: spacing.sm },
  lead: { ...typography.body, color: colors.subink, textAlign: 'center', marginTop: 4 },
  card: { ...glassSurface, borderRadius: radius.card, padding: spacing.lg, gap: 14, marginTop: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { ...typography.h3, color: colors.ink },
  rowBody: { ...typography.caption, color: colors.subink, marginTop: 2 },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', columnGap: spacing.xl },
  linkBox: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  link: { ...typography.label, color: colors.primary, textDecorationLine: 'underline' },
  foot: { gap: 6, paddingBottom: spacing.lg },
  agree: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56 },
  box: { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: colors.mutedink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxTicked: { backgroundColor: colors.primary, borderColor: colors.primary },
  agreeText: { ...typography.caption, flex: 1, color: colors.ink },
  urgent: { ...typography.label, fontFamily: fonts.semibold, color: colors.error },
});
