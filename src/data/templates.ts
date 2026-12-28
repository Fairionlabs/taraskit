import type { AppSpec, FieldSpec, ItemSpec, ThemeName } from '../types';

export const DEFAULT_IDEA =
  'A booking page for a neighborhood pottery studio — visitors pick a class, reserve a seat, and get a confirmation email.';

export const IDEA_PRESETS: { label: string; idea: string; problem: string; audience: string }[] = [
  {
    label: 'Pottery booking',
    idea: DEFAULT_IDEA,
    problem: 'Trying pottery feels like a big commitment, while small classes are hard to fill.',
    audience: 'Local hobbyists and first-timers',
  },
  {
    label: 'Habit tracker',
    idea: 'A habit tracker for morning routines — log a habit each day, keep streaks, and get a weekly recap email.',
    problem: 'People start strong routines and quit by Wednesday because logging feels like homework.',
    audience: 'People building a calmer morning routine',
  },
  {
    label: 'Bakery pre-order',
    idea: 'A Friday bakery pre-order page — pick loaves and pastries, choose a pickup slot, and get an order ticket.',
    problem: 'Neighbours want Friday breakfast without the 6am queue or missing the best loaves.',
    audience: 'Neighbours who want Friday breakfast sorted',
  },
  {
    label: 'Repair café',
    idea: 'An intake form for a monthly repair café — describe what is broken, pick a drop-off time, and get a repair ticket.',
    problem: "Fixable things get binned because people don't know what a repair café can help with.",
    audience: 'Households with one broken thing worth saving',
  },
];

const item = (i: Omit<ItemSpec, 'id'>, index: number): ItemSpec => ({ ...i, id: `item-${index + 1}` });

const field = (f: Omit<FieldSpec, 'id'>, index: number): FieldSpec => ({ ...f, id: `field-${index + 1}` });

const potteryItems: ItemSpec[] = [
  {
    id: 'wheel-first-spin',
    title: 'Wheel Throwing: First Spin',
    subtitle: 'Six weeks · Thursdays 18:30',
    meta: 'Starts 15 Jan · 6 seats left',
    detail: 'Center, pull and trim your first set of cups and bowls.',
    price: 240,
    badge: 'Most loved',
    capacity: 6,
  },
  {
    id: 'hand-building',
    title: 'Hand-Building: Pinch & Coil',
    subtitle: 'Four weeks · Saturdays 10:00',
    meta: 'Starts 17 Jan · 4 seats left',
    detail: 'Build slab trays and coiled pots at your own pace — no wheel required.',
    price: 180,
    capacity: 4,
  },
  {
    id: 'glaze-lab',
    title: 'Glaze Lab: Surface Alchemy',
    subtitle: 'One day · Sunday 11:00',
    meta: '18 Jan · 2 seats left',
    detail: 'Mix ash and copper glazes, then fire your favourite test tiles.',
    price: 95,
    badge: 'One-off',
    capacity: 2,
  },
];

const potteryFields: FieldSpec[] = [
  { id: 'name', label: 'Your name', type: 'text', placeholder: 'Maya Chen', required: true },
  { id: 'email', label: 'Email', type: 'email', placeholder: 'maya@example.com', required: true },
  {
    id: 'session',
    label: 'Session',
    type: 'select',
    required: true,
    options: potteryItems.map((i) => i.title),
  },
  {
    id: 'notes',
    label: 'Anything we should know?',
    type: 'textarea',
    placeholder: 'Access needs, experience, or a friend you are booking with',
    required: false,
  },
];

export const POTTERY_SPEC: AppSpec = {
  title: 'Kiln & Co.',
  kicker: 'Winter sessions · 12 seats open',
  headline: "Throw something you'll keep.",
  description:
    'Small-group pottery classes in the old fire station. Clay, tools and tea are on us — bring an apron and a willingness to get messy.',
  ctaLabel: 'Reserve a seat',
  formTitle: 'Save your seat',
  submitLabel: 'Reserve my seat',
  successTitle: "You're on the wheel.",
  successBody:
    "We've saved a seat for {name} in {item}. A confirmation is on its way to your inbox — your reference is {reference}.",
  itemsLabel: 'Upcoming sessions',
  items: potteryItems,
  fields: potteryFields,
  storage: { collection: 'reservations', label: 'seats claimed', unit: 'seats', seedCount: 14 },
  processing: {
    verb: 'reserve',
    summary: 'Checks seats, holds one for 15 minutes, then writes the booking and queues a confirmation email.',
    rules: [
      'Seat count must be above zero before a hold is placed.',
      'Each booking gets a KC- reference and a 15-minute hold.',
      'A booking is only confirmed after the store write succeeds.',
    ],
    priceFromItem: true,
    capacityFromItem: true,
    referencePrefix: 'KC',
  },
  io: {
    inbound: 'Web form',
    outbound: 'Confirmation email',
    outboundDetail: 'Session, start date, total and reference — sent immediately.',
  },
  output: { kind: 'confirmation', label: 'Confirmation card' },
  theme: 'clay',
  motif: 'wheel',
  tags: ['booking', 'local', 'community'],
};

const habitItems: ItemSpec[] = [
  {
    id: 'water',
    title: 'Glass of water',
    subtitle: 'Before coffee',
    meta: '7-day streak',
    detail: 'A full glass before your first espresso.',
    badge: 'Keystone',
  },
  {
    id: 'stretch',
    title: 'Stretch for five',
    subtitle: 'After waking',
    meta: '12-day streak',
    detail: 'Five slow minutes before you reach for the phone.',
    badge: '12 days',
  },
  {
    id: 'pages',
    title: 'Three pages',
    subtitle: 'With breakfast',
    meta: '4-day streak',
    detail: 'Read ten pages or journal three — your pick.',
    badge: '4 days',
  },
  {
    id: 'outside',
    title: 'Step outside',
    subtitle: 'Before screens',
    meta: '9-day streak',
    detail: 'Two minutes of outside air, whatever the weather.',
    badge: '9 days',
  },
];

const habitFields: FieldSpec[] = [
  { id: 'name', label: 'First name', type: 'text', placeholder: 'Sam', required: true },
  { id: 'email', label: 'Email for recaps', type: 'email', placeholder: 'sam@example.com', required: true },
  { id: 'routine', label: 'Routine', type: 'select', required: true, options: habitItems.map((i) => i.title) },
  {
    id: 'mood',
    label: 'Morning mood',
    type: 'select',
    required: false,
    options: ['Bright', 'Steady', 'Foggy', 'Running late'],
  },
  { id: 'note', label: 'One-line note', type: 'textarea', placeholder: 'What helped this morning?', required: false },
];

export const HABIT_SPEC: AppSpec = {
  title: 'Morning Assembly',
  kicker: 'Week 4 · 38 routines in motion',
  headline: 'Small mornings, stacked.',
  description:
    'Pick the routines that make your day feel yours. Log them in two taps, watch the streak build, and get a Sunday recap.',
  ctaLabel: 'Log today',
  formTitle: 'Log a routine',
  submitLabel: 'Mark it done',
  successTitle: "Logged. That's a streak.",
  successBody: 'Nice one, {name} — {item} is in the books for today. Your check-in reference is {reference}.',
  itemsLabel: "Today's routines",
  items: habitItems,
  fields: habitFields,
  storage: { collection: 'checkins', label: 'check-ins logged', unit: 'check-ins', seedCount: 38 },
  processing: {
    verb: 'log',
    summary: 'Stamps today’s check-in, extends the streak and adds one line to the Sunday recap.',
    rules: [
      'One check-in per routine per day.',
      'A streak grows only when yesterday was also logged.',
      'Sunday recaps are assembled from the week’s check-ins.',
    ],
    priceFromItem: false,
    capacityFromItem: false,
    referencePrefix: 'MA',
  },
  io: {
    inbound: 'Web form',
    outbound: 'Sunday recap email',
    outboundDetail: 'Streaks, misses and one gentle nudge for the week ahead.',
  },
  output: { kind: 'summary', label: 'Check-in receipt' },
  theme: 'moss',
  motif: 'leaf',
  tags: ['habits', 'wellbeing', 'routine'],
};

const bakeryItems: ItemSpec[] = [
  {
    id: 'sourdough',
    title: 'Country sourdough',
    subtitle: '48-hour levain · 800g',
    meta: 'Pickup Fri · 07:00–13:00',
    detail: 'Dark crust, open crumb, a little rye.',
    price: 8.5,
    badge: '4 left',
    capacity: 4,
  },
  {
    id: 'cardamom',
    title: 'Cardamom knots',
    subtitle: 'Box of two · still warm',
    meta: 'Pickup Fri · 07:00–13:00',
    detail: 'Twisted by hand, finished with pearl sugar.',
    price: 6,
    badge: 'Bestseller',
    capacity: 6,
  },
  {
    id: 'brownie',
    title: 'Miso brownie',
    subtitle: 'Fudgy · one slice',
    meta: 'Pickup Fri · 07:00–13:00',
    detail: 'Salted miso, 70% chocolate, no regrets.',
    price: 4.5,
    badge: '9 left',
    capacity: 9,
  },
  {
    id: 'friday-box',
    title: 'Friday box',
    subtitle: 'One loaf + two knots',
    meta: 'Pickup Fri · 07:00–13:00',
    detail: 'The whole breakfast, packed in one bag.',
    price: 16,
    badge: '6 left',
    capacity: 6,
  },
];

const bakeryFields: FieldSpec[] = [
  { id: 'name', label: 'Name', type: 'text', placeholder: 'Noor', required: true },
  { id: 'email', label: 'Email', type: 'email', placeholder: 'noor@example.com', required: true },
  { id: 'box', label: 'Add to box', type: 'select', required: true, options: bakeryItems.map((i) => i.title) },
  {
    id: 'pickup',
    label: 'Pickup slot',
    type: 'select',
    required: true,
    options: ['Fri 07:00–09:00', 'Fri 09:00–11:00', 'Fri 11:00–13:00'],
  },
  { id: 'note', label: 'Allergies or notes', type: 'textarea', placeholder: 'Sesame allergy, leave the box on the shelf…', required: false },
];

export const BAKERY_SPEC: AppSpec = {
  title: 'Five & Dough',
  kicker: 'Friday drop · order by Thursday 18:00',
  headline: 'Still warm, with your name on it.',
  description:
    'A tiny Friday bake from our back kitchen. Reserve loaves and pastries now, pick a slot, and pay when you collect.',
  ctaLabel: 'Reserve your box',
  formTitle: 'Build your box',
  submitLabel: 'Place pre-order',
  successTitle: 'Your box is reserved.',
  successBody:
    "Thanks {name}! Your pickup slot is in the summary and your ticket is {reference}. Pay at the counter — we'll have it bagged.",
  itemsLabel: "This week's bake",
  items: bakeryItems,
  fields: bakeryFields,
  storage: { collection: 'preorders', label: 'boxes reserved', unit: 'boxes', seedCount: 23 },
  processing: {
    verb: 'order',
    summary: 'Checks how many are left, holds your bakes for Friday and issues a pickup ticket.',
    rules: [
      'An item can only be reserved while its counter is above zero.',
      'Each pre-order gets an FD- ticket and a pickup slot.',
      'The hold is released if payment is not collected on Friday.',
    ],
    priceFromItem: true,
    capacityFromItem: true,
    referencePrefix: 'FD',
  },
  io: {
    inbound: 'Web form',
    outbound: 'Order ticket email',
    outboundDetail: 'Pickup slot, box contents, total and ticket number.',
  },
  output: { kind: 'ticket', label: 'Pickup ticket' },
  theme: 'butter',
  motif: 'grain',
  tags: ['bakery', 'preorder', 'local'],
};

const repairItems: ItemSpec[] = [
  {
    id: 'appliance',
    title: 'Small appliance',
    subtitle: 'Kettles, toasters, lamps',
    meta: '20-min slot · 3 fixers',
    detail: 'Bring the cable and any removable parts.',
    badge: '3 benches',
    capacity: 3,
  },
  {
    id: 'textiles',
    title: 'Clothing & textiles',
    subtitle: 'Zips, hems, patches',
    meta: '20-min slot · 2 fixers',
    detail: 'Bring the spare button or zip if you have one.',
    badge: '2 benches',
    capacity: 2,
  },
  {
    id: 'bikes',
    title: 'Bikes & chairs',
    subtitle: 'Brakes, gears, wobbly legs',
    meta: '30-min slot · 1 fixer',
    detail: 'Outdoor bench; bring it ready to roll or carry.',
    badge: '2 benches',
    capacity: 2,
  },
];

const repairFields: FieldSpec[] = [
  { id: 'name', label: 'Name', type: 'text', placeholder: 'Jo', required: true },
  { id: 'email', label: 'Email', type: 'email', placeholder: 'jo@example.com', required: true },
  { id: 'item', label: 'What needs fixing?', type: 'select', required: true, options: repairItems.map((i) => i.title) },
  {
    id: 'dropoff',
    label: 'Drop-off time',
    type: 'select',
    required: true,
    options: ['10:00–11:00', '11:00–12:00', '12:00–13:00', '13:00–14:00'],
  },
  { id: 'note', label: "What's wrong?", type: 'textarea', placeholder: 'The kettle trips the fuse when it boils…', required: false },
];

export const REPAIR_SPEC: AppSpec = {
  title: 'Fixery',
  kicker: 'Last Saturday of the month · 10:00–14:00',
  headline: "Don't bin it. Bring it in.",
  description:
    "Lamps, toasters, torn jackets, wobbly chairs — our volunteer fixers will take a look. Tell us what's broken and we'll save you a bench.",
  ctaLabel: 'Book a repair',
  formTitle: 'Book a repair bench',
  submitLabel: 'Get my ticket',
  successTitle: 'Bench booked.',
  successBody:
    "Thanks {name} — we've saved a bench for your {item}. Bring the item and your ticket {reference} to the welcome desk.",
  itemsLabel: 'What can we fix?',
  items: repairItems,
  fields: repairFields,
  storage: { collection: 'tickets', label: 'tickets issued', unit: 'tickets', seedCount: 19 },
  processing: {
    verb: 'register',
    summary: 'Matches your item to a fixer bench, holds the slot and issues a drop-off ticket.',
    rules: [
      'A bench is held only while a volunteer fixer is free.',
      'Each repair gets an FX- ticket and a one-hour drop-off window.',
      'Tickets without a drop-off by 13:00 are released to the waitlist.',
    ],
    priceFromItem: false,
    capacityFromItem: true,
    referencePrefix: 'FX',
  },
  io: {
    inbound: 'Web form',
    outbound: 'Ticket email',
    outboundDetail: 'Ticket number, drop-off window and what to bring.',
  },
  output: { kind: 'ticket', label: 'Repair ticket' },
  theme: 'ocean',
  motif: 'wave',
  tags: ['repair', 'volunteer', 'circular'],
};

function titleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function trimTo(input: string, max: number): string {
  if (input.length <= max) return input;
  const cut = input.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,.;:—–-]+$/, '')}…`;
}

const THEME_CYCLE: ThemeName[] = ['ink', 'moss', 'clay', 'ocean', 'butter'];

export function genericSpec(idea: string): AppSpec {
  const cleaned = idea.replace(/^(a|an|the)\s+/i, '').replace(/[.!?]+$/, '').trim();
  const subject = trimTo(cleaned.split(/[—–:,.()]/)[0] || 'new idea', 34).replace(/…$/, '');
  const words = subject.split(/\s+/).slice(0, 3).join(' ');
  const hash = [...idea].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const theme = THEME_CYCLE[hash % THEME_CYCLE.length];
  const items: ItemSpec[] = [
    item(
      {
        title: 'Quick start',
        subtitle: 'The essentials, set up in one go',
        meta: 'Most popular',
        detail: 'A light-touch route for people who already know what they need.',
        price: 24,
        badge: 'Popular',
        capacity: 12,
      },
      0,
    ),
    item(
      {
        title: 'Guided',
        subtitle: 'A hand from someone who knows',
        meta: 'Best for first-timers',
        detail: 'Includes a short walkthrough and a checklist to keep.',
        price: 48,
        badge: 'Guided',
        capacity: 8,
      },
      1,
    ),
    item(
      {
        title: 'Full service',
        subtitle: 'End-to-end, handled for you',
        meta: 'For bigger plans',
        detail: 'We take it from request to done and keep you posted.',
        price: 96,
        badge: 'Full',
        capacity: 4,
      },
      2,
    ),
  ];
  const fields: FieldSpec[] = [
    field({ label: 'Your name', type: 'text', placeholder: 'Alex Rivera', required: true }, 0),
    field({ label: 'Email', type: 'email', placeholder: 'alex@example.com', required: true }, 1),
    field({ label: 'Choose an option', type: 'select', required: true, options: items.map((i) => i.title) }, 2),
    field({ label: 'Anything else?', type: 'textarea', placeholder: 'Context, constraints, or a question', required: false }, 3),
  ];
  return {
    title: titleCase(words) || 'New Program',
    kicker: 'Open for requests · built from your brief',
    headline: `A simpler way to handle ${subject.toLowerCase()}.`,
    description: trimTo(idea, 150),
    ctaLabel: 'Get started',
    formTitle: 'Tell us what you need',
    submitLabel: 'Send request',
    successTitle: 'Request received.',
    successBody: "Thanks {name} — we've logged your request for {item}. Your reference is {reference} and a reply is on its way.",
    itemsLabel: 'Choose an option',
    items,
    fields,
    storage: { collection: 'requests', label: 'requests received', unit: 'requests', seedCount: 9 },
    processing: {
      verb: 'submit',
      summary: 'Checks the request, holds the chosen option and logs it for follow-up.',
      rules: [
        'Required details must be present before a request is accepted.',
        'Each request gets a unique reference and a chosen option.',
        'A request is only confirmed after the store write succeeds.',
      ],
      priceFromItem: true,
      capacityFromItem: true,
      referencePrefix: 'TS',
    },
    io: {
      inbound: 'Web form',
      outbound: 'Confirmation email',
      outboundDetail: 'Chosen option, reference and a short summary of the request.',
    },
    output: { kind: 'confirmation', label: 'Confirmation card' },
    theme,
    motif: theme === 'ink' ? 'spark' : theme === 'moss' ? 'leaf' : theme === 'clay' ? 'wheel' : theme === 'ocean' ? 'wave' : 'grain',
    tags: ['custom', 'request', 'draft'],
  };
}

export function findPreset(idea: string): AppSpec | null {
  const exact = IDEA_PRESETS.find((p) => p.idea === idea.trim());
  if (exact) {
    if (exact.label === 'Pottery booking') return POTTERY_SPEC;
    if (exact.label === 'Habit tracker') return HABIT_SPEC;
    if (exact.label === 'Bakery pre-order') return BAKERY_SPEC;
    return REPAIR_SPEC;
  }
  return null;
}

/**
 * Scripted stand-in for the Workers AI synthesis call. Deterministic on purpose:
 * the same brief always compiles to the same program, so the prototype is testable.
 */
export function synthesizeSpec(idea: string): AppSpec {
  const text = idea.trim();
  const lower = text.toLowerCase();
  const preset = findPreset(text);
  if (preset) return preset;

  if (/(pottery|booking|reserve|reservation|class|session|appointment|studio|salon|workshop|table)/.test(lower)) {
    return POTTERY_SPEC;
  }
  if (/(habit|routine|streak|tracker|journal|morning|wellbeing)/.test(lower)) {
    return HABIT_SPEC;
  }
  if (/(bakery|bread|pastry|loaf|pre-?order|pickup|menu|shop|store|order|bake)/.test(lower)) {
    return BAKERY_SPEC;
  }
  if (/(repair|fix|café|cafe|broken|intake|ticket|mend)/.test(lower)) {
    return REPAIR_SPEC;
  }
  return genericSpec(text);
}

export const TEMPLATE_BY_LABEL: Record<string, AppSpec> = {
  'Pottery booking': POTTERY_SPEC,
  'Habit tracker': HABIT_SPEC,
  'Bakery pre-order': BAKERY_SPEC,
  'Repair café': REPAIR_SPEC,
};
