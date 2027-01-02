// Who may use the app: the addresses in ALLOWED_EMAILS, and who registered for the beta while it had places.
import { asc, count, eq, inArray } from "drizzle-orm";
import { useDb } from "../db/index";
import { beta, betaPeople } from "../db/schema";
import { isAllowed } from "./access";

const clean = (email: string) => email.trim().toLowerCase();

/** Asked on every request, so that taking someone's access away works at once. */
// @lat: [[accounts#Accounts#Who may sign in]]
export async function hasAccess(email: string) {
  if (isAllowed(email)) return true;
  const [person] = await (await useDb()).select({ isBlocked: betaPeople.isBlocked }).from(betaPeople).where(eq(betaPeople.email, clean(email)));
  return !!person && !person.isBlocked;
}

export async function betaPlaces() {
  const db = await useDb();
  const [settings] = await db.select({ places: beta.places }).from(beta);
  const [taken] = await db.select({ used: count() }).from(betaPeople).where(eq(betaPeople.isBlocked, false));
  return { places: settings?.places ?? 0, used: taken!.used };
}
export async function isBetaOpen() {
  const { places, used } = await betaPlaces();
  return used < places;
}

const refused = (message: string) => createError({ statusCode: 403, statusMessage: message });

/** Refuses an address that can neither sign in nor register, before anything is sent to it. */
export async function checkMayEnter(email: string) {
  if (await hasAccess(email)) return;
  const [person] = await (await useDb()).select().from(betaPeople).where(eq(betaPeople.email, clean(email)));
  if (person) throw refused("This address can't use the app any more");
  const { places, used } = await betaPlaces();
  if (!places) throw refused("This address isn't on the list of people who can use this app");
  if (used >= places) throw refused("The beta is full at the moment");
}

/** Registers an address, for which the person has just proved that it is theirs. Does nothing for who has access already. */
// @lat: [[accounts#Accounts#Beta]]
export async function register(email: string) {
  if (await hasAccess(email)) return;
  await (await useDb()).transaction(async (tx) => {
    // One at a time, so that two people can't take the last place.
    const [settings] = await tx.select({ places: beta.places }).from(beta).for("update");
    const [person] = await tx.select().from(betaPeople).where(eq(betaPeople.email, clean(email)));
    if (person?.isBlocked) throw refused("This address can't use the app any more");
    if (person) return;
    const [taken] = await tx.select({ used: count() }).from(betaPeople).where(eq(betaPeople.isBlocked, false));
    if (taken!.used >= (settings?.places ?? 0)) throw refused("The beta is full at the moment");
    await tx.insert(betaPeople).values({ email: clean(email) });
  });
}

/** Which of these could sign in now, or could register if they try. */
export async function whoCanSignIn(emails: string[]) {
  const others = emails.filter((email) => !isAllowed(email)).map(clean);
  const known = others.length ? await (await useDb()).select().from(betaPeople).where(inArray(betaPeople.email, others)) : [];
  const isOpen = others.length > 0 && (await isBetaOpen());
  return (email: string) => {
    if (isAllowed(email)) return true;
    const person = known.find((row) => row.email === clean(email));
    return person ? !person.isBlocked : isOpen;
  };
}

// ---- For admins. Callers check that one asks. -----------------------------------------------------------------

export const betaList = async () => ({ ...(await betaPlaces()), people: await (await useDb()).select().from(betaPeople).orderBy(asc(betaPeople.createdAt)) });

/** Fewer places than people takes nobody's access away: it only closes the beta. */
export async function setBetaPlaces(places: number) {
  await (await useDb()).insert(beta).values({ id: 1, places }).onConflictDoUpdate({ target: beta.id, set: { places } });
}

export async function setBlocked(email: string, isBlocked: boolean) {
  const [changed] = await (await useDb()).update(betaPeople).set({ isBlocked }).where(eq(betaPeople.email, clean(email))).returning();
  if (!changed) throw notFound("Person");
}
