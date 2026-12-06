import { createDailyPost, todayKey } from './game';

/** Creates today's Morsel post (UTC day). */
export const createPost = async () => createDailyPost(todayKey());
