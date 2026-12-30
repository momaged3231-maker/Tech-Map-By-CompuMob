# Required checks on master

Master requires the CI `verify` job to pass, and requires a pull request to be up to date with
master before it can merge. The connector jobs (build-and-test, package-msi) are not required:
the Connector workflow only runs when connector/** changes, so those checks never report on any
other pull request and would have to be bypassed every time.
