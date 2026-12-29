import {
  BAKERY_SPEC,
  HABIT_SPEC,
  POTTERY_SPEC,
  REPAIR_SPEC,
  genericSpec,
} from '../data/templates';
import type { AppSpec, FieldSpec, FieldType, ItemSpec, ResearchOption, ResearchResult } from '../types';

type Domain = 'booking' | 'habit' | 'bakery' | 'repair' | 'generic';

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function f(
  id: string,
  label: string,
  type: FieldType,
  required: boolean,
  placeholder?: string,
  options?: string[],
): FieldSpec {
  return { id, label, type, required, placeholder, options };
}

function i(
  id: string,
  title: string,
  subtitle: string,
  meta: string,
  detail: string,
  price: number | undefined,
  badge: string | undefined,
  capacity: number | undefined,
): ItemSpec {
  return { id, title, subtitle, meta, detail, price, badge, capacity };
}

function pickFields(spec: AppSpec, ids: string[]): FieldSpec[] {
  return ids.map((id) => clone(spec.fields.find((field) => field.id === id)!)).filter(Boolean);
}

function selectOptions(items: ItemSpec[]): string[] {
  return items.map((entry) => entry.title);
}

function detectDomain(idea: string): Domain {
  const lower = idea.toLowerCase();
  if (/(pottery|booking|reserve|reservation|class|session|appointment|studio|salon|workshop|table)/.test(lower)) {
    return 'booking';
  }
  if (/(habit|routine|streak|tracker|journal|morning|wellbeing)/.test(lower)) return 'habit';
  if (/(bakery|bread|pastry|loaf|pre-?order|pickup|menu|shop|store|order|bake)/.test(lower)) return 'bakery';
  if (/(repair|fix|café|cafe|broken|intake|ticket|mend)/.test(lower)) return 'repair';
  return 'generic';
}

/* ------------------------------------------------------------------ */
/* Pottery directions                                                  */
/* ------------------------------------------------------------------ */

function potteryOptions(): ResearchOption[] {
  const base = POTTERY_SPEC;

  const quickItems: ItemSpec[] = [
    i(
      'taster-wheel',
      'First Spin: Taster',
      'One session · Saturday 10:00',
      '18 Jan · 5 seats left',
      'Throw, trim and glaze one cup — ready to collect two weeks later.',
      48,
      'Best first class',
      5,
    ),
    i(
      'taster-hand',
      'Hand-Building Taster',
      'One session · Sunday 11:00',
      '19 Jan · 4 seats left',
      'Pinch a bowl and coil a cup without touching the wheel.',
      42,
      undefined,
      4,
    ),
  ];
  const quick: AppSpec = {
    ...clone(base),
    kicker: 'This week · 9 taster seats left',
    headline: 'Your first spin, booked in 30 seconds.',
    description:
      'A single-session taster for people who want to try the wheel before committing to a course. Everything is provided; just tie your hair back.',
    ctaLabel: 'Grab a seat',
    formTitle: 'Reserve in two taps',
    submitLabel: 'Reserve my spot',
    successTitle: 'Seat held. Check your inbox.',
    successBody:
      "You're booked, {name} — {item} is yours. We've emailed the details and your reference is {reference}.",
    itemsLabel: 'Taster sessions',
    items: quickItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Maya Chen'),
      f('email', 'Email', 'email', true, 'maya@example.com'),
      f('session', 'Session', 'select', true, undefined, selectOptions(quickItems)),
    ],
    storage: { collection: 'reservations', label: 'seats claimed', unit: 'seats', seedCount: 31 },
    processing: {
      ...clone(base.processing),
      summary: 'Checks taster seats, holds one and queues the details in a single pass.',
      rules: [
        'Seat count must be above zero before a hold is placed.',
        'Each taster booking gets a KC- reference and a 15-minute hold.',
        'The confirmation email goes out as soon as the hold is written.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Booking pass email',
      outboundDetail: 'Time, what to bring and reference — sent the moment the seat is held.',
    },
    output: { kind: 'ticket', label: 'Booking pass' },
    theme: 'butter',
    motif: 'spark',
    tags: ['booking', 'taster', 'mobile-first'],
  };

  const giftItems: ItemSpec[] = [
    i(
      'wheel-for-two',
      'Wheel Throwing for Two',
      'One evening · Fridays 18:30',
      '17 Jan · 4 pairs left',
      'Two wheels side by side, one teacher, and two cups you made yourselves.',
      96,
      'Most gifted',
      4,
    ),
    i(
      'glaze-and-wine',
      'Glaze & Wine Night',
      'One evening · Saturday 19:00',
      '18 Jan · 6 pairs left',
      'Bring a bottle, leave with two glazed tumblers and a new party trick.',
      110,
      '21+ only',
      6,
    ),
    i(
      'hand-build-brunch',
      'Hand-Build & Brunch',
      'One morning · Sunday 10:30',
      '19 Jan · 5 pairs left',
      'Coil a serving bowl, then stay for pastries and coffee on the house.',
      88,
      undefined,
      5,
    ),
  ];
  const gift: AppSpec = {
    ...clone(base),
    kicker: 'Winter gifting · two-seat passes',
    headline: 'Give an evening that gets messy.',
    description:
      "Two seats side by side, clay under your nails and a mug you made yourselves. The easiest gift for someone who says they don't need anything.",
    ctaLabel: 'Gift a session',
    formTitle: 'Reserve two seats',
    submitLabel: 'Reserve our evening',
    successTitle: 'Two seats, one messy evening.',
    successBody:
      "We've saved two seats for {name} in {item}. Your gift reference is {reference} — forward this email to your plus-one.",
    itemsLabel: 'Evenings for two',
    items: giftItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Maya Chen'),
      f('email', 'Email', 'email', true, 'maya@example.com'),
      f('session', 'Evening', 'select', true, undefined, selectOptions(giftItems)),
      f('plus_one', 'Plus-one’s name', 'text', false, 'Who are you bringing?'),
      f('note', 'Gift note', 'textarea', false, 'We can print a short note for the recipient…'),
    ],
    storage: { collection: 'reservations', label: 'seats claimed', unit: 'pairs', seedCount: 22 },
    processing: {
      ...clone(base.processing),
      summary: 'Holds a pair of seats, writes the gift booking and emails a forwardable confirmation.',
      rules: [
        'Every booking reserves two seats, never one.',
        'The confirmation is written so it can be forwarded to a plus-one.',
        'A gift note is printed and attached to the booking if provided.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Gift confirmation email',
      outboundDetail: 'Evening, both seats, the gift note and a forwardable reference.',
    },
    output: { kind: 'confirmation', label: 'Gift confirmation' },
    theme: 'ink',
    motif: 'spark',
    tags: ['booking', 'gifting', 'two-seat'],
  };

  const clubItems: ItemSpec[] = [
    i(
      'open-studio-4',
      'Open Studio · 4 sessions',
      'Any four evenings a month',
      '8 member seats left',
      'A regular table, first pick of seasonal sessions and a shelf for your work-in-progress.',
      65,
      'Most popular',
      8,
    ),
    i(
      'open-studio-firing',
      'Open Studio + Firing',
      'Four sessions + two kiln firings',
      '6 member seats left',
      'Everything in Open Studio, plus two guaranteed firings each month.',
      85,
      undefined,
      6,
    ),
    i(
      'shared-shelf',
      'Shared Shelf · for two',
      'Two memberships, one shelf',
      '4 shelves left',
      'Bring a friend or partner and split a shelf between you.',
      120,
      'Best value',
      4,
    ),
  ];
  const club: AppSpec = {
    ...clone(base),
    title: 'Kiln & Co. Club',
    kicker: 'Membership · 14 makers this month',
    headline: 'A standing date with the wheel.',
    description:
      'A monthly membership for people who want a regular table, first pick of seasonal sessions and a shelf for their work-in-progress.',
    ctaLabel: 'Join the club',
    formTitle: 'Claim a member seat',
    submitLabel: 'Join for $65/mo',
    successTitle: 'Welcome to the table.',
    successBody:
      "You're in, {name}. Your member reference is {reference} and we've saved a shelf with your name on it.",
    itemsLabel: 'Membership plans',
    items: clubItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Maya Chen'),
      f('email', 'Email', 'email', true, 'maya@example.com'),
      f('plan', 'Plan', 'select', true, undefined, selectOptions(clubItems)),
      f('start', 'Start', 'select', true, undefined, ['This month', 'Next month']),
      f('note', 'Anything we should know?', 'textarea', false, 'Access needs, experience, or a shelf-sharing request'),
    ],
    storage: { collection: 'memberships', label: 'members this month', unit: 'members', seedCount: 14 },
    processing: {
      verb: 'join',
      summary: 'Reserves a membership plan, opens a member record and sends the welcome pack.',
      rules: [
        'Each membership reserves one plan and one named shelf.',
        'Billing starts on the chosen start month, never on sign-up day.',
        'The welcome email includes the member reference and first open-studio date.',
      ],
      priceFromItem: true,
      capacityFromItem: true,
      referencePrefix: 'KC',
    },
    io: {
      inbound: 'Web form',
      outbound: 'Welcome email',
      outboundDetail: 'Plan, start month, first session and member reference.',
    },
    output: { kind: 'confirmation', label: 'Member card' },
    theme: 'moss',
    motif: 'leaf',
    tags: ['membership', 'recurring', 'community'],
  };

  return [
    {
      id: 'pottery-warm',
      badge: 'Best fit',
      title: 'The warm welcome',
      angle: 'Trust-first booking',
      pitch:
        'Lead with the feeling of making something. Three flagship sessions, one clear form and a human confirmation email.',
      highlights: ['Clay theme', '3 sessions', '4 fields', 'Email confirmation'],
      spec: clone(base),
      boosters: [],
    },
    {
      id: 'pottery-quick',
      badge: 'Fastest to launch',
      title: 'The quick reserve',
      angle: 'Mobile-first taster',
      pitch:
        'For people deciding on their phone. Two single-session tasters, three fields and a booking pass that lands instantly.',
      highlights: ['Butter theme', '2 tasters', '3 fields', 'Cache block'],
      spec: quick,
      boosters: ['cache'],
    },
    {
      id: 'pottery-gift',
      badge: 'Higher order value',
      title: 'The giftable evening',
      angle: 'Two-seat passes & gifting',
      pitch:
        'Sell an evening for two. A forwardable gift confirmation, a plus-one field and a gift note turn one booking into a shared ritual.',
      highlights: ['Ink theme', 'Evenings for two', '5 fields', 'Queue block'],
      spec: gift,
      boosters: ['queue'],
    },
    {
      id: 'pottery-club',
      badge: 'Community',
      title: 'The studio club',
      angle: 'Membership & recurring revenue',
      pitch:
        'Turn one-off classes into a monthly habit. Three membership plans, a gated sign-up and a welcome pack that starts a relationship.',
      highlights: ['Moss theme', '3 plans', 'Auth gate', 'Recurring'],
      spec: club,
      boosters: ['auth'],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Habit directions                                                    */
/* ------------------------------------------------------------------ */

function habitOptions(): ResearchOption[] {
  const base = HABIT_SPEC;

  const resetItems: ItemSpec[] = [
    i('water', 'Glass of water', 'Before coffee', '7-day streak', 'A full glass before your first espresso.', undefined, 'Keystone', undefined),
    i('outside', 'Step outside', 'Before screens', '9-day streak', 'Two minutes of outside air, whatever the weather.', undefined, '9 days', undefined),
  ];
  const reset: AppSpec = {
    ...clone(base),
    title: 'Morning Assembly · Reset',
    kicker: '7-day reset · one routine at a time',
    headline: 'Start with one thing.',
    description:
      'A seven-day reset for people who bounce off twelve-step routines. Pick one habit, log it, and come back tomorrow.',
    ctaLabel: 'Log today',
    formTitle: 'Two taps, done',
    submitLabel: 'Log it',
    successTitle: 'Day one, logged.',
    successBody: 'Good start, {name}. {item} is logged for today — your reset reference is {reference}.',
    itemsLabel: 'Pick one reset habit',
    items: resetItems,
    fields: [
      f('name', 'First name', 'text', true, 'Sam'),
      f('email', 'Email for the reset', 'email', true, 'sam@example.com'),
      f('routine', 'Today’s habit', 'select', true, undefined, selectOptions(resetItems)),
    ],
    storage: { collection: 'checkins', label: 'reset check-ins', unit: 'check-ins', seedCount: 17 },
    processing: {
      ...clone(base.processing),
      summary: 'Logs one reset check-in, starts a fresh seven-day streak and queues a short daily nudge.',
      rules: [
        'One check-in per reset habit per day.',
        'The streak restarts at one whenever a day is missed.',
        'Day seven triggers a recap email with the full week.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Daily nudge email',
      outboundDetail: 'Tomorrow’s reminder and the current reset streak.',
    },
    output: { kind: 'summary', label: 'Reset receipt' },
    theme: 'butter',
    motif: 'spark',
    tags: ['habits', 'reset', 'minimal'],
  };

  const houseItems: ItemSpec[] = [
    i('kettle', 'Kettle on', 'Kitchen', '9-day streak', 'First one up puts the kettle on.', undefined, 'Keystone', undefined),
    i('dishes', 'Dishwasher emptied', 'Kitchen', '6-day streak', 'A clear counter before anyone starts breakfast.', undefined, '6 days', undefined),
    i('bags', 'Bags by the door', 'Hallway', '11-day streak', 'Bags, keys and lunchboxes in one place.', undefined, '11 days', undefined),
    i('tidy', 'Five-minute tidy', 'Living room', '4-day streak', 'Everyone resets one small patch before leaving.', undefined, '4 days', undefined),
  ];
  const house: AppSpec = {
    ...clone(base),
    title: 'Morning Assembly · House',
    kicker: 'Shared board · 3 people, 4 routines',
    headline: 'Mornings, without the nagging.',
    description:
      "A shared routine board for flatmates or families. Everyone logs their own wins and Sunday's recap goes to the whole house.",
    ctaLabel: 'Log a win',
    formTitle: 'Add to the board',
    submitLabel: 'Log it for the house',
    successTitle: 'The house sees it.',
    successBody: 'Logged, {name} — {item} is on the board for everyone. House reference: {reference}.',
    itemsLabel: 'The house board',
    items: houseItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Sam'),
      f('email', 'Email for the house recap', 'email', true, 'sam@example.com'),
      f('routine', 'Routine', 'select', true, undefined, selectOptions(houseItems)),
      f('who', 'Who is this for?', 'select', true, undefined, ['Me', 'Flatmate', 'Everyone']),
      f('note', 'One-line note', 'textarea', false, 'Anything the house should know?'),
    ],
    storage: { collection: 'checkins', label: 'check-ins logged', unit: 'check-ins', seedCount: 52 },
    processing: {
      ...clone(base.processing),
      summary: 'Adds a check-in to the shared board, extends the house streak and pushes it to everyone online.',
      rules: [
        'Every check-in is visible to the whole house immediately.',
        'A routine counts toward the house streak once per day.',
        'Sunday recaps go to every email on the board.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'House recap email',
      outboundDetail: 'Who did what, the house streak and one thing to try next week.',
    },
    output: { kind: 'summary', label: 'House receipt' },
    theme: 'ocean',
    motif: 'grid',
    tags: ['habits', 'shared', 'household'],
  };

  const cohortItems: ItemSpec[] = [
    i('solo', 'Solo cohort', 'Four weeks · daily prompt', '24 seats', 'A daily prompt, a weekly review and a printable streak card.', 19, 'Most popular', 24),
    i('buddy', 'Cohort + buddy', 'Four weeks · bring a friend', '12 pairs', 'Everything in Solo, plus a shared streak and a weekly accountability call.', 29, undefined, 12),
    i('team', 'Team of four', 'Four weeks · one table', '6 tables', 'Four seats, one shared board and a team recap every Sunday.', 79, 'Best for teams', 6),
  ];
  const cohort: AppSpec = {
    ...clone(base),
    title: 'Morning Assembly · Cohort',
    kicker: 'January cohort · 24 seats',
    headline: 'Mornings are better with a team.',
    description:
      'A four-week morning cohort with a daily prompt, a printable streak card and a recap that lands every Sunday.',
    ctaLabel: 'Join the cohort',
    formTitle: 'Take a seat in the cohort',
    submitLabel: 'Join the January cohort',
    successTitle: 'You’re in the cohort.',
    successBody:
      'Welcome, {name}! Your seat in {item} is saved. Your cohort reference is {reference} — the first prompt arrives Monday.',
    itemsLabel: 'Cohort seats',
    items: cohortItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Sam'),
      f('email', 'Email', 'email', true, 'sam@example.com'),
      f('plan', 'Seat', 'select', true, undefined, selectOptions(cohortItems)),
      f('buddy', 'Buddy’s email', 'email', false, 'For the buddy or team seat'),
      f('note', 'What do you want to change?', 'textarea', false, 'One sentence is plenty.'),
    ],
    storage: { collection: 'memberships', label: 'cohort seats claimed', unit: 'seats', seedCount: 11 },
    processing: {
      verb: 'enroll',
      summary: 'Holds a cohort seat, pairs buddy seats and schedules the first Monday prompt.',
      rules: [
        'A seat is only held while the cohort has capacity.',
        'Buddy and team seats are linked to the purchaser’s email.',
        'The first prompt is queued for the next Monday at 07:00.',
      ],
      priceFromItem: true,
      capacityFromItem: true,
      referencePrefix: 'MA',
    },
    io: {
      inbound: 'Web form',
      outbound: 'Cohort welcome email',
      outboundDetail: 'Seat, start date, buddy link and cohort reference.',
    },
    output: { kind: 'ticket', label: 'Cohort pass' },
    theme: 'ink',
    motif: 'leaf',
    tags: ['habits', 'cohort', 'paid'],
  };

  return [
    {
      id: 'habit-small',
      badge: 'Best fit',
      title: 'Small mornings, stacked',
      angle: 'Four gentle routines',
      pitch:
        'The full morning board: four routines, mood and a note, with a Sunday recap that feels like a friendly nudge.',
      highlights: ['Moss theme', '4 routines', '5 fields', 'Sunday recap'],
      spec: clone(base),
      boosters: [],
    },
    {
      id: 'habit-reset',
      badge: 'Fastest to launch',
      title: 'The two-minute reset',
      angle: 'One habit, seven days',
      pitch:
        'For people who bounce off big systems. Two reset habits, three fields and a daily nudge that starts small.',
      highlights: ['Butter theme', '2 habits', '3 fields', 'Daily nudge'],
      spec: reset,
      boosters: [],
    },
    {
      id: 'habit-house',
      badge: 'Shared',
      title: 'The household board',
      angle: 'Flatmates & families',
      pitch:
        'A shared board for the whole house. Everyone logs a win, sees it live and gets the Sunday recap together.',
      highlights: ['Ocean theme', '4 shared routines', 'Realtime block', 'House recap'],
      spec: house,
      boosters: ['realtime'],
    },
    {
      id: 'habit-cohort',
      badge: 'Paid community',
      title: 'The coach’s cohort',
      angle: 'Four-week paid challenge',
      pitch:
        'Turn routines into a cohort. Three paid seats, buddy linking and an email that arrives before the first Monday prompt.',
      highlights: ['Ink theme', '3 paid seats', 'Auth gate', 'Queue block'],
      spec: cohort,
      boosters: ['auth', 'queue'],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Bakery directions                                                   */
/* ------------------------------------------------------------------ */

function bakeryOptions(): ResearchOption[] {
  const base = BAKERY_SPEC;

  const expressItems: ItemSpec[] = [
    i('friday-box', 'Friday box', 'One loaf + two knots', 'Pickup Fri · 07:00–13:00', 'The whole breakfast, packed in one bag.', 16, '12 left', 12),
    i('sourdough-addon', 'Sourdough add-on', 'Country loaf · 800g', 'Pickup Fri · 07:00–13:00', 'Add a second loaf for the weekend.', 8.5, '6 left', 6),
    i('knots-addon', 'Knots add-on', 'Box of two · still warm', 'Pickup Fri · 07:00–13:00', 'Cardamom knots, pearl sugar, no sharing.', 6, '8 left', 8),
  ];
  const express: AppSpec = {
    ...clone(base),
    title: 'Five & Dough · Express',
    kicker: 'Friday drop · 12 boxes left',
    headline: 'One box. One tap. Friday sorted.',
    description:
      'The Friday box and two add-ons, reserved in under a minute. No account, no scrolling — just pick your slot and go.',
    ctaLabel: 'Reserve your box',
    formTitle: 'Reserve in under a minute',
    submitLabel: 'Reserve my box',
    successTitle: 'Friday is sorted.',
    successBody: 'Thanks {name}! {item} is reserved for your pickup slot. Your ticket is {reference} — pay at the counter.',
    itemsLabel: 'Friday essentials',
    items: expressItems,
    fields: [
      f('name', 'Name', 'text', true, 'Noor'),
      f('email', 'Email', 'email', true, 'noor@example.com'),
      f('box', 'Add to box', 'select', true, undefined, selectOptions(expressItems)),
      f('pickup', 'Pickup slot', 'select', true, undefined, ['Fri 07:00–09:00', 'Fri 09:00–11:00', 'Fri 11:00–13:00']),
    ],
    storage: { collection: 'preorders', label: 'boxes reserved', unit: 'boxes', seedCount: 23 },
    processing: {
      ...clone(base.processing),
      summary: 'Checks what is left, holds your Friday box and issues a pickup ticket in one quick pass.',
      rules: [
        'A box is only reserved while its counter is above zero.',
        'Each pre-order gets an FD- ticket and a pickup slot.',
        'The hold is released if payment is not collected on Friday.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Order ticket email',
      outboundDetail: 'Pickup slot, box contents, total and ticket number.',
    },
    output: { kind: 'ticket', label: 'Pickup ticket' },
    theme: 'clay',
    motif: 'grain',
    tags: ['bakery', 'express', 'mobile-first'],
  };

  const clubItems: ItemSpec[] = [
    i('weekly-sourdough', 'Weekly sourdough · 4 weeks', 'One country loaf every Friday', 'Starts 9 Jan · 10 spots', 'Same loaf, same slot, skip any week from your email.', 30, 'Most popular', 10),
    i('weekly-box', 'Weekly box · 4 weeks', 'One loaf + two knots every Friday', 'Starts 9 Jan · 8 spots', 'The full Friday breakfast, on repeat.', 56, undefined, 8),
    i('weekly-gf', 'Gluten-free loaf · 4 weeks', 'One GF loaf every Friday', 'Starts 9 Jan · 5 spots', 'Baked separately, wrapped separately, just as good.', 38, undefined, 5),
  ];
  const club: AppSpec = {
    ...clone(base),
    title: 'Five & Dough · Loaf Club',
    kicker: 'Monthly loaf club · 18 members',
    headline: 'A loaf with your name on it, every Friday.',
    description:
      'A four-week bread subscription. Same box, same pickup slot, and you can skip any week straight from your confirmation email.',
    ctaLabel: 'Join the loaf club',
    formTitle: 'Start a four-week loaf club',
    submitLabel: 'Subscribe for four weeks',
    successTitle: 'Your Fridays are booked.',
    successBody:
      'Welcome to the club, {name}! {item} is reserved for four Fridays starting 9 Jan. Your member reference is {reference}.',
    itemsLabel: 'Loaf club plans',
    items: clubItems,
    fields: [
      f('name', 'Name', 'text', true, 'Noor'),
      f('email', 'Email', 'email', true, 'noor@example.com'),
      f('plan', 'Plan', 'select', true, undefined, selectOptions(clubItems)),
      f('pickup', 'Weekly pickup slot', 'select', true, undefined, ['Fri 07:00–09:00', 'Fri 09:00–11:00', 'Fri 11:00–13:00']),
      f('note', 'Allergies or notes', 'textarea', false, 'Sesame allergy, leave the box on the shelf…'),
    ],
    storage: { collection: 'memberships', label: 'loaves subscribed', unit: 'loaves', seedCount: 31 },
    processing: {
      verb: 'subscribe',
      summary: 'Reserves a four-week plan, holds a weekly slot and emails a skip link with the first confirmation.',
      rules: [
        'Each subscription holds one plan for four consecutive Fridays.',
        'Skipping a week must happen before Thursday 18:00.',
        'The first email includes a link to pause or skip any week.',
      ],
      priceFromItem: true,
      capacityFromItem: true,
      referencePrefix: 'FD',
    },
    io: {
      inbound: 'Web form',
      outbound: 'Subscription email',
      outboundDetail: 'Plan, first Friday, pickup slot and a skip link.',
    },
    output: { kind: 'confirmation', label: 'Loaf club card' },
    theme: 'moss',
    motif: 'grain',
    tags: ['bakery', 'subscription', 'recurring'],
  };

  const officeItems: ItemSpec[] = [
    i('team-box', 'Team box · serves 8', 'Four loaves + eight knots', 'Drop Fri · 08:00–09:00', 'Enough for a small studio breakfast.', 52, '6 boxes left', 6),
    i('floor-box', 'Floor box · serves 16', 'Eight loaves + sixteen knots', 'Drop Fri · 08:00–09:00', 'For a full floor and one very happy meeting.', 96, '4 boxes left', 4),
    i('studio-box', 'Studio box · serves 30', 'Fifteen loaves + thirty knots', 'Drop Fri · 08:00–09:00', 'For launch days, offsites and everything in between.', 170, '2 boxes left', 2),
  ];
  const office: AppSpec = {
    ...clone(base),
    title: 'Five & Dough · Office',
    kicker: 'Office drops · Friday before 09:00',
    headline: 'Friday breakfast for the whole floor.',
    description:
      'A bulk bakery drop for teams of 8–30. One invoice, one delivery window, and warm boxes at your office door before the first stand-up.',
    ctaLabel: 'Book an office drop',
    formTitle: 'Book a Friday office drop',
    submitLabel: 'Reserve our drop',
    successTitle: 'The office drop is booked.',
    successBody:
      "Thanks {name} — {item} is reserved for {company}'s Friday drop. Your order reference is {reference}; the invoice is on its way.",
    itemsLabel: 'Office boxes',
    items: officeItems,
    fields: [
      f('name', 'Your name', 'text', true, 'Noor'),
      f('email', 'Work email', 'email', true, 'noor@studio.co'),
      f('company', 'Company', 'text', true, 'Studio name'),
      f('box', 'Box', 'select', true, undefined, selectOptions(officeItems)),
      f('dropoff', 'Delivery window', 'select', true, undefined, ['Fri 08:00–09:00', 'Fri 09:00–10:00']),
    ],
    storage: { collection: 'orders', label: 'office boxes reserved', unit: 'boxes', seedCount: 12 },
    processing: {
      ...clone(base.processing),
      verb: 'order',
      summary: 'Reserves a bulk box, attaches it to a company and sends an invoice-ready receipt.',
      rules: [
        'Every office order must include a company name and work email.',
        'Boxes are reserved against the Friday delivery window.',
        'An invoice-ready receipt is issued immediately; payment is net 14.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Invoice + order receipt',
      outboundDetail: 'Company, box, delivery window, total and invoice reference.',
    },
    output: { kind: 'receipt', label: 'Order receipt' },
    theme: 'ink',
    motif: 'grid',
    tags: ['bakery', 'b2b', 'bulk'],
  };

  return [
    {
      id: 'bakery-classic',
      badge: 'Best fit',
      title: 'The Friday drop',
      angle: 'Neighbourhood pre-order',
      pitch:
        'The full weekly bake: four items, pickup slots and a friendly note field, with a ticket that feels like a bakery receipt.',
      highlights: ['Butter theme', '4 items', '5 fields', 'Order ticket'],
      spec: clone(base),
      boosters: [],
    },
    {
      id: 'bakery-express',
      badge: 'Fastest to launch',
      title: 'The Friday express',
      angle: 'One box, one tap',
      pitch:
        'For people ordering on the bus. One hero box, two add-ons, four fields and a cache that keeps the menu instant.',
      highlights: ['Clay theme', '3 items', '4 fields', 'Cache block'],
      spec: express,
      boosters: ['cache'],
    },
    {
      id: 'bakery-club',
      badge: 'Recurring revenue',
      title: 'The loaf club',
      angle: 'Four-week subscription',
      pitch:
        'Turn Friday customers into members. Three four-week plans, a skip link in the email and a weekly slot they can keep.',
      highlights: ['Moss theme', '3 plans', 'Queue block', 'Recurring'],
      spec: club,
      boosters: ['queue'],
    },
    {
      id: 'bakery-office',
      badge: 'Higher order value',
      title: 'The office drop',
      angle: 'Bulk B2B boxes',
      pitch:
        'Sell Friday breakfast by the floor. Company field, three bulk boxes, invoice-ready receipts and an auth gate for work emails.',
      highlights: ['Ink theme', '3 bulk boxes', 'Auth gate', 'Queue block'],
      spec: office,
      boosters: ['auth', 'queue'],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Repair café directions                                              */
/* ------------------------------------------------------------------ */

function repairOptions(): ResearchOption[] {
  const base = REPAIR_SPEC;

  const triageItems: ItemSpec[] = [
    i('small-appliance', 'Small appliance', 'Kettles, toasters, lamps', '20-min slot · 4 benches', 'Bring the cable and any removable parts.', undefined, '4 benches', 4),
    i('textiles', 'Clothing & textiles', 'Zips, hems, patches', '20-min slot · 3 benches', 'Bring the spare button or zip if you have one.', undefined, '3 benches', 3),
  ];
  const triage: AppSpec = {
    ...clone(base),
    title: 'Fixery · Quick Triage',
    kicker: 'Drop-in Saturday · first come, first fixed',
    headline: "Describe it in one line. We'll take a look.",
    description:
      'A fast triage form for small fixes. Two choices, one drop-off window and a ticket in your inbox before you leave the house.',
    ctaLabel: 'Get a quick ticket',
    formTitle: 'Triage in 20 seconds',
    submitLabel: 'Get my triage ticket',
    successTitle: 'You’re in the triage queue.',
    successBody:
      'Thanks {name} — your {item} is in the triage queue. Show ticket {reference} at the welcome desk any time after 10:00.',
    itemsLabel: 'What can we triage?',
    items: triageItems,
    fields: [
      f('name', 'Name', 'text', true, 'Jo'),
      f('email', 'Email', 'email', true, 'jo@example.com'),
      f('item', 'What needs fixing?', 'select', true, undefined, selectOptions(triageItems)),
      f('dropoff', 'Drop-off window', 'select', true, undefined, ['10:00–11:00', '11:00–12:00', '12:00–13:00']),
    ],
    storage: { collection: 'tickets', label: 'tickets issued', unit: 'tickets', seedCount: 27 },
    processing: {
      ...clone(base.processing),
      summary: 'Matches the item to a triage bench, holds a quick slot and issues a walk-in ticket.',
      rules: [
        'A triage bench is held only while a fixer is free.',
        'Each ticket gets an FX- reference and a one-hour arrival window.',
        'Unclaimed benches are released to walk-ins after 30 minutes.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Triage ticket email',
      outboundDetail: 'Ticket number, arrival window and what to bring.',
    },
    output: { kind: 'ticket', label: 'Triage ticket' },
    theme: 'ocean',
    motif: 'wave',
    tags: ['repair', 'triage', 'walk-in'],
  };

  const workshopItems: ItemSpec[] = [
    i('appliance-bench', 'Small appliance bench', 'Guided · 60 minutes', 'Sat 10:00 · 4 benches', 'Fix your kettle or lamp with a coach beside you.', 12, 'Most popular', 4),
    i('textile-bench', 'Textile bench', 'Guided · 60 minutes', 'Sat 10:00 · 4 benches', 'Zips, hems and patches on your own machine or ours.', 12, undefined, 4),
    i('bike-bench', 'Bike & chair bench', 'Guided · 90 minutes', 'Sat 10:00 · 3 benches', 'Brakes, gears and wobbly legs, with tools and tea.', 18, '3 benches', 3),
  ];
  const workshop: AppSpec = {
    ...clone(base),
    title: 'Fixery · Workshop',
    kicker: 'Third Saturday · bring one broken thing',
    headline: 'Fix it yourself, with someone who knows how.',
    description:
      'A guided repair bench where you do the fixing and a volunteer coach sits beside you. Tools, tea and patience provided.',
    ctaLabel: 'Book a bench',
    formTitle: 'Book a guided repair bench',
    submitLabel: 'Book my bench',
    successTitle: 'Your bench is booked.',
    successBody:
      'Thanks {name} — your bench for {item} is saved. Bring the broken thing and ticket {reference} to the third Saturday workshop.',
    itemsLabel: 'Guided repair benches',
    items: workshopItems,
    fields: [
      f('name', 'Name', 'text', true, 'Jo'),
      f('email', 'Email', 'email', true, 'jo@example.com'),
      f('item', 'Bench', 'select', true, undefined, selectOptions(workshopItems)),
      f('dropoff', 'Arrival time', 'select', true, undefined, ['10:00–10:30', '10:30–11:00', '11:00–11:30']),
      f('note', 'What’s wrong?', 'textarea', false, 'The kettle trips the fuse when it boils…'),
    ],
    storage: { collection: 'tickets', label: 'benches booked', unit: 'benches', seedCount: 11 },
    processing: {
      ...clone(base.processing),
      summary: 'Holds a guided bench, records what is broken and queues a short prep note for the coach.',
      rules: [
        'A bench is only booked while a coach is free for that hour.',
        'Each booking gets an FX- ticket and an arrival window.',
        'The coach receives the note the evening before the workshop.',
      ],
      priceFromItem: true,
    },
    io: {
      inbound: 'Web form',
      outbound: 'Workshop ticket email',
      outboundDetail: 'Bench, arrival time, what to bring and ticket number.',
    },
    output: { kind: 'ticket', label: 'Workshop ticket' },
    theme: 'moss',
    motif: 'grid',
    tags: ['repair', 'workshop', 'paid'],
  };

  const crewItems: ItemSpec[] = [
    i('crew-appliance', 'Small appliance bench', 'Volunteer fixer', 'Sat · 2 fixers needed', 'Kettles, toasters, lamps and small motors.', undefined, '2 needed', 2),
    i('crew-textile', 'Textile bench', 'Volunteer fixer', 'Sat · 2 fixers needed', 'Zips, hems and patches — sewing machine welcome.', undefined, '2 needed', 2),
    i('crew-bike', 'Bike & chair bench', 'Volunteer fixer', 'Sat · 1 fixer needed', 'Brakes, gears and wobbly legs, outdoors.', undefined, '1 needed', 1),
  ];
  const crew: AppSpec = {
    ...clone(base),
    title: 'Fixery · Crew',
    kicker: 'Volunteer rota · last Saturday',
    headline: 'Bring the tools. We’ll bring the broken things.',
    description:
      'A sign-up sheet for volunteer fixers: pick your bench, claim a two-hour shift and get the day sheet the night before.',
    ctaLabel: 'Claim a shift',
    formTitle: 'Join the fixer rota',
    submitLabel: 'Claim my shift',
    successTitle: 'You’re on the rota.',
    successBody:
      "Thanks {name} — you're on the {item} for {shift}. Your crew pass is {reference}; the day sheet arrives Friday evening.",
    itemsLabel: 'Benches that need fixers',
    items: crewItems,
    fields: [
      f('name', 'Name', 'text', true, 'Jo'),
      f('email', 'Email', 'email', true, 'jo@example.com'),
      f('item', 'Bench', 'select', true, undefined, selectOptions(crewItems)),
      f('shift', 'Shift', 'select', true, undefined, ['10:00–12:00', '12:00–14:00']),
      f('note', 'Tools you can bring', 'textarea', false, 'Soldering iron, multimeter, spare zips…'),
    ],
    storage: { collection: 'shifts', label: 'shifts claimed', unit: 'fixers', seedCount: 9 },
    processing: {
      ...clone(base.processing),
      verb: 'claim',
      summary: 'Holds a two-hour fixer shift, updates the bench rota and queues the Friday day sheet.',
      rules: [
        'Each volunteer can claim one bench per shift.',
        'A bench is only held while fixer slots remain.',
        'The day sheet is sent to every claimed shift on Friday at 18:00.',
      ],
    },
    io: {
      inbound: 'Web form',
      outbound: 'Shift confirmation email',
      outboundDetail: 'Bench, shift, what to bring and crew pass number.',
    },
    output: { kind: 'ticket', label: 'Crew pass' },
    theme: 'ink',
    motif: 'spark',
    tags: ['repair', 'volunteer', 'rota'],
  };

  return [
    {
      id: 'repair-classic',
      badge: 'Best fit',
      title: 'The repair café',
      angle: 'Community intake',
      pitch:
        'The full welcome-desk flow: three repair categories, drop-off windows, a note about what is broken and a clear ticket.',
      highlights: ['Ocean theme', '3 categories', '5 fields', 'Repair ticket'],
      spec: clone(base),
      boosters: [],
    },
    {
      id: 'repair-triage',
      badge: 'Fastest to launch',
      title: 'The express triage',
      angle: 'Walk-in queue',
      pitch:
        'For busy Saturdays. Two categories, three fields and a ticket that puts people in the triage queue before they arrive.',
      highlights: ['Ocean theme', '2 categories', '4 fields', 'Rate limit'],
      spec: triage,
      boosters: ['ratelimit'],
    },
    {
      id: 'repair-workshop',
      badge: 'New revenue',
      title: 'The fix-it workshop',
      angle: 'Paid guided benches',
      pitch:
        'People pay to learn the fix. Three paid benches, arrival windows and a note that reaches the coach the night before.',
      highlights: ['Moss theme', '3 paid benches', '5 fields', 'Queue block'],
      spec: workshop,
      boosters: ['queue'],
    },
    {
      id: 'repair-crew',
      badge: 'Volunteer ops',
      title: 'The fixer rota',
      angle: 'Volunteer shifts',
      pitch:
        'Flip the form around: let fixers claim benches and shifts, with a gated sign-up and live shift counts for the day.',
      highlights: ['Ink theme', '3 benches', 'Auth gate', 'Realtime block'],
      spec: crew,
      boosters: ['auth', 'realtime'],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Generic directions                                                  */
/* ------------------------------------------------------------------ */

function genericOptions(idea: string): ResearchOption[] {
  const base = genericSpec(idea);

  const leanItems = clone(base.items).slice(0, 2);
  const lean: AppSpec = {
    ...clone(base),
    kicker: 'Open for requests · quick route',
    headline: 'Start simple. Get it sorted.',
    description: 'The fastest route from request to done: two clear options, three fields and one confirmation you can trust.',
    ctaLabel: 'Get started',
    formTitle: 'Make it quick',
    submitLabel: 'Send my request',
    successTitle: 'Request in.',
    successBody: "Thanks {name} — we've logged your request for {item}. Your reference is {reference}.",
    itemsLabel: 'Pick a starting point',
    items: leanItems,
    fields: pickFields(base, ['field-1', 'field-2', 'field-3']).map((field, index) =>
      index === 2 ? { ...field, options: selectOptions(leanItems) } : field,
    ),
    theme: 'butter',
    motif: 'spark',
    tags: ['custom', 'lean', 'fast'],
  };

  const premiumItems: ItemSpec[] = [
    ...clone(base.items).map((entry) => ({ ...entry, price: (entry.price ?? 0) * 2 })),
    i(
      'item-4',
      'Concierge',
      'A dedicated person, start to finish',
      '3 places this month',
      'One expert owns the whole thing and checks in at every milestone.',
      180,
      'Concierge',
      3,
    ),
  ];
  const premium: AppSpec = {
    ...clone(base),
    kicker: 'Concierge intake · 3 places this month',
    headline: 'Handled, end to end.',
    description: 'A high-touch route for bigger plans: one expert owns the work, checks in at every step and sends a proper brief before starting.',
    ctaLabel: 'Request a concierge',
    formTitle: 'Tell us about the bigger plan',
    submitLabel: 'Request a callback',
    successTitle: 'Your brief is with us.',
    successBody: 'Thanks {name} — your brief for {item} is in. A concierge will reply within one working day. Reference: {reference}.',
    itemsLabel: 'Ways to work together',
    items: premiumItems,
    fields: [
      ...pickFields(base, ['field-1', 'field-2', 'field-3']).map((field, index) =>
        index === 2 ? { ...field, options: selectOptions(premiumItems) } : field,
      ),
      f('phone', 'Phone', 'tel', false, '+1 555 0142'),
      f('timeline', 'Ideal start', 'date', false),
    ],
    storage: { ...clone(base.storage), label: 'briefs received', unit: 'briefs', seedCount: 6 },
    processing: {
      ...clone(base.processing),
      summary: 'Qualifies the brief, reserves a concierge place and routes it to a human within one working day.',
      rules: [
        'Required details must be present before a brief is accepted.',
        'Each brief is matched to one concierge and one start window.',
        'The confirmation promises a reply within one working day.',
      ],
      referencePrefix: 'TS',
    },
    io: { inbound: 'Web form', outbound: 'Concierge brief email', outboundDetail: 'Chosen route, budget range, ideal start and reference.' },
    output: { kind: 'receipt', label: 'Concierge receipt' },
    theme: 'ink',
    motif: 'grid',
    tags: ['custom', 'premium', 'concierge'],
  };

  const communityItems: ItemSpec[] = [
    i('circle-starter', 'Starter circle', 'One session · come as you are', '16 places', 'A low-key first session with a host and a small group.', 12, 'Most popular', 16),
    i('circle-guided', 'Guided circle', 'Four sessions · small group', '10 places', 'Four sessions with a guide and a group that keeps you going.', 24, undefined, 10),
    i('circle-host', 'Host a session', 'Bring your own people', '4 host slots', 'We set it up; you bring six to twelve people you like.', 0, 'Free to host', 4),
  ];
  const community: AppSpec = {
    ...clone(base),
    kicker: 'Open circles · this month',
    headline: 'Better together.',
    description: 'A small-group version of the idea: low-pressure sessions, a host who welcomes you and a recap that keeps the group close.',
    ctaLabel: 'Find a circle',
    formTitle: 'Save a place in a circle',
    submitLabel: 'Save my place',
    successTitle: 'You’re in the circle.',
    successBody: 'Thanks {name} — your place in {item} is saved. Your circle reference is {reference}.',
    itemsLabel: 'Choose a circle',
    items: communityItems,
    fields: [
      ...pickFields(base, ['field-1', 'field-2', 'field-3']).map((field, index) =>
        index === 2 ? { ...field, options: selectOptions(communityItems) } : field,
      ),
      f('referral', 'Referral code', 'text', false, 'Optional — a friend’s code'),
    ],
    storage: { ...clone(base.storage), collection: 'circles', label: 'places saved', unit: 'places', seedCount: 21 },
    processing: {
      ...clone(base.processing),
      summary: 'Holds a place in the chosen circle, links any referral code and sends the welcome note.',
      rules: [
        'A place is only held while the circle has room.',
        'Host places are free but still require a name and email.',
        'Referral codes are attached to the confirmation for the host to see.',
      ],
      referencePrefix: 'TS',
    },
    io: { inbound: 'Web form', outbound: 'Circle welcome email', outboundDetail: 'Circle, first session, host name and reference.' },
    output: { kind: 'ticket', label: 'Circle pass' },
    theme: 'moss',
    motif: 'leaf',
    tags: ['custom', 'community', 'group'],
  };

  return [
    {
      id: 'generic-signature',
      badge: 'Best fit',
      title: 'The signature flow',
      angle: 'Balanced first version',
      pitch: 'Three clear options, a short form and a confirmation that explains exactly what happens next.',
      highlights: [`${base.theme[0].toUpperCase()}${base.theme.slice(1)} theme`, '3 options', '4 fields', 'Email confirmation'],
      spec: clone(base),
      boosters: [],
    },
    {
      id: 'generic-lean',
      badge: 'Fastest to launch',
      title: 'The quick start',
      angle: 'Lean two-option flow',
      pitch: 'Strip it back to two options and three fields. The fastest route to a live page that people can actually complete.',
      highlights: ['Butter theme', '2 options', '3 fields', 'Cache block'],
      spec: lean,
      boosters: ['cache'],
    },
    {
      id: 'generic-premium',
      badge: 'Higher order value',
      title: 'The premium route',
      angle: 'Concierge & callbacks',
      pitch: 'Add a concierge tier, phone and start-date fields, and a promise of a human reply within one working day.',
      highlights: ['Ink theme', '4 options', '6 fields', 'Auth + queue'],
      spec: premium,
      boosters: ['auth', 'queue'],
    },
    {
      id: 'generic-community',
      badge: 'Community',
      title: 'The circle edition',
      angle: 'Small-group sessions',
      pitch: 'Turn the idea into small-group circles with a host, a referral code and a friendly welcome email.',
      highlights: ['Moss theme', '3 circles', '4 fields', 'Realtime block'],
      spec: community,
      boosters: ['realtime'],
    },
  ];
}

const DOMAIN_COPY: Record<Domain, { who: string; insight: string }> = {
  booking: {
    who: 'people booking a class',
    insight: 'Time, price and “how many seats are left?” decide the booking before the copy does.',
  },
  habit: {
    who: 'people building a routine',
    insight: 'A streak only motivates when logging takes less than ten seconds and missing a day feels recoverable.',
  },
  bakery: {
    who: 'people ordering a Friday treat',
    insight: 'Pickup window and “how many are left?” matter more than long descriptions — and a ticket feels like a promise.',
  },
  repair: {
    who: 'people with something broken',
    insight: 'Visitors need to know three things fast: is my item welcome, what should I bring, and when can I drop it off?',
  },
  generic: {
    who: 'first-time visitors',
    insight: 'A clear next step beats a long feature list; people want to know what happens after they press the button.',
  },
};

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > max * 0.6 ? space : max - 1).replace(/[,.;:—–-]+$/, '')}…`;
}

/**
 * Scripted stand-in for a Workers AI research pass. It never calls the network:
 * the same brief, problem, audience and option count always return the same directions.
 */
export function runResearch(
  ideaInput: string,
  problemInput: string,
  audienceInput: string,
  optionCount: number,
): ResearchResult {
  const idea = ideaInput.trim();
  const problem = problemInput.trim();
  const audience = audienceInput.trim() || 'first-time visitors';
  const domain = detectDomain(idea);
  const count = Math.max(0, Math.min(5, Math.round(optionCount)));

  let options: ResearchOption[];
  if (domain === 'booking') options = potteryOptions();
  else if (domain === 'habit') options = habitOptions();
  else if (domain === 'bakery') options = bakeryOptions();
  else if (domain === 'repair') options = repairOptions();
  else options = genericOptions(idea);

  const copy = DOMAIN_COPY[domain];
  const audienceLower = audience.charAt(0).toLowerCase() + audience.slice(1);
  // 0 directions means "compile straight from the brief": keep one implicit
  // option so the compiler still has a spec, but don't offer a choice.
  const picked = options.slice(0, Math.max(1, count));
  const summary =
    count === 0
      ? problem
        ? `Solving “${shorten(problem, 96)}” for ${audienceLower}. Compiled straight from the brief — no directions to choose.`
        : `Compiled straight from the brief — no directions to choose.`
      : problem
        ? `Solving “${shorten(problem, 96)}” for ${audienceLower}. We looked at how ${copy.who} choose, then turned the brief into ${count} directions — each one compiles to a different program, so you can click through them live.`
        : `We read the brief and looked at how ${copy.who} choose. Below are ${count} directions — each one compiles to a different program, so you can click through them live.`;
  const insights = [
    problem
      ? `The problem to beat: ${shorten(problem, 110)}`
      : `${audience} ask “is this for me?” before they read a single form field.`,
    copy.insight,
    `For ${audienceLower}, a clear confirmation email is the moment the experience starts to feel real.`,
  ];

  return {
    idea,
    problem,
    audience,
    optionCount: count,
    summary,
    insights,
    options: picked,
  };
}
