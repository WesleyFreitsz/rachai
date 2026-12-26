const production = process.env.NODE_ENV === 'production';

function databaseUrl(): string {
  const value = process.env.DATABASE_URL || (production ? undefined : 'pglite:.data');
  if (!value) throw new Error('Defina a variável de ambiente DATABASE_URL');
  return value;
}

export const config = {
  port: Number(process.env.PORT || 3106),
  databaseUrl: databaseUrl(),
  trustedProxies: Number(process.env.TRUSTED_PROXIES || 0),
};
