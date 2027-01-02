---
lat:
  require-code-mention: true
---
# Tests

Vitest covers the logic that can fail silently: result mapping, snapshot claims, uploads, usage, run states, and who can see what. They use PGlite in memory and need no accounts.

Permissions are tested against a real OpenFGA, which [[tests/fga.setup.ts]] starts from the `openfga` program or Docker.

The editor and the .NET solver were checked by hand in a browser against the stand-in Compute. No automated test starts a sandbox or a real Rhino, or signs in to the real Neon Auth.

## Results

Output in Compute's format has to become values and geometry that NodePen understands.

### Values reach their port

Values land on the node and port that the solver recorded, with their branches in order.

### Plain text survives

Text that isn't valid JSON is shown as it is, because Compute returns strings without quotes in some cases.

### Meshes load in NodePen's viewer

The batch is parsed with the same library as the viewer, so a wrong byte layout fails here and not on the canvas.

### Breps use the meshes from the sandbox

A brep is drawn with the meshes that the solver added, and counts as skipped when there are none.

### Curves and points

Curves become polylines and points keep their coordinates.

## Snapshots

Claims decide who builds a snapshot, and mistakes there cost sandbox time.

### Names follow the contents

The order of the packages doesn't matter, but another version, plugin or workspace gives another name.

### Only one run builds

When two runs claim the same missing snapshot, one gets it and the other waits.

### Used without its base

A workspace's snapshot counts as ready only when it was finished and Vercel still has it. Asking claims nothing.

### Lost snapshots are rebuilt

A snapshot that the database calls ready but Vercel no longer has is claimed again.

### Failed builds are cleaned up

A failed run deletes the sandbox it was building and frees the name for the next run.

## Runs

States of a run that depend on more than one writer or on settings.

### Cancelled runs stay cancelled

A workflow that finishes after its run was cancelled doesn't change the status.

### Cancelling can be repeated

When stopping fails, the run is still running, so it can be cancelled again. One that has ended can't.

### Cancelled while starting

A cancel stops the workflow, whether that begins just before the run is marked, in between, or only afterwards.

### Missing settings

The app names the settings that are missing before it starts anything.

## Cleaning up

What a delete or a server that stopped halfway leaves in other services.

### Noted with the delete

Deleting a definition or workspace notes the files of its runs and plugins in the same transaction, so a delete that is rolled back notes nothing.

### Tried again

What fails stays for later with its error and doesn't hold up the rest. What one server has taken, another doesn't see for an hour.

### A run that still writes

A run can write its results after its definition was deleted, so those files are only removed once it must be over.

### Snapshots of a deleted workspace

A build removes only older snapshots that are ready. With its workspace, a half-built one goes too.

### Every day

The daily job ends runs that died, releases credit held by runs that are over, and deletes uploads that never finished. One failure doesn't keep it from the rest.

## Workspaces

What people upload, what the editor offers, and what a workspace has used.

### Uploads become packages

A `.gha`, or a zip with a folder around it, becomes a Yak package with the plugin at its top. A file without a plugin, or with unsafe paths, is refused.

### Marked components

With the filter on, only marked plugin components are offered. Grasshopper's own always are, and a workspace's own list replaces those.

### Usage outlives Vercel's list

Sandboxes that Vercel no longer lists still count, and one that was running gets its final duration without being counted twice.

### Prices

Started minutes, active CPU and stored gigabytes give the amounts that the price lists do, with the prices of the sandbox's region.

### Expired snapshots cost nothing more

A snapshot that Vercel deleted by itself stops counting from then on, and one that it still has goes on.

### Spend outlives sandboxes

Deleting a sandbox keeps what it cost. Its run and workspace are charged for builds, Rhino only from its start, and never for the shared base snapshot.

### Files go with their workspace

Storage counts only the files in a workspace's own folder, and removing the folder leaves other workspaces alone.

## Accounts

Mistakes here show one user's work to another, or let strangers run up a bill.

### Only listed addresses

Addresses and domains match exactly but in any case, look-alikes don't, and an empty list lets nobody in.

### No accounts, no deployment

Without Neon's settings the app runs only on your own machine. Half of the settings is an error there too.

### One workspace at first sign-in

Requests that arrive together still create one user with one workspace. Workspaces without an owner go to the admin and nobody else.

### One account per address

An address moves to the account that signed in with it last, in any case. The migration also works on a database where accounts share one, and then the newest keeps it.

### Every route asks whose it is

A check of the source: every API route uses the user or their workspace, except for signing in and out, the status, and Stripe's webhook, which checks a signature. A new route that forgets it fails here.

### Own themes

A user's colours win over the preset's, in light and dark apart, and input that isn't a colour never reaches a style.

### Themes inside themes

A swatch with another theme than the page resets every variable that it doesn't set itself.

## Credit

Mistakes here take money from people, or let them run for free. [[scripts/fake-stripe.mjs]] stands in for Stripe.

### Off without a key

Without a key for Stripe, runs need no credit, and setting one later doesn't charge for them. A margin that isn't a sensible number is an error.

### Hold, then cost

A run without credit is refused. Otherwise an amount is set aside, and the cost with the margin of that time replaces it once the sandbox has stopped. A run without a sandbox gives all of it back when it ends.

### Charged by the sync

Recording what a sandbox used charges its run, without the workflow having to do it.

### Many runs at once

Eight runs started at the same moment with credit for three: three start.

### Who pays

A build is taken from the workspace's owner also when someone else's run caused it, the shared base from nobody, and nothing from admins.

### Paid once

Coming back from Stripe without paying adds nothing, and neither does an event with a wrong signature or someone else's payment. The webhook twice and the page at the same time add it once.

### Money that goes back

Partial and full refunds, also in the wrong order or before the payment was noticed, and disputes that are lost or won, leave the right balance.

### Test money stays test money

Credit from test mode can't pay for runs once the real key is set.

### Nobody gives themselves credit

Users see only their own credit and payments, and can't add, change or delete any.

## Courses

Students, instructors and admins share rows here, unlike in the rest of the app. Most checks leave out the app's own filter, so that the policies have to hold.

### Roles

Only the four combinations are accepted, a user can't change their own, the first admin can't be changed, and a new role counts from the next request. New people can teach, until an admin takes that away.

### Who can change a course

Its instructor and admins can. Other instructors, students, and an instructor who lost the role can't, and nobody can start a step from someone else's definition.

### Drafts and joining

A step opens for students who joined and for its instructor. Drafts stay hidden, and nobody can join for someone else or record progress without joining.

### Work on a step

Starting twice gives the same copy. The student changes and runs it, the instructor only sees it, and the student sees nothing else of the instructor.

### Who pays for a run

A student's run on a step is in the student's spend and not the instructor's, who keeps the builds and their own runs. Nobody can start a run in someone else's name or change whose it is.

### Components of a step

The editor offers what the instructor's two scripts use, follows their changes, and keeps what a student's work uses already. Two empty scripts offer everything.

Students can't read the finished version, and it can't be someone else's.

### Recording instructions

Adding components and wires gives instructions that lead to the same script. Undoing takes them back, and removing one also removes what can't be done without it.

### Valid instructions

The server refuses a list with an unknown kind, a missing node or too many entries, and drops fields that an instruction doesn't have.

### Moving in the tree

Dragging and the arrow keys put chapters, lessons and steps only where they can be, and dropping something into itself changes nothing.

### Saving the order

An order with something missing, twice, in the wrong place or from another course is refused and changes nothing. Only the instructor can save one, and removing a chapter keeps its lessons.

### Parts to go

A student's page gets numbers and nothing else. The differences are for who teaches the step, and not for the student, other instructors or an admin who can't see the work. Results count only while both runs are of the scripts as they are now.

### Another workspace

Students' work moves along with the starting definition, so that its plugins stay available.

### Progress is the student's

The student, the instructor and admins see it, only the student changes it, and instructors see the addresses of their own students only.

### Active time

Two tabs, a report of too much time and work after the step is done don't add more than really passed.

### Runs per day

Of five runs at once only those within the limit start. Yesterday's runs and those that never started don't count, and a student can't change the limit. The footer's numbers agree, and someone without a limit gets none.

### Runs that come with a course

Of several runs at once, only as many as the student got go on the instructor's spend, and the others on the student's. Nobody gives themselves more or names another payer, and the instructor can't take them back.

### Insights

Enrolment, completion, time, failed runs and the step where students stopped are right, and a student's cost leaves out builds and their work elsewhere.

### Deleting a course

Lessons, steps, work, runs and progress go, and the instructor's starting definition and what the student spent stay.

## Comparing scripts

A wrong pair shows an instructor mistakes that a student didn't make, so most of these are about finding the right ones.

### Ids, order and places

A script with other ids, order and positions has no differences. This also holds for random scripts in which many nodes look alike.

### Same meaning

Relays, swapped inputs of an addition, notes, and 1.0 for 1 make no difference. Swapped inputs of a merge do.

### Differences

A wrong value, a missing wire, a missing or extra component and a setting each give one difference, without more for what hangs on them.

### Same outputs, other layout

Shared or repeated sliders, typed values, a panel at the end and going on from there don't change an output. Another value, component or graft does.

### Results of runs

Rounding and the names of branches make no difference, but order and grouping do. Geometry in other data is unclear instead of wrong.

### Counting components

Each type counts up to as often as the finished version has it, extras don't count, and without a finished version there is nothing to compare.

### Large scripts

Scripts of hundreds of nodes are compared in time, because it happens on every save.

## Cohorts

Two cohorts of one course, whose students and instructors must not see each other's, with a database and a running OpenFGA.

### Reading a class list

CSV files with several kinds of header, pasted cells and addresses from mail programs give the right people, once each. Lines without an address are reported.

### Joining from the class list

Only people on the list can join, by themselves, while the course is published. Students can't read the list, and taking someone off closes the course for them.

### Joining with the link

The link puts people on the class list. A new link ends the old one, and turning it off keeps who joined.

### Dates

Steps open with the first day, and after the last day runs are refused and nobody joins. A student goes on in a later cohort with their progress.

### One cohort at a time

A student in a running cohort can't join another of the same course. Deleting a cohort leaves its students only what they could join on their own.

### Instructors of a cohort

They see enrolments, progress, work, runs and numbers of their own cohort only, can't change the course, and lose all of it with their role.

### An organisation's course

A cohort opens the course to its students without making them members, and an empty OpenFGA learns about cohorts from the database.

### Tutor of a stream

They see enrolments, progress, work, runs, names and numbers of their own stream only. All of it goes when another tutor takes over or when they leave the organisation.

### Streams of a cohort

A tutor is a member of the organisation who doesn't take the course. A student's stream is kept from the class list to joining and after, and deleting it keeps the student.

### Only teaching institutions

Streams are refused in a business and in one's own course. Only an admin of the app changes the type, and not while there are streams.

### An institution that is switched off

While teaching institutions are off, their class lists and links let nobody in and their cohorts are hidden. Afterwards both work again, and give the runs that come with the course.

## Joining

Getting into a course without a class list, and into the app during the beta.

### Library

Visitors see courses that are published, open and global, without the texts or ids of steps, and no others.

### Invite link

The link works for a closed course and for visitors to look at. A new one ends the old one, and a student who was taken out needs it again.

### Closing a course

Students keep a course that stops being open to everyone. Former members of its organisation don't.

### Cohorts are optional

A course has none until they are turned on. Its own link and those of its cohorts lead to the same page, and each puts people where it belongs.

### Beta places

Places go to people who proved their address, and never to more than there are. Closing takes no access away, and blocking does.

### The beta is for admins

Every route that changes the beta or shows its people asks OpenFGA for an admin first.

## Live sessions

An instructor and a student with the same work, each request as its own user.

### Who can take part

The student and the course's instructor can. A classmate, a colleague with another course, and a write in someone else's name are refused, by the routes and by the policies.

### Instructors of a cohort

They can join and comment on the work of students in their own cohort, and not in another one of the same course.

### Tutors of a stream

They can join and comment on the work of students in their own stream, and not in another one of the same cohort.

### Seeing each other

Each sees the other with what they point at, until they leave or go silent. The student doesn't get the instructor's id.

### Only what is new

The script and comments are only sent when they changed, also after a comment is resolved or deleted, and never the script to its own student.

### Answers

An answer reopens a resolved comment and can't have answers itself. Nobody changes or deletes what the other wrote, and everything goes with the work.

## Row-level security

Two users in one database, with queries that leave out the filter on purpose. `TEST_DATABASE_URL` runs the same on a migrated, empty Postgres server.

### A forgotten filter

Selecting whole tables as a user gives only what they own, plus the spend of their deleted workspaces and of the shared base snapshot.

### Writing to someone else

Changes to someone else's rows do nothing, and adding rows to them or giving rows away is an error. So is claiming their workspace as a former one, which would show their spend.

### The user ends with the transaction

Many requests at once each see their own rows. Afterwards the connections are the owner's again, also when a request failed.

### No table without it

A new table without row-level security fails here, and so does a route that uses the owner's connection directly.

### Deleting a workspace

What is in a workspace goes with it although users can't delete runs themselves, and its spend stays visible to them.

## Permissions

The model in `openfga/model.fga`, asked directly with relations that each test writes itself.

### The model in use is the one that people read

`model.json`, which the server sends, is the same as `model.fga`.

### Organisations

Each role can do what the one below it can, only owners make owners, and roles in one organisation say nothing about another.

### Workspaces

Someone's own workspace is theirs alone. An organisation's is for its instructors to use and its admins to manage, and students can't see it.

### Courses

Drafts are for who teaches and manages them. A published course is for students of the app, or only for members if it belongs to an organisation, where an instructor of the app has no say.

### Streams

A tutor has their own stream and a look at its course, and nobody who isn't a member of the organisation is one. The cohort's instructor doesn't change that.

### Invited to a course

Who was invited can take the course without a role there, and only while it is published.

### Losing a role

An instructor who loses the role loses their courses too, without anything else being changed.

## Organisations

People in different roles share one organisation, with the routes' own functions, a database and a running OpenFGA.

### Invitations

Only the person with the invited address can accept, once, and gets the role of the invitation. Only who manages an organisation can invite.

### Owners

Admins can't make, change or remove owners, and the last owner can't leave or step down.

### Shared workspaces

Instructors change each other's definitions, admins change the settings, and nobody can move a workspace or make one on someone else's spend.

### Courses for members

A draft is for its instructor and admins, and publishing shows it to members and to nobody else. Only students can join.

### Students' work

The course's instructor and admins see work and its runs. A colleague with the same workspace doesn't, and can't delete the definition that it starts from.

### Spend

Builds of a shared workspace count for who made it, and runs for who started them, on the workspace's page and in the totals.

### Leaving

Shared workspaces are gone with the next request.

### When OpenFGA is away

Every request is refused, and the change that was made meanwhile arrives once it is back.

### A kind that is off

Everything of an organisation whose kind is off is hidden, also from its owner and admins of the app, and nobody can make one or accept an invitation. Switching it on brings all of it back.

### An answer that got lost

A change that arrived while its answer didn't is sent again without harm, also when it was undone meanwhile.

### During a long request

After two seconds a request asks for roles and access again, so what was taken away meanwhile is gone in its next query.

### Events of a run

Someone who loses access while they follow a run gets no more events and no end, and is refused when the browser connects again.

### Removed while OpenFGA is filled

A removal that commits while everything is sent again comes last, so the person doesn't get their access back.

### Starting over with OpenFGA

An empty OpenFGA gets everything from the database and gives the same answers.
