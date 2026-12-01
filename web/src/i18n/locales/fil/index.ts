import { common } from './common';
import { dashboard } from './dashboard';
import { trade } from './trade';
import { account } from './account';
import { markets } from './markets';
import { campaigns } from './campaigns';
import { leaderboard } from './leaderboard';
import { support } from './support';
import { auth } from './auth';

export const fil: Record<string, string> = {
  ...common,
  ...dashboard,
  ...trade,
  ...account,
  ...markets,
  ...campaigns,
  ...leaderboard,
  ...support,
  ...auth,
};
