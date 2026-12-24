import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, typography } from '../constants/theme';
import { SosSlider } from './SosSlider';
import { heavyFeedback } from '../services/haptics';
import { confirmAsync } from '../utils/confirm';

/** Slide-to-send SOS. `onSlidingChange` lets the screen react (the character wakes up) while it is being slid. */
export function SOSButton({ onArmed, onSlidingChange }: { onArmed: () => void; onSlidingChange?: (sliding: boolean) => void }) {
  const [state, setState] = useState<'idle' | 'sliding' | 'short'>('idle');
  const asking = useRef(false);
  useFocusEffect(useCallback(() => { setState('idle'); }, []));

  const arm = () => { heavyFeedback(); onArmed(); };
  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    const confirmed = await confirmAsync({
      title: 'Send emergency SOS?',
      message: 'This alerts your configured recipients.',
      confirmLabel: 'Send SOS',
      destructive: true,
    });
    asking.current = false;
    if (confirmed) arm();
  };

  return (
    <View style={styles.wrap}>
      <SosSlider
        label="Slide for SOS"
        accessibilityLabel="Emergency SOS"
        accessibilityHint="Slide right to send an alert. Screen reader users can activate to confirm."
        onSlid={arm}
        onSlidingChange={(sliding) => { if (sliding) setState('sliding'); onSlidingChange?.(sliding); }}
        onShort={() => setState('short')}
        onActivate={() => void ask()}
      />
      <Text accessibilityLiveRegion="polite" style={styles.hint}>
        {state === 'sliding' ? 'Keep sliding' : state === 'short' ? 'Not sent. Slide past the middle' : 'Slide right to send'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', alignItems: 'center', gap: 10 },
  hint: { ...typography.label, fontSize: 17, lineHeight: 23, color: colors.ink, textAlign: 'center' },
});
