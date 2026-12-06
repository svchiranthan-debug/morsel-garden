import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { createPost } from '../core/post';

export const scheduler = new Hono();

/** Runs every day just after midnight UTC and posts that day's garden (once). */
scheduler.post('/daily-post', async (c) => {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const already = await redis.get(`posted:${day}`);
    if (already) return c.json({ status: 'skipped', day }, 200);
    const post = await createPost();
    return c.json({ status: 'ok', day, postId: post.id }, 200);
  } catch (e) {
    console.error('daily post failed', e);
    return c.json({ status: 'error', day }, 500);
  }
});
