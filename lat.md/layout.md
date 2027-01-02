# Layout

What surrounds every page after signing in: a sidebar to get around, and a footer that says where you are. The editor has them too.

The app is called Nodal. [[app/components/AppLogo.vue]] is its wordmark, whose N has a node's wire as its diagonal. On small screens only that N shows, which is the tab's icon too. It takes the text color, so it fits every theme. "Rhino Compute" in the app always means McNeel's service.

Visitors only have a bar at the top, [[app/layouts/public.vue]], on the few pages that they can see.

[[app/layouts/default.vue]] puts them together. Pages scroll in the window, so that going back finds the same place. The editor instead fills the room between sidebar and footer and never scrolls the window.

## Sidebar

The sidebar has what people come for: their courses, the library and their own definitions. An admin also finds **People**, below a line. It collapses to icons, and the browser remembers that.

Roles don't decide more than that, because nearly everyone is both student and instructor. What people need only now and then is in the menu of their account instead: workspaces, runs and spend, and credit.

Organisations are there for members and whoever was invited, with the number of open invitations. An admin of the app has them beside **People** while there can be any besides the global one.

Under **Courses** are those that the user takes or teaches, the last active first, and at most ten. For a student that is when they last worked in it, and for an instructor when they last changed it. Opening a course doesn't count, so the list doesn't move for just looking.

The account at the bottom opens a menu with those pages, the settings, the light or dark look, and signing out. **Credit** is in it with the balance once runs need it ([[credit]]). On small screens the sidebar is hidden, and the button at the left of the footer opens it.

## Footer

The footer names the active page and what it is in, and has the ring with today's runs at the right ([[courses#Courses#Runs per day]]).

Each page calls [[app/composables/usePage.ts#usePage]], which also sets the title of the browser's tab, so both always agree.

The ring is about the course on the page. Elsewhere it shows the course that is closest to its limit, and pressing it lists all of them. Who takes no course has no limit, so they see a number of runs without a ring.

The ring is blue, amber from 80% and red when nothing is left. The one in the editor, for how much of the finished version is there, is green, so that the two don't get mixed up.
