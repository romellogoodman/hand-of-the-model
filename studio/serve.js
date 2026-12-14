// npm run studio — serve the studio at http://127.0.0.1:4800
import { startServer } from "./server.js";

const port = Number(process.env.PORT ?? 4800);
const { url } = await startServer({ port });
console.log(`studio: ${url}/studio/`);
