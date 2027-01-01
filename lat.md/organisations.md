# Organisations

An organisation is a school or office whose members share workspaces and courses. Who may do what there, and everywhere else in the app, is decided by OpenFGA.

## What one holds

Members, workspaces and courses. A workspace or course belongs to an organisation or to one person, which is chosen when it is made and doesn't change after that.

Someone can be in several organisations, with other roles in each. Their own workspace and the app's public courses are apart from all of them. An organisation that still has courses or workspaces can't be deleted, so nobody loses the work of others by accident.

## Type

An organisation is general or educational ([[shared/roles.ts#ORGANISATION_TYPES]]). Only an educational one, such as a university, has streams with tutors in its cohorts ([[cohorts#Cohorts#Streams]]).

Admins of the app choose it, because it decides what an organisation can use. It can't go back to general while there are streams, so that no tutor loses students unnoticed.

It is a column of our own table, and not a setting of whoever handles sign-in.

## Members

An admin of the app makes an organisation and is its first owner. Owners and admins invite others by address, as owner, admin, instructor, student, or instructor and student ([[shared/roles.ts#ORGANISATION_ROLES]]).

| Role | May |
|---|---|
| Student | See and join its published courses |
| Instructor | Also use its workspaces and make courses |
| Admin | Also manage members, workspaces, plugins and every course |
| Owner | Also make others owners, and delete the organisation |

An invitation waits in the app until the person with that address signs in and accepts it. No email is sent, and `ALLOWED_EMAILS` still decides who can sign in ([[accounts#Accounts#Who may sign in]]). There is always an owner: the last one can't leave.

[[server/utils/organisations.ts]] makes these changes as the owner of the tables, after asking OpenFGA, because users have no grant to change members themselves.

## One set of rules

`openfga/model.fga` holds all rules, as relations such as "a course can be edited by its active teacher, or by who manages its organisation". Neither a route nor a policy repeats them.

[[server/utils/access.ts#accessOf]] asks OpenFGA once per request which organisations, workspaces and courses the user can reach, in nine lists. [[server/utils/access.ts#asUser]] puts them in settings of the transaction, and the policies compare rows with those ([[accounts#Accounts#Row-level security]]). So a list needs one query instead of a check for each row, and Postgres still holds back what a query forgets to filter.

Chapters, lessons, steps, definitions and runs aren't in OpenFGA. They follow their course or workspace, which the database knows already. That a student joined is a row too: OpenFGA says who may join.

An answer is never kept for the next request, so losing a role works at once. OpenFGA lists at most 1000 things of a kind for one person.

Without accounts there is one user, who may do everything, and no OpenFGA is needed.

## Keeping OpenFGA in step

Postgres is where roles, members and owners are stored. OpenFGA has a copy of them, as relations. Writing to both at once could leave them different when one fails.

Triggers therefore note each change in `fga_changes`, in the same transaction. [[server/fga/sync.ts#syncedStore]] sends what is there before the next question, in order and one sender at a time. Sending something twice does no harm. If OpenFGA can't be reached, requests get a 503 instead of an old answer, and the changes wait.

The model is found by a hash of its content in `fga_models`. A new version gets a store of its own, filled by the function `fga_resend` from the tables, while an older deployment goes on with the old one. Deleting the rows of `fga_models` does the same for an OpenFGA that lost its data.

After a change to `openfga/model.fga`, `pnpm fga:model` writes the JSON that the server sends. A new kind of relation also needs a line in the function `fga_tuples`, in a migration.

## Hosting

On Vercel, OpenFGA is a second service of the same deployment: a container from `openfga/Dockerfile`, which only the app can reach. It sleeps when nobody uses the app, and wakes with the first request.

Its tables are in a database called `openfga` in the same Neon project, so that a Neon branch copies them together with the app's. The build makes that database, and `openfga/start.sh` its tables.

We measured this on Vercel and Neon in one region: about 25 ms for a check, 60 ms for the lists of a request, 0.75 s for the first request after a deployment, and 1.2 s after 25 minutes without any, when the database has to wake up too.

## Spend

Everyone pays for their own runs, also in a shared workspace. Its builds and storage count for the person who made it, until there are payments and an organisation can pay itself.
