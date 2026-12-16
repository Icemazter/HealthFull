// Vercel function: /api/widget. Storage comes from the Upstash Redis
// integration (Vercel dashboard → Storage), which sets the env vars.
import { handleGet, handlePost, upstashStore } from '../server/widget-sync';

export function GET(request: Request) {
  return handleGet(request, upstashStore(process.env));
}

export function POST(request: Request) {
  return handlePost(request, upstashStore(process.env));
}
