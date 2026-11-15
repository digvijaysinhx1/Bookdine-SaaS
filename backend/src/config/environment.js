import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

// Resolve backend/.env from this module, not from the shell's current directory.
const backendEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
dotenv.config({ path: backendEnvPath, quiet: true });

export const environment = process.env;
