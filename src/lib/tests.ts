import type { AppModel, AppSpec, BlockKey, CompiledProgram, TestCase, TestKind, TestResult, TestStatus, TestTarget } from '../types';
import { createModelState, roleById, runFlow, runJob, sampleInputForFlow, seedEntity, viewsForRole } from './modelRuntime';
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

  return [
    rendersContract,
    rejectsEmpty,
    calculatesTotal,
    protectsCapacity,
    writesStore,
    emitsConfirmation,
    ...buildModelTests(program.model),
  ];
}

/** Test cases generated from the App Model (one per entity, flow, role, job). */
export function buildModelTestCases(model: AppModel | undefined): TestCase[] {
  if (!model) return [];
  const cases: TestCase[] = [];
  model.entities.forEach((entity) => {
    cases.push({
      id: `model-entity-${entity.id}`,
      label: `Entity ${entity.name} is defined`,
      target: 'storage',
      kind: 'contract',
      expectation: `Entity ${entity.id} has valid fields${entity.tenantScoped ? ' and is tenant-scoped' : ''}.`,
      origin: 'generated',
      enabled: true,
    });
  });
  model.flows.forEach((flow) => {
    cases.push({
      id: `model-flow-${flow.id}`,
      label: `Flow: ${flow.label}`,
      target: 'processing',
      kind: 'unit',
      expectation: `Running ${flow.id} (${flow.steps.map((step) => step.op).join(' → ')}) succeeds with sample input.`,
      origin: 'generated',
      enabled: true,
    });
  });
  model.roles.forEach((role) => {
    cases.push({
      id: `model-role-${role.id}`,
      label: `Role: ${role.name}`,
      target: 'ui',
      kind: 'contract',
      expectation: `${role.name} only sees its allowed views and actions.`,
      origin: 'generated',
      enabled: true,
    });
  });
  model.jobs.forEach((job) => {
    cases.push({
      id: `model-job-${job.id}`,
      label: `Job: ${job.label}`,
      target: 'queue',
      kind: 'integration',
      expectation: `${job.id} (${job.trigger}) runs flow ${job.flow}.`,
      origin: 'generated',
      enabled: true,
    });
  });
  return cases;
}

/** Merge freshly generated model test cases into the developer's list (custom edits survive). */
export function mergeModelTestCases(previous: TestCase[], model: AppModel | undefined): TestCase[] {
  const kept = previous.filter((entry) => !(entry.origin === 'generated' && entry.id.startsWith('model-')));
  const generated = buildModelTestCases(model);
  const byId = new Map(previous.map((entry) => [entry.id, entry]));
  return [
    ...kept,
    ...generated.map((entry) => {
      const existing = byId.get(entry.id);
      return existing ? { ...entry, enabled: existing.enabled } : entry;
    }),
  ];
}

/** Model interpreter tests: entities, flows, roles, jobs. */
export function buildModelTests(model: AppModel | undefined): TestDef[] {
  if (!model) return [];
  const tests: TestDef[] = [];

  model.entities.forEach((entity) => {
    tests.push({
      id: `model-entity-${entity.id}`,
      label: `Entity ${entity.name} is defined`,
      requires: ['storage'],
      run: () => {
        assert(entity.fields.length > 0, `entity ${entity.id} has no fields`);
        entity.fields.forEach((field) => assert(field.id.trim().length > 0 && field.label.trim().length > 0, `entity ${entity.id} has an invalid field`));
        const state = createModelState(model);
        seedEntity(state, entity.id, 1);
        assert((state.records[entity.id] ?? []).length === 1, `could not create a ${entity.id} record`);
        if (entity.tenantScoped) {
          assert(state.records[entity.id][0].tenantId === state.tenantId, `tenant-scoped ${entity.id} record has no tenant`);
        }
      },
    });
  });

  model.flows.forEach((flow) => {
    tests.push({
      id: `model-flow-${flow.id}`,
      label: `Flow: ${flow.label}`,
      requires: ['processing'],
      run: () => {
        const state = createModelState(model);
        model.entities.forEach((entity) => seedEntity(state, entity.id, 2));
        const input = sampleInputForFlow(state, flow);
        const result = runFlow(state, flow.id, input);
        assert(result.ok, result.message ?? `flow ${flow.id} failed`);
        assert(result.events.length > 0, `flow ${flow.id} produced no steps`);
      },
    });
  });

  model.roles.forEach((role) => {
    tests.push({
      id: `model-role-${role.id}`,
      label: `Role: ${role.name}`,
      requires: ['ui'],
      run: () => {
        const found = roleById(model, role.id);
        assert(Boolean(found), `role ${role.id} is missing`);
        const visible = new Set(viewsForRole(model, role.id).map((view) => view.id));
        (role.views ?? []).forEach((viewId) => assert(visible.has(viewId), `role ${role.id} lists view ${viewId} it cannot see`));
        model.views.forEach((view) => {
          if (view.roles?.length && !view.roles.includes(role.id)) {
            assert(!visible.has(view.id), `role ${role.id} should not see view ${view.id}`);
          }
        });
      },
    });
  });

  model.jobs.forEach((job) => {
    tests.push({
      id: `model-job-${job.id}`,
      label: `Job: ${job.label}`,
      requires: ['queue'],
      run: () => {
        const state = createModelState(model);
        model.entities.forEach((entity) => seedEntity(state, entity.id, 2));
        const result = runJob(state, job.id);
        assert(result.ok, result.message ?? `job ${job.id} failed`);
      },
    });
  });

  return tests;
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


/** Human-readable executable code snippet for a test case (shown in the test designer). */
export function testCodeFor(test: TestCase, _program: CompiledProgram): string {
  const id = test.id;
  if (id.startsWith('model-entity-')) {
    const entityId = id.slice('model-entity-'.length);
    return [
      `// ${test.label}`,
      `const state = createModelState(model);`,
      `seedEntity(state, '${entityId}', 1);`,
      `assert((state.records['${entityId}'] ?? []).length === 1, 'expected one ${entityId} record');`,
    ].join('\n');
  }
  if (id.startsWith('model-flow-')) {
    const flowId = id.slice('model-flow-'.length);
    return [
      `// ${test.label}`,
      `const flow = flowById(model, '${flowId}');`,
      `const state = createModelState(model);`,
      `model.entities.forEach((entity) => seedEntity(state, entity.id, 2));`,
      `const result = runFlow(state, '${flowId}', sampleInputForFlow(state, flow));`,
      `assert(result.ok, result.message ?? '${flowId} should succeed');`,
      `assert(result.events.length > 0, '${flowId} should run steps');`,
    ].join('\n');
  }
  if (id.startsWith('model-role-')) {
    const roleId = id.slice('model-role-'.length);
    return [
      `// ${test.label}`,
      `const visible = new Set(viewsForRole(model, '${roleId}').map((view) => view.id));`,
      `model.views.forEach((view) => {`,
      `  if (view.roles?.length && !view.roles.includes('${roleId}')) {`,
      `    assert(!visible.has(view.id), '${roleId} must not see ' + view.id);`,
      `  }`,
      `});`,
    ].join('\n');
  }
  if (id.startsWith('model-job-')) {
    const jobId = id.slice('model-job-'.length);
    return [
      `// ${test.label}`,
      `const state = createModelState(model);`,
      `model.entities.forEach((entity) => seedEntity(state, entity.id, 2));`,
      `const result = runJob(state, '${jobId}');`,
      `assert(result.ok, result.message ?? '${jobId} should run');`,
    ].join('\n');
  }
  switch (id) {
    case 'case-contract':
      return [
        '// Interface contract renders',
        'assert(items.length >= 2, "expected at least two options");',
        'assert(spec.fields.length >= 3, "expected at least three fields");',
        'assert(Boolean(primaryItemField(spec)), "expected a select field listing the options");',
      ].join('\n');
    case 'case-required':
      return [
        '// Required fields are enforced',
        'const values = initialValues(spec);',
        'spec.fields.forEach((field) => { if (field.required) values[field.id] = ""; });',
        'const result = processSubmission(spec, values, items, { seed: 41, active });',
        'assert(!result.ok, "an empty required form was accepted");',
      ].join('\n');
    case 'case-total':
      return [
        '// Totals are computed by the logic block',
        'const result = processSubmission(spec, sampleValues(spec, items), items, { seed: 101, active });',
        'assert(result.ok && result.total === (spec.processing.priceFromItem ? items[0].price ?? 0 : 0), "wrong total");',
      ].join('\n');
    case 'case-capacity':
      return [
        '// Capacity is protected / reference is stamped',
        'const result = processSubmission(spec, sampleValues(spec, items), items, { seed: 102, active });',
        'assert(result.ok, "a valid sample submission was rejected");',
        'assert(result.record.reference.startsWith(spec.processing.referencePrefix + "-"), "bad reference prefix");',
      ].join('\n');
    case 'case-store':
      return [
        '// Submissions persist to the store',
        'const result = processSubmission(spec, sampleValues(spec, items), items, { seed: 103, active });',
        'assert(result.ok && result.stored === true, "record was not stored");',
      ].join('\n');
    case 'case-output':
      return [
        '// Confirmation and outbound are emitted',
        'const result = processSubmission(spec, sampleValues(spec, items), items, { seed: 104, active });',
        'assert(Boolean(result.confirmation) && Boolean(result.outbound), "missing confirmation or outbound");',
      ].join('\n');
    default:
      return [
        `// Custom test: ${test.label}`,
        `// expectation: ${test.expectation || '(none)'}`,
        '// Custom tests are metadata-only today — add an expectation; execution is planned for Phase D.',
      ].join('\n');
  }
}
