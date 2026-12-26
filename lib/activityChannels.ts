import type { ActivityPosition } from '@/lib/activityPositions';

/** A choice in the Activity page's channel filter. */
export interface ActivityChannel {
  code: string;
  name: string;
}

type ChannelRow = Pick<ActivityPosition, 'channel-code' | 'channel-name'>;

/** Channels that test runs create — never offered. */
const TEST_CHANNEL_PREFIX = '__test_';

/**
 * The channel filter's choices: only channels with a trade among `rows`, by
 * name. A picked channel stays a choice when it has none (the next day, say),
 * so the filter never clears itself and the picker can still name it.
 */
export function activityChannelOptions(
  rows: ChannelRow[],
  selected: ActivityChannel | null,
): ActivityChannel[] {
  const byCode = new Map<string, ActivityChannel>();
  if (selected) byCode.set(selected.code, selected);
  for (const row of rows) {
    const code = row['channel-code'];
    if (!code) continue;
    const name = row['channel-name'] || code;
    if (!name.startsWith(TEST_CHANNEL_PREFIX)) byCode.set(code, { code, name });
  }
  return [...byCode.values()].sort(
    (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.code.localeCompare(b.code),
  );
}
