import { User } from '@prisma/client';
import prisma from '../../prisma';
import { AppError } from '../../utils/errors';
import { authorizeTender } from './tenderDocument.service';
import type { BidCostScenarioInput } from '../dtos/bidCost.dto';

/** Per user and tender. Keeps the list (and the collection) bounded. */
export const MAX_SCENARIOS_PER_TENDER = 50;
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

const INPUT_KEYS = [
  'materialCost',
  'labourCost',
  'transportCost',
  'equipmentCost',
  'otherExpenses',
  'overheadPercent',
  'profitPercent',
  'gstPercent',
] as const;

const toView = (row: any) => ({
  id: row.id as string,
  tenderId: row.tenderId as string,
  name: row.name as string,
  notes: (row.notes ?? '') as string,
  inputs: Object.fromEntries(INPUT_KEYS.map((k) => [k, (row[k] ?? null) as number | null])) as Record<
    (typeof INPUT_KEYS)[number],
    number | null
  >,
  createdAt: row.createdAt as Date,
  updatedAt: row.updatedAt as Date,
});

const pickInputs = (input: BidCostScenarioInput) =>
  Object.fromEntries(INPUT_KEYS.map((k) => [k, input[k] ?? null]));

/** Looks a scenario up by id, scoped to this user AND tender. Someone else's id is a plain 404. */
const findOwned = async (scenarioId: string, tenderId: string, userId: string) => {
  if (!OBJECT_ID_RE.test(scenarioId)) throw new AppError('Scenario not found.', 404);
  const rows = await prisma.bidCostScenario.findMany({ where: { id: scenarioId, tenderId, userId } });
  if (!rows[0]) throw new AppError('Scenario not found.', 404);
  return rows[0];
};

const assertRoom = async (tenderId: string, userId: string) => {
  const count = await prisma.bidCostScenario.count({ where: { tenderId, userId } });
  if (count >= MAX_SCENARIOS_PER_TENDER) {
    throw new AppError(
      `You can save up to ${MAX_SCENARIOS_PER_TENDER} scenarios per tender. Delete one to add another.`,
      409,
    );
  }
};

export const listScenarios = async (tenderId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const rows = await prisma.bidCostScenario.findMany({
    where: { tenderId: tender.id, userId: user.id },
    orderBy: { createdAt: 'asc' },
  });
  return { tenderId: tender.id, scenarios: rows.map(toView), limit: MAX_SCENARIOS_PER_TENDER };
};

export const createScenario = async (tenderId: string, user: User, input: BidCostScenarioInput) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  await assertRoom(tender.id, user.id);
  const row = await prisma.bidCostScenario.create({
    data: { userId: user.id, tenderId: tender.id, name: input.name, notes: input.notes ?? '', ...pickInputs(input) },
  });
  return toView(row);
};

export const updateScenario = async (tenderId: string, scenarioId: string, user: User, input: BidCostScenarioInput) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const existing = await findOwned(scenarioId, tender.id, user.id);
  await prisma.bidCostScenario.updateMany({
    where: { id: existing.id, userId: user.id, tenderId: tender.id },
    data: { name: input.name, notes: input.notes ?? '', ...pickInputs(input) },
  });
  return toView(await findOwned(scenarioId, tender.id, user.id));
};

export const duplicateScenario = async (tenderId: string, scenarioId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const source = await findOwned(scenarioId, tender.id, user.id);
  await assertRoom(tender.id, user.id);
  const suffix = ' (copy)';
  const name = `${String(source.name).slice(0, 80 - suffix.length)}${suffix}`;
  const row = await prisma.bidCostScenario.create({
    data: {
      userId: user.id,
      tenderId: tender.id,
      name,
      notes: source.notes ?? '',
      ...Object.fromEntries(INPUT_KEYS.map((k) => [k, source[k] ?? null])),
    },
  });
  return toView(row);
};

export const deleteScenario = async (tenderId: string, scenarioId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const existing = await findOwned(scenarioId, tender.id, user.id);
  await prisma.bidCostScenario.deleteMany({ where: { id: existing.id, userId: user.id, tenderId: tender.id } });
};
