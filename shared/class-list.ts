/** Someone on a class list. `email` is in lower case, and `name` can be empty. */
export type Classmate = { email: string; name: string };
/** With the name of their stream as the file has it, or empty. */
export type ListedClassmate = Classmate & { stream: string };

export const MAX_CLASS = 1000;
export const MAX_NAME = 200;

const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const isEmail = (text: string) => text.length <= 254 && ADDRESS.test(text);

/** Rows and cells of a CSV. A cell in quotes can have the separator, line ends, and quotes written twice. */
function cellsOf(text: string, separator: string) {
  const rows: string[][] = [[""]];
  let isQuoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    const row = rows.at(-1)!;
    const append = (part: string) => { row[row.length - 1] = row.at(-1)! + part; };
    if (isQuoted) {
      if (char !== '"') append(char);
      else if (text[i + 1] === '"') append(text[++i]!);
      else isQuoted = false;
    } else if (char === '"' && !row.at(-1)!.trim()) {
      row[row.length - 1] = "";
      isQuoted = true;
    } else if (char === separator) row.push("");
    else if (char === "\n") rows.push([""]);
    else if (char !== "\r") append(char);
  }
  return rows.map((row) => row.map((cell) => cell.trim())).filter((row) => row.some(Boolean));
}

/** In the order in which they make a name. Headers as Canvas, Moodle and student systems write them. */
const NAMES = { whole: /^(full ?|student ?|display ?)?name$|^student$/, first: /^(first|given|preferred) ?names?$/, last: /^(last|family) ?names?$|^surname$/ };
const STREAM = /^(stream|tutorial|tutorial group|group|section)( name)?$/;
/** "Lovelace, Ada" as people say it. */
const inOrder = (name: string) => name.replace(/^([^,]+),\s*([^,]+)$/, "$2 $1");

/**
 * The people in what an instructor pastes or opens: a CSV with or without a header, cells copied from a spreadsheet, or
 * addresses as a mail program writes them. `skipped` are the lines without an address, to show what was left out.
 */
// @lat: [[cohorts#Cohorts#Class list]]
export function parseClassList(text: string): { people: ListedClassmate[]; skipped: string[] } {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.trimStart().split("\n", 1)[0]!;
  const separator = ["\t", ";", ","].find((char) => firstLine.includes(char)) ?? ",";
  const rows = cellsOf(clean, separator);
  const people = new Map<string, ListedClassmate>();
  const skipped: string[] = [];
  const add = (email: string, name: string, stream = "") => {
    const key = email.toLowerCase();
    if (!people.get(key)?.name) people.set(key, { email: key, name: name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME), stream: stream || (people.get(key)?.stream ?? "") });
  };

  const header = rows[0]?.some((cell) => cell.includes("@")) ? [] : (rows[0] ?? []).map((cell) => cell.toLowerCase().replace(/[_-]/g, " "));
  const column = (pattern: RegExp) => header.findIndex((cell) => pattern.test(cell));
  const [whole, first, last] = [column(NAMES.whole), column(NAMES.first), column(NAMES.last)];
  const streamAt = column(STREAM);
  const hasHeader = header.some((cell) => /e ?mail|login/.test(cell)) || whole + first + last > -3;

  for (const row of hasHeader ? rows.slice(1) : rows) {
    /** "Ada Lovelace <ada@example.com>", or only the address. */
    const found = row.flatMap((cell) => {
      const [, name = "", address = cell] = /^(.*?)<([^<>]+)>$/.exec(cell) ?? [];
      return isEmail(address.trim()) ? [{ cell, name: name.replaceAll('"', ""), email: address.trim() }] : [];
    });
    if (!found.length) skipped.push(row.filter(Boolean).join(", "));
    // A line of addresses, and not a person with two of them.
    else if (!hasHeader && found.length === row.filter(Boolean).length) for (const { email, name } of found) add(email, inOrder(name.trim()));
    else {
      const { email, name, cell } = found[0]!;
      const rest = hasHeader
        ? (whole >= 0 ? inOrder(row[whole] ?? "") : [row[first], row[last]].filter(Boolean).join(" "))
        : row.filter((other) => other !== cell && /\p{L}/u.test(other) && !isEmail(other)).slice(0, 2).join(" ");
      add(email, name.trim() || rest, row[streamAt]);
    }
  }
  return { people: [...people.values()], skipped };
}
