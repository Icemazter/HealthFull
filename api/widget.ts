// Vercel function: /api/widget. Storage comes from a Redis database connected
// in the Vercel dashboard (Storage), which sets the env vars.
import { handleGet, handlePost, storageEnvNames, storeFromEnv } from '../server/widget-sync';

export function GET(request: Request) {
  return handleGet(request, storeFromEnv(process.env), storageEnvNames(process.env));
}

export function POST(request: Request) {
  return handlePost(request, storeFromEnv(process.env), Date.now(), storageEnvNames(process.env));
}
