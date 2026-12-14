import { withPoolSize } from './prisma.service';

describe('withPoolSize', () => {
  it('adds connection_limit to a URL that has query params', () => {
    expect(withPoolSize('postgresql://u:p@h:5432/db?schema=public', 20)).toBe('postgresql://u:p@h:5432/db?schema=public&connection_limit=20');
  });
  it('adds connection_limit to a URL without query params', () => {
    expect(withPoolSize('postgresql://u:p@h:5432/db', 15)).toBe('postgresql://u:p@h:5432/db?connection_limit=15');
  });
  it('keeps a connection_limit already set', () => {
    const url = 'postgresql://u:p@h:5432/db?connection_limit=7';
    expect(withPoolSize(url, 20)).toBe(url);
  });
});
