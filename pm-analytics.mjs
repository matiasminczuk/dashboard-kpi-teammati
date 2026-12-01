import {normalizeLabel,operationalFlow} from './gestion-desarrollo.mjs';

export const pmFlowLabels = {mixto:'Flujo Mixto',soporte:'Soporte',kv:'Known Values'};

export function pmOperationalFlow(value) {
  const name=normalizeLabel(value).replace(/^analista /,'');
  if (/^(kv|know(n|ns|s)? values?)( \(kv\))?$/.test(name)) return 'kv';
  return operationalFlow(value);
}

export function initiativeFlow(value) {
  const name = normalizeLabel(value).replace(/[.]+$/,'');
  if (pmOperationalFlow(name)==='kv') return 'kv';
  if (/^sugerencias? de (correccion|creacion)$/.test(name)) return 'soporte';
  if (['soporte','support','denuncias bpp','unificacion de familias','separacion de familias',
    'merge de productos','denuncia bpp uso indebido de marca','analisis y correccion de knowns values'].includes(name)) return 'soporte';
  return 'mixto';
}

export function pmTaskDistribution(rows) {
  const groups = {mixto:0,soporte:0,kv:0};
  for (const row of rows) {
    for (const [initiative,raw] of Object.entries(row.flujos || {})) {
      const count = Number(raw);
      if (Number.isFinite(count) && count > 0) groups[initiativeFlow(initiative)] += count;
    }
  }
  return groups;
}

export function pmPeopleDistribution(rows) {
  const people = new Map();
  for (const row of rows) {
    if (!row.id || row.tipo !== 'tareas') continue;
    const previous = people.get(row.id);
    // El registro más reciente define un único flujo para cada colaborador.
    if (!previous || row.fecha > previous.fecha) people.set(row.id,row);
  }
  const groups = {mixto:0,soporte:0,kv:0};
  for (const row of people.values()) groups[pmOperationalFlow(row.flujoOperativo || row.rolOrigen)]++;
  return groups;
}

export function finalizadasProductivity(rows) {
  const result = [];
  for (const row of rows) {
    if (row.postpuestasPorFlujo == null || !row.total) continue;
    const groups = new Map();
    for (const [initiative, count] of Object.entries(row.flujos || {})) {
      const quantity = Number(count) - (Number(row.postpuestasPorFlujo[initiative]) || 0);
      if (quantity <= 0 || !Number.isFinite(quantity)) continue;
      const group = initiativeFlow(initiative);
      groups.set(group, (groups.get(group) || 0) + quantity);
    }
    for (const [flujoOperativo, cantidad] of groups) {
      result.push({id:row.id, fecha:row.fecha, equipo:row.equipo, colaborador:row.colaborador,
        tipo:'tareas', flujoOperativo, cantidad});
    }
  }
  return result;
}

export function finalizadasOverview(rows, weekOf, isComputable) {
  const total = rows.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
  const covered = rows.filter(row => row.postpuestasPorFlujo != null && row.total > 0);
  const coveredTotal = covered.reduce((sum, row) => sum + Number(row.total), 0);
  const posts = covered.map(row => ({...row, cantidad:Object.values(row.postpuestasPorFlujo)
    .reduce((sum, count) => sum + (Number(count) || 0), 0)}));
  const postponed = posts.reduce((sum, row) => sum + row.cantidad, 0);
  const mixed = finalizadasProductivity(covered).filter(row => row.flujoOperativo === 'mixto' && isComputable(row));
  const weeks = new Map();
  for (const row of mixed) {
    const key = weekOf(row.fecha).key;
    const week = weeks.get(key) || {tasks:0, days:0};
    week.tasks += row.cantidad;
    week.days++;
    weeks.set(key, week);
  }
  const weekly = [...weeks].sort(([a], [b]) => a.localeCompare(b)).slice(-2)
    .map(([key, week]) => [key, week.tasks / week.days]);
  return {total, coveredTotal, missing:total-coveredTotal, done:coveredTotal-postponed, postponed, posts, mixed, weekly};
}
