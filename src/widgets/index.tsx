import { AppEvents, declareIndexPlugin, QueueInteractionScore, type ReactRNPlugin, type RichTextInterface } from '@remnote/plugin-sdk';

const RESULTS: Record<number, string> = {
  [QueueInteractionScore.AGAIN]: 'forgot',
  [QueueInteractionScore.HARD]: 'hard',
  [QueueInteractionScore.GOOD]: 'good',
  [QueueInteractionScore.EASY]: 'easy',
};

// What each review holds, as Improve's link takes it.
const FIELDS = {
  card: { title: 'Card', text: true },
  result: { title: 'Result', choices: Object.values(RESULTS) },
  seconds: { title: 'Time', unit: 's' },
};
type Reading = { at: string; value: { card?: string; result: string; seconds?: number } };

const DAY = 24 * 60 * 60 * 1000;
const LINK_IT = "Ask your Improve coach for a link, then paste it in this plugin's settings.";

// What it says without its pictures and sounds, which would read as their addresses.
const words = async (plugin: ReactRNPlugin, text: RichTextInterface = []) =>
  (await plugin.richText.toString(text.filter((part) => typeof part === 'string' || (part.i !== 'i' && part.i !== 'a')))).trim();

/** The reviews of the last `days`, or every one the knowledge base holds. */
async function reviews(plugin: ReactRNPlugin, days: number): Promise<Reading[]> {
  const since = Date.now() - days * DAY;
  const found = await Promise.all((await plugin.card.getAll()).map(async (card) => {
    const recent = (card.repetitionHistory ?? []).filter(({ date, score }) => score in RESULTS && +new Date(date) >= since);
    if (!recent.length) return [];
    const rem = await card.getRem();
    // A card with a picture for its front is known by its answer, and one with no words at all by the picture's address.
    const text = (await words(plugin, rem?.text)) || (await words(plugin, rem?.backText)) || (rem?.text && (await plugin.richText.toString(rem.text)).trim());
    return recent.map(({ date, score, responseTime }) => ({
      at: new Date(date).toISOString(),
      value: { ...(text ? { card: text } : {}), result: RESULTS[score], ...(responseTime ? { seconds: Math.round(responseTime / 100) / 10 } : {}) },
    }));
  }));
  return found.flat();
}

// A link takes a megabyte at a time.
function parts(readings: Reading[]): Reading[][] {
  const made: Reading[][] = [[]];
  let size = 0;
  for (const reading of readings) {
    const bytes = new TextEncoder().encode(JSON.stringify(reading)).length + 1;
    if (size + bytes > 900_000) { made.push([]); size = 0; }
    made[made.length - 1].push(reading);
    size += bytes;
  }
  return made;
}

// The only places reviews are ever sent: Improve, and the copy of it where we try changes first.
const IMPROVE = ['https://letsimprove.com', 'https://staging.letsimprove.com'];

/** Whether it is a whole link of Improve's own, so that no reviews go anywhere else, or to an address still being typed. */
function isLink(link: string): boolean {
  try {
    const { origin, pathname, searchParams } = new URL(link);
    return IMPROVE.includes(origin) && pathname === '/api/c/custom/public/send' && !!searchParams.get('t');
  } catch { return false; }
}

// RemNote shows one message of a plugin's every ten seconds and drops the others, so the newest waits its turn.
let told = 0;
let waiting: ReturnType<typeof setTimeout>;
function tell(plugin: ReactRNPlugin, message: string): void {
  clearTimeout(waiting);
  waiting = setTimeout(() => { told = Date.now(); void plugin.app.toast(message); }, Math.max(0, told + 10_500 - Date.now()));
}

// RemNote shares an add-on's settings across an account's knowledge bases, which may be different people's, so each has a link of its own.
const setting = (base: { _id: string }) => `link-${base._id}`;

/** Sends the last `days` of reviews, or all of them the first time a link is used. Sending one again changes nothing. */
async function send(plugin: ReactRNPlugin, days: number, say: boolean): Promise<void> {
  const link = (await plugin.settings.getSetting<string>(setting(await plugin.kb.getCurrentKnowledgeBaseData())))?.trim();
  if (!link || !isLink(link)) {
    if (link || say) tell(plugin, link ? `That isn't an Improve link. ${LINK_IT}` : LINK_IT);
    return;
  }
  const first = (await plugin.storage.getLocal<string>('sent-to')) !== link;
  try {
    const found = await reviews(plugin, first ? Infinity : days);
    for (const readings of found.length ? parts(found) : []) {
      // Plain text, so a browser asks the server nothing before it sends. A redirect is an error, so none can take reviews elsewhere.
      const answer = await fetch(link, { method: 'POST', redirect: 'error', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fields: FIELDS, daily: { sum: 'seconds' }, readings }) });
      if (answer.status === 403) throw new Error('this link has ended. Ask your Improve coach for a new one.');
      if (!answer.ok) throw new Error(((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? `it answered ${answer.status}`);
    }
    await plugin.storage.setLocal('sent-to', link);
    if (say || first) tell(plugin, found.length ? `Improve has your ${found.length} ${found.length === 1 ? 'review' : 'reviews'}${first ? '' : ` of the last ${days} days`}.` : 'Improve is connected. Your reviews are sent as you practice.');
  } catch (error) {
    tell(plugin, error instanceof TypeError ? "Couldn't reach Improve. Your reviews are sent the next time you practice or open RemNote." : `Improve didn't take your reviews: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function onActivate(plugin: ReactRNPlugin) {
  const base = await plugin.kb.getCurrentKnowledgeBaseData();
  await plugin.settings.registerStringSetting({ id: setting(base), title: `Your Improve link for ${base.name}`, description: `Ask your Improve coach to connect RemNote, and paste the link it gives you. Only reviews in ${base.name} are sent to it.`, defaultValue: '' });
  await plugin.app.registerCommand({ id: 'send-reviews', name: 'Send reviews to Improve', action: () => send(plugin, 30, true) });
  // RemNote doesn't always say that practice ended, so five quiet seconds after an answer sends too.
  let quiet: ReturnType<typeof setTimeout>;
  plugin.event.addListener(AppEvents.QueueCompleteCard, undefined, () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => send(plugin, 1, false), 5000);
  });
  plugin.event.addListener(AppEvents.QueueExit, undefined, () => {
    clearTimeout(quiet);
    return send(plugin, 1, false);
  });
  // A changed link is answered once it has stayed the same a moment.
  let settled: ReturnType<typeof setTimeout>;
  plugin.event.addListener(AppEvents.SettingChanged, setting(base), () => {
    clearTimeout(settled);
    settled = setTimeout(async () => send(plugin, 30, !!(await plugin.settings.getSetting<string>(setting(base)))?.trim()), 1000);
  });
  await send(plugin, 30, false);
}

declareIndexPlugin(onActivate, async () => {});
