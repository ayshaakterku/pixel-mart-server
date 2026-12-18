import { app } from "./app.js";
import { connectToDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./config/indexes.js";

async function bootstrap() {
  if (env.MONGODB_URI) {
    try {
      await connectToDatabase();
      await ensureIndexes();
      console.log("✓ MongoDB connected");
    } catch (error) {
      console.error("✗ MongoDB connection failed:", error);
      if (env.NODE_ENV === "production") process.exit(1);
    }
  } else {
    console.warn("! MONGODB_URI is not set – starting without a database connection");
  }

  app.listen(env.PORT, () => {
    console.log(`✓ PixelMart API listening on http://localhost:${env.PORT}`);
  });
}

void bootstrap();

