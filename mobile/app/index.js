import React from 'react';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/auth';

export default function Index() {
  const user = useAuthStore((state) => state.user);
  return <Redirect href={user ? '/(tabs)' : '/(auth)/login'} />;
}
