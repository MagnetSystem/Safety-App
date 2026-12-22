import React from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Platform, TextInputProps, ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Mascot } from './Mascot';
import { glassSurface, colors, radius, typography, spacing, fonts } from '../constants/theme';
import { ComplaintStatus, statusLabel } from '../types';

export function Glass({ children, style }: { children: React.ReactNode, style?: ViewStyle | ViewStyle[] }) {
  return <View style={[styles.glassWeb, style]}>{children}</View>;
}

export function LoadingCards() {
  return <View accessibilityLabel="Loading content" accessibilityRole="progressbar" style={{ gap: 12 }}>
    {[0, 1, 2].map(i => <View key={i} style={{ padding: 20, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, gap: 12 }}>
      <View style={{ width: '55%', height: 16, borderRadius: 8, backgroundColor: colors.border }} />
      <View style={{ width: '80%', height: 12, borderRadius: 6, backgroundColor: colors.neutralTint }} />
    </View>)}
  </View>;
}

export function EmptyState({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return <Glass style={{ alignItems: 'center', padding: 24, gap: 12 }}>
    <Mascot size={92} mood={onRetry ? 'down' : 'rest'} />
    <Text style={{ ...typography.h3, color: colors.ink, textAlign: 'center' }}>{title}</Text>
    <Text style={{ ...typography.body, color: colors.subink, textAlign: 'center' }}>{message}</Text>
    {onRetry && <Pressable accessibilityRole="button" onPress={onRetry} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, borderRadius: radius.pill, backgroundColor: colors.primaryTint }}><Text style={{ ...typography.label, color: colors.primaryInk }}>Try again</Text></Pressable>}
  </Glass>;
}

export function StatusPill({ status }: { status: ComplaintStatus }) {
  const isResolved = status === 'RESOLVED';
  const isClosed = status === 'CLOSED';
  const isNew = status === 'SUBMITTED';
  const bg = isResolved ? colors.successTint : isClosed ? colors.neutralTint : isNew ? colors.primaryTint : colors.warningTint;
  const color = isResolved ? colors.success : isClosed ? colors.neutralInk : isNew ? colors.primaryInk : colors.warning;

  return (
    <View style={[styles.statusPill, { backgroundColor: bg, maxWidth: '100%' }]}>
      <Text style={[styles.statusText, { color }]}>{statusLabel(status)}</Text>
    </View>
  );
}

export function ScreenHeader({ title, subtitle, back, onBack }: { title: string, subtitle?: string, back?: string, onBack?: () => void }) {
  const router = useRouter();
  const nested = !!(back || onBack);

  return (
    <View style={styles.headerContainer}>
      <View style={nested && styles.headerRow}>
      {nested && (
        <Pressable
          accessibilityRole="button" accessibilityLabel="Go back" style={styles.backButton}
          onPress={() => {
            if (onBack) return onBack();
            if (router.canGoBack()) return router.back();
            if (back) router.replace(back as any);
          }}
        >
          <ArrowLeft size={22} color={colors.ink} />
        </Pressable>
      )}
        <Text accessibilityRole="header" style={nested ? styles.nestedTitle : styles.title}>{title}</Text>
        {nested && <View style={styles.headerBalance} />}
      </View>
      {subtitle && <Text style={[styles.subtitle, nested && styles.nestedSubtitle]}>{subtitle}</Text>}
    </View>
  );
}

export function GlassInput({ label, style, ...props }: { label: string, style?: any } & TextInputProps) {
  const [isFocused, setIsFocused] = React.useState(false);

  return (
    <View style={styles.inputContainer}>
      <Text style={styles.inputLabel}>{label}</Text>
      {Platform.OS === 'web' ? (
        <TextInput
          {...props}
          style={[styles.glassInputWeb, isFocused && styles.glassInputFocused, style] as any}
          accessibilityLabel={props.accessibilityLabel ?? label}
          onFocus={(event) => { setIsFocused(true); props.onFocus?.(event); }}
          onBlur={(event) => { setIsFocused(false); props.onBlur?.(event); }}
          placeholderTextColor={colors.mutedink}
        />
      ) : (
        <View style={[styles.glassInputNative, isFocused && styles.glassInputFocused]}>

          <TextInput
            {...props}
            style={[styles.nativeInput, style] as any}
            accessibilityLabel={props.accessibilityLabel ?? label}
          onFocus={(event) => { setIsFocused(true); props.onFocus?.(event); }}
            onBlur={(event) => { setIsFocused(false); props.onBlur?.(event); }}
            placeholderTextColor={colors.mutedink}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  glassWeb: {
    ...glassSurface,

    borderRadius: radius.card,
    padding: spacing.lg,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    ...typography.caption,
    fontFamily: fonts.medium,
  },
  headerContainer: {
    marginBottom: spacing.xxl,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.edge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerBalance: {
    width: 48,
  },
  nestedTitle: {
    ...typography.h2,
    flex: 1,
    color: colors.ink,
    textAlign: 'center',
  },
  nestedSubtitle: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 22,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  title: {
    ...typography.h1,
    color: colors.ink,
  },
  subtitle: {
    ...typography.body,
    color: colors.subink,
    marginTop: 4,
  },
  inputContainer: {
    marginBottom: spacing.lg,
  },
  inputLabel: {
    ...typography.label,
    color: colors.ink,
    marginBottom: spacing.sm,
  },
  glassInputWeb: {
    minHeight: 52,
    backgroundColor: colors.surface,
    backdropFilter: 'blur(20px)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.input,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    fontSize: 16,
    color: colors.ink,
    outlineStyle: 'none',
  } as any,
  glassInputNative: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.input,
    overflow: 'hidden',
  },
  glassInputFocused: {
    borderColor: colors.primary,
  },
  nativeInput: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    fontSize: 16,
    color: colors.ink,
  },
});
