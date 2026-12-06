import React from 'react';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/auth';

export default function Index() {
  const user = useAuthStore((state) => state.user);
  // Choisit la première route selon qu'une session est déjà chargée ou non.
  return <Redirect href={user ? '/(tabs)' : '/(auth)/login'} />;
}
