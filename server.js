const { createApp } = require('./src/app');
const { backupDatabase } = require('./src/db/database');

const PORT = Number(process.env.PORT) || 3000;
const app = createApp({ autoSeed: true });

// NFR-08: Automated daily backup timer (every 24h)
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const backupTimer = setInterval(() => {
  try {
    backupDatabase('daily');
  } catch (err) {
    console.error('Daily backup failed:', err.message);
  }
}, ONE_DAY_MS);
backupTimer.unref();

app.listen(PORT, () => {
  console.log(`Agricare Business Support System (ABSS) running on http://localhost:${PORT}`);
});
