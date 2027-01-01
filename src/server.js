import 'dotenv/config';
import { connectDB } from './config/database.js';
import app from './app.js';
import { setupGracefulShutdown } from './shutdown.js';

const PORT = process.env.PORT || 3004;

await connectDB();
const server = app.listen(PORT, '0.0.0.0', () => console.log(`Order Service running on port ${PORT}`));
setupGracefulShutdown(server);
