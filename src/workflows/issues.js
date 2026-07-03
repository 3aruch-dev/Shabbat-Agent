/**
 * Issue tracker CLI — manage your personal tracker from the terminal.
 *
 *   node src/index.js issues                          # list open issues
 *   node src/index.js issues --add "Fix webhook TLS" --priority P1 --labels "infra,webhook"
 *   node src/index.js issues --done "webhook"        # complete by title match
 */

export async function run(ctx, { add, done, priority, labels, notes } = {}) {
  const { issues } = ctx;

  if (add) {
    const result = await issues.create(add, {
      priority: priority || 'P2',
      labels: labels || [],
      notes: typeof notes === 'string' ? notes : '',
    });
    console.log(`[issues] created "${add}" (${priority || 'P2'})${result.dryRun ? ' [dry-run]' : ''}`);
    return { created: add };
  }

  if (done) {
    const match = await issues.complete(done);
    console.log(`[issues] done: "${match.title}"`);
    return { completed: match.title };
  }

  const open = await issues.listOpen();
  if (!open.length) {
    console.log('[issues] no open issues 🎉');
    return { open: [] };
  }
  console.log(`Open issues (${open.length}):`);
  for (const issue of open) {
    const labelStr = issue.labels.length ? `  [${issue.labels.join(', ')}]` : '';
    console.log(`  ${issue.priority}  ${issue.status.padEnd(12)} ${issue.title}${labelStr}`);
  }
  return { open };
}
