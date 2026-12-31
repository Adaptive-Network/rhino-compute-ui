# Node sets

A node set is a list of component templates that an editor offers, with the Yak packages that a sandbox needs to run them.

Templates and packages are kept together because a component without its plugin can be drawn but not solved. Changing the packages changes which snapshot a run uses ([[runs#Runs#Snapshots]]).

## Built-in sets

The app adds three sets to an empty store, from the templates that nodepen-nodes and node-pen-converter ship. They can't be changed or deleted.

## Unknown nodes

A definition can hold nodes that its node set lacks, for example after a switch. The editor page counts them, and a run leaves them out with a warning for each.

## Grasshopper 2

Grasshopper 2 sets can only be edited. The converter writes Grasshopper 1 files, so runs of these sets are refused.
