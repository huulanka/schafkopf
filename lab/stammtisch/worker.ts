import { type Task, runTask } from './grading';

/** Child process of `runTasks`: works on one task per message until the parent disconnects. */
process.on('message', (task: Task) => process.send!(runTask(task)));
