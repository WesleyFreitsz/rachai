process.env.TRUSTED_PROXIES ??= '1';

const { createApp } = await import('./dist/app.js');
const app = await createApp();
await app.init();

export default app.getHttpAdapter().getInstance();
