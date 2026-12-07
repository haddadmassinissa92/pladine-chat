jest.mock('./client', () => ({
  api: {
    get: jest.fn(),
  },
}));

import { api } from './client';
import { fetchAllContacts } from './contacts';

describe('fetchAllContacts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads every page returned by the contacts endpoint', async () => {
    api.get
      .mockResolvedValueOnce({ data: { users: [{ _id: 'first' }], hasMore: true } })
      .mockResolvedValueOnce({ data: { users: [{ _id: 'second' }], hasMore: false } });

    await expect(fetchAllContacts()).resolves.toEqual([
      { _id: 'first' },
      { _id: 'second' },
    ]);
    expect(api.get).toHaveBeenNthCalledWith(1, '/users', { params: { page: 1 } });
    expect(api.get).toHaveBeenNthCalledWith(2, '/users', { params: { page: 2 } });
  });

  it('reports an invalid response shape instead of hiding the contacts error', async () => {
    api.get.mockResolvedValueOnce({ data: { contacts: [] } });

    await expect(fetchAllContacts()).rejects.toThrow(
      'Le serveur a renvoyé une liste de contacts invalide.',
    );
  });
});
