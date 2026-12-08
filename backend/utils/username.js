const normalizeUsername = (value) => (
  typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').normalize('NFC')
    : value
);

const USERNAME_PATTERN = /^[\p{L}\p{N}_ ]+$/u;

const exactUsernamePattern = (username) => (
  new RegExp(`^${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
);

module.exports = {
  normalizeUsername,
  USERNAME_PATTERN,
  exactUsernamePattern,
};
