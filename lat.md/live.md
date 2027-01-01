# Live sessions

An instructor can join a student while they work on a step: both see who is there, what the other points at, and the same script. Comments stay with the script afterwards.

## Who is there

Opening a student's work is joining it. The editor shows the other person with their pointer and outlines what they selected, so a student always sees that the instructor is there.

Each page notes its user in `presence`, with the selected nodes and the pointer. Someone who leaves or hides the page takes themselves out, and someone who wasn't heard of for [[shared/live.ts#GONE_SECONDS]] seconds doesn't count. The student list of a course shows who is working now, with a button to join.

Students see an instructor only as "Instructor", without a name or address. Work on steps is the only kind of definition with this: nobody joins or comments on someone's own definitions.

## Keeping up

The page asks the server every second, or every ten while a student is alone. [[server/utils/live.ts#meet]] notes what the user does and answers with what is new: people, script, comments and the last run.

Plain requests were chosen over an open connection. Neon Realtime refuses tables with row-level security, which every table here has ([[accounts#Accounts#Row-level security]]). A WebSocket stays with one server, so two people on different servers would need another service between them. This way each request is also checked against today's permissions.

[[app/composables/useLive.ts#useLive]] sends one request at a time and stops while the page is hidden. The script arrives once the student's page has saved it, a few seconds after an edit at most. Only the student changes it, so there is nothing to merge.

## Comments

Instructor and student can both comment, answer, and resolve or reopen a comment. An answer reopens it. What someone wrote can't be changed, only deleted by themselves while nobody answered.

A comment belongs to the nodes that were selected, or to the whole script without any. It holds their ids and no places, because dragging and arranging moves nodes ([[editors#Editors#Arranging]]). When all of its nodes are deleted it stays in the panel.

The policies of `definitions` decide who can read and write comments: the student whose work it is, and who teaches the course, the student's cohort ([[cohorts#Cohorts#Who teaches one]]) or their stream ([[cohorts#Cohorts#Streams]]). Classmates and colleagues can't.

## On the canvas

Nodes with an open comment have an outline and a marker with the number of comments, which opens them. Instructors get a button at what they select to write one there.

The outline is NodePen's own highlight, and makes way for that of the comparison while it is open ([[courses#Courses#Comparing scripts#Differences]]).

[[app/components/CommentMarkers.vue]] is in the editor's overlay, which keeps it on the nodes. Resolved comments are only in the panel.
