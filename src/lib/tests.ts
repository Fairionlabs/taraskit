import type { AppSpec, BlockKey, CompiledProgram, TestCase, TestKind, TestResult, TestStatus, TestTarget } from '../types';
import {
  initialValues,
  primaryItemField,
  processSubmission,
  sampleValues,
  type FormValues,
} from './runtime';

export interface TestDef {
  id: string;
  label: string;
  requires: BlockKey[];
  run: () => void;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}


const cloneItems = <T,>(items: T[]): T[] => items.map((entry) => ({ ...entry }));

export function buildTests(spec: AppSpec, program: CompiledProgram): TestDef[] {
  const present = new Set(program.blocks.map((block) => block.id));
  const active = {
    processing: present.has('processing'),
    storage: present.has('storage'),
    io: present.has('io'),
    ui: present.has('ui'),
  };
  const items = spec.items;

  const rendersContract: TestDef = {
    id: 'contract',
    label: 'Renders the interface contract',
    requires: ['ui'],
    run: () => {
      assert(items.length >= 2, 'expected at least two options');
      assert(spec.fields.length >= 3, 'expected at least three fields');
      assert(Boolean(primaryItemField(spec)), 'expected a select field that lists the options');
      spec.fields.forEach((field) => assert(field.label.trim().length > 0, `field ${field.id} has no label`));
      items.forEach((entry) => assert(entry.title.trim().length > 0, 'an option has no title'));
    },
  };

  const rejectsEmpty: TestDef = {
    id: 'required',
    label: 'Rejects empty required fields',
    requires: ['ui'],
    run: () => {
      const values: FormValues = initialValues(spec);
      spec.fields.forEach((field) => {
        if (field.required) values[field.id] = '';
      });
      const result = processSubmission(spec, values, items, { seed: 41, active });
      assert(!result.ok, 'an empty required form was accepted');
      spec.fields
        .filter((field) => field.required)
        .forEach((field) => assert(Boolean(result.errors[field.id]), `no error raised for ${field.id}`));

      const emailField = spec.fields.find((field) => field.type === 'email');
      if (emailField) {
        const bad = sampleValues(spec, items);
        bad[emailField.id] = 'not-an-email';
        const emailResult = processSubmission(spec, bad, items, { seed: 42, active });
        assert(!emailResult.ok && Boolean(emailResult.errors[emailField.id]), 'a malformed email was accepted');
      }
    },
  };

  const calculatesTotal: TestDef = {
    id: 'total',
    label: 'Calculates the total',
    requires: ['processing'],
    run: () => {
      const result = processSubmission(spec, sampleValues(spec, items), cloneItems(items), { seed: 101, active });
      assert(result.ok, 'a valid sample submission was rejected');
      const expected = spec.processing.priceFromItem ? items[0].price ?? 0 : 0;
      assert(result.total === expected, `expected total ${expected}, got ${String(result.total)}`);
    },
  };

  const protectsCapacity: TestDef = spec.processing.capacityFromItem
    ? {
        id: 'capacity',
        label: 'Rejects a full option',
        requires: ['processing'],
        run: () => {
          const full = cloneItems(items);
          if (full[0].capacity === undefined) {
            throw new Error('the first option has no capacity to exhaust');
          }
          full[0].capacity = 0;
          const result = processSubmission(spec, sampleValues(spec, items), full, { seed: 102, active });
          assert(!result.ok, 'a full option was accepted');
          assert(Boolean(result.generalError && /booked|full/i.test(result.generalError)), 'no clear full-capacity message');
        },
      }
    : {
        id: 'reference',
        label: 'Stamps a valid reference',
        requires: ['processing'],
        run: () => {
          const result = processSubmission(spec, sampleValues(spec, items), cloneItems(items), { seed: 102, active });
          assert(result.ok && Boolean(result.record), 'a valid sample submission was rejected');
          assert(
            result.record!.reference.startsWith(`${spec.processing.referencePrefix}-`),
            `reference ${result.record!.reference} does not start with the prefix`,
          );
        },
      };

  const writesStore: TestDef = {
    id: 'store',
    label: 'Writes one record to the store',
    requires: ['storage'],
    run: () => {
      const before = cloneItems(items);
      const result = processSubmission(spec, sampleValues(spec, items), before, { seed: 103, active });
      assert(result.ok && Boolean(result.record), 'a valid sample submission was rejected');
      assert(result.stored === true, 'the record was not marked as stored');
      assert(Boolean(result.items && result.items.length === items.length), 'the option list changed size');
      const firstBefore = before[0];
      const firstAfter = result.items![0];
      if (spec.processing.capacityFromItem && firstBefore.capacity !== undefined) {
        assert(
          firstAfter.capacity === firstBefore.capacity - 1,
          `capacity should drop by one (was ${firstBefore.capacity}, now ${String(firstAfter.capacity)})`,
        );
      }
      const again = processSubmission(spec, sampleValues(spec, items), before, { seed: 103, active });
      assert(again.record?.reference === result.record?.reference, 'the same seed should produce the same reference');
    },
  };

  const emitsConfirmation: TestDef = {
    id: 'output',
    label: 'Emits confirmation and outbound',
    requires: ['ui', 'io'],
    run: () => {
      const result = processSubmission(spec, sampleValues(spec, items), cloneItems(items), { seed: 104, active });
      assert(result.ok && Boolean(result.record), 'a valid sample submission was rejected');
      assert(Boolean(result.confirmation), 'no confirmation was rendered');
      assert(result.confirmation!.title.trim().length > 0, 'the confirmation has no title');
      assert(
        result.confirmation!.body.includes(result.record!.reference) || result.confirmation!.body.includes(result.record!.name),
        'the confirmation does not mention the reference or the visitor',
      );
      assert(Boolean(result.outbound), 'no outbound message was produced');
      assert(result.outbound!.to.includes('@'), 'the outbound message has no recipient');
      assert(result.outbound!.body.includes(result.record!.reference), 'the outbound message does not include the reference');
    },
  };

  return [rendersContract, rejectsEmpty, calculatesTotal, protectsCapacity, writesStore, emitsConfirmation];
}

export const DEFAULT_TEST_CASES: TestCase[] = [
  {
    id: 'case-contract',
    label: 'Interface contract renders',
    target: 'ui',
    kind: 'contract',
    expectation: 'The interface lists every option and renders one form field per generated field.',
    origin: 'generated',
    enabled: true,
  },
  {
    id: 'case-required',
    label: 'Required fields are enforced',
    target: 'ui',
    kind: 'validation',
    expectation: 'Submitting an empty required field shows an inline error and blocks the request.',
    origin: 'generated',
    enabled: true,
  },
  {
    id: 'case-total',
    label: 'Totals are computed by the logic block',
    target: 'processing',
    kind: 'unit',
    expectation: 'The handler returns the option price when pricing comes from the item.',
    origin: 'generated',
    enabled: true,
  },
  {
    id: 'case-capacity',
    label: 'Capacity is protected',
    target: 'processing',
    kind: 'unit',
    expectation: 'A full option is rejected with a clear message; references are always stamped.',
    origin: 'generated',
    enabled: true,
  },
  {
    id: 'case-store',
    label: 'Submissions persist to the store',
    target: 'storage',
    kind: 'integration',
    expectation: 'A valid submission writes one record and decrements capacity exactly once.',
    origin: 'generated',
    enabled: true,
  },
  {
    id: 'case-output',
    label: 'Confirmation and outbound are emitted',
    target: 'ui',
    kind: 'e2e',
    expectation: 'A submit produces a confirmation and an outbound message containing the reference.',
    origin: 'generated',
    enabled: true,
  },
];

const TEST_KINDS: TestKind[] = ['contract', 'validation', 'unit', 'integration', 'e2e'];

export function normalizeTestCases(value: unknown): TestCase[] {
  if (!Array.isArray(value)) return DEFAULT_TEST_CASES.map((entry) => ({ ...entry }));
  const cases = value
    .map((raw): TestCase | null => {
      const entry = raw as Partial<TestCase>;
      if (typeof entry.id !== 'string' || typeof entry.label !== 'string' || !entry.label.trim()) return null;
      const target = (entry.target ?? 'program') as TestTarget;
      return {
        id: entry.id,
        label: entry.label.trim().slice(0, 90),
        target,
        kind: TEST_KINDS.includes(entry.kind as TestKind) ? (entry.kind as TestKind) : 'unit',
        expectation: typeof entry.expectation === 'string' ? entry.expectation.slice(0, 240) : '',
        origin: entry.origin === 'custom' ? 'custom' : 'generated',
        enabled: entry.enabled !== false,
      };
    })
    .filter((entry): entry is TestCase => entry !== null);
  return cases.length ? cases : DEFAULT_TEST_CASES.map((entry) => ({ ...entry }));
}

export function initialResults(tests: TestDef[]): TestResult[] {
  return tests.map((test) => ({
    id: test.id,
    label: test.label,
    status: 'idle' as TestStatus,
    detail: `Checks ${test.label.toLowerCase()}.`,
  }));
}

export function missingLabel(requires: BlockKey[], present: Set<BlockKey>, labels: Record<BlockKey, string>): string | null {
  const missing = requires.filter((key) => !present.has(key));
  if (!missing.length) return null;
  return `Needs ${missing.map((key) => labels[key]).join(' + ')}`;
}
