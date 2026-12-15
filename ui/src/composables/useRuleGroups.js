/**
 * Chrome-style groups for the rule lists (Map Local, Map Remote, Breakpoints).
 *
 * A group is `{ id, name, color, collapsed, parent_id? }` and lives in its own
 * list; a rule joins one by carrying `group_id`. Groups nest: `parent_id` puts
 * a group inside another, so a feature can hold one subgroup per scenario. A
 * rule's `group_id` is the innermost group it sits in, and it counts as a
 * member of every group above that one too.
 *
 * The flat rule list stays the single source of truth for match order — the
 * backend never sees a group, only rules in order — so grouping is a view over
 * that list with one invariant: every group's rules, its subgroups' included,
 * sit next to each other, like grouped tabs do. Every operation here
 * re-establishes that invariant (`normalizeRules`) so what the sidebar shows is
 * exactly the order the proxy matches in. A group also only exists while it
 * has rules, directly or in a subgroup: the store drops any that end up empty
 * (`withoutEmptyGroups`).
 *
 * The palette and the group-op semantics are mirrored in
 * server/bridge/agent_api.py so an MCP agent can work with the same groups.
 */

export const GROUP_COLORS = [
  { id: 'grey',   hex: '#8b949e' },
  { id: 'blue',   hex: '#3b82f6' },
  { id: 'red',    hex: '#ef4444' },
  { id: 'yellow', hex: '#eab308' },
  { id: 'green',  hex: '#10b981' },
  { id: 'pink',   hex: '#ec4899' },
  { id: 'purple', hex: '#a855f7' },
  { id: 'cyan',   hex: '#06b6d4' },
  { id: 'orange', hex: '#f97316' },
]

export const groupHex = (color) =>
  (GROUP_COLORS.find(c => c.id === color) || GROUP_COLORS[0]).hex

const sid = (v) => (v == null ? null : String(v))

const groupIndex = (groups) => new Map(groups.map(g => [sid(g.id), g]))

/** The group a rule belongs to, or null if it has none or it no longer exists. */
const groupOf = (rule, byId) =>
  rule.group_id != null ? (byId.get(sid(rule.group_id)) || null) : null

/**
 * The group `g` sits in, or null at the top level. A parent that no longer
 * exists counts as none, and so does one that would put the group inside
 * itself — a loop only a hand-edited file could store, but one that must not
 * hide a rule or hang the sidebar.
 */
const parentOf = (g, byId) => {
  const p = g.parent_id != null ? byId.get(sid(g.parent_id)) : null
  if (!p) return null
  const seen = new Set()
  for (let a = p; a && !seen.has(sid(a.id)); a = a.parent_id != null ? byId.get(sid(a.parent_id)) : null) {
    if (sid(a.id) === sid(g.id)) return null
    seen.add(sid(a.id))
  }
  return p
}

/** The groups from the top level down to `g`, `g` last. */
const pathTo = (g, byId) => {
  const path = []
  for (let a = g; a; a = parentOf(a, byId)) path.unshift(a)
  return path
}

/** Whether group `g` is `ancestorId` or sits somewhere inside it. */
const within = (g, ancestorId, byId) =>
  !!g && pathTo(g, byId).some(a => sid(a.id) === sid(ancestorId))

/**
 * The sidebar's display order: a tree of blocks, each either
 *   { type: 'rule', rule, visible }                          — a rule
 *   { type: 'group', group, children, rules, visible }       — a group
 *
 * A group's `children` are its rules and subgroups in order; `rules` and
 * `visible` hold every rule under it, subgroups included. Groups appear where
 * their first rule does. A group with no rules isn't shown: it only exists for
 * a moment, until `withoutEmptyGroups` removes it. With `searching`, hidden
 * rules and groups with no match are dropped and collapsed groups are shown
 * open — a search that hides its own hits is no search at all.
 */
export function buildBlocks(rules, groups, { filter = () => true, searching = false } = {}) {
  const byId = groupIndex(groups)
  const top = []
  const open = new Map()

  for (const r of rules) {
    const shown = filter(r)
    const g = groupOf(r, byId)
    let into = top
    for (const a of g ? pathTo(g, byId) : []) {
      let b = open.get(sid(a.id))
      if (!b) {
        b = { type: 'group', group: a, children: [], rules: [], visible: [] }
        open.set(sid(a.id), b)
        into.push(b)
      }
      b.rules.push(r)
      if (shown) b.visible.push(r)
      into = b.children
    }
    into.push({ type: 'rule', rule: r, visible: shown })
  }

  return searching ? pruneHidden(top) : top
}

const pruneHidden = (blocks) => blocks
  .filter(b => (b.type === 'rule' ? b.visible : b.visible.length > 0))
  .map(b => (b.type === 'rule' ? b : { ...b, children: pruneHidden(b.children) }))

const flattenBlocks = (blocks, out = []) => {
  for (const b of blocks) {
    if (b.type === 'rule') out.push(b.rule)
    else flattenBlocks(b.children, out)
  }
  return out
}

/**
 * Every group in sidebar order with how deep it sits (0 = top level), for
 * pickers and menus that list groups as an indented tree.
 */
export function groupOutline(rules, groups) {
  const out = []
  const walk = (blocks, depth) => {
    for (const b of blocks) {
      if (b.type !== 'group') continue
      out.push({ group: b.group, depth })
      walk(b.children, depth + 1)
    }
  }
  walk(buildBlocks(rules, groups), 0)
  return out
}

/**
 * The flat list reordered so it matches `buildBlocks` — every group's rules
 * contiguous — with references to deleted groups dropped. Mutates `group_id`
 * on the rules it cleans; returns a new array.
 */
export function normalizeRules(rules, groups) {
  const byId = groupIndex(groups)
  const out = flattenBlocks(buildBlocks(rules, groups))
  for (const r of out) {
    if (r.group_id != null && !byId.has(sid(r.group_id))) delete r.group_id
  }
  return out
}

/**
 * A group lives as long as its rules: delete, move out or ungroup the last
 * one and the group goes with it, rather than lingering as an empty header.
 * A group whose only rules are in its subgroups still has rules. Returns
 * `groups` itself when nothing needs removing, so a watcher can tell.
 */
export function withoutEmptyGroups(rules, groups) {
  const byId = groupIndex(groups)
  const used = new Set()
  for (const r of rules) {
    const g = groupOf(r, byId)
    if (g) for (const a of pathTo(g, byId)) used.add(sid(a.id))
  }
  const kept = groups.filter(g => used.has(sid(g.id)))
  return kept.length === groups.length ? groups : kept
}

/**
 * Where a drag ended. `drag` is { type: 'rule' | 'group', id }; `target` one of
 *   { kind: 'before' | 'after', ruleId }        — relative to a visible row
 *   { kind: 'into', groupId }                   — appended to a group
 *   { kind: 'before-group' | 'after-group', groupId }
 *   { kind: 'end' }                             — bottom of the list, ungrouped
 *
 * Whatever is dragged — a rule, or a group with everything in it — lands in
 * the group it's dropped in: next to a row, that row's group; into a header,
 * that group; beside a header, the group that header sits in. A group can't
 * be dropped inside itself. Mutates `group_id` on a dragged rule and
 * `parent_id` on a dragged group. Returns the new flat list, or null when the
 * drop changes nothing.
 */
export function applyDrop(rules, groups, drag, target) {
  if (!drag || !target) return null
  const byId = groupIndex(groups)
  const list = normalizeRules(rules, groups)

  const dragged = drag.type === 'group' ? byId.get(sid(drag.id)) : null
  if (drag.type === 'group' && !dragged) return null
  const moving = drag.type === 'rule'
    ? list.filter(r => sid(r.id) === sid(drag.id))
    : list.filter(r => within(groupOf(r, byId), dragged.id, byId))
  if (!moving.length) return null
  const movingSet = new Set(moving)
  const rest = list.filter(r => !movingSet.has(r))
  // Where the moving rules sat, as an index into `rest` — the fallback when a
  // target group has no rules left once they're lifted out.
  const home = list.indexOf(moving[0])

  const span = (gid) =>
    rest.map((r, i) => (within(groupOf(r, byId), gid, byId) ? i : -1)).filter(i => i >= 0)

  let index
  let group = null
  switch (target.kind) {
    case 'end':
      index = rest.length
      break
    case 'into': {
      group = byId.get(sid(target.groupId)) || null
      if (!group) return null
      const m = span(group.id)
      index = m.length ? m[m.length - 1] + 1 : home
      break
    }
    case 'before-group':
    case 'after-group': {
      const g = byId.get(sid(target.groupId))
      if (!g || (dragged && within(g, dragged.id, byId))) return null
      group = parentOf(g, byId)
      const m = span(g.id)
      if (!m.length) index = home
      else index = target.kind === 'before-group' ? m[0] : m[m.length - 1] + 1
      break
    }
    case 'before':
    case 'after': {
      const i = rest.findIndex(r => sid(r.id) === sid(target.ruleId))
      if (i < 0) return null
      group = groupOf(rest[i], byId)
      index = target.kind === 'before' ? i : i + 1
      break
    }
    default:
      return null
  }

  if (dragged) {
    if (group && within(group, dragged.id, byId)) return null
    if (group) dragged.parent_id = group.id
    else delete dragged.parent_id
  } else if (group) {
    moving[0].group_id = group.id
  } else {
    delete moving[0].group_id
  }

  rest.splice(index, 0, ...moving)
  return normalizeRules(rest, groups)
}

/**
 * Bind the helpers above to a rules ref and a groups ref. Every method writes
 * straight to the refs, so the store's watchers persist and sync the result
 * the same way a hand edit in the editor would.
 */
export function useRuleGroups(rulesRef, groupsRef) {
  const rules = () => rulesRef.value
  const groups = () => groupsRef.value
  const byId = () => groupIndex(groups())

  const findGroup = (id) => groups().find(g => sid(g.id) === sid(id)) || null

  /** Every rule in the group, its subgroups' included. */
  const membersOf = (id) => {
    const index = byId()
    return rules().filter(r => within(groupOf(r, index), id, index))
  }

  /** The group this one sits in, or null at the top level. */
  const parentGroup = (id) => {
    const g = findGroup(id)
    return g ? parentOf(g, byId()) : null
  }

  /** The groups from the top level down to this one, itself last. */
  const pathOf = (id) => {
    const g = findGroup(id)
    return g ? pathTo(g, byId()) : []
  }

  /** Whether group `id` is `ancestorId` or sits inside it. */
  const isWithin = (id, ancestorId) => {
    const g = findGroup(id)
    return g ? within(g, ancestorId, byId()) : false
  }

  const outline = () => groupOutline(rules(), groups())

  const nextColor = () => {
    const used = new Set(groups().map(g => g.color))
    const free = GROUP_COLORS.find(c => !used.has(c.id))
    return (free || GROUP_COLORS[groups().length % GROUP_COLORS.length]).id
  }

  /**
   * Create a group, optionally with some rules already in it and inside
   * another group (`parentId`). Returns the reactive group.
   */
  const createGroup = ({ name = '', color = null, ruleIds = [], parentId = null } = {}) => {
    // Date.now()-style ids, bumped past any taken one so a group and the
    // subgroup made right after it can't share one.
    const taken = new Set(groups().map(g => sid(g.id)))
    let id = Date.now()
    while (taken.has(sid(id))) id++
    const group = { id, name, color: color || nextColor(), collapsed: false }
    if (parentId != null && findGroup(parentId)) group.parent_id = findGroup(parentId).id
    groupsRef.value = [...groups(), group]
    if (ruleIds.length) {
      const wanted = new Set(ruleIds.map(sid))
      for (const r of rules()) if (wanted.has(sid(r.id))) r.group_id = group.id
      rulesRef.value = normalizeRules(rules(), groups())
    }
    return findGroup(group.id)
  }

  /** Put one rule in a group (or none, with null), keeping the list contiguous. */
  const assign = (ruleId, groupId) => {
    const rule = rules().find(r => sid(r.id) === sid(ruleId))
    if (!rule) return
    const group = groupId != null ? findGroup(groupId) : null
    if (group) rule.group_id = group.id
    else delete rule.group_id
    rulesRef.value = normalizeRules(rules(), groups())
  }

  /**
   * Move a group, with everything in it, inside another one — or to the top
   * level with null. Refused (false) when that would put it inside itself.
   */
  const setParent = (groupId, parentId) => {
    const g = findGroup(groupId)
    if (!g) return false
    const parent = parentId != null ? findGroup(parentId) : null
    if (parent && isWithin(parent.id, g.id)) return false
    if (parent) g.parent_id = parent.id
    else delete g.parent_id
    rulesRef.value = normalizeRules(rules(), groups())
    return true
  }

  const drop = (drag, target) => {
    const next = applyDrop(rules(), groups(), drag, target)
    if (next) rulesRef.value = next
    return !!next
  }

  /**
   * Dissolve a group: its rules and subgroups stay where they are, moved up
   * into the group it sat in (or out of any group, at the top level).
   */
  const ungroup = (groupId) => {
    const parent = parentGroup(groupId)
    for (const r of rules()) {
      if (sid(r.group_id) !== sid(groupId)) continue
      if (parent) r.group_id = parent.id
      else delete r.group_id
    }
    for (const g of groups()) {
      if (sid(g.parent_id) !== sid(groupId)) continue
      if (parent) g.parent_id = parent.id
      else delete g.parent_id
    }
    groupsRef.value = groups().filter(g => sid(g.id) !== sid(groupId))
  }

  /** Delete a group, its subgroups and every rule in them. Returns the ids of the rules removed. */
  const deleteGroup = (groupId) => {
    const index = byId()
    const gone = membersOf(groupId).map(r => r.id)
    const goneSet = new Set(gone.map(sid))
    rulesRef.value = rules().filter(r => !goneSet.has(sid(r.id)))
    groupsRef.value = groups().filter(g => !within(g, groupId, index))
    return gone
  }

  /** 'all' | 'some' | 'none' of the group's rules (subgroups included) are switched on. */
  const activeState = (groupId) => {
    const m = membersOf(groupId)
    const on = m.filter(r => r.active !== false).length
    return on === 0 ? 'none' : on === m.length ? 'all' : 'some'
  }

  /** One click switches the whole group on, unless it's already all on. */
  const toggleActive = (groupId) => {
    const on = activeState(groupId) !== 'all'
    for (const r of membersOf(groupId)) r.active = on
  }

  const toggleCollapsed = (groupId) => {
    const g = findGroup(groupId)
    if (g) g.collapsed = !g.collapsed
  }

  return {
    rules: rulesRef, groups: groupsRef,
    findGroup, membersOf, parentGroup, pathOf, isWithin, outline,
    createGroup, assign, setParent, drop, ungroup, deleteGroup,
    activeState, toggleActive, toggleCollapsed,
  }
}
