# Cohorts

A cohort is one run of a course, such as a term, with its own dates, class list and instructors. The course itself stays one, so a fix to a step reaches every cohort.

They are optional: an instructor turns them on for a course, and can only turn them off again once it has none. Without them, students join the course itself ([[courses#Courses#Joining]]).

A student takes a course in at most one cohort, which is noted on their enrolment. Progress and work belong to the student and the step, not to the cohort.

## Who teaches one

Whoever can change a course manages all its cohorts. Other instructors can be added to a single cohort, without getting a say in the course.

They see its students only, with their work and spend, keep its class list and link, sort them into [[cohorts#Cohorts#Streams]], and can look at every step. They can compare work with the finished version too, without opening that script itself.

They have to be instructors already, in the app or in the course's organisation, and lose their cohorts with that role. Only who can change the course changes a cohort's name, dates and instructors.

OpenFGA says which cohorts someone teaches, as the list `cohorts_teach` ([[organisations#Organisations#One set of rules]]). The policies use it beside the courses they can change. Numbers about students are read as the server itself, so [[server/utils/cohorts.ts#taughtClass]] first checks whose they are. An admin of the app sees cohorts and progress, but not work, as everywhere.

## Streams

A stream is a group of a cohort's students with one tutor, such as a tutorial on Monday. Only courses of a teaching institution have them ([[organisations#Organisations#Kinds]]).

Whoever can change the course makes streams and picks their tutors. A tutor can be any member of the organisation with any role, so an older student can be one without getting a say in shared workspaces. They lose the stream when they leave the organisation.

A tutor sees the students of their own stream only: progress, work, spend, live sessions and comments ([[live]]). They can look at every step and compare work with the finished version, but keep neither the class list nor the link. Instructors of the cohort and the course see every stream.

A student is in one stream or in none. It is on the class list, so it can be chosen before they join, by hand or from a column called stream, tutorial, group or section. [[server/utils/cohorts.ts#setStream]] also copies it to their enrolment, where the policies find it.

Nobody can be a tutor in a course that they take, since tutors see what differs from the finished version. [[server/utils/cohorts.ts#saveStream]] and joining both check that. Students of a cohort that has ended can become tutors.

OpenFGA says which streams someone tutors, as the list `streams_teach`. Deleting a stream leaves its students in the cohort.

## Class list

The class list has the addresses of who may join, with an optional name. Instructors paste it or open a CSV, and [[shared/class-list.ts#parseClassList]] finds the people in what student systems, spreadsheets and mail programs give.

The page shows who was found and which lines had no address before anything is saved. A cohort can have 1000 students.

Being on the list doesn't let anyone sign in: `ALLOWED_EMAILS` and the beta still decide that ([[accounts#Accounts#Who may sign in]]), since every run costs something. The list marks who can't sign in yet.

Taking someone off also takes them out of the course. Their work and progress stay, and are there again if they come back.

## Joining

Nobody is put in a course without a click. People on a class list find the cohort on the first page after signing in, and press **Join course**. No email is sent.

A course has to be published for that. Members of a cohort can open their course even if they aren't in its organisation, and they don't become members by it.

Someone who joined the course on their own, or in a cohort that has ended, moves to the new cohort with their work. While their cohort runs, [[server/utils/cohorts.ts#joinAsListed]] refuses another one.

In a course for invited people only, a cohort and the course's own link are the ways in. Otherwise cohorts exist beside open joining.

## Join link

A link with a random code lets anyone who can sign in or register join the cohort, and puts them on its class list. It is off until an instructor makes one. A new link ends the old one, and who joined already stays.

## Dates

The first and last day are optional. Before the first, students see what is in the course but can't open steps. After the last, they can look at steps and their work, but not start runs.

The days are those of the instructor who sets them: the page sends the moments at which they begin and end. [[shared/cohorts.ts#cohortState]] compares those with now, for the page and the server alike. Whoever teaches a course isn't held to dates.

## Deleting

Deleting a cohort deletes its class list and link. Its students stay in the course if they could join it on their own or were invited to the course itself, and lose it otherwise. Their work and progress stay either way.
