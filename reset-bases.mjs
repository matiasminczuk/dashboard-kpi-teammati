export async function resetImportedData({root, children, remove, progress, scanProgress = () => {}}) {
  const groups = [
    ['kpis', ['registros', 'semanas'], false],
    ['bases_calidad', ['hojas'], true],
    ['auditorias', ['historial'], true],
    ['usuarios', ['lecturas_avisos', 'notificaciones'], false],
    ['calidad_publicada', [], true],
    ['kpi_publicados', [], true],
    ['importaciones_auditorias', [], true],
    ['importaciones', [], true]
  ];
  async function scan(stage) {
    const descendants = [], parents = [], pending = [];
    scanProgress(stage, 0, groups.length);
    const roots = await Promise.all(groups.map(([name]) => root(name)));
    for (const [index, [, subcollections, deleteParent]] of groups.entries()) {
      for (const document of roots[index]) {
        for (const subcollection of subcollections) pending.push([document, subcollection]);
      }
      if (deleteParent) parents.push(...roots[index]);
    }

    let next = 0, completed = groups.length, failure;
    const total = completed + pending.length;
    scanProgress(stage, completed, total);
    await Promise.all(Array.from({length: Math.min(16, pending.length)}, async () => {
      while (!failure && next < pending.length) {
        const [document, subcollection] = pending[next++];
        try {
          for (const child of await children(document, subcollection)) descendants.push(child);
          scanProgress(stage, ++completed, total);
        } catch (error) {
          failure ??= error;
        }
      }
    }));
    if (failure) throw failure;
    return [descendants, parents];
  }

  // Verify access to every affected collection before making the first deletion.
  const phases = await scan("review");
  const total = phases.reduce((count, phase) => count + phase.length, 0);
  let deleted = 0;
  for (const phase of phases) {
    for (let offset = 0; offset < phase.length; offset += 200) {
      const batch = phase.slice(offset, offset + 200);
      await remove(batch);
      deleted += batch.length;
      progress(deleted, total);
    }
  }
  const remaining = await scan("verify");
  if (remaining.some(phase => phase.length)) {
    throw Error('Quedaron datos pendientes. Cerrá las otras sesiones de carga y volvé a ejecutar el reinicio.');
  }
  return deleted;
}
