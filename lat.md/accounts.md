# Accounts

People sign in with Neon Auth, a Better Auth service that keeps users and sessions in the app's own Neon database. Each user has workspaces and a theme of their own, and can share others in an organisation.

Neon's branches copy accounts along with the data, so a preview with its own branch can't touch those of production.

## Signing in

A person enters their address and then the code that Neon emails them. There are no passwords, and the first code that is used also creates the account.

The browser only talks to this app. [[server/utils/neon-auth.ts#askNeonAuth]] passes requests on with Neon's toolkit for server frameworks and puts the session cookies on the app's own address, because browsers don't send those of another site. A signed cookie holds the session for five minutes, so most requests don't wait for Neon.

The app has a route for each of the three things it needs, instead of passing on everything that Neon Auth can do.

## One account per address

An address belongs to one account, whatever its case. A unique index in [[server/db/schema.ts#users]] makes sure of it, because class lists, invitations and the beta know people by address.

Someone can still get a second account in Neon Auth, for example after the first was deleted there. Whoever signs in has just proved that the address is theirs, so [[server/utils/access.ts#ensureUser]] takes it from the other account, which keeps the rest. People then shows that one as unknown until it signs in again.

## Who may sign in

Neon Auth lets anyone make an account, but runs cost money. So the app itself decides who gets in: `ALLOWED_EMAILS` lists people, and others can register for the [[accounts#Accounts#Beta]]. [[server/utils/beta.ts#hasAccess]] checks both.

The setting takes addresses, `@example.com` for a whole domain, or `*` for anyone. Without a list and a beta nobody gets in. No code is sent to other addresses, but the check that counts is in [[server/middleware/auth.ts]]: on every request, and only for verified addresses, because anyone can reach Neon's sign-up without this app. Taking someone's access away therefore works at once.

Visitors see only the library, the pages for joining a course, and the beta page. The routes behind those are named in the middleware, and read nothing but what is public.

## Beta

An admin says under People how many people can register without being in `ALLOWED_EMAILS`. It starts at 0, which is closed.

People register at `/beta`, or while they join a course ([[courses#Courses#Registering]]). [[server/utils/beta.ts#register]] gives them a place only after their emailed code was right, so nobody can use up places with addresses that aren't theirs. It works on one person at a time, so the last place goes to one.

Fewer places than people closes the beta and takes nobody's access away. An admin can do that for one person, who then can't register again and no longer takes a place. People in `ALLOWED_EMAILS` take none either, and can't be blocked here.

## A workspace for each user

The first request of a new user creates `My workspace` for them ([[server/utils/access.ts#ensureUser]]). They can add more, for example with other plugins.

The first address in `ALLOWED_EMAILS` is the admin. Workspaces from before there were accounts have no owner, and go to the admin with their definitions and runs.

## Roles

Everyone starts as a student and an instructor, because anyone can teach in the global organisation ([[organisations#Organisations#Kinds]]). An admin can take one of those away or make them an admin under People. [[shared/roles.ts#ROLES]] has the combinations that exist.

The first address in `ALLOWED_EMAILS` is always an admin, so there is always someone who can change roles. These roles are for the app itself; an organisation gives its own ([[organisations#Organisations#Members]]). Roles are read on every request, which makes a change work at once.

[[server/utils/access.ts#setRoles]] is the only way to change them. It works as the owner of the tables, because `app_user` has no grant for that column: a mistake in a query can't give someone a role.

## What belongs to whom

Workspaces and courses belong to a person or to an organisation ([[organisations]]). Definitions, runs, plugins and files go with their workspace, so there is one place to look.

Work on a step is the exception: it is in the course's workspace, but only for its student and who teaches the course, not for everyone who shares the workspace. See [[courses#Courses#Work]].

Every route works inside [[server/utils/access.ts#asUser]], and names a workspace with [[server/utils/access.ts#ownWorkspace]], or [[server/utils/access.ts#managedWorkspace]] to change it. They throw when there is no user, so a route that the middleware missed refuses to answer. What belongs to someone else is "not found", which doesn't reveal that it exists.

Snapshots are the exception: the base is the same for everyone, and its cost is shown apart. When a workspace is deleted, its owner is kept, because what it cost stays in their total.

## Row-level security

Postgres holds every query to what OpenFGA allows, so one that forgets its filter gives back nothing of someone else's.

Routes read and write inside [[server/utils/access.ts#asUser]]. It opens a transaction, names the user, their roles and what OpenFGA lets them reach in settings such as `app.user_id` and `app.workspaces_use`, and becomes the role `app_user`. The policies in [[server/db/schema.ts]] compare rows with those. All of it ends with the transaction, which also makes them safe with Neon's pooler, where the next query may get another connection.

The app still connects as the owner of the tables, whom policies don't apply to. Workflow steps, first sign-ins, and copying what Vercel reports need that, because they work for no user or for all of them. Because `app_user` can't sign in, there is no second password to keep.

Neon's own `auth.user_id()` reads a token that the browser sends to its Data API. This app has no such token, since the browser never talks to the database.

This guards against mistakes in a query, not against SQL that an attacker writes: that could switch back to the owner. Drizzle sends values apart from the SQL, which is what prevents that.

A table without a grant and a policy is closed to users. `files` and `rhino_starts` are on purpose, because only the server itself uses them.

## A theme for each user

A user picks a preset under Settings, and can change six colours for light and dark, and the corners. [[shared/themes.ts#colorsOf]] fills in the rest from the preset.

Shades that go with a changed colour, such as the grid or muted text, are mixed from it in CSS. The text on buttons turns black or white, whichever is easier to read, and the page warns when text would be hard to read on another colour.

The theme applies to the whole app and to the editor, wherever its user goes. Workspaces, courses and lessons have none: a theme is only about looks, so nobody chooses one for someone else.

## Presets

A theme is a set of NodePen's own CSS variables, listed in [[shared/themes.ts#themes]]. Indigo and Clay are presets of NodePen's theme editor, and Monotone is this app's.

The dark versions are all ours, because the presets are light only. The variables are on the page itself, so the editor and the app around it read the same ones. The app derives its own colours from them.

Settings shows a draft of the user's theme on the page, and swatches of the presets. [[shared/themes.ts#nestedVariables]] makes a swatch also reset what the page's theme sets and the preset doesn't.

## Without accounts

On your own machine the app needs no accounts: without Neon's settings, everything belongs to a user called `local`. A deployed app refuses every request instead.

[[scripts/fake-auth.mjs]] stands in for Neon Auth to try several users locally. It prints the code instead of sending an email.
