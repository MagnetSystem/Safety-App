import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, useSegments } from 'expo-router';
import { ArrowDown } from 'lucide-react-native';
import { colors, fonts, glassSurface, radius, spacing, typography } from '../constants/theme';
import { agreeToPolicy, sendConsent, usePolicyAgreed } from '../lib/consent';
import { isOperator } from '../lib/roles';
import { useAuth } from '../store/AuthContext';
import { Button } from './admin-kit';
import { Screen } from './PhoneFrame';
import { PolicyText } from './PolicyText';

const LOGO = require('../../assets/images/splash-icon.png');

/** Pages someone may need in an emergency. For people who are signed in, these never wait for the policy. */
const URGENT = ['sos', 'report', 'guardian', 'protecting', 'help'];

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
  /** True once the end of the text has been on the screen. Scrolling back up does not undo it. */
  const [read, setRead] = useState(false);
  const size = useRef({ view: 0, text: 0, top: 0 });
  const measure = (change: Partial<typeof size.current>) => {
    const { view, text, top } = Object.assign(size.current, change);
    if (view > 0 && text > 0 && top + view >= text - 24) setRead(true);
  };
  return (
    <Screen padded scene="dawn">
      <View style={styles.head}>
        <Image source={LOGO} cachePolicy="memory" style={styles.logo} contentFit="contain" accessible={false} />
        <View style={styles.fill}>
          <Text accessibilityRole="header" style={styles.title}>Your privacy matters</Text>
          <Text style={styles.lead}>Please read this to the end.</Text>
        </View>
      </View>

      <ScrollView
        style={styles.paper}
        contentContainerStyle={styles.content}
        persistentScrollbar
        scrollEventThrottle={64}
        onLayout={(e) => measure({ view: e.nativeEvent.layout.height })}
        onContentSizeChange={(_, height) => measure({ text: height })}
        onScroll={(e) => measure({ top: e.nativeEvent.contentOffset.y })}
      >
        <PolicyText page="privacy" />
        <View style={styles.divider} />
        <PolicyText page="terms" />
      </ScrollView>

      {/* Outside the scrolling part, so the button can always be seen. */}
      <View style={styles.foot}>
        <View style={styles.hint} accessibilityLiveRegion="polite">
          {!read && <ArrowDown size={18} color={colors.primaryInk} />}
          <Text style={styles.hintText}>{read ? 'By continuing, you agree to the privacy policy and terms of use, including how your data is shared.' : 'Scroll to the end to agree'}</Text>
        </View>
        <Button label="Agree and continue" onPress={onAgree} disabled={!read} />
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
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 56, height: 56 },
  title: { ...typography.h2, lineHeight: 28, color: colors.ink },
  lead: { ...typography.body, color: colors.subink },
  paper: { ...glassSurface, flex: 1, borderRadius: radius.card, marginTop: spacing.md },
  content: { padding: spacing.lg },
  divider: { height: 1, backgroundColor: colors.frame, marginVertical: spacing.xl },
  foot: { gap: 6, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  hint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  hintText: { ...typography.caption, flexShrink: 1, color: colors.ink, textAlign: 'center' },
  linkBox: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  urgent: { ...typography.label, fontFamily: fonts.semibold, color: colors.error },
});
