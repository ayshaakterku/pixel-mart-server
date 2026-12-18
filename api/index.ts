import { app } from "../src/app.js";
import { ensureIndexes } from "../src/config/indexes.js";

// Vercel serverless entry point: every request is rewritten to this function.
// Start index creation in the background on cold starts; errors are logged.
ensureIndexes().catch((error) => {
  console.error("[indexes] failed to ensure indexes:", error);
});

export default app;
