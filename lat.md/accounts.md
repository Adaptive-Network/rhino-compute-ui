# Accounts

People sign in with Neon Auth, a Better Auth service that keeps users and sessions in the app's own Neon database. Each user has workspaces and a theme of their own.

Neon's branches copy accounts along with the data, so a preview with its own branch can't touch those of production.

## Signing in

A person enters their address and then the code that Neon emails them. There are no passwords, and the first code that is used also creates the account.

The browser only talks to this app. [[server/utils/neon-auth.ts#askNeonAuth]] passes requests on with Neon's toolkit for server frameworks and puts the session cookies on the app's own address, because browsers don't send those of another site. A signed cookie holds the session for five minutes, so most requests don't wait for Neon.

The app has a route for each of the three things it needs, instead of passing on everything that Neon Auth can do.

## Who may sign in

Neon Auth lets anyone make an account, but runs cost money. So `ALLOWED_EMAILS` lists who may use the app, and [[server/utils/access.ts#isAllowed]] checks it.

It takes addresses, `@example.com` for a whole domain, or `*` for anyone. Without a list nobody gets in. No code is sent to other addresses, but the check that counts is in [[server/middleware/auth.ts]]: on every request, and only for verified addresses, because anyone can reach Neon's sign-up without this app. Taking someone off the list therefore works at once.

## A workspace for each user

The first request of a new user creates `My workspace` for them ([[server/utils/access.ts#ensureUser]]). They can add more, for example with other plugins.

The first address in `ALLOWED_EMAILS` is the admin. Workspaces from before there were accounts have no owner, and go to the admin with their definitions and runs.

## What belongs to whom

Only a workspace has an owner. Definitions, runs, plugins and files belong to whoever owns their workspace, so there is one place to look and nothing to keep in step.

Every route limits its query with [[server/utils/access.ts#ownedBy]] or [[server/utils/access.ts#ownWorkspace]]. Both throw when there is no user, so a route that the middleware missed refuses to answer. What belongs to someone else is "not found", which doesn't reveal that it exists.

Snapshots are the exception: the base is the same for everyone, and its cost is shown apart. When a workspace is deleted, its owner is kept, because what it cost stays in their total.

## A theme for each user

A user picks a preset under Settings, and can change six colours for light and dark, and the corners. [[shared/themes.ts#colorsOf]] fills in the rest from the preset.

Shades that go with a changed colour, such as the grid or muted text, are mixed from it in CSS. The text on buttons turns black or white, whichever is easier to read, and the page warns when text would be hard to read on another colour.

The theme applies to the whole app and to the editor. A workspace can have a preset instead, see [[workspaces#Workspaces#Themes]].

## Without accounts

On your own machine the app needs no accounts: without Neon's settings, everything belongs to a user called `local`. A deployed app refuses every request instead.

[[scripts/fake-auth.mjs]] stands in for Neon Auth to try several users locally. It prints the code instead of sending an email.
