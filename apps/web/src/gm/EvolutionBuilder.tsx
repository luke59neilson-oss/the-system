import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { evolutionTarget, type CampaignState, type EvolutionOption } from '@the-system/engine';
import { friendlyError } from '../format';
import type { LiveClient } from '../live';
import {
  evolutionPlan,
  releaseProblem,
  transformCostHint,
  withdrawableOffers,
  type EvolutionPlan,
} from './evolutionBuilderModel';
import { nearThreshold } from './evolutionStepsModel';
import { StepsForm } from './EvolutionSteps';
import { EvolutionReferenceTable } from './EvolutionReference';
import { EVOLUTION_REFERENCE_URL, fitReference, type EvolutionReference } from './shapeModel';
import { useReportContext } from './PageContextReport';
import { evolutionContext } from './pageContextForms';

export interface TransformDraft {
  skill: string;
  /** A second skill merged in (M5.2), from a merge prompt. */
  merge?: string;
  name: string;
  rarity: string;
}

interface OptionDraft {
  className: string;
  description: string;
  /** "+N to all" one-time bonus (DESIGN §2), added to each per-stat bonus. */
  allBonus: number;
  /** Extra one-time bonus per stat id. */
  bonus: Record<string, number>;
  /** Reshaped class weights (DESIGN §4), or null to keep the current ones. */
  weights: Record<string, number> | null;
  /** Optional skill transforms (DESIGN §6: rare; config minimum 0). */
  transforms: TransformDraft[];
}

const blankOption = (className = ''): OptionDraft => ({
  className,
  description: '',
  allBonus: 0,
  bonus: {},
  weights: null,
  transforms: [],
});

const wholeNumber = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * GM evolution builder (ROADMAP M5.2, DESIGN §2/§6; work in progress): for a
 * character whose evolution is available, the options with a one-time stat
 * bonus, tailored profession offers, per-skill re-rating and the merge
 * prompts, checked against the engine before release.
 */
export function EvolutionBuilder({
  client,
  gmKey,
  state,
}: {
  client: LiveClient;
  gmKey: string;
  state: CampaignState;
}) {
  const fetched = useEvolutionReference(gmKey, state);
  const statIds = state.rules.stats.list.map((s) => s.id).join(',');
  const reference = useMemo(
    () => (fetched === null ? null : fitReference(fetched, statIds.split(','))),
    [fetched, statIds],
  );
  // QF.55: planned once per state, not on every keystroke in the builder.
  const ready = useMemo(
    () =>
      state.characterOrder.flatMap((id) => {
        const plan = evolutionPlan(state, id);
        return plan ? [{ id, plan }] : [];
      }),
    [state],
  );
  // ME.3 (DESIGN §9a): who is at or near the threshold (within 3 race levels).
  const near = useMemo(
    () =>
      nearThreshold(
        state.rules,
        state.characterOrder.flatMap((id) => state.characters[id] ?? []),
      ).filter((n) => !ready.some((r) => r.id === n.id)),
    [state, ready],
  );
  const [picked, setPicked] = useState('');
  const current = ready.find((r) => r.id === picked) ?? ready[0];
  // Pin the shown character, so another character becoming ready earlier in
  // the party order does not swap the form and lose the GM's draft (M5.A review).
  // (Adjusting state while rendering, React's pattern for derived state.)
  if (current !== undefined && current.id !== picked) setPicked(current.id);
  const character = current === undefined ? undefined : state.characters[current.id];
  const stepsPossible =
    character !== undefined && evolutionTarget(state.rules, character)?.trackBudget !== undefined;
  // D305, ME.5: Three steps is the default now that players pick all three.
  const [shape, setShape] = useState<'single' | 'steps'>('steps');
  // MX.2: the Claude dock sees whose evolution and its shape; the release
  // form below reports the options it drafts.
  const touchContext = useReportContext(
    // In steps mode the steps form below reports the record with its cards;
    // reporting it here too would shadow that form (MX.2 review round 2).
    character === undefined || (stepsPossible && shape === 'steps')
      ? { panel: 'Evolution builder', record: null }
      : evolutionContext({
          characterId: character.id,
          characterName: character.name,
          currentClass: character.className,
          shape: stepsPossible ? shape : 'single',
          options: [],
          rules: state.rules,
        }),
  );
  return (
    <section
      className="window evolution-builder"
      aria-labelledby="evolution-builder"
      onFocusCapture={touchContext}
    >
      <h2 id="evolution-builder">Evolutions</h2>
      {near.length > 0 && (
        <ul className="evolution-near" aria-label="Near the threshold">
          {near.map((n) => (
            <li key={n.id}>
              {state.characters[n.id]?.name}:{' '}
              {n.levelsToGo === 0
                ? 'at the threshold'
                : `${n.levelsToGo} ${state.rules.tracks.evolutionGate === 'class' ? 'class' : 'race'} level${n.levelsToGo === 1 ? '' : 's'} to go`}
            </li>
          ))}
        </ul>
      )}
      {current === undefined ? (
        <p className="muted" data-testid="no-evolution">
          No evolution available: none of the party is at the top of their grade.
        </p>
      ) : (
        <>
          <label>
            Character{' '}
            <select value={current.id} onChange={(e) => setPicked(e.target.value)}>
              {ready.map((r) => (
                <option key={r.id} value={r.id}>
                  {state.characters[r.id]?.name} → {r.plan.toGrade}-grade
                </option>
              ))}
            </select>
          </label>
          {stepsPossible && (
            <fieldset className="evolution-shape">
              <legend>Evolution</legend>
              <label className="check">
                <input
                  type="radio"
                  name="evolution-shape"
                  checked={shape === 'steps'}
                  onChange={() => setShape('steps')}
                />
                Three steps: class, profession, race
              </label>
              <label className="check">
                <input
                  type="radio"
                  name="evolution-shape"
                  checked={shape === 'single'}
                  onChange={() => setShape('single')}
                />
                Class only (one choice)
              </label>
            </fieldset>
          )}
          {stepsPossible && shape === 'steps' ? (
            <StepsForm
              key={`steps:${current.id}`}
              client={client}
              state={state}
              characterId={current.id}
              plan={current.plan}
              reference={reference}
            />
          ) : (
            <ReleaseForm
              key={current.id}
              client={client}
              state={state}
              characterId={current.id}
              plan={current.plan}
            />
          )}
        </>
      )}
      <ProfessionOffers client={client} state={state} />
      <EvolutionReferenceTable reference={reference} stats={state.rules.stats.list} />
    </section>
  );
}

/**
 * ME.4: the reference table's rows, fetched from the GM route and again when
 * a release is made, chosen or undone (each changes someone's pending
 * evolution or grade), so the campaign's own options stay current.
 */
function useEvolutionReference(gmKey: string, state: CampaignState): EvolutionReference | null {
  const [reference, setReference] = useState<EvolutionReference | null>(null);
  const key = state.characterOrder
    .map((id) => {
      const c = state.characters[id];
      return c === undefined ? '' : `${id}:${c.grade}:${c.evolution?.releaseId ?? ''}`;
    })
    .join(',');
  useEffect(() => {
    let live = true;
    fetch(EVOLUTION_REFERENCE_URL, { headers: { 'x-gm-key': gmKey } })
      .then(async (res) => (res.ok ? ((await res.json()) as EvolutionReference) : null))
      .then((r) => {
        if (live && r !== null) setReference(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [gmKey, key]);
  return reference;
}

/**
 * Untaken profession offers with a Withdraw button (M5.2, MQ.6 review): from
 * the Professions tab and from a release still waiting on the player.
 */
function ProfessionOffers({ client, state }: { client: LiveClient; state: CampaignState }) {
  const rows = withdrawableOffers(state);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (rows.length === 0) return null;
  const withdraw = async (characterId: string, name: string, profession: string) => {
    if (!window.confirm(`Withdraw the [${profession}] offer from ${name}?`)) return;
    const r = await client.command({ type: 'profession.withdrawOffer', characterId, profession });
    setResult(
      r.ok
        ? { ok: true, text: `[${profession}] withdrawn from ${name}` }
        : { ok: false, text: friendlyError(r.error) },
    );
  };
  return (
    <>
      <h3>Untaken profession offers</h3>
      <ul className="profession-offers" aria-label="Untaken profession offers">
        {rows.flatMap((row) =>
          row.offers.map((p) => (
            <li key={`${row.characterId}:${p}`}>
              {row.name}: [{p}]{' '}
              <button
                type="button"
                className="secondary"
                aria-label={`Withdraw ${p} from ${row.name}`}
                onClick={() => void withdraw(row.characterId, row.name, p)}
              >
                Withdraw
              </button>
            </li>
          )),
        )}
      </ul>
      {result && (
        <p className={result.ok ? 'ok' : 'err'} role={result.ok ? 'status' : 'alert'}>
          {result.text}
        </p>
      )}
    </>
  );
}

function ReleaseForm({
  client,
  state,
  characterId,
  plan,
}: {
  client: LiveClient;
  state: CampaignState;
  characterId: string;
  plan: EvolutionPlan;
}) {
  const { rules } = state;
  const character = state.characters[characterId];
  const rarityName = (id: string) => rules.skills.rarities.find((r) => r.id === id)?.name ?? id;
  const [options, setOptions] = useState<OptionDraft[]>([blankOption(character?.className ?? '')]);
  const [professions, setProfessions] = useState('');
  // The GM's picks, with the rarity each skill had when picked: a pick made
  // before the skill's rarity changed no longer applies (MT.1 review).
  const [rerate, setRerate] = useState<Record<string, { from: string; rarity: string }>>({});
  const picked = (r: { skill: string; from: string; byDefault: string }) => {
    const pick = Object.prototype.hasOwnProperty.call(rerate, r.skill)
      ? rerate[r.skill]
      : undefined;
    return pick !== undefined && pick.from === r.from ? pick.rarity : r.byDefault;
  };
  // The list the GM approved (MT.1); any later change to it needs approving again.
  const [approvedList, setApprovedList] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  // MT.7 (Q60): the GM may release with selections still to choose.
  const [skipWait, setSkipWait] = useState(false);
  const waits = plan.pendingSelections.length > 0;
  const override = waits && skipWait;

  const engineOptions: EvolutionOption[] = options.map((o, i) => ({
    id: `o${i + 1}`,
    className: o.className.trim(),
    description: o.description.trim(),
    transforms: o.transforms.map((t) => ({
      skill: t.skill,
      ...(t.merge === undefined ? {} : { merge: t.merge }),
      name: t.name.trim(),
      rarity: t.rarity,
    })),
    classWeights: o.weights,
    statBonus: Object.fromEntries(
      rules.stats.list
        .map((s) => [s.id, o.allBonus + (o.bonus[s.id] ?? 0)] as const)
        .filter(([, n]) => n > 0),
    ),
  }));
  const offered = plan.professionOffers
    ? professions
        .split('\n')
        .map((p) => p.trim())
        .filter((p) => p !== '')
    : [];
  // From the live plan, so a skill gained or lost while the GM builds is not stale.
  const rerateList = plan.rerate.map((r) => ({
    skill: r.skill,
    rarity: picked(r),
  }));
  const merged = new Set(
    options.flatMap((o) => o.transforms.flatMap((t) => (t.merge ? [t.skill, t.merge] : []))),
  );
  const rerateSent = Object.fromEntries(rerateList.map((r) => [r.skill, r.rarity]));
  const listKey = JSON.stringify(rerateList);
  const approved = approvedList === listKey;
  const problem =
    releaseProblem(state, characterId, engineOptions, offered, rerateList, override) ??
    (approved ? null : 'Approve the skill re-rating before releasing.');

  const release = async (e: FormEvent) => {
    e.preventDefault();
    if (problem !== null) return;
    setBusy(true);
    const r = await client.command({
      type: 'evolution.release',
      characterId,
      options: engineOptions.map((o) => ({
        className: o.className,
        ...(o.description ? { description: o.description } : {}),
        ...(o.transforms.length > 0 ? { transforms: o.transforms } : {}),
        ...(Object.keys(o.statBonus).length > 0 ? { statBonus: o.statBonus } : {}),
        ...(o.classWeights ? { classWeights: o.classWeights } : {}),
      })),
      ...(offered.length > 0 ? { professions: offered } : {}),
      rerate: rerateSent,
      rerateApproved: true,
      ...(override ? { override: true } : {}),
    });
    setBusy(false);
    setResult(
      r.ok
        ? { ok: true, text: `Evolution released to ${character?.name ?? 'the player'}` }
        : { ok: false, text: friendlyError(r.error) },
    );
  };
  const setOption = (i: number, patch: Partial<OptionDraft>) =>
    setOptions(options.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  // MX.2: every option drafted here, unsaved until it is offered.
  const touchContext = useReportContext(
    evolutionContext({
      characterId,
      characterName: character?.name ?? characterId,
      currentClass: character?.className ?? '',
      shape: 'single',
      options,
      rules,
    }),
  );
  return (
    <form onSubmit={release} aria-label="Evolution release" onFocusCapture={touchContext}>
      {plan.released && (
        <p className="muted" data-testid="evolution-released">
          Released, player choosing: {plan.released.map((n) => `[${n}]`).join(', ')}. Releasing
          again replaces it.
        </p>
      )}
      {plan.stale.map((st) => (
        <p key={st.className} className="err" data-testid="evolution-stale">
          [{st.className}] can no longer be chosen: {st.problem}. Release again to fix it.
        </p>
      ))}
      {plan.pendingSelections.length > 0 && (
        <p className="err" data-testid="evolution-waits">
          Waits on{' '}
          {plan.pendingSelections
            .map((s) => `the ${s.capstone ? 'capstone ' : ''}selection at lvl ${s.level}`)
            .join(', ')}
          : the player must choose first.
        </p>
      )}
      {waits && (
        <label className="check override-toggle">
          <input
            type="checkbox"
            checked={skipWait}
            onChange={(e) => setSkipWait(e.target.checked)}
          />
          GM override: release now anyway. The player can evolve before choosing; the selections
          stay due afterwards. Logged, and undoable in the change log.
        </label>
      )}
      {options.map((o, i) => (
        <fieldset key={i} className="offer-row">
          <legend>Option {i + 1}</legend>
          <label>
            Class name{' '}
            <input
              value={o.className}
              maxLength={80}
              onChange={(e) => setOption(i, { className: e.target.value })}
            />
          </label>
          <label>
            Bonus to all stats{' '}
            <input
              type="number"
              min={0}
              step={1}
              value={o.allBonus}
              onChange={(e) => setOption(i, { allBonus: wholeNumber(e.target.value) })}
            />
          </label>
          <details className="stat-bonus">
            <summary>Bonus per stat</summary>
            {rules.stats.list.map((st) => (
              <label key={st.id}>
                {st.name}{' '}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={o.bonus[st.id] ?? 0}
                  onChange={(e) =>
                    setOption(i, { bonus: { ...o.bonus, [st.id]: wholeNumber(e.target.value) } })
                  }
                />
              </label>
            ))}
          </details>
          <details className="stat-bonus">
            <summary>Reshape the class spread{o.weights ? ' (changed)' : ''}</summary>
            {rules.stats.list.map((st) => (
              <label key={st.id}>
                {st.name} weight{' '}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={(o.weights ?? character?.classWeights ?? {})[st.id] ?? 0}
                  onChange={(e) =>
                    setOption(i, {
                      weights: {
                        ...(o.weights ?? character?.classWeights ?? {}),
                        [st.id]: wholeNumber(e.target.value),
                      },
                    })
                  }
                />
              </label>
            ))}
            {o.weights && (
              <button type="button" onClick={() => setOption(i, { weights: null })}>
                Keep the current spread
              </button>
            )}
          </details>
          <TransformRows
            plan={plan}
            skills={character?.skills.map((k) => k.name) ?? []}
            rarityName={rarityName}
            transforms={o.transforms}
            onChange={(transforms) => setOption(i, { transforms })}
          />
          <label>
            Description{' '}
            <input
              value={o.description}
              maxLength={1000}
              onChange={(e) => setOption(i, { description: e.target.value })}
            />
          </label>
        </fieldset>
      ))}
      <div className="row">
        <button
          type="button"
          disabled={options.length >= rules.skills.menuSize.max}
          onClick={() => setOptions([...options, blankOption()])}
        >
          Add option
        </button>
        <button
          type="button"
          disabled={options.length <= 1}
          onClick={() => setOptions(options.slice(0, -1))}
        >
          Remove last
        </button>
      </div>
      {plan.professionOffers && (
        <label>
          Professions to offer (one per line; none is fine){' '}
          <textarea value={professions} onChange={(e) => setProfessions(e.target.value)} />
        </label>
      )}
      <RerateList
        plan={plan}
        rarityName={rarityName}
        picked={picked}
        merged={merged}
        onPick={(skill, from, rarity) => setRerate({ ...rerate, [skill]: { from, rarity } })}
        approved={approved}
        onApprove={(on) => setApprovedList(on ? listKey : null)}
      />
      {plan.mergePrompts.length > 0 && (
        <p className="muted" data-testid="merge-prompts">
          Merge ready:{' '}
          {plan.mergePrompts.map((m) => `[${m.skills[0]}] + [${m.skills[1]}]`).join(', ')}. Offer it
          as part of this evolution with an option&rsquo;s &ldquo;Offer merge&rdquo; button.
        </p>
      )}
      <button type="submit" disabled={busy || problem !== null}>
        Release evolution
      </button>
      {problem !== null && (
        <p className="err" data-testid="release-problem">
          {problem}
        </p>
      )}
      {result && (
        <p className={result.ok ? 'ok' : 'err'} role={result.ok ? 'status' : 'alert'}>
          {result.text}
        </p>
      )}
    </form>
  );
}

/**
 * The re-rating list (MR.1, MT.1, DESIGN §6): every kept skill with its
 * rarity after the evolution, and the approval the release needs.
 */
export function RerateList({
  plan,
  rarityName,
  picked,
  merged,
  onPick,
  approved,
  onApprove,
}: {
  plan: EvolutionPlan;
  rarityName: (id: string) => string;
  picked: (r: { skill: string; from: string; byDefault: string }) => string;
  merged: ReadonlySet<string>;
  onPick: (skill: string, from: string, rarity: string) => void;
  approved: boolean;
  onApprove: (on: boolean) => void;
}) {
  return (
    <>
      <h3>Skills after the evolution</h3>
      <ul className="rerate" aria-label="Re-rating">
        {plan.rerate.map((r) => (
          <li key={r.skill}>
            {merged.has(r.skill) && (
              <span className="muted">
                (merged by an option: ignored if that option is chosen){' '}
              </span>
            )}
            <label>
              [{r.skill}] {rarityName(r.from)}
              {r.race && <span className="muted"> (race skill: never drops)</span>} →{' '}
              <select value={picked(r)} onChange={(e) => onPick(r.skill, r.from, e.target.value)}>
                {r.choices.map((x) => (
                  <option key={x} value={x}>
                    {rarityName(x)}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <label className="check">
        <input type="checkbox" checked={approved} onChange={(e) => onApprove(e.target.checked)} />
        Approve this re-rating (each skill keeps its rarity unless you change it)
      </label>
    </>
  );
}

/**
 * An option's transforms (DESIGN §6): existing skill → new name and rarity,
 * up to `skills.evolutionTransforms.max`; a merge prompt adds a row that
 * merges the pair (the second skill is consumed).
 */
export function TransformRows({
  plan,
  skills,
  rarityName,
  transforms,
  onChange,
}: {
  plan: EvolutionPlan;
  skills: readonly string[];
  rarityName: (id: string) => string;
  transforms: readonly TransformDraft[];
  onChange: (next: TransformDraft[]) => void;
}) {
  const full = transforms.length >= plan.transforms.max;
  const used = new Set(transforms.flatMap((t) => (t.merge ? [t.skill, t.merge] : [t.skill])));
  const free = skills.filter((k) => !used.has(k));
  const set = (i: number, patch: Partial<TransformDraft>) =>
    onChange(transforms.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const lowest = plan.rarities[0] ?? '';
  // A transform never lowers a skill's rarity (the engine refuses it).
  const atLeast = (skill: string) => {
    const from = plan.rerate.find((r) => r.skill === skill)?.from;
    const i = from === undefined ? 0 : plan.rarities.indexOf(from);
    return plan.rarities.slice(Math.max(i, 0));
  };
  const merging = transforms.filter((t) => t.merge !== undefined).length;
  return (
    <div className="transforms">
      <p className="muted">
        Skill transforms (optional, up to {plan.transforms.max})
        {transforms.length === 0 ? ': none' : ''}
      </p>
      {transforms.map((t, i) => (
        <div key={i} className="row transform-row" role="group" aria-label={`Transform ${i + 1}`}>
          {t.merge ? (
            <span>
              Merge [{t.skill}] + [{t.merge}] →
            </span>
          ) : (
            <label>
              Skill{' '}
              <select
                value={t.skill}
                onChange={(e) => {
                  const ok = atLeast(e.target.value);
                  set(i, {
                    skill: e.target.value,
                    rarity: ok.includes(t.rarity) ? t.rarity : (ok[0] ?? t.rarity),
                  });
                }}
              >
                {[t.skill, ...free].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            New name{' '}
            <input
              value={t.name}
              maxLength={80}
              onChange={(e) => set(i, { name: e.target.value })}
            />
          </label>
          {t.merge ? (
            <span data-testid="merge-rarity">({rarityName(t.rarity)}, one above the higher)</span>
          ) : (
            <label>
              Rarity{' '}
              <select value={t.rarity} onChange={(e) => set(i, { rarity: e.target.value })}>
                {atLeast(t.skill).map((r) => (
                  <option key={r} value={r}>
                    {rarityName(r)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="secondary"
            aria-label={`Remove transform ${i + 1}`}
            onClick={() => onChange(transforms.filter((_, j) => j !== i))}
          >
            Remove
          </button>
          {transformCostHint(plan, t) && (
            <p className="muted transform-cost-hint" data-testid="transform-cost-hint">
              {transformCostHint(plan, t)}
            </p>
          )}
        </div>
      ))}
      <div className="row">
        <button
          type="button"
          disabled={full || free.length === 0}
          onClick={() =>
            onChange([
              ...transforms,
              {
                skill: free[0] ?? '',
                name: free[0] ?? '',
                rarity: plan.rerate.find((r) => r.skill === free[0])?.from ?? lowest,
              },
            ])
          }
        >
          Add transform
        </button>
        {plan.mergePrompts.map((m) => (
          <button
            key={m.skills.join('+')}
            type="button"
            disabled={
              full || merging >= plan.mergesLeft || used.has(m.skills[0]) || used.has(m.skills[1])
            }
            onClick={() =>
              onChange([
                ...transforms,
                { skill: m.skills[0], merge: m.skills[1], name: '', rarity: m.rarity },
              ])
            }
          >
            Offer merge [{m.skills[0]}] + [{m.skills[1]}]
          </button>
        ))}
      </div>
    </div>
  );
}
