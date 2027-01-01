# Cohorts

A cohort is one run of a course, such as a term, with its own dates, class list and instructors. The course itself stays one, so a fix to a step reaches every cohort.

A student takes a course in at most one cohort, which is noted on their enrolment. Progress and work belong to the student and the step, not to the cohort.

## Who teaches one

Whoever can change a course manages all its cohorts. Other instructors can be added to a single cohort, without getting a say in the course.

They see its students only, with their work and spend, keep its class list and link, and can look at every step. They can compare work with the finished version too, without opening that script itself.

They have to be instructors already, in the app or in the course's organisation, and lose their cohorts with that role. Only who can change the course changes a cohort's name, dates and instructors.

OpenFGA says which cohorts someone teaches, as the list `cohorts_teach` ([[organisations#Organisations#One set of rules]]). The policies use it beside the courses they can change. Numbers about students are read as the server itself, so [[server/utils/cohorts.ts#taughtClass]] first checks whose they are. An admin of the app sees cohorts and progress, but not work, as everywhere.

## Class list

The class list has the addresses of who may join, with an optional name. Instructors paste it or open a CSV, and [[shared/class-list.ts#parseClassList]] finds the people in what student systems, spreadsheets and mail programs give.

The page shows who was found and which lines had no address before anything is saved. A cohort can have 1000 students.

Being on the list doesn't let anyone sign in: `ALLOWED_EMAILS` still decides that ([[accounts#Accounts#Who may sign in]]), since every run costs something. The list marks who can't sign in yet.

Taking someone off also takes them out of the course. Their work and progress stay, and are there again if they come back.

## Joining

Nobody is put in a course without a click. People on a class list find the cohort on the first page after signing in, and press **Join course**. No email is sent.

A course has to be published for that. Members of a cohort can open their course even if they aren't in its organisation, and they don't become members by it.

Someone who joined the course on their own, or in a cohort that has ended, moves to the new cohort with their work. While their cohort runs, [[server/utils/cohorts.ts#joinAsListed]] refuses another one.

With **Students can join on their own** turned off for a course, a cohort is the only way in. Otherwise cohorts exist beside open joining.

## Join link

A link with a random code lets anyone who can sign in join the cohort, and puts them on its class list. It is off until an instructor makes one. A new link ends the old one, and who joined already stays.

## Dates

The first and last day are optional. Before the first, students see what is in the course but can't open steps. After the last, they can look at steps and their work, but not start runs.

The days are those of the instructor who sets them: the page sends the moments at which they begin and end. [[shared/cohorts.ts#cohortState]] compares those with now, for the page and the server alike. Whoever teaches a course isn't held to dates.

## Deleting

Deleting a cohort deletes its class list and link. Its students stay in the course if they could join it on their own, and lose it otherwise. Their work and progress stay either way.
