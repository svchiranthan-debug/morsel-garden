import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createPost } from '../core/post';
import { createDailyPost, previousDay, todayKey } from '../core/game';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` }, 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

/** Posts the gardens of the last 4 days that don't have a post yet (an archive for new players). */
menu.post('/post-archive', async (c) => {
  try {
    let day = todayKey();
    let made = 0;
    for (let i = 0; i < 4; i++) {
      day = previousDay(day);
      if (await redis.get(`posted:${day}`)) continue;
      await createDailyPost(day);
      made++;
    }
    return c.json<UiResponse>({ showToast: made ? `Posted ${made} past gardens` : 'Past gardens are already posted' }, 200);
  } catch (error) {
    console.error(`Error creating archive posts: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create archive posts' }, 400);
  }
});
