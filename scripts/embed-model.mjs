// Turns openfga/model.fga, which people edit, into the JSON that OpenFGA's API takes. Run it with `pnpm fga:model`.
import { readFileSync, writeFileSync } from "node:fs";
import syntax from "@openfga/syntax-transformer";

const file = (name) => new URL(`../openfga/${name}`, import.meta.url);
const model = syntax.transformer.transformDSLToJSONObject(readFileSync(file("model.fga"), "utf8"));
writeFileSync(file("model.json"), `${JSON.stringify(model, null, 1)}\n`);
