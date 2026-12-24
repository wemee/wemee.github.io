/** 走廊的磨石子地，一塊可以無縫接起來的磚。build 時產生成 /learn/terrazzo.svg */
import type { APIRoute } from 'astro';
import { terrazzo } from '@/lib/learn/terrazzo';

export const GET: APIRoute = () => new Response(terrazzo(), { headers: { 'Content-Type': 'image/svg+xml' } });
