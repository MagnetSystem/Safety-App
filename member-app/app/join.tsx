import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../src/components/PhoneFrame';
import { Glass, ScreenHeader } from '../src/components/ui-kit';
import { Button, adminStyles } from '../src/components/admin-kit';
import { spacing } from '../src/constants/theme';
import { useAuth } from '../src/store/AuthContext';
import { isOperator, homeFor } from '../src/lib/roles';
import { joinOrganization } from '../src/services/membersService';
import { errorMessage } from '../src/services/adminService';

/** Opened by an invite link (studentapp://join?code=XXXX). */
export default function JoinFromLink() {
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { isLoading, user, refreshProfileStatus } = useAuth();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const joinCode = (code ?? '').toUpperCase();

  // Signed out: go straight to sign-up with the code filled in.
  useEffect(() => {
    if (!isLoading && !user) router.replace({ pathname: '/(auth)/register', params: { mode: 'join', code: joinCode } } as any);
  }, [isLoading, user, joinCode, router]);

  if (isLoading || !user) return <Screen padded><View /></Screen>;

  const join = async () => {
    setJoining(true); setError(null);
    try {
      await joinOrganization(joinCode);
      await refreshProfileStatus(); // the new organization may ask for more profile details
      router.replace('/');
    } catch (err) {
      setError(errorMessage(err, 'That code did not work. Check it with your organization.'));
    } finally { setJoining(false); }
  };

  return (
    <Screen padded>
      <ScreenHeader title="Join organization" onBack={() => router.replace(homeFor(user.role) as any)} />
      <Glass style={{ gap: spacing.md }}>
        {isOperator(user.role) ? (
          <>
            <Text style={adminStyles.cardTitle}>You&apos;re signed in as a team member</Text>
            <Text style={adminStyles.body}>Invite links are for members. To join as a member, sign out and create a member account.</Text>
            <Button label="Back to dashboard" onPress={() => router.replace(homeFor(user.role) as any)} />
          </>
        ) : (
          <>
            <Text style={adminStyles.cardTitle}>Join with code {joinCode}?</Text>
            <Text style={adminStyles.body}>Your reports and SOS alerts will go to this organization&apos;s safety team.</Text>
            {error && <Text style={adminStyles.error}>{error}</Text>}
            <Button label="Join" onPress={join} loading={joining} disabled={joinCode.length < 4} />
            <Button tone="ghost" label="Not now" onPress={() => router.replace(homeFor(user.role) as any)} />
          </>
        )}
      </Glass>
    </Screen>
  );
}
