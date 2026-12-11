import { Redirect } from 'expo-router';
import { useAuth } from '../src/store/AuthContext';
import { homeFor, isOperator } from '../src/lib/roles';

export default function Index() {
  const { isLoading, isAuthenticated, profileIncomplete, user } = useAuth();

  if (isLoading) return null;
  if (!isAuthenticated) return <Redirect href={'/(auth)/welcome' as any} />;
  if (profileIncomplete && !isOperator(user?.role)) return <Redirect href="/(auth)/complete-profile" />;

  return <Redirect href={homeFor(user?.role) as any} />;
}
