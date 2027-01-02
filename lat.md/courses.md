# Courses

The app teaches computational design. Instructors make courses, whose steps can have a NodePen editor that is set up for them. Students join a course, work through it and see how far they are.

## Who may do what

A user is a student, an instructor, both, or an admin ([[accounts#Accounts#Roles]]). Students join courses, instructors make them, and admins manage people and every course. In a course of an organisation, only the roles in that organisation count ([[organisations#Organisations#Members]]).

[[server/utils/courses.ts#taughtBy]] passes on which courses someone may change, as OpenFGA says ([[organisations#Organisations#One set of rules]]), and policies in [[server/db/schema.ts]] hold queries to the same. An instructor who loses the role also loses the right to change their courses.

Only the instructor of a course can choose the starting definitions of its steps, not an admin, because students then work in its workspace.

## Joining

A published course is open to anyone, or only to people who are invited. Steps open after joining, as [[server/utils/courses.ts#openStep]] checks.

A course that is open to anyone is in the [[courses#Courses#Library]]. One of an organisation is open to its members instead, who find it under Courses. Every course can also have an [[courses#Courses#Invite link]], and can be taught in [[cohorts]], which an instructor turns on for the courses that need them.

When a course stops being open, whoever can take it at that moment keeps it ([[server/utils/joining.ts#keepStudents]]). That and coming by the link is noted on the enrolment as `isInvited`, which only the server itself can set, and OpenFGA knows them as students of the course. Leaving an organisation ends it for that organisation's courses.

An instructor can take out a student who isn't in a cohort. Their work and progress wait in case they come back.

A course starts as a draft, which only its instructor and admins see. Unpublishing closes it for its students too: their work and progress stay, but they can't open or run anything until it is published again.

## Library

The library lists the published courses of the global organisation that are open to anyone. Visitors see it without an account.

[[server/utils/joining.ts#library]] and [[server/utils/joining.ts#publicCourse]] read as the server itself, because a visitor has no access to ask OpenFGA about. So they name each column that is public: title, description, included runs, and the titles of what is inside. Texts of steps, ids of steps and who teaches it stay out.

## Invite link

A course has one link with a random code, which an instructor makes, replaces or turns off under **Invite**. Whoever has it can join, also if the course isn't open and they aren't in its organisation.

It leads to the same page as the link of a cohort, and [[server/utils/joining.ts#joinByCode]] finds out which of the two it is. A new link ends the old one, and who joined already stays. It works once the course is published.

## Registering

The page of a course, from the library or a link, shows what is in it and asks a visitor for their address. After the emailed code they are registered, signed in and in the course, in one go.

[[app/components/JoinCourse.vue]] does this for both, with the form of the sign-in page. Who may register is decided by [[accounts#Accounts#Who may sign in]], for every page alike.

## Chapters, lessons and steps

A course has chapters, they have lessons, and those have steps. "Vector arithmetic" is a lesson, and "Vector addition" one of its steps. Only steps have content: a text, maybe an editor, and a student's progress. The rest groups them.

Chapters are optional, so a lesson can also stand between them. [[shared/courses.ts#HOLDS]] says what can be in what, for the page and the server alike. Access has no rules of its own here: each part is checked through its course.

The instructor arranges them in one tree, [[app/components/CourseTree.vue]]. Dragging starts at the handle, so that a finger can still scroll the page, and a line shows where the item would land. The arrow keys on a handle do the same. [[shared/courses.ts#moveItem]] and [[shared/courses.ts#nudgeItem]] work out the new tree, apart from the page.

[[server/utils/courses.ts#saveOrder]] stores the whole order at once, and refuses one that misses something or has too much, which means that another tab changed the course. Removing a chapter leaves its lessons in its place. Deleting a lesson deletes its steps.

## The editor of a step

A step is text in Markdown, and optionally an editor: a starting definition, whose components it offers. Without a starting definition the step is only for reading.

The starting definition is one of the instructor's own, or in a workspace of the organisation that the course belongs to. They make and change it in the normal editor.

They choose an existing one or make a new one from the step, empty unless they say otherwise, in one of those workspaces. That saves the step with it chosen and opens it, and the back button leads to the step again.

Its workspace comes with it, including plugins and the sandbox snapshot. Changes to it reach students who haven't started, and those who start over.

[[server/utils/courses.ts#stepTemplates]] limits the components to those in the starting definition and the finished version. It reads them from the scripts each time, so the list follows when the instructor changes one, also for students who started already. While both are empty there is nothing to limit to, so the step offers all of the workspace's.

The finished version is optional: a second definition in the same workspace, with what the instructor left out of the first. A new one starts as a copy of the starting definition, or empty. Students never see it or hear of it, but they get its components, so that they can work out the rest.

The limit is only for steps. Instructors make both scripts in the normal editor, with every component, before and after they publish. **Try it** shows the step as students get it, limit included.

What a student's own copy uses is included too, because NodePen can't draw a node without its component. This limits what the editor offers, and isn't a guard: a run doesn't check which components were used.

The step text is shown with Nuxt UI's editor in its read-only state. It builds the page from the parts that it knows, so HTML or scripts in a step don't run for its readers.

## Instructions

A step can have instructions for the editor, such as "drag a wire from the slider to Addition". A pointer demonstrates each one on the student's own canvas, in place of a video, and the next one comes once the student has done it.

NodePen's `<NodePenInstructions>` shows them, in the `overlay` slot of the editor ([[editors#Editors#Over the canvas]]). A demonstration changes nothing in the student's script. **Next** does an instruction for the student and keeps its result, so that the following ones can build on it, and it counts as their own work. Students can also close them all, and open them again with the button in the header. Following them doesn't mark the step as done.

They are in the step as a list. [[server/utils/input.ts#toInstructions]] checks it and keeps only what an instruction has. Where a student is isn't stored, because it follows from their script. Nodes of the starting definition keep their ids in a student's copy, so the page also gets those ids, to tell what the student added.

[[server/utils/courses.ts#stepTemplates]] includes the components that instructions add, so that students can always follow them.

### Builder

The instructor makes them by doing them, on [[app/pages/steps/[id]/instructions.vue]]. It opens a copy of the starting definition, and every component and wire that they add there becomes an instruction. Nothing in the definition itself changes.

[[shared/instructions.ts#recordInstructions]] compares the script before and after each edit. Undoing an edit takes its instruction back. There are two ways to add a component: dragging it from the sidebar, and double-clicking the canvas to search for it. The editor tells which one the instructor used, and the demonstration shows that one. They can switch it in the list, and students may use either.

A click leaves nothing in the script, so the instructor presses **Add a click** first. Each instruction can get their own words, and a finished version can fill in the whole list.

The order can change. When a wire ends up before the component that it goes to, [[shared/instructions.ts#isPossible]] notices, and the page says so, and [[shared/instructions.ts#removeInstruction]] also removes what depended on the instruction.

## Work

Opening a step with an editor gives the student their own copy of the starting definition, made once by [[server/utils/courses.ts#startWork]]. It opens on the same page as any definition, with the step beside it.

Work is a definition with a step and a learner. It is in the workspace of the instructor, so it runs with the right plugins. Who pays for its runs is up to the course ([[courses#Courses#Who pays for runs]]). When the step or its starting definition moves to another workspace, [[server/utils/courses.ts#moveWork]] moves the work too. It can only move within the same organisation, and not by someone who doesn't teach the course ([[server/utils/courses.ts#usesOf]]).

Only the student can change or run their work. The instructor can open it to look and comment ([[live]]), and so can those of the student's cohort ([[cohorts#Cohorts#Who teaches one]]) and the tutor of their stream ([[cohorts#Cohorts#Streams]]). Colleagues who share the workspace can't. It isn't among anyone's own definitions, since it belongs with the course. Instructors can try their own step the same way, without being counted as a student.

Students never read the instructor's workspace or starting definition as such. The server reads those for them, after it has checked the step.

## Progress

A step is new, started once a student opens it, and done when they say so. An instructor can ask for a successful run first, which the server checks.

Students see their progress on the course, and go on at the first step that isn't done. The instructor sees every student with the state of each step, when they were last active, and a link to their work. Admins see progress too, but not the work.

A lesson is done once its steps are, and a chapter once its lessons are. Nothing of that is stored.

Nothing judges whether the work is right: that is up to the instructor, who can compare it with the finished version ([[courses#Courses#Comparing scripts]]).

## Parts to go

A ring in the editor shows how much of the finished version a student has, such as 12 of 20. Pressing it splits that into components, connections, and values and settings. Without a finished version there is no ring.

[[server/utils/courses.ts#matchOf]] counts after each save and sends only numbers, because what is missing would give the finished version away. When every output is worked out in the same way, the ring is full, however the script is built. The ring is a hint: it doesn't decide whether a step is done, as another script can be right too.

## Comparing scripts

[[shared/compare.ts#compareScripts]] compares a student's script with the finished version by its components, how they are wired and what they hold. Positions, ids, groups and labels don't matter.

Each component of the finished version counts as one part, and so does each input that has wires or a value, and each setting, such as a toggle, a grafted port or a disabled node. An input counts only if all of its wires are right. Extras are differences, but don't lower the count.

What means the same counts as the same: a wire through relays, the swapped inputs of components such as Addition, and 1 and 1.0. The range of a slider and a panel that leads nowhere are ignored. A cluster counts as one component, and its contents aren't compared.

### Pairs

Before anything can be compared, each node needs its counterpart. Two nodes of one type are more alike the more they hold the same and have the same around them, and the best pairs are made first.

Likeness spreads one wire further each round, so that two equal sliders are told apart by what they lead to. Between lookalikes, the one beside a pair that is already made goes first. The same id only tips the balance, since students start from a copy. In very large scripts only what the nodes hold is used, to keep saving fast.

### Outputs

Two scripts can be laid out differently and work out the same. So each output of the finished version is also traced back through everything that leads to it, to the values at the start.

An output is a node that leads nowhere, or what a panel at the end shows. [[shared/compare.ts#meaningsOf]] gives nodes of both scripts one number when their component, settings and inputs work out the same. One shared slider or two with the same value, and a slider or a typed value, make no difference.

The student's script has an output if any of its nodes works it out, so going on from there is fine. When the starting script has all of them already, outputs say nothing about the work and don't fill the ring. Different components that happen to give the same are only recognised by their results.

### Results

What came out of the last runs is compared too, as [[shared/compare.ts#compareResults]] does, because other components can give the same result. It starts no run itself, since those cost something.

[[server/utils/courses.ts#resultsOf]] needs a successful run of both scripts as they are now, so the instructor runs the finished version once after changing it. Numbers may differ by rounding, and how values are grouped has to match. Surfaces, meshes and free curves are blocks of data: equal ones are the same, and others can't be told apart from another way to make one shape, so they show as not comparable.

An equal result can be luck, such as with one slider value, so it is shown beside the ring and doesn't fill it. Students get only how many are the same.

### Differences

Whoever teaches the step can press **Compare** in a student's work, and sees each difference with what the student has and what the finished version has. Pressing one selects its node on the canvas and brings it into view.

While the comparison is open, the nodes it is about have an outline, in one colour for differences, one for extra nodes and one for outputs that are worked out in the same way. These are NodePen's highlights, so they don't touch the script or the selection.

[[server/api/definitions/[id]/differences.get.ts]] gives them to nobody else, because they are the answer. It includes the outputs and their results. It asks for both: seeing the work and teaching the course. An instructor who tries their own step has the button too.

## Runs per day

Each student can start a number of runs per day in a course, 50 unless the instructor changes it, because every run costs something. A ring in the footer fills up as they use them ([[layout#Layout#Footer]]).

[[server/utils/courses.ts#checkDailyRuns]] counts and refuses in the transaction that adds the run, under a lock, so that several at once can't pass it. Failed runs count, as they used compute too, but not one that never started. Days are in UTC, and the page shows the reset in the student's own time.

The limit is only for students of the course. Its instructor isn't held to it, and neither is what a student runs in their own workspaces.

## Who pays for runs

Students pay for their own runs, unless the instructor lets some come with the course. Each student then has a number of runs on the instructor's spend, and pays for the ones after that.

A student gets their own copy of that number on joining, so a later change to the course takes nothing from them. It is for the whole course, while the limit per day still holds for all runs.

[[server/utils/courses.ts#payerOf]] decides in the transaction that adds the run, under the lock of [[server/utils/courses.ts#checkDailyRuns]], and writes the instructor on the run as its payer. `app_user` can't change that afterwards, and a policy allows no other payer. The same runs count as for a day: failed ones too, but not one that never started.

Students see how many are left on the course page and in the footer. Under **Students** the instructor sees how many each used, and in the insights what those cost.

## Active time

How long a student works on a step is measured, not taken from when they opened and finished it, since they may come back days later.

[[app/composables/useActiveTime.ts#useActiveTime]] counts while the page is in sight and was touched in the last two minutes, and reports every half minute. [[server/utils/course-insights.ts#addActiveTime]] adds at most what passed since the last report, so two tabs don't count double, and nothing after the step is done.

## Insights

The instructor sees how the course does: who joined, finished and is still active, the time per lesson and step, the runs and how many failed, and what the compute took and cost.

Students and insights can be narrowed to one cohort or stream ([[cohorts]]). Everything is about students who joined, so an instructor's own tries don't count. The average time of a lesson is over those who did all its steps. "Stopped here" counts quiet students, who did nothing for a week, at the step where they would go on.

[[server/utils/course-insights.ts#courseUse]] gives the compute time and cost of each student, so that heavy use stands out. It covers their runs in this course only, never what they do elsewhere. Policies hide other people's spend, so the server reads it as itself, after checking who teaches the course. Deleting a step takes its runs out of these numbers, but not out of the student's own spend.

## Deleting

Deleting a step, lesson or course also deletes its progress and the work of students, with the files of their runs. Spend stays. The starting definition is the instructor's and stays too.

A definition that a step uses can't be deleted, nor can a workspace with work in it.
