# Courses

The app teaches computational design. Instructors make courses of lessons, and a lesson can have a NodePen editor that is set up for it. Students join a course, work through it and see how far they are.

## Who may do what

A user is a student, an instructor, both, or an admin ([[accounts#Accounts#Roles]]). Students join courses, instructors make them, and admins manage people and every course.

[[server/utils/courses.ts#taughtBy]] decides which courses someone may change, for the routes, and policies in [[server/db/schema.ts]] check the same again. An instructor who loses the role also loses the right to change their courses.

Only the instructor of a course can choose the starting definitions of its lessons, not an admin, because students then work in its workspace.

## Joining

Every signed-in student sees published courses with the titles of their lessons, and can join any of them. Lessons open after that, as [[server/utils/courses.ts#openLesson]] checks.

A course starts as a draft, which only its instructor and admins see. Unpublishing closes it for its students too: their work and progress stay, but they can't open or run anything until it is published again.

## The editor of a lesson

A lesson is text in Markdown, and optionally an editor: a starting definition, whose components it offers, and a theme. Without a starting definition the lesson is only for reading.

The starting definition is one of the instructor's own, so they make and change it in the normal editor. Its workspace comes with it, including plugins and the sandbox snapshot. Changes to it reach students who haven't started, and those who start over.

[[server/utils/courses.ts#lessonTemplates]] limits the components to those in the starting definition and the finished version. It reads them from the scripts each time, so the list follows when the instructor changes one, also for students who started already. While both are empty there is nothing to limit to, so the lesson offers all of the workspace's.

The finished version is optional: a second definition in the same workspace, with what the instructor left out of the first. Students never see it or hear of it, but they get its components, so that they can work out the rest.

The limit is only for lessons. Instructors make both scripts in the normal editor, with every component, before and after they publish. **Try it** shows the lesson as students get it, limit included.

What a student's own copy uses is included too, because NodePen can't draw a node without its component. This limits what the editor offers, and isn't a guard: a run doesn't check which components were used.

The lesson text is shown with Nuxt UI's editor in its read-only state. It builds the page from the parts that it knows, so HTML or scripts in a lesson don't run for its readers.

## Work

Opening a lesson with an editor gives the student their own copy of the starting definition, made once by [[server/utils/courses.ts#startWork]]. It opens on the same page as any definition, with the lesson beside it.

Work is a definition with a lesson and a learner. It is in the workspace of the instructor, so it runs with the right plugins. The student pays for its runs, see [[workspaces#Workspaces#Who pays]]. When the lesson or its starting definition moves to another workspace, [[server/utils/courses.ts#moveWork]] moves the work too.

Only the student can change or run their work. The instructor can open it to look. It isn't among anyone's own definitions, since it belongs with the course. Instructors can try their own lesson the same way, without being counted as a student.

Students never read the instructor's workspace or starting definition as such. The server reads those for them, after it has checked the lesson.

## Progress

A lesson is new, started once a student opens it, and done when they say so. An instructor can ask for a successful run first, which the server checks.

Students see their progress on the course, and go on at the first lesson that isn't done. The instructor sees every student with the state of each lesson, when they were last active, and a link to their work. Admins see progress too, but not the work.

Nothing judges whether the work is right: that is up to the instructor.

## Deleting

Deleting a lesson or course also deletes its progress and the work of students, with the files of their runs. Spend stays. The starting definition is the instructor's and stays too.

A definition that a lesson starts from can't be deleted, nor can a workspace with work in it.
