# Instructions

How to get from a clone to real runs, and how to change the parts you will want to change. Each step ends with a **Check**.

## 1. Run it on your machine, without Rhino

```bash
corepack enable
pnpm install
pnpm run setup
pnpm fake-compute                                    # terminal 1
LOCAL_COMPUTE_URL=http://localhost:6500 pnpm dev     # terminal 2 (PowerShell: $env:LOCAL_COMPUTE_URL="http://localhost:6500"; pnpm dev)
```

**Check:** create a definition from the sample at http://localhost:3000, press **Run**, and see values on the wires. The panel says that the results are samples.

The converter and the solver are real here; only Rhino is replaced. If you have Rhino on Windows, point `LOCAL_COMPUTE_URL` at your own Rhino.Compute to get real results without a sandbox.

> **Worth knowing:** there is no database to install. Without `DATABASE_URL`, the app uses PGlite, which is Postgres compiled to WebAssembly, with its files in `.data/db`. The same Drizzle schema and migrations run on Neon.

## 2. Deploy to Vercel

1. Create a Vercel project from this repository, with **Services** as its framework. `vercel.json` already has the two services: the app, and OpenFGA for permissions.
2. Create a Neon project and copy its **pooled** connection string.
3. In the project's **Storage** tab, create a **Blob** store with **private** access and connect it. Plugins and run results go there, and Vercel adds its settings to the project by itself.
4. Add these environment variables in **Settings > Environment Variables**:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Neon connection string. The build creates the tables, and a second database `openfga` beside them |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `ALLOWED_EMAILS` | See step 4. Without them, a deployed app answers 503 or lets nobody in |
| `ORGANISATION_KINDS` | Optional. Switches on universities and businesses, see step 8 |
| `CORE_HOUR_BILLING_TOKEN` | From Rhino Accounts, the same as in Compute-Container-Test |
| `BASE_IMAGE` | See step 3 |
| `CRON_SECRET` | The output of `openssl rand -hex 32`. Vercel sends it to the daily clean-up, see step 12 |

You don't set `OPENFGA_URL`: Vercel gives the app the private address of the other service.

**Check:** the site shows a sign-in page. The app warns about missing settings until step 3 is done.

## 3. Make the base image available

Sandboxes start from a small Ubuntu image in Vercel's registry, and images belong to a project. Choose one:

- **Build it for this project:** `vercel link`, then `cd image && vercel vcr build docker image rhino-base:noble --push -- --provenance=false`. Set `BASE_IMAGE=rhino-base:noble`.
- **Reuse the one from Compute-Container-Test:** share that repository with this project, and set `BASE_IMAGE=<team>/<project>/rhino-base:noble`.

**Check:** press your account at the bottom of the sidebar. **Workspaces > My workspace > Build** goes through "Building the base snapshot". This installs Rhino and takes several minutes, once. Later runs start from the snapshot.

> **Worth knowing:** a snapshot's name contains a hash of `vm/` and of the workspace's packages and plugins. Change `install.sh`, or add a plugin, and the next run builds a new snapshot by itself. There is no version number to raise.

> **Worth knowing:** a request to a host that the sandbox may not reach can wait for its timeout, so it looks like a hang. NuGet normally asks `digicert.com` whether a package's certificate was revoked, which is why `install.sh` sets `NUGET_CERT_REVOCATION_MODE=offline`. Signatures are still checked.

To use sandboxes from your own machine, run `vercel env pull .env` and leave `LOCAL_COMPUTE_URL` empty.

## 4. Turn on accounts

1. In the Neon console, open **Settings > Better Auth** and enable it for your branch. Copy its URL to `NEON_AUTH_BASE_URL`.
2. Keep **Sign-up with Email** on. Codes need it, and the app itself decides who gets in.
3. Under **Domains**, add each address that the app runs on, such as `https://rhino-compute-ui.vercel.app`. Localhost is there already.
4. Set `NEON_AUTH_COOKIE_SECRET` to the output of `openssl rand -base64 32`, and `ALLOWED_EMAILS` to who may use the app, **yourself first**: the first address gets the workspaces from before there were accounts.

| `ALLOWED_EMAILS` | Lets in |
|---|---|
| `you@example.com, friend@example.com` | These two |
| `you@example.com, @example.com` | Everyone at example.com |
| `you@example.com, *` | Anyone. They can start runs that you pay for |

To let others register by themselves, sign in as the admin and give the **Beta** a number of places under **People**. They register at `/beta` or on the page of a course. 0 closes it. While runs are free for users, each person you let in can spend your money, so start small.

**Check:** you get a code by email, and after signing in you have **My workspace**. Another address gets a workspace of its own and can't see yours.

Neon sends the emails from a shared address that is meant for testing and has limits. Before you invite people, set your own email service in the same place.

> **Worth knowing:** `server/utils/neon-auth.ts` is the whole connection to Neon Auth. The SDK has no Nuxt version, but `@neon/auth/server` works with the standard `Request` and `Response`, and h3 is close enough to those that the bridge is one function.

To try accounts on your own machine without Neon, run `pnpm fake-auth` and set `NEON_AUTH_BASE_URL=http://localhost:6600/auth` with any secret of 32 characters. The codes appear in its terminal. Accounts need permissions too: run `pnpm fga` (Docker) and set `OPENFGA_URL=http://localhost:8080`. It forgets everything when it stops, and the app fills it again when you delete the rows of `fga_models` and restart the app.

Give previews a Neon branch of their own, so that they can't change the real data: create a branch, and set `DATABASE_URL` and `NEON_AUTH_BASE_URL` in Vercel for **Preview** with that branch's values.

## 5. Update NodePen

```bash
pnpm nodepen:update 0.0.2
```

This packs that release of `nodepen-nodes` from its Git tag into `vendor/`. Commit the result. To try a tag that you haven't pushed, set `NODEPEN_REPO` to the path of your local checkout.

**Check:** open a definition, add a component and press **Run**.

> **Worth knowing:** the editor is a [Nuxt layer](https://nuxt.com/docs/guide/going-further/layers), so you can replace one of its components with your own: give it the same name in `app/components`. `<NodePenPanel>` is one example.

## 6. Make a workspace with plugins

1. In the menu of your account, **Workspaces > New workspace**. List packages from Yak with their versions, if you need any.
2. On its page, drop a `.gha`, or a `.zip` with the `.gha` and its libraries.
3. The build starts by itself. It installs everything in the workspace's own snapshot, starts Grasshopper once, and lists the components it finds.

**Check:** the plugin's components are on the workspace page, and in the editor of a definition in that workspace.

To offer only some of a plugin's components, choose **Show only those marked for NodePen** and mark them in the plugin with a Grasshopper keyword:

```csharp
public class ScatterComponent : GH_Component
{
    public override IEnumerable<string> Keywords => ["NodePen"];
    // ...
}
```

> **Worth knowing:** a keyword is plain Grasshopper, so your plugin needs no reference to NodePen. `vm/nodepen-library/LibraryComponent.cs` is what reads it: a component that asks Grasshopper's component server what is loaded.

Build plugins for `net7.0` or later without Windows-only libraries such as WinForms, because the sandbox runs Linux. McNeel says [not to expect third-party plugins to work there yet](https://developer.rhino3d.com/guides/compute/compute-linux-getting-started/), so start with a small one of your own.

The page also shows usage. Sandbox runs and runtimes are Vercel's own numbers, and storage is what the workspace has in the Blob store.

**Spend** is an estimate from those numbers and the list prices in `shared/prices.ts`. Update that file when prices change; amounts that are already stored stay as they are. The table below it has the cost of each run, and a definition has the same table under **Runs** in its menu.

### Give it a look

Every user picks a theme under **Settings**, and sees it everywhere. To add a preset, copy an entry in `shared/themes.ts`: the `editor` part takes [NodePen's CSS variables](https://github.com/Adaptive-Network/nodepen-nodes/blob/main/lat.md/theme.md), such as `--np-canvas` and `--np-node-radius`, and the `app` part has the few colours that NodePen has no name for. It then appears there by itself.

## 7. Make a course

1. Sign in with the first address of `ALLOWED_EMAILS`, which is the admin. Anyone else can make a course too. Under **People** you can take that away from someone, or make them an admin.
2. Under **Definitions**, make the definition that students start from, in the workspace with the plugins they need.
3. **Courses > New course**, add chapters, lessons and steps, and drag them into order. Press a step to write its text and choose the **Starting definition**, or press **New** beside it to make one from an empty canvas. The arrow in the editor leads back to the step. Students can use only the components that are in that definition. To leave something for them to work out, press **New** under **Finished version**, which starts from a copy, and complete the script there: students get its components and see how much they have to go, but never see the script itself. To see what a student has differently, open their work from the course and press **Compare**. Run the finished version once to compare results as well.
4. To show students what to do in the editor, press **Make instructions** on the step. Do it yourself there: each component and wire that you add becomes an instruction, and a pointer demonstrates it to students until they have done it. **Next** does it for them, and what it adds stays. Press **Try them** to go through the list yourself. To show a double click on the canvas in place of a drag from the sidebar, add the component that way, or choose it in the list. Press **Add a click** before you click something that they should click.
5. Press **Try it** to see the step like a student does, then **Publish** the course.
6. A course for **Anyone** is in the public **Library** from then on. For a course that isn't for everyone, choose **Only people you invite** in its form. Either way, press **Invite** to get a link that you can send out.

**Check:** sign in as a student in a private window, join the course, open a step and press **Run**. On the course page, the instructor sees the student's progress, runs and spend under **Students** and can open their work. **Insights** has the numbers of the whole course. The pencil beside the title changes how many runs each student gets per day.

To help a student while they work, press **Join** beside their step under **Students**. You see their script change and they see your pointer. Select nodes and press the button at their corner to comment there. The student finds the comment on the node, also later.

> **Worth knowing:** this is polling, not SignalR: `useLive.ts` posts what you do every second and gets back only what changed since the revision it sends along. With two people per script that is cheap, it survives a dropped connection by itself, and no server has to remember who is connected.

Each run counts towards the spend of who started it, which everyone finds under **Runs and spend** in the menu of their account. To pay for some yourself, press the pencil beside the course's title, choose **Some come with the course** under **Who pays for runs** and give a number. Students who join from then on get that many, and pay for the ones after that. Builds of the workspace count for the instructor, so press **Build** before students start.

### Run it for a class

1. Press the pencil beside the course's title and turn on **Teach it in cohorts**. Then press **Cohorts > New cohort** on the course page, and give it a name and, if you like, a first and last day.
2. Press **Add students** and paste addresses, or open the CSV from your student system. Students find the course after signing in. Or press **Make a link** and share that.
3. To keep everyone else out, press the pencil beside the course's title and choose **Only people you invite**.

**Check:** the class list shows who joined, and who can't sign in yet because `ALLOWED_EMAILS` doesn't have them and the beta has no places. For a whole school, add its domain to the setting, such as `@example.edu`.

> **Worth knowing:** `class_list` is keyed by address and `enrolments` by user, because someone can be on a list before they have an account. The two meet when that person, whose address Neon Auth has checked, presses **Join course**.

### Split a class into streams

Only for courses of a teaching institution, see step 8.

1. On the cohort's page, press **New stream**, give it a name and the address of its tutor. They have to be a member of the organisation, with any role.
2. Choose each student's stream in the class list. Or add a column called `Stream` to the CSV, with the names of streams that exist.

**Check:** sign in as the tutor and open the course. Under **Students** they find only their own stream, and can join those students.

> **Worth knowing:** a tutor's limits are row-level security, like an EF Core global query filter that the database itself applies. `inMyClass` in `server/db/schema.ts` is the one line that adds streams to all policies about students.

## 8. Share with an organisation

1. Universities and businesses are switched off at first. Set `ORGANISATION_KINDS` to `education`, `business` or `education,business`, and deploy again.
2. As an admin, press **Organisations > New organisation**, choose **Teaching institution** or **Business**, and invite people by address with a role. No email is sent: they find the invitation in the app, and `ALLOWED_EMAILS` has to let them in.
3. Make a workspace and choose the organisation under **Belongs to**. Its instructors can use it, and its admins manage the plugins.
4. Make a course in the same way. Only members see it, and its definitions come from the organisation's workspaces.

**Check:** sign in as an instructor of the organisation. They see the shared workspace, but not your own.

> **Worth knowing:** the switch isn't checked in each route. `accessOf` leaves out the ids of what is off, and row-level security compares every row with those ids, so a page or query that forgets the switch still shows nothing. In .NET terms it is one feature flag inside the global query filter.

## 9. Change who may do what

All rules are in `openfga/model.fga`, and nowhere else. This line says who can change a course:

```
define can_edit: active_teacher or admin from app or can_manage from organisation
```

`admin from app` reads as "whoever is admin of the app that this course points to". To let every instructor of an organisation edit all of its courses, add `or can_add_content from organisation`. Then run `pnpm fga:model`, add a case to `tests/fga-model.test.ts`, and run `pnpm test`.

**Check:** the new case passes, and `git diff` shows no change in any route or policy.

> **Worth knowing:** if you know .NET's policy-based authorization, a relation such as `can_edit` is the policy, and the stored facts ("Ines is the teacher of this course") are the claims, kept in one place instead of in a token. OpenFGA answers "can she?" and also "which ones can she?", and the second is what the app asks: the ids go to Postgres, whose row-level security then filters every query.

## 10. Change the database

Edit `server/db/schema.ts`, then `pnpm db:generate`, and commit the new file in `server/db/migrations`. Local databases migrate when the app starts, Neon when Vercel builds.

A new API route has to run its queries with `asUser(event, (db) => ...)`, so that Postgres only gives what OpenFGA allows. For one thing, start with `ownWorkspace(event, id)`, `managedWorkspace(event, id)` to change it, `taughtCourse(event, id)` or `openStep(event, id)`. A test fails if you forget either.

A new table needs two things for that: a policy in `schema.ts` (copy `own(...)` from a table like it), and by hand in the generated migration a `GRANT` to `app_user`. Without the grant you get `permission denied for table ...`.

> **Worth knowing:** `asUser` is a transaction that starts with a few settings: who the user is, their roles, the ids that OpenFGA lets them reach, and `role = app_user`. Postgres then adds the policy to every query as if it were another `where`. To see it work, run this in Neon's SQL editor with a real user id:
>
> ```sql
> begin;
> select set_config('app.user_id', '<id from the users table>', true), set_config('app.workspaces_use', '<id of a workspace>', true), set_config('role', 'app_user', true);
> select id, name from workspaces; -- only that one
> rollback;
> ```

## 11. Let users pay for their runs

Runs are free for users until you do this. Try it on your own machine first, without a Stripe account: run `pnpm fake-stripe`, and start the app with `STRIPE_SECRET_KEY=sk_test_local` and `STRIPE_WEBHOOK_SECRET=whsec_local`. **Credit** appears in the account menu of everyone who isn't an admin.

For Stripe's test mode:

1. In a Stripe sandbox, copy the secret key (`sk_test_...`).
2. Add a webhook for `https://<your app>/api/stripe/webhook` with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.funds_withdrawn` and `charge.dispute.funds_reinstated`. Copy its signing secret.
3. In Vercel, set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and `CREDIT_MARGIN_PERCENT` if users should pay more than the cost. Deploy again.

**Check:** sign in as someone who isn't an admin, press **Credit > $10**, and pay with the card `4242 4242 4242 4242`. The credit is there when you come back. In Stripe, the webhook shows a 200.

Test cards are free for anyone, but the runs they pay for still cost you money. So keep `ALLOWED_EMAILS` short while the app is in test mode. Before you switch to the real key, sort out tax and your terms, because you are the seller of the credit.

> **Worth knowing:** the webhook and the page that people come back to both add the credit, and either can be first, late or repeated. What keeps that right is not a check in code but a unique index on `(payment_id, kind)` with `on conflict do nothing`. It is the same idea as an idempotent consumer in MassTransit, with the database as the inbox.

## 12. Clean up every day

`vercel.json` has a schedule that calls `/api/clean-up` at 15:00 UTC. It ends runs that died, charges for what they used, and removes files that a delete couldn't. Set `CRON_SECRET` in Vercel and deploy again.

Schedules are off on previews. To run it once on a branch, or to switch it on for an hour:

```bash
vercel schedules invoke clean-up --git-branch <branch>
vercel schedules enable clean-up --git-branch <branch> --for 1h
```

On your own machine: `curl -H "authorization: Bearer <secret>" localhost:3000/api/clean-up`.

**Check:** it answers with how many runs, uploads and charges it dealt with. `select * from cleanups` shows what still waits, and why.

> **Worth knowing:** this is the outbox pattern, as in MassTransit's EF Core outbox. The delete and the note about its files are one transaction, and sending comes later. Taking a row hides it for an hour instead of locking it, like a message in Azure Service Bus that comes back when its lock runs out.

## Troubleshooting

| You see | Do this |
|---|---|
| `Cannot find module ... vm-assets.gen` | `pnpm vm:embed` |
| `nodepen-solve gave no result. Did you run pnpm vm:build?` | `pnpm vm:build` |
| `BASE_IMAGE` can't be found | Images belong to a project. See step 3 |
| `Invalid origin` when you ask for a code | Add the app's address to Neon Auth's domains. See step 4 |
| "This address isn't on the list" | Give the beta places under **People**, or add the address to `ALLOWED_EMAILS` and deploy again |
| "Couldn't start the run" with an authorization error locally | `VERCEL_OIDC_TOKEN` expired: `vercel env pull .env` |
| "Couldn't check your permissions" | OpenFGA can't be reached. Look at the logs of the `openfga` service, or start `pnpm fga` |
| "Permissions aren't set up yet" | `OPENFGA_URL` is missing. See step 4, and on Vercel step 2 |
| The daily clean-up gets 503 or 401 | `CRON_SECRET` is missing, or was changed without a new deployment |
| "You don't have enough credit for a run" | Top up under **Credit**, or remove `STRIPE_SECRET_KEY` to make runs free |
| Stripe's webhook gets 400 | `STRIPE_WEBHOOK_SECRET` is from another webhook, or from the other mode |
| Stripe's webhook gets 401 on a preview | Vercel's Deployment Protection stops it before the app. Use the production address, or a bypass |
| A build succeeds, but a plugin has no components | Read the Compute lines in the build's log. Grasshopper says there why it didn't load the plugin |
| Runs are refused with `BLOB_STORE_ID` missing | Connect a Blob store. See step 2 |
| A node is missing from the results | The messages of the run say which nodes the converter left out |

## Checks before you commit

```bash
pnpm test && pnpm typecheck && lat check
```
