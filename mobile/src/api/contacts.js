import { api } from './client';

export async function fetchAllContacts() {
  const contacts = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const response = await api.get('/users', { params: { page } });
    const users = response.data?.users;

    if (!Array.isArray(users)) {
      throw new Error('Le serveur a renvoyé une liste de contacts invalide.');
    }

    contacts.push(...users);
    hasMore = response.data.hasMore === true;
    page += 1;
  }

  return contacts;
}
