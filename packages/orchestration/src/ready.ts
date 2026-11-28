export type PlannedTask = { id: string; status: string; dependsOn: string[] };

/** Tasks that can start now: not yet started, and every dependency completed. */
export function readyTasks<T extends PlannedTask>(tasks: T[]): T[] {
  const status = new Map(tasks.map((task) => [task.id, task.status]));
  return tasks.filter((task) =>
    (task.status === 'queued' || task.status === 'waiting_dependencies') &&
    task.dependsOn.every((dependency) => status.get(dependency) === 'completed'));
}
