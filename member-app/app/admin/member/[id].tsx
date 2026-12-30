import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Linking } from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { Screen } from '../../../src/components/PhoneFrame';
import { Glass, ScreenHeader, LoadingCards, EmptyState } from '../../../src/components/ui-kit';
import { ParentPermissionCard } from '../../../src/components/ParentPermissionCard';
import { Button, InfoRow, adminStyles } from '../../../src/components/admin-kit';
import { colors, spacing } from '../../../src/constants/theme';
import { formatDayFirstDate } from '../../../src/lib/profileFields';
import { getOrgMember, type OrgMember } from '../../../src/services/adminService';

export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [member, setMember] = useState<OrgMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    getOrgMember(id).then(m => { setMember(m); setError(false); }).catch(() => setError(true)).finally(() => setLoading(false));
  }, [id]);
  useFocusEffect(load);

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={adminStyles.scroll}>
        <ScreenHeader title={member?.name ?? 'Member'} subtitle={member?.user?.email} back="/(admin)/people" />
        {loading ? <LoadingCards /> : error || !member ? (
          <EmptyState title="This member could not load" message="Check your connection and try again." onRetry={load} />
        ) : (
          <>
            {member.mobile && <Button label={`Call ${member.mobile}`} icon={<Phone size={18} color="#FFFFFF" />} onPress={() => Linking.openURL(`tel:${member.mobile}`)} />}
            <ParentPermissionCard member={member} onChange={setMember} />
            <Glass>
              <Text style={[adminStyles.cardTitle, { marginBottom: spacing.sm }]}>Details</Text>
              <InfoRow label="ID number" value={member.memberNumber} />
              <InfoRow label="Department" value={member.department} />
              <InfoRow label="Mobile" value={member.mobile} />
              <InfoRow label="Date of birth" value={member.dateOfBirth ? formatDayFirstDate(member.dateOfBirth) : 'Not given yet'} />
              <InfoRow label="Joined" value={member.user?.createdAt ? new Date(member.user.createdAt).toLocaleDateString() : null} />
              <InfoRow label="Account" value={member.user?.isActive === false ? 'Deactivated' : 'Active'} />
            </Glass>
            <Glass>
              <Text style={[adminStyles.cardTitle, { marginBottom: spacing.sm }]}>In an emergency</Text>
              <InfoRow label="Emergency contact" value={member.emergencyContactName} />
              <InfoRow label="Emergency phone" value={member.emergencyContactPhone} onPress={member.emergencyContactPhone ? () => Linking.openURL(`tel:${member.emergencyContactPhone}`) : undefined} />
              <InfoRow label="Blood group" value={member.bloodGroup} />
              <InfoRow label="Medical conditions" value={member.medicalConditions} />
              <InfoRow label="Allergies" value={member.allergies} />
              {!member.emergencyContactName && !member.bloodGroup && !member.medicalConditions && !member.allergies && (
                <View><Text style={[adminStyles.caption, { color: colors.subink }]}>No emergency details shared yet.</Text></View>
              )}
            </Glass>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
