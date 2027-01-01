import { computeTarget, missingSettings } from "../compute/target";
import { fgaUrl } from "../fga/client";

export default defineEventHandler(() => ({ database: databaseKind(), compute: computeTarget(), missing: [...(process.env.NEON_AUTH_BASE_URL && !fgaUrl() ? ["OPENFGA_URL"] : []), ...missingSettings()] }));
