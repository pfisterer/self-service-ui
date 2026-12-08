// "Meine Ressourcen" (new layout): what the budgets a person may request from offer them, added up per resource. Plain functions, tested without rendering.

import { autoApproveHeadroom, beyondAutoApproveRefused, freeAmount, hasAutoApprove, isAvailability, isPoolAutoApprove, isRate, kindOfResource, visibleResources } from './util-project.jsx';

// offerOf is what one budget offers the viewer, per quantity of its scope (availabilities aside):
//   now  what a request gets at once (auto-approve: the viewer's remaining share, for a pool the budget's free room); 0 without auto-approve
//   ask  the most a request can be granted at all: the budget's free room (for a rate its value per project), or for a budget that refuses what its auto-approve does not cover only `now`
// A budget passing on its parent's limit (inherits_limit) has no cap of its own: ask is Infinity there. Values may be Infinity (uncapped).
// For a consumption resource (isConsumption) the budget's free room is its limit (freeAmount): grants are not summed against it, so now is the viewer's limit per person alone, and ask the budget's limit.
export function offerOf(budget, resources, myProjects) {
    const scope = visibleResources(resources, budget).filter(r => !isAvailability(r));
    const instant = hasAutoApprove(budget);
    const head = instant ? autoApproveHeadroom(budget, scope, myProjects) : {};
    const refused = beyondAutoApproveRefused(budget);
    const out = {};
    for (const r of scope) {
        const now = instant ? (head[r.id] ?? 0) : 0;
        const free = budget.inherits_limit ? Infinity : Math.max(0, freeAmount(budget, r));
        out[r.id] = { now, ask: Math.max(now, refused ? now : free) };
    }
    return out;
}

// offerTotals adds offerOf up over the budgets, per resource id: { now, ask }. Only resources at least one budget offers appear. A rate (isRate) is a cap per project, not an amount that adds up: its total is the largest any one budget offers.
export function offerTotals(budgets, resources, myProjects) {
    const rates = new Set((resources || []).filter(isRate).map(r => r.id));
    const totals = {};
    for (const b of budgets || []) {
        for (const [id, v] of Object.entries(offerOf(b, resources, myProjects))) {
            const tot = totals[id] ?? { now: 0, ask: 0 };
            totals[id] = rates.has(id)
                ? { now: Math.max(tot.now, v.now), ask: Math.max(tot.ask, v.ask) }
                : { now: tot.now + v.now, ask: tot.ask + v.ask };
        }
    }
    return totals;
}

// offeredAvailabilities lists the availabilities of a kind the budgets offer (networks, GPU flavours, models), each with whether one of them grants it at once (its auto-approve includes it per person, or it is a pool).
export function offeredAvailabilities(budgets, resources, kind) {
    const out = new Map();
    for (const b of budgets || []) {
        const instant = hasAutoApprove(b);
        const pool = instant && isPoolAutoApprove(b);
        for (const r of visibleResources(resources, b)) {
            if (!isAvailability(r) || kindOfResource(r) !== kind) continue;
            const now = instant && (pool || b.auto_approve.per_requester_limit?.[r.id] === 1);
            out.set(r.id, { resource: r, now: (out.get(r.id)?.now ?? false) || now });
        }
    }
    return [...out.values()];
}

// termOf is the longest project term (days) among the budgets, for those granting at once (now) and for all (ask); null where a budget sets none (no limit of its own).
export function termOf(budgets) {
    const longest = (list) => (list.length === 0 ? 0 : list.some(b => !b.max_project_term_days) ? null : Math.max(...list.map(b => b.max_project_term_days)));
    const all = budgets || [];
    return { now: longest(all.filter(hasAutoApprove)), ask: longest(all) };
}

// quickStartWant is what the quick start ("Schnellstart") asks for in one area: everything the budgets grant the viewer at once, per quantity of scope. A budget with a share per person gives what is left of the viewer's share (autoApproveHeadroom); a pool (no share per person) only the catalogue's defaults within its room, never the whole pool, which would take what a team shares. Counts add up over the budgets, a rate (isRate) takes the largest. Budgets without auto-approve give nothing. The split (POST /v1/nodes/split) then places it, most specific budget first.
export function quickStartWant(budgets, scope, myProjects) {
    const want = {};
    for (const b of budgets || []) {
        if (!hasAutoApprove(b)) continue;
        const head = autoApproveHeadroom(b, scope, myProjects) || {};
        for (const r of scope || []) {
            if (isAvailability(r)) continue;
            let v = head[r.id] ?? 0;
            if (isPoolAutoApprove(b)) v = Math.min(r.default ?? 0, v);
            if (!Number.isFinite(v) || v <= 0) continue;
            want[r.id] = isRate(r) ? Math.max(want[r.id] ?? 0, v) : (want[r.id] ?? 0) + v;
        }
    }
    return want;
}

// quickStartAllocations turns a split plan into the allocations the quick start creates: only what each budget grants at once (auto_approved), so nothing of it waits for a manager. Empty when no budget grants anything.
export function quickStartAllocations(plan) {
    return (plan?.parts || [])
        .map(p => ({ budget_id: p.budget_id, limit: Object.fromEntries(Object.entries(p.auto_approved || {}).filter(([, v]) => v !== 0)), termination_date: p.termination_date || undefined }))
        .filter(a => Object.keys(a.limit).length > 0);
}
