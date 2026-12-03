// Headless Task Manager entry (bundled as task.hermes.bundle). Must register ::doTask here —
// registering in index.js does not work (Amazon Vega periodic-task sample).
import { HeadlessEntryPointRegistry } from "@amazon-devices/headless-task-manager";
import { doRefreshTask } from "./src/work/RefreshTask";
import { TASK_COMPONENT_ID } from "./src/work/taskConfig";

HeadlessEntryPointRegistry.registerHeadlessEntryPoint2(`${TASK_COMPONENT_ID}::doTask`, () => doRefreshTask);
