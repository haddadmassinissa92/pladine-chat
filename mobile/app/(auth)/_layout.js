import React from 'react';
import { Stack } from 'expo-router';

export default function AuthLayout() {
  // Les pages de connexion et d'inscription partagent une navigation sans en-tête.
  return <Stack screenOptions={{ headerShown: false }} />;
}
