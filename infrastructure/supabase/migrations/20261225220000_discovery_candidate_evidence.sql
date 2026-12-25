-- A candidate has to be able to say how it was found.
--
-- discovery_candidates kept the claim and threw the evidence away: the name a device gave
-- itself, and which probe said what. Two devices that look identical in these columns are not
-- the same fact - a model read from a printer's own mDNS record and a model inferred from an
-- open port deserve different confidence - and without somewhere to put it the screen has no
-- choice but to present them the same way.
--
-- name: the name the device published (mDNS instance, UPnP friendlyName, WS-Discovery scope,
-- or the title of its own page), which is usually what a technician calls the thing.
-- evidence: one line per value, each with the probe that produced it, in the agent's own
-- words: "model: EPSON TM-T88VI (observed by SSDP: its UPnP description)".
alter table discovery_candidates add column if not exists name text;
alter table discovery_candidates add column if not exists evidence text;
