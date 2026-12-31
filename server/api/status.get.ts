import { computeTarget, missingSettings } from "../compute/target";

export default defineEventHandler(() => ({ database: databaseKind(), compute: computeTarget(), missing: missingSettings() }));
